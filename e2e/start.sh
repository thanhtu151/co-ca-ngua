#!/usr/bin/env bash
# Chạy qua: npm run e2e  (build với emulator, bật Firebase emulator + vite preview, chạy run.mjs)
npx vite preview --host 127.0.0.1 --port 4173 --strictPort >/tmp/ccn-preview.log 2>&1 &
PREV=$!
sleep 2
node ${E2E_SCRIPT:-e2e/run.mjs}
STATUS=$?
kill $PREV 2>/dev/null || true
pkill -f "vite preview --host 127.0.0.1 --port 4173" 2>/dev/null || true
exit $STATUS
