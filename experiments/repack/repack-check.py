# Whether a build from blobs alone, as a CI build on a tag will be, packs the same bytes as build.mjs's own staged
# project: the documentation repository's impexp.py given a commit's sources and the files its tBLaunch.json includes.
#
#   python experiments/repack/repack-check.py <commit> <project.twinproj> <out folder> [--docs-commit <sha>]
#
# <project.twinproj> is what build.mjs packed for tblaunch.exe from a clean tree at <commit> (its build folder's
# launcher/tblaunch.twinproj). Every input here is a blob, read with git cat-file, so neither this checkout's line
# endings nor core.autocrlf matter:
#
#   the sources      src/launcher at <commit>
#   the includes     tBLaunch.json's, from <commit>'s tree: this repository's at <commit>; a submodule's at the commit
#                    <commit>'s tree pins; the documentation repository's at --docs-commit, or by default the HEAD of the
#                    checkout tools/docs-root.mjs names (the build read its working files, so their status is shown)
#   impexp.py        the documentation repository's, at that commit, loaded as a module (import_project)
#
# Then as build.mjs stages tblaunch.exe: tBLaunch.json left out; Settings merged with build.mjs's settings for it and
# written as JSON.stringify(.., "\t") writes them (the docs repository's stageProject); tools/stage-eol.mjs's rule on
# every file; packed with embed_links, twice. Exit 0 when both equal <project.twinproj>, 1 when not (both are then
# exported and compared file by file), 2 on a mistake in the command line or a missing input.
import hashlib
import importlib.util
import json
import os
import shutil
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
# build.mjs's COMMON and tblaunch.exe's own (TARGETS.launcher[0])
VARIANT = {
    "project.relocationSymbolsStripped": "NO",
    "project.addressSpaceLayoutRandomization": True,
    "project.terminalServerAware": True,
    "project.depAware": True,
}


def die(why):
    print(f"repack-check: {why}")
    sys.exit(2)


def git(cwd, *args, binary=False):
    p = subprocess.run(["git", *args], cwd=cwd, capture_output=True)
    if p.returncode != 0:
        die(f"git {' '.join(args)} in {cwd}: {p.stderr.decode(errors='replace').strip()}")
    return p.stdout if binary else p.stdout.decode().strip()


def blob(cwd, commit, path):
    return git(cwd, "cat-file", "blob", f"{commit}:{path}", binary=True)


def sha1(data):
    return hashlib.sha1(data).hexdigest()


def sha1_file(path):
    with open(path, "rb") as f:
        return sha1(f.read())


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
    # JSON.stringify(value, null, "\t") for what a Settings file holds: objects, arrays, strings, booleans, null and
    # integers; non-ASCII as it is
    return json.dumps(value, indent="\t", ensure_ascii=False, separators=(",", ": "))


def docs_root():
    out = subprocess.run(["node", "-e", 'import("./tools/docs-root.mjs").then(m=>console.log(m.DOCS))'],
                         cwd=ROOT, capture_output=True, text=True)
    if out.returncode != 0 or not out.stdout.strip():
        die("the documentation repository is not found (tools/docs-root.mjs)")
    return out.stdout.strip()


def tree_files(top):
    out = {}
    for d, _, names in os.walk(top):
        for n in names:
            p = os.path.join(d, n)
            out[os.path.relpath(p, top).replace("\\", "/")] = sha1_file(p)
    return out


def write(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(data)


def main(argv):
    docs_commit = None
    if "--docs-commit" in argv:
        i = argv.index("--docs-commit")
        if i + 1 >= len(argv):
            die("--docs-commit needs a commit")
        docs_commit = argv[i + 1]
        del argv[i:i + 2]
    if len(argv) != 3:
        die("usage: repack-check.py <commit> <project.twinproj> <out folder> [--docs-commit <sha>]")
    commit = git(ROOT, "rev-parse", f"{argv[0]}^{{commit}}")
    against, work = os.path.abspath(argv[1]), os.path.abspath(argv[2])
    if not os.path.isfile(against):
        die(f"no such project: {against}")
    shutil.rmtree(work, ignore_errors=True)
    os.makedirs(work)
    docs = docs_root()
    if docs_commit is None:
        docs_commit = git(docs, "rev-parse", "HEAD")
    docs_commit = git(docs, "rev-parse", f"{docs_commit}^{{commit}}")
    print(f"commit {commit[:7]}; docs {docs_commit[:7]}; against {against} ({sha1_file(against)})")

    # the sources: every blob under src/launcher at the commit
    tree = os.path.join(work, "tree")
    names = git(ROOT, "ls-tree", "-r", "--name-only", commit, "src/launcher").splitlines()
    for n in names:
        write(os.path.join(tree, *n[len("src/launcher/"):].split("/")), blob(ROOT, commit, n))
    pins = {}
    for line in git(ROOT, "ls-tree", "-r", commit, "modules").splitlines():
        meta, name = line.split("\t", 1)
        if meta.split()[1] == "commit":
            pins[name] = meta.split()[2]
    print(f"sources: {len(names)} blob(s); submodule pins {', '.join(f'{m} {c[:7]}' for m, c in pins.items())}")

    # the includes, each a blob from its repository at its commit
    pairs = json.loads(blob(ROOT, commit, "src/launcher/tBLaunch.json").decode("utf-8-sig"))["include"]
    docs_paths = []
    for src_name, dest in pairs:
        rel = os.path.normpath(os.path.join("src/launcher", src_name)).replace("\\", "/")
        if rel.startswith("../"):
            # the documentation repository's: "../../../../scripts/..." from src/launcher
            path = rel[rel.index("scripts/"):]
            docs_paths.append(path)
            data = blob(docs, docs_commit, path)
        elif rel.startswith("modules/"):
            mod = next(m for m in pins if rel.startswith(m + "/"))
            data = blob(os.path.join(ROOT, mod), pins[mod], rel[len(mod) + 1:])
        else:
            data = blob(ROOT, commit, rel)
        write(os.path.join(tree, *dest.split("/")), data)
    os.remove(os.path.join(tree, "tBLaunch.json"))
    dirty = git(docs, "status", "--porcelain", "--", *docs_paths)
    print(f"includes: {len(pairs)}, {len(docs_paths)} from the documentation repository "
          f"({'its working files clean' if not dirty else 'its working files NOT clean: ' + dirty})")

    # Settings as stageProject writes them for tblaunch.exe, then the rule on every file
    sp = os.path.join(tree, "Settings")
    with open(sp, "rb") as f:
        s = json.loads(f.read().decode("utf-8-sig"))
    s.update(VARIANT)
    with open(sp, "wb") as f:
        f.write(js_stringify(s).encode("utf-8"))
    changed = 0
    for d, _, files in os.walk(tree):
        for n in files:
            p = os.path.join(d, n)
            with open(p, "rb") as f:
                data = f.read()
            new = crlf(data)
            if new != data:
                changed += 1
                with open(p, "wb") as f:
                    f.write(new)
    print(f"line endings: {changed} file(s) given CR LF")

    # impexp.py at the docs commit
    imp_path = os.path.join(work, "impexp.py")
    write(imp_path, blob(docs, docs_commit, "scripts/impexp.py"))
    spec = importlib.util.spec_from_file_location("impexp_at_commit", imp_path)
    impexp = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = impexp
    spec.loader.exec_module(impexp)

    want = sha1_file(against)
    got = []
    for n in ("repack", "repack2"):
        proj = os.path.join(work, f"{n}.twinproj")
        impexp.import_project(proj, tree, overwrite=True, embed_links=True)
        got.append(sha1_file(proj))
        print(f"{n:8} {got[-1]} {os.path.getsize(proj)} bytes{'  = the build' if got[-1] == want else ''}")
    same = all(h == want for h in got)
    if not same:
        mine, theirs = os.path.join(work, "x-repack"), os.path.join(work, "x-build")
        impexp.export_project(os.path.join(work, "repack.twinproj"), mine, overwrite=True)
        impexp.export_project(against, theirs, overwrite=True)
        a, b = tree_files(mine), tree_files(theirs)
        print(f"exported: {len(a)} file(s) from the repack, {len(b)} from the build; "
              f"only in the repack {sorted(set(a) - set(b))[:20]}, only in the build {sorted(set(b) - set(a))[:20]}, "
              f"differing {sorted(k for k in set(a) & set(b) if a[k] != b[k])[:20]}")
    print(f"SUMMARY repack-check: {'the repack is the build, byte for byte' if same else 'the repack differs from the build'}")
    return 0 if same else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
