#!/bin/sh
# Every check before a build: node tools/test.mjs --all (syntax, swallowed code, lists, all Node tests) and the Android LAN layer.
# While working, `node tools/test.mjs` runs only what a change can concern.
cd "$(dirname "$0")/.." || exit 1
node tools/test.mjs --all "$@"; R=$?
# is the WebAssembly that is committed made from the Rust that is here?
node tools/rust.mjs --check || R=1
# the Android LAN layer on a desktop JVM (discovery, join, messages, disconnect); needs a JDK
if command -v javac >/dev/null; then
  rm -rf build/lantest && mkdir -p build/lantest && javac -nowarn -d build/lantest platform/android/java/app/vibecraft/Lan.java tools/tests/java/LanTest.java && java -cp build/lantest LanTest || R=1
fi
# two pages through a fake LAN layer (needs Chrome + Playwright and the game served on :8123): node tools/tests/browser/lan.mjs
exit $R
