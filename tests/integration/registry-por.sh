#!/usr/bin/env bash
# End-to-end proof that the real POORIA client installs from this hub's registry.
#
# Starts an isolated API instance, seeds the official packages from the language
# repository's registry tree, then runs `por init` + `por install` + `por verify`
# against http://127.0.0.1:$PORT/registry — the exact documents `por` expects.
#
# Skips (exit 0 with a notice) when the toolchain or python3 is unavailable.
set -u
cd "$(dirname "$0")/../.."

POR=${POR_BIN:-./vendor/pooria/por}
[ -x "$POR" ] || { echo "SKIP: POORIA toolchain not built (run: npm run bootstrap:por)"; exit 0; }
command -v node >/dev/null || { echo "SKIP: node missing"; exit 0; }

PORT=${TEST_PORT:-8899}
TMP=$(mktemp -d)
LOG="$TMP/api.log"
export DATA_DIR="$TMP/data"
export PORT PUBLIC_ORIGIN="http://127.0.0.1:$PORT"
export POR_BIN
export PLAYGROUND_ISOLATION=disabled
export NODE_ENV=production
export LOG_LEVEL=warn
PID=""

cleanup() {
  [ -n "$PID" ] && kill "$PID" 2>/dev/null
  rm -rf "$TMP"
}
trap cleanup EXIT

fail() { echo "FAIL: $*"; [ -f "$LOG" ] && tail -20 "$LOG"; exit 1; }

echo "== seeding isolated instance (data: $DATA_DIR)"
node --import tsx apps/api/src/scripts/seed.ts >"$TMP/seed.log" 2>&1 || { cat "$TMP/seed.log"; fail "seed failed"; }
grep -q "mirrored" "$TMP/seed.log" || fail "seed did not mirror official packages"

echo "== starting API on :$PORT"
node --import tsx apps/api/src/server.ts >"$LOG" 2>&1 &
PID=$!
for _ in $(seq 1 60); do
  if curl -fsS "http://127.0.0.1:$PORT/api/v1/health" >/dev/null 2>&1; then break; fi
  sleep 0.5
done
curl -fsS "http://127.0.0.1:$PORT/api/v1/health" >/dev/null || fail "API did not start"
curl -fsS "http://127.0.0.1:$PORT/registry/index.json" | grep -q '"registryVersion":1' || fail "registry index missing"

echo "== por init + install framework from the hub registry"
POR_ABS="$(cd "$(dirname "$POR")" && pwd)/$(basename "$POR")"
cd "$TMP" || exit 1
"$POR_ABS" init app >/dev/null 2>&1 || fail "por init failed"
cd "$TMP/app" || exit 1
"$POR_ABS" install framework --registry "http://127.0.0.1:$PORT/registry" >"$TMP/install.log" 2>&1 \
  || { cat "$TMP/install.log"; fail "por install failed"; }
grep -Eqi "installed|added" "$TMP/install.log" || { cat "$TMP/install.log"; fail "unexpected install output"; }

echo "== por verify (re-hashes the installed tree)"
"$POR_ABS" verify >"$TMP/verify.log" 2>&1 || { cat "$TMP/verify.log"; fail "por verify failed"; }
cat "$TMP/verify.log" | tail -3

echo "== lockfile records the pinned checksum"
grep -q '"framework"' pooria.lock 2>/dev/null || fail "lockfile missing framework entry"
grep -oE '[0-9a-f]{64}' pooria.lock | head -1 | grep -qE '^[0-9a-f]{64}$' || fail "lockfile missing sha256"

echo "== the served archive matches the registry checksum"
EXPECTED=$(curl -fsS "http://127.0.0.1:$PORT/registry/packages/framework/versions.json" | python3 -c 'import json,sys; print(json.load(sys.stdin)["versions"][0]["sha256"])')
ACTUAL=$(curl -fsS "http://127.0.0.1:$PORT/registry/releases/framework/framework-0.1.0.ppkg" | sha256sum | cut -d' ' -f1)
[ "$EXPECTED" = "$ACTUAL" ] || fail "served archive checksum $ACTUAL != advertised $EXPECTED"

echo "PASS: por installed and verified framework@0.1.0 from the hub registry (sha256 ${ACTUAL:0:12}…)"
