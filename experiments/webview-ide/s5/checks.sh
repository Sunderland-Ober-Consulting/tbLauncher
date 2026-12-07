#!/bin/bash
# The webview-ide check set (the one launcher-re 21 asks for, RESUME-webview-ide.md) on one build, its checks in
# parallel, at most J at once (default 8), the longest first; the picture comparisons come after all have ended:
#   [J=8] bash experiments/webview-ide/s5/checks.sh <build folder> <log folder>
# Run it from the repository's root. Each IDE gets a private desktop from the docs repo's tbbroker, which makes a
# launch wait while its slots are all taken; each phase2 check gets a %TEMP% prefix of its own (LR_PREFIX: they all
# default to lr-p2, and two at once delete each other's IDE copy). Known races, rerun once before calling a difference real: json-same's
# buildPush, compile-check's reference exiting 4, 3-run-check's FileSystemTools "Permission denied" under %TEMP%.
set -u
B="$(cd "$1" && pwd)/launcher"
L="$2"
J="${J:-8}"
I="$(cd ../launcher-re/out/launcher && pwd)/tblaunch.exe"
W="$(cygpath -m "$(pwd)")"
E="$W/experiments/webview-ide"
DOCS="$(cd "$(dirname "$0")/../../../../../" && pwd)/docs"
mkdir -p "$L"
T0=$SECONDS
# a check in the background, once fewer than J run
bg() {
  while [ "$(jobs -rp | wc -l)" -ge "$J" ]; do wait -n; done
  "$@" &
}
say() { echo "$(printf '%4d' $((SECONDS - T0))) s  $*"; }
# a command's output to its log, and its exit code said
check() { # <name> <command...>
  local n="$1"
  shift
  "$@" > "$L/$n.txt" 2>&1
  say "$n: exit $?"
}
# the runner's scripts (plan 22): each run's output folder is made afresh
run() { # <run> <exe> <secs> <script, under s5/> [ide arguments...]
  local r="$1" x="$2" t="$3" s="$4"
  shift 4
  rm -rf "$E/out/$r" "$E/out/$r-out"
  node experiments/webview-ide/run-tbide.mjs "$r" --secs "$t" --tblaunch "$B/$x.exe" -- --size 1280x880 --script "$E/s5/$s" --out "$E/out/$r-out" "$@" > "$L/$r.txt" 2>&1
  say "$r: $(grep '^exit' "$L/$r.txt"); $(grep -o '[0-9]* of [0-9]* pictures byte-identical to the docs files' "$L/$r.txt")"
}
# a docs project staged afresh for one run (s5/stage-sample.mjs), its path with forward slashes
stage() { # <folder> <setup>
  rm -rf "$E/out/$1"
  node experiments/webview-ide/s5/stage-sample.mjs "$E/out/$1" --setup "$2" | sed 's#\\#/#g'
}
# the oracle: the same pictures from the shipped IDE; tblaunch's must equal them
oracle() { # <name> <script> [node-tb arguments...]
  local n="$1" s="$2"
  shift 2
  rm -rf "$E/out/ck-$n-real"
  check "ck-$n-real" node experiments/webview-ide/s5/node-tb.mjs "experiments/webview-ide/s5/$s" --out "$E/out/ck-$n-real" --read "$DOCS" "$@"
}
# stage 6 (plan 23): several projects in one IDE, switched as a person switches (File > Close Project, File > Open
# Project)
switchRun() { # <exe>
  local x="$1" A
  A="$(stage "ck-sw-$x-A" sample)"
  run "ck-sw-$x" $x 900 ../s6/switch.js --read "$E/s5" --read "$DOCS" --read "$(dirname "$(stage "ck-sw-$x-B" code-chapter)")" --read "$(dirname "$A")" "$A"
}
setupsRun() { # <exe>
  local x="$1"
  run "ck-set-$x" $x 600 ../s6/setups.js --read "$E/s5" --read "$DOCS" --read "$(dirname "$(stage "ck-set-$x-cm" code-chapter)")" --read "$(dirname "$(stage "ck-set-$x-dm" debugging)")" "$(stage "ck-set-$x-gly" sample)"
}
# a project that crashes the compiler (s6/crash-inject.mjs ends its compilers) between two setups: Safe Mode, left
# with Close Project (the old run folder goes first: the injector would read its exit line)
crashRun() { # <exe>
  local x="$1"
  rm -rf "$E/out/ck-crash-$x"
  node experiments/webview-ide/s6/crash-inject.mjs "ck-crash-$x" --secs 900 > "$L/ck-crash-$x-inject.txt" 2>&1 &
  run "ck-crash-$x" $x 400 ../s6/crash.js --read "$E/s5" --read "$DOCS" --read "$(dirname "$(node experiments/webview-ide/s6/make-slow.mjs "$E/out/ck-crash-$x-x" --procs 8000 --tblaunch "$I" | sed 's#\\#/#g')")" --read "$(dirname "$(stage "ck-crash-$x-dm" debugging)")" "$(stage "ck-crash-$x-cm" code-chapter)"
  wait
  say "ck-crash-$x: $(grep -o 'Safe Mode [0-9]* ms after the click' "$L/ck-crash-$x.txt"); injector: $(tail -1 "$L/ck-crash-$x-inject.txt")"
}

# the longest first (s4b-suite waits on the relay's events since plan 24, so it runs in the set; its fixed timers had
# failed under 8 IDEs at once)
bg check s4b-suite bash experiments/webview-ide/s4b-suite.sh "$1" s5 "$L/s4b"
for x in tblaunch tblaunch64; do
  bg switchRun $x
  bg setupsRun $x
  bg run "ck-gly-$x" $x 600 glyphs.js --read "$DOCS" "$(stage "ck-gly-$x-stage" sample)"
done
bg oracle gly glyphs.js --project "$(stage ck-gly-real-stage sample)"
bg check 3-run-check env LR_PREFIX=lr-wv node phase3/3-run-check.mjs --arch win32 --tblaunch "$B/tblaunch.exe"
for x in tblaunch tblaunch64; do
  bg run "ck-np-$x" $x 400 no-project.js --read "$DOCS"
  bg run "ck-sub-$x" $x 300 submenus.js --read "$DOCS"
  bg crashRun $x
  bg run "ck-dm-$x" $x 300 debug-menus.js --read "$DOCS" "$(stage "ck-dm-$x-stage" debugging)"
  bg run "ck-cm-$x" $x 300 code-menus.js --read "$DOCS" "$(stage "ck-cm-$x-stage" code-chapter)"
  bg run "ck-code-$x" $x 300 code.js --read "$DOCS" "$(stage "ck-code-$x-stage" code)"
  bg run "ck-fus-$x" $x 300 settings-fusion.js --read "$DOCS" "$(stage "ck-fus-$x-stage" settings-fusion)"
  bg run "ck-sym-$x" $x 300 settings-symbols.js --read "$DOCS" "$(stage "ck-sym-$x-stage" settings-symbols)"
  bg run "ck-spl-$x" $x 300 splash.js --read "$DOCS" "$(stage "ck-spl-$x-stage" helpdemo)"
  bg run "ck-proj-$x" $x 300 project.js --read "$DOCS" "$(stage "ck-proj-$x-stage" helpdemo)"
  bg run "ck-s9-$x" $x 300 sample9.js --read "$DOCS" "$(stage "ck-s9-$x-stage" sample9)"
  bg run "ck-pst-$x" $x 300 projects-start.js --read "$DOCS"
  bg run "ck-prf-$x" $x 300 projects-refs.js --read "$DOCS" "$(stage "ck-prf-$x-stage" projects-refs)"
  bg run "ck-com-$x" $x 300 community.js --read "$DOCS" "$(stage "ck-com-$x-stage" helpdemo)"
  bg run "ck-cle-$x" $x 300 codelens.js --read "$DOCS" "$(stage "ck-cle-$x-stage" codelens)"
  bg run "ck-links-$x" $x 200 links.js --read "$DOCS"
done
bg oracle np no-project.js
bg oracle pst projects-start.js
bg oracle prf projects-refs.js --project "$(stage ck-prf-real-stage projects-refs)"
bg oracle com community.js --project "$(stage ck-com-real-stage helpdemo)"
bg oracle cle codelens.js --project "$(stage ck-cle-real-stage codelens)"
bg oracle sub submenus.js
bg oracle dm debug-menus.js --project "$(stage ck-dm-real-stage debugging)"
bg oracle cm code-menus.js --project "$(stage ck-cm-real-stage code-chapter)"
bg oracle code code.js --project "$(stage ck-code-real-stage code)"
bg oracle fus settings-fusion.js --project "$(stage ck-fus-real-stage settings-fusion)"
bg oracle sym settings-symbols.js --project "$(stage ck-sym-real-stage settings-symbols)"
bg oracle spl splash.js --project "$(stage ck-spl-real-stage helpdemo)"
bg oracle proj project.js --project "$(stage ck-proj-real-stage helpdemo)"
bg oracle s9 sample9.js --project "$(stage ck-s9-real-stage sample9)"
bg check json-same env LR_PREFIX=lr-wv-js node phase2/json-same.mjs --old "$I" --new "$B/tblaunch.exe"
bg check compile-check env LR_PREFIX=lr-wv-cc node phase2/compile-check.mjs --tblaunch "$B/tblaunch.exe"
bg check harness-defaults env LR_PREFIX=lr-wv-hd node phase2/harness-defaults-check.mjs --tblaunch "$B/tblaunch.exe"
bg run ck-events tblaunch 300 events.js --read "$E" "$E/out/diag/Diag.twinproj"
# the runner's edges (launcher-re 21's review): writeFile's data, waitFor's timeouts, and the IDE page's render process
# crashed at the end: exit 1, naming it
edges() { # <exe>
  rm -rf "$E/out/ck-edges-$1-p" && mkdir -p "$E/out/ck-edges-$1-p" && "$I" pack "$E/diag-proj" "$E/out/ck-edges-$1-p/Diag.twinproj" > /dev/null
  run "ck-edges-$1" $1 120 ../s6/runner-edges.js "$E/out/ck-edges-$1-p/Diag.twinproj"
  local ok
  ok="$(grep -o 'script: ok: .*' "$L/ck-edges-$1.txt" | sort -u | wc -l)"
  if grep -q '^exit 1 after' "$L/ck-edges-$1.txt" && grep -q 'process failed (the render process exited)' "$L/ck-edges-$1.txt" && [ "$ok" -eq 5 ]; then
    say "ck-edges-$1: as it should be (exit 1 on the crashed page, 5 checks ok)"
  else
    say "ck-edges-$1: WRONG ($(grep -m1 '^exit' "$L/ck-edges-$1.txt"); $ok ok line(s))"
  fi
}
for x in tblaunch tblaunch64; do bg edges $x; done
# the console a program run with F5 has (s6/console-probe): the IDE's compilers get a hidden one, as the shipped IDE's
rm -rf "$E/out/ck-cp" && mkdir -p "$E/out/ck-cp" && "$I" pack "$E/s6/console-probe" "$E/out/ck-cp/ConsoleProbe.twinproj" > /dev/null
for x in tblaunch tblaunch64; do bg run "ck-cp-$x" $x 120 ../s6/console-probe.js --read "$E/s5" "$E/out/ck-cp/ConsoleProbe.twinproj"; done
rm -rf "$E/out/ck-cp-real"
bg check ck-cp-real node experiments/webview-ide/s5/node-tb.mjs experiments/webview-ide/s6/console-probe.js --out "$E/out/ck-cp-real" --read "$E/s5" --project "$E/out/ck-cp/ConsoleProbe.twinproj"
for x in tblaunch tblaunch64; do
  bg check "smoke-$x" env LR_PREFIX="lr-wv-sm-$x" LR_TBLAUNCH="$B/$x.exe" node phase2/smoke.mjs
  bg check "self-test-$x" "$B/$x.exe" --self-test
done
# ide-refusals.mjs works in one fixed folder (out/ide-refusals): the two exes one after the other
refusals() { for x in tblaunch tblaunch64; do check "ide-refusals-$x" node experiments/webview-ide/ide-refusals.mjs "$B/$x.exe"; done; }
bg refusals
wait

# the pictures: each run's against the shipped IDE's, and stage 6's phases against the fresh IDEs' too
# (a still page's picture can move by 1 to 3 levels below the DOM, in the shipped IDE too: plan 24's shadow pixel, plan
# 27's dialogs; such a difference is counted, and is no failure of the host)
same() { # <label> <a> <b>
  node experiments/webview-ide/s5/png-diff.mjs "$2" "$3" > "$L/$1.txt" 2>&1
  echo "$1: $(grep -c '^same' "$L/$1.txt") same, $(grep -vc '^same' "$L/$1.txt") not ($(grep -Ec 'by at most [1-3],' "$L/$1.txt") of them by at most 3 levels: the raster wobble, plan 27)"
}
for x in tblaunch tblaunch64; do
  for n in np sub gly cm dm code s9 proj spl sym fus pst prf com cle; do same "ck-$n-$x-vs-real" "$E/out/ck-$n-real" "$E/out/ck-$n-$x-out"; done
  for p in A1:gly B:cm A2:gly; do
    same "ck-sw-$x-${p%%:*}-vs-fresh" "$E/out/ck-${p#*:}-$x-out" "$E/out/ck-sw-$x-out/${p%%:*}"
    same "ck-sw-$x-${p%%:*}-vs-real" "$E/out/ck-${p#*:}-real" "$E/out/ck-sw-$x-out/${p%%:*}"
  done
  for s in gly cm dm; do
    same "ck-set-$x-$s-vs-fresh" "$E/out/ck-$s-$x-out" "$E/out/ck-set-$x-out/$s"
    same "ck-set-$x-$s-vs-real" "$E/out/ck-$s-real" "$E/out/ck-set-$x-out/$s"
  done
  for s in cm dm; do
    same "ck-crash-$x-$s-vs-fresh" "$E/out/ck-$s-$x-out" "$E/out/ck-crash-$x-out/$s"
    same "ck-crash-$x-$s-vs-real" "$E/out/ck-$s-real" "$E/out/ck-crash-$x-out/$s"
  done
done
# the console probe's line, but for stderr (a pipe in the shipped IDE, the NUL device under tblaunch ide)
probe() { sed -E 's/^[0-9:.]*//; s/ std\(in,out,err\)=[0-9,]*//' "$1/probe.txt" 2>/dev/null; }
for x in tblaunch tblaunch64; do
  if [ -n "$(probe "$E/out/ck-cp-real")" ] && [ "$(probe "$E/out/ck-cp-$x-out")" = "$(probe "$E/out/ck-cp-real")" ]; then
    echo "ck-cp-$x: the console as the shipped IDE's: $(probe "$E/out/ck-cp-$x-out")"
  else
    echo "ck-cp-$x: the console DIFFERS: $(probe "$E/out/ck-cp-$x-out") / the shipped IDE: $(probe "$E/out/ck-cp-real")"
  fi
done
wait
say "all done"
