# tools/repack.py: tblaunch's project file, packed from a commit's blobs alone, as build.mjs packs it for
# tblaunch.exe; what a GitHub release carries (.github/workflows/release.yml, on a tag push). Python 3.12 or later,
# git, and nothing else: the documentation repository's impexp.py does the packing.
#
#   python tools/repack.py pack [--commit <c>] (--out <file.twinproj> | --out-dir <dir>) [--expect <file.twinproj>]
#   python tools/repack.py lock [--write]
#   python tools/repack.py notes [--commit <c>]
#   python tools/repack.py rehearse [--commit <c>] --work <dir> [--expect <file.twinproj>]
#
# pack    The project at <c> (default HEAD), from blobs only, so neither line endings on disk nor core.autocrlf
#         matter:
#           the sources    src/launcher at <c>, less tBLaunch.json
#           the includes   tBLaunch.json's pairs: this repository's at <c>; a submodule's at the commit <c>'s tree pins
#                          (its checkout here if it has the commit, else `git submodule update --init --depth 1` of it);
#                          the documentation repository's at includes.lock.json's commit (its checkout here, found as
#                          tools/docs-root.mjs finds it, if it has the commit, else downloaded from the lock's GitHub
#                          remote by that commit)
#           impexp.py      the documentation repository's, at the lock's commit, the same way
#         then staged as build.mjs stages tblaunch.exe: Settings merged with SETTINGS and written as JSON.stringify(..,
#         "\t") writes them (the docs repository's stageProject), tools/stage-eol.mjs's rule on every file, packed with
#         embed_links. --out-dir names the file tblaunch-<version>.twinproj, the version Harness.twin's
#         TBLAUNCH_VERSION at <c>. Prints the file and its sha1. --expect: exit 1 unless the file equals that one
#         (both are then exported and the files that differ named); jobs/release-check.job.json gives it build.mjs's.
# lock    includes.lock.json, {"docs": {"remote", "commit"}}: the documentation repository's commit pack reads from.
#         Without --write: the checkout's included files (and impexp.py), as they are on disk, hold what the lock's
#         commit holds (by content under tools/stage-eol.mjs's rule), whatever HEAD the checkout is at: so a build here
#         packs what CI packs. --write sets the lock to HEAD, once the included files have no uncommitted changes and
#         HEAD is on a branch of the remote whose URL is the lock's (KubaO/twinBASIC-docs's origin when there is none).
# notes   CHANGELOG.md's section for the version at <c>, for a release's text.
# rehearse  The workflow's pack from the commit alone: a shallow repository of <c> under <dir>, its own repack.py, the
#         submodule fetched from GitHub and the docs files downloaded (REPACK_NO_LOCAL_DOCS=1); then its notes.
#
# Exit 0 done, 1 failed or not equal, 2 a mistake in the command line or an input that is not there.
import hashlib
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
LOCK = os.path.join(ROOT, "includes.lock.json")
DEFAULT_DOCS_REMOTE = "https://github.com/KubaO/twinBASIC-docs"
# build.mjs's COMMON and tblaunch.exe's own (TARGETS.launcher[0]); jobs/release-check.job.json fails on a drift
SETTINGS = {
    "project.relocationSymbolsStripped": "NO",
    "project.addressSpaceLayoutRandomization": True,
    "project.terminalServerAware": True,
    "project.depAware": True,
}


class Refused(Exception):
    def __init__(self, why, code=1):
        super().__init__(why)
        self.code = code


def run(cwd, *args, binary=False, check=True):
    p = subprocess.run(["git", *args], cwd=cwd, capture_output=True)
    if check and p.returncode != 0:
        raise Refused(f"git {' '.join(args)} in {cwd}: {p.stderr.decode(errors='replace').strip()}")
    if not check:
        return p.returncode == 0
    return p.stdout if binary else p.stdout.decode().strip()


def has_commit(cwd, commit):
    return os.path.isdir(cwd) and run(cwd, "cat-file", "-e", f"{commit}^{{commit}}", check=False)


def blob(cwd, commit, path):
    return run(cwd, "cat-file", "blob", f"{commit}:{path}", binary=True)


def sha1(data):
    return hashlib.sha1(data).hexdigest()


def crlf(data):
    # tools/stage-eol.mjs's rule: a file with no NUL byte that is valid UTF-8 is text, and in it every LF not preceded
    # by CR becomes CR LF; every other file stays as it is
    if b"\0" in data:
        return data
    try:
        data.decode("utf-8")
    except UnicodeDecodeError:
        return data
    out = bytearray()
    prev = None
    for c in data:
        if c == 0x0A and prev != 0x0D:
            out.append(0x0D)
        out.append(c)
        prev = c
    return bytes(out)


def js_stringify(value):
    # JSON.stringify(value, null, "\t") for what a Settings file holds; non-ASCII as it is
    return json.dumps(value, indent="\t", ensure_ascii=False, separators=(",", ": "))


def write(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(data)


# ---- the documentation repository -----------------------------------------------------------------------------------

def docs_checkout():
    # tools/docs-root.mjs's order: TB_DOCS; docs.path's first line that is neither empty nor a # comment; the folder two
    # levels above this checkout. None when none is a git checkout.
    cands = []
    env = os.environ.get("TB_DOCS", "").strip()
    if env:
        cands.append(os.path.join(ROOT, env))
    dp = os.path.join(ROOT, "docs.path")
    if os.path.isfile(dp):
        with open(dp, encoding="utf-8-sig") as f:
            line = next((l.strip() for l in f if l.strip() and not l.strip().startswith("#")), None)
        if line:
            cands.append(os.path.join(ROOT, line))
    cands.append(os.path.join(ROOT, "..", ".."))
    for c in cands:
        c = os.path.abspath(c)
        if os.path.isdir(os.path.join(c, ".git")) or os.path.isfile(os.path.join(c, ".git")):
            return c
    return None


def read_lock():
    if not os.path.isfile(LOCK):
        raise Refused(f"no {os.path.basename(LOCK)}: run `python tools/repack.py lock --write`", 2)
    with open(LOCK, encoding="utf-8") as f:
        lock = json.load(f)
    d = lock.get("docs") or {}
    if not isinstance(d.get("remote"), str) or not re.fullmatch(r"[0-9a-f]{40}", d.get("commit") or ""):
        raise Refused(f"{os.path.basename(LOCK)}: docs must have a remote and a commit of 40 hex digits", 2)
    return d


def github_slug(remote):
    m = re.fullmatch(r"(?:https://github\.com/|git@github\.com:)([^/]+)/(.+?)(?:\.git)?/?", remote.strip())
    if not m:
        raise Refused(f"the lock's remote is not a GitHub repository: {remote}", 2)
    return m.group(1), m.group(2)


class DocsSource:
    # the documentation repository's files at the lock's commit: from the checkout here when it has the commit, else
    # from GitHub by the commit
    def __init__(self, lock):
        self.remote, self.commit = lock["remote"], lock["commit"]
        # REPACK_NO_LOCAL_DOCS=1: always from GitHub, as on a CI runner (rehearse sets it)
        here = None if os.environ.get("REPACK_NO_LOCAL_DOCS") == "1" else docs_checkout()
        self.local = here if here and has_commit(here, self.commit) else None
        self.where = f"the checkout {self.local}" if self.local else f"{self.remote} (downloaded)"

    def get(self, path):
        if self.local:
            return blob(self.local, self.commit, path)
        owner, repo = github_slug(self.remote)
        url = f"https://raw.githubusercontent.com/{owner}/{repo}/{self.commit}/{path}"
        # GitHub answers a busy moment with 503 ("Backend.max_conn reached", as when two tags' runs start together) or
        # 429: that is tried again after 2, 4 and 8 s; any other failure, or a fourth busy answer, refuses the pack
        for wait in (2, 4, 8, None):
            try:
                with urllib.request.urlopen(url, timeout=60) as r:
                    return r.read()
            except urllib.error.HTTPError as e:
                if wait is None or not (e.code == 429 or e.code >= 500):
                    raise Refused(f"cannot download {url}: {e}")
                print(f"repack: {url}: {e}, again in {wait} s")
                time.sleep(wait)
            except Exception as e:
                raise Refused(f"cannot download {url}: {e}")


# ---- pack -----------------------------------------------------------------------------------------------------------

def submodule_pins(commit):
    pins = {}
    for line in run(ROOT, "ls-tree", "-r", commit, "modules").splitlines():
        meta, name = line.split("\t", 1)
        kind, sha = meta.split()[1], meta.split()[2]
        if kind == "commit":
            pins[name] = sha
    return pins


def module_blob(mod, pin, path, fetched):
    where = os.path.join(ROOT, mod)
    if not has_commit(where, pin) and mod not in fetched:
        print(f"repack: {mod} has not got {pin[:7]}: git submodule update --init --depth 1")
        run(ROOT, "submodule", "update", "--init", "--depth", "1", "--", mod)
        fetched.add(mod)
    if not has_commit(where, pin):
        raise Refused(f"{mod}: the commit {pin} this tree pins cannot be had")
    return blob(where, pin, path)


def version_at(commit):
    text = blob(ROOT, commit, "src/launcher/Sources/Harness.twin").decode("utf-8-sig")
    m = re.search(r'TBLAUNCH_VERSION As String = "([^"]+)"', text)
    if not m:
        raise Refused("Harness.twin has no TBLAUNCH_VERSION")
    return m.group(1)


def load_impexp(docs, work):
    path = os.path.join(work, "impexp.py")
    write(path, docs.get("scripts/impexp.py"))
    spec = importlib.util.spec_from_file_location("impexp_at_lock", path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    spec.loader.exec_module(mod)
    return mod


def tree_files(top):
    out = {}
    for d, _, names in os.walk(top):
        for n in names:
            p = os.path.join(d, n)
            with open(p, "rb") as f:
                out[os.path.relpath(p, top).replace("\\", "/")] = sha1(f.read())
    return out


def pack(commit, out, out_dir, expect):
    commit = run(ROOT, "rev-parse", f"{commit}^{{commit}}")
    version = version_at(commit)
    if out_dir:
        out = os.path.join(out_dir, f"tblaunch-{version}.twinproj")
    out = os.path.abspath(out)
    docs = DocsSource(read_lock())
    print(f"repack: tblaunch {version} at {commit[:7]}; docs {docs.commit[:7]} from {docs.where}")
    work = tempfile.mkdtemp(prefix="tblaunch-repack-")
    try:
        tree = os.path.join(work, "tree")
        names = run(ROOT, "ls-tree", "-r", "--name-only", commit, "src/launcher").splitlines()
        for n in names:
            write(os.path.join(tree, *n[len("src/launcher/"):].split("/")), blob(ROOT, commit, n))
        pins = submodule_pins(commit)
        pairs = json.loads(blob(ROOT, commit, "src/launcher/tBLaunch.json").decode("utf-8-sig")).get("include", [])
        fetched = set()
        counts = {"this repository": 0, "submodules": 0, "the docs repository": 0}
        for src_name, dest in pairs:
            rel = os.path.normpath(os.path.join("src/launcher", src_name)).replace("\\", "/")
            if rel.startswith("../"):
                # written for a checkout in the documentation repository's .claude/: "../../../../scripts/..."
                data = docs.get(rel[rel.index("scripts/"):])
                counts["the docs repository"] += 1
            elif any(rel.startswith(m + "/") for m in pins):
                mod = next(m for m in pins if rel.startswith(m + "/"))
                data = module_blob(mod, pins[mod], rel[len(mod) + 1:], fetched)
                counts["submodules"] += 1
            else:
                data = blob(ROOT, commit, rel)
                counts["this repository"] += 1
            write(os.path.join(tree, *dest.split("/")), data)
        os.remove(os.path.join(tree, "tBLaunch.json"))
        print(f"repack: {len(names) - 1} source file(s); includes: " + ", ".join(f"{n} from {k}" for k, n in counts.items()))
        sp = os.path.join(tree, "Settings")
        with open(sp, "rb") as f:
            settings = json.loads(f.read().decode("utf-8-sig"))
        settings.update(SETTINGS)
        write(sp, js_stringify(settings).encode("utf-8"))
        for d, _, files in os.walk(tree):
            for n in files:
                p = os.path.join(d, n)
                with open(p, "rb") as f:
                    data = f.read()
                new = crlf(data)
                if new != data:
                    write(p, new)
        impexp = load_impexp(docs, work)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        impexp.import_project(out, tree, overwrite=True, embed_links=True)
        with open(out, "rb") as f:
            got = sha1(f.read())
        print(f"repack: {out} {got} {os.path.getsize(out)} bytes")
        if expect:
            with open(expect, "rb") as f:
                want = sha1(f.read())
            if got == want:
                print(f"repack: equal to {expect}")
                return 0
            mine, theirs = os.path.join(work, "x-repack"), os.path.join(work, "x-expect")
            impexp.export_project(out, mine, overwrite=True)
            impexp.export_project(os.path.abspath(expect), theirs, overwrite=True)
            a, b = tree_files(mine), tree_files(theirs)
            print(f"repack: NOT equal to {expect} ({want}): only in the repack {sorted(set(a) - set(b))[:20]}, "
                  f"only in it {sorted(set(b) - set(a))[:20]}, differing {sorted(k for k in set(a) & set(b) if a[k] != b[k])[:20]}")
            return 1
        return 0
    finally:
        shutil.rmtree(work, ignore_errors=True)


# ---- lock -----------------------------------------------------------------------------------------------------------

def docs_included_paths(commit="HEAD"):
    pairs = json.loads(blob(ROOT, run(ROOT, "rev-parse", commit), "src/launcher/tBLaunch.json").decode("utf-8-sig")).get("include", [])
    paths = []
    for src_name, _ in pairs:
        rel = os.path.normpath(os.path.join("src/launcher", src_name)).replace("\\", "/")
        if rel.startswith("../"):
            paths.append(rel[rel.index("scripts/"):])
    return paths + ["scripts/impexp.py"]


def same_remote(a, b):
    norm = lambda u: re.sub(r"(\.git)?/?$", "", u.strip().lower())
    return norm(a) == norm(b)


def lock(do_write):
    here = docs_checkout()
    if not here:
        raise Refused("the documentation repository's checkout is not found (TB_DOCS, docs.path, or two levels up)", 2)
    current = None
    if os.path.isfile(LOCK):
        current = read_lock()
    remote_url = current["remote"] if current else DEFAULT_DOCS_REMOTE
    names = [n for n in run(here, "remote").splitlines()
             if same_remote(run(here, "remote", "get-url", n), remote_url)]
    if not names:
        raise Refused(f"the checkout {here} has no remote for {remote_url}")
    head = run(here, "rev-parse", "HEAD")
    paths = docs_included_paths()
    problems = []
    if do_write:
        # the lock moves to HEAD: its included files committed, and HEAD where CI can fetch it
        dirty = run(here, "status", "--porcelain", "--untracked-files=all", "--", *paths)
        if dirty:
            problems.append(f"included files with uncommitted changes: {'; '.join(dirty.splitlines())}")
        on = [b.strip() for b in run(here, "branch", "-r", "--contains", head).splitlines()
              if any(b.strip().startswith(n + "/") for n in names) and "->" not in b]
        if not on:
            problems.append(f"HEAD {head[:7]} is on no branch of {remote_url} ({', '.join(names)}): push it, or fetch")
        print(f"lock: {here} HEAD {head[:7]}, on {', '.join(on) or 'no branch of the remote'}; "
              f"lock {current['commit'][:7] if current else 'none'}")
    elif not current:
        problems.append(f"no {os.path.basename(LOCK)}: run `lock --write`")
    else:
        # what a build reads, the checkout's files as they are, is what the lock's commit holds, by the content a pack
        # takes (tools/stage-eol.mjs's rule on both), whatever HEAD the checkout is at
        if not has_commit(here, current["commit"]):
            problems.append(f"the checkout has not got the lock's commit {current['commit'][:7]}: fetch")
        else:
            differ = []
            for p in paths:
                f = os.path.join(here, *p.split("/"))
                if not os.path.isfile(f):
                    differ.append(f"{p} (not in the checkout)")
                    continue
                with open(f, "rb") as fh:
                    mine = fh.read()
                if crlf(mine) != crlf(blob(here, current["commit"], p)):
                    differ.append(p)
            if differ:
                problems.append(f"the checkout's included files differ from the lock's commit {current['commit'][:7]}: "
                                f"{'; '.join(differ)}; run `lock --write` once they are committed and pushed")
        print(f"lock: {here} HEAD {head[:7]}; lock {current['commit'][:7]}; {len(paths)} included file(s) compared")
    if problems:
        raise Refused("lock: " + " | ".join(problems))
    if do_write:
        with open(LOCK, "w", encoding="utf-8", newline="\n") as f:
            f.write(json.dumps({"docs": {"remote": remote_url, "commit": head}}, indent=2) + "\n")
        print(f"lock: {os.path.basename(LOCK)} written: {remote_url} {head}")
    else:
        print("lock: good")
    return 0


# ---- rehearse -------------------------------------------------------------------------------------------------------

def rehearse(commit, work, expect):
    # what the workflow does, from the commit alone: a fresh repository of one commit, fetched shallowly from this one;
    # its own tools/repack.py; no submodule checked out (pack inits the one it needs from GitHub) and the docs files
    # downloaded (REPACK_NO_LOCAL_DOCS). The commit must be committed, includes.lock.json with it.
    commit = run(ROOT, "rev-parse", f"{commit}^{{commit}}")
    work = os.path.abspath(work)
    shutil.rmtree(work, ignore_errors=True)
    os.makedirs(work)
    clone = os.path.join(work, "repo")
    os.makedirs(clone)
    run(clone, "init", "-q")
    run(clone, "remote", "add", "origin", run(ROOT, "remote", "get-url", "origin"))
    run(clone, "fetch", "-q", "--depth", "1", "file://" + ROOT.replace("\\", "/"), commit)
    run(clone, "-c", "advice.detachedHead=false", "checkout", "-q", commit)
    print(f"rehearse: {commit[:7]} fetched into {clone}, depth 1, no submodule checked out")
    env = {**os.environ, "REPACK_NO_LOCAL_DOCS": "1"}
    env.pop("TB_DOCS", None)
    args = [sys.executable, os.path.join(clone, "tools", "repack.py"), "pack", "--out-dir", os.path.join(work, "dist")]
    if expect:
        args += ["--expect", os.path.abspath(expect)]
    p = subprocess.run(args, cwd=clone, env=env)
    if p.returncode != 0:
        return p.returncode
    n = subprocess.run([sys.executable, os.path.join(clone, "tools", "repack.py"), "notes"], cwd=clone, env=env,
                       capture_output=True, text=True)
    if n.returncode != 0:
        print(f"rehearse: notes failed: {n.stderr.strip()}")
        return 1
    print(f"rehearse: the release's notes, {len(n.stdout.splitlines())} line(s), begin: {n.stdout.splitlines()[0] if n.stdout else ''}")
    return 0


# ---- notes ----------------------------------------------------------------------------------------------------------

def notes(commit):
    commit = run(ROOT, "rev-parse", f"{commit}^{{commit}}")
    version = version_at(commit)
    text = blob(ROOT, commit, "src/launcher/CHANGELOG.md").decode("utf-8-sig").replace("\r\n", "\n")
    m = re.search(rf"^## {re.escape(version)} .*?\n(.*?)(?=^## |\Z)", text, re.M | re.S)
    if not m:
        raise Refused(f"CHANGELOG.md has no section for {version}")
    sys.stdout.write(m.group(1).strip() + "\n")
    return 0


def main(argv):
    def take(flag, has_value=True):
        if flag not in argv:
            return None
        i = argv.index(flag)
        if not has_value:
            del argv[i]
            return True
        if i + 1 >= len(argv):
            raise Refused(f"{flag} needs a value", 2)
        v = argv[i + 1]
        del argv[i:i + 2]
        return v

    if not argv or argv[0] in ("-h", "--help"):
        print(open(__file__, encoding="utf-8").read().split("\nimport ", 1)[0])
        return 0 if argv else 2
    cmd, argv = argv[0], argv[1:]
    if cmd == "pack":
        commit = take("--commit") or "HEAD"
        out, out_dir, expect = take("--out"), take("--out-dir"), take("--expect")
        if argv or (out is None) == (out_dir is None):
            raise Refused("usage: repack.py pack [--commit <c>] (--out <file> | --out-dir <dir>) [--expect <file>]", 2)
        return pack(commit, out, out_dir, expect)
    if cmd == "lock":
        w = take("--write", has_value=False)
        if argv:
            raise Refused("usage: repack.py lock [--write]", 2)
        return lock(bool(w))
    if cmd == "rehearse":
        commit, work, expect = take("--commit") or "HEAD", take("--work"), take("--expect")
        if argv or not work:
            raise Refused("usage: repack.py rehearse [--commit <c>] --work <dir> [--expect <file>]", 2)
        return rehearse(commit, work, expect)
    if cmd == "notes":
        commit = take("--commit") or "HEAD"
        if argv:
            raise Refused("usage: repack.py notes [--commit <c>]", 2)
        return notes(commit)
    raise Refused(f"no such command: {cmd} (pack, lock, notes)", 2)


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except Refused as e:
        print(f"repack: {e}", file=sys.stderr)
        sys.exit(e.code)
