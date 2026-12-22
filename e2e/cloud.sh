#!/usr/bin/env bash
# Chơi thử trên máy chủ Cloudflare chạy tại máy (wrangler dev), không cần Firebase emulator (trừ ONLY=admin).
# Chạy: npm run cloud                 (mọi game, bằng e2e/hub.mjs)
#       ONLY=keoco npm run cloud      E2E_SCRIPT=e2e/rooms.mjs npm run cloud
# gọi thẳng wrangler (không qua npx) để $W là đúng tiến trình cần tắt; còn sót thì lượt sau gặp dữ liệu cũ
WRANGLER_SEND_METRICS=false node node_modules/wrangler/wrangler-dist/cli.js dev worker/dev.ts -c worker/wrangler.jsonc --ip 127.0.0.1 --port 8787 --var ADMIN_KEY:mat-khau-thu-nghiem --persist-to "$(mktemp -d)" >/tmp/ccn-worker.log 2>&1 &
W=$!
for _ in $(seq 60); do curl -s -o /dev/null --noproxy '*' http://127.0.0.1:8787/ && break; sleep 0.5; done
CLOUD=http://127.0.0.1:8787 ./e2e/start.sh
STATUS=$?
kill $W 2>/dev/null || true
exit $STATUS
