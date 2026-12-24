#!/bin/sh
# Checks before every build: syntax of every module, swallowed-code comments, Node tests (codec, server, multiplayer,
# structure, mesher, light, shadows, stress).
# Browser test: python3 -m http.server 8123 in the repo root, open http://127.0.0.1:8123/client/index.html
set -e
cd "$(dirname "$0")/.."
node --check tools/dev/vc.mjs
for f in $(find client server shared game tools -name '*.js' -o -name '*.mjs' | grep -v three.min.js | grep -v lib/rapier); do node --check "$f"; done
echo "syntax ok"
for d in client server shared game; do python3 tools/find_swallowed.py $d --baseline tools/swallowed_baseline.txt; done   # a // comment that swallowed code fails here
node tools/tests/codec.test.mjs
node tools/tests/server.test.mjs
node tools/tests/multiplayer.test.mjs
node tools/tests/structure.test.mjs
node tools/tests/physics.test.mjs
node tools/tests/movement.test.mjs
node tools/tests/mesher.test.mjs
node tools/tests/light.test.mjs
node tools/tests/shadow.test.mjs
node tools/tests/atmosphere.test.mjs
node tools/tests/ambience.test.mjs
node tools/tests/caves.test.mjs
node tools/tests/worldgen.test.mjs
node tools/tests/hazards.test.mjs
node tools/tests/combat.test.mjs
node tools/tests/goblins.test.mjs
node tools/tests/bonds.test.mjs
node tools/tests/walk.test.mjs
node tools/tests/trolls.test.mjs
node tools/tests/mimes.test.mjs
node tools/tests/clips.test.mjs
node tools/tests/fp.test.mjs
node tools/tests/zoo.test.mjs
node tools/tests/chemistry.test.mjs
node tools/tests/chunks.test.mjs
node tools/tests/machinelight.test.mjs
node tools/tests/piston.test.mjs
node tools/tests/switches.test.mjs
node tools/tests/commands.test.mjs
node tools/tests/water.test.mjs
node tools/tests/river.test.mjs
node tools/tests/windmill.test.mjs
node tools/tests/rotation.test.mjs
node tools/tests/cogs.test.mjs
node tools/tests/gearbox.test.mjs
node tools/tests/belts.test.mjs
node tools/tests/glue.test.mjs
node tools/tests/hanging.test.mjs
node tools/tests/contacts.test.mjs
node tools/tests/stress.test.mjs
# the Android LAN layer on a desktop JVM (discovery, join, messages, disconnect); needs a JDK
if command -v javac >/dev/null; then
  rm -rf build/lantest && javac -nowarn -d build/lantest platform/android/java/app/vibecraft/Lan.java tools/tests/java/LanTest.java && java -cp build/lantest LanTest
fi
# two pages through a fake LAN layer (needs Chrome + Playwright and the game served on :8123): node tools/tests/browser/lan.mjs
