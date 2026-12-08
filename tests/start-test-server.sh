#!/bin/sh
# Starts the app against the TEST-ONLY shims (offline sandbox). With real deps installed just run: npm start
cd "$(dirname "$0")/.."
export NODE_PATH="$PWD/tests/shims/node_modules" WS_PATH="${WS_PATH:-/opt/npm-tools/node_modules/ws}" ALLOW_TEST_HOOKS=1 PORT="${PORT:-3111}" DATA_DIR="${DATA_DIR:-/tmp/ncdata}"
export TIME_SCALE="${TIME_SCALE:-0.12}" TIMING_JSON='{"autoReset":3000,"resultFallback":9000}'
exec node server/index.js
