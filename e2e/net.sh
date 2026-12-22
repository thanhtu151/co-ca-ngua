#!/usr/bin/env bash
# Ba bản build (cf, fb, theo danh sách) + wrangler dev; chạy trong Firebase emulator: npm run net
# --bypass-lock: ba bản xem thử chạy cùng lúc, mỗi bản một thư mục build riêng nên không giẫm lên nhau.
PIDS=()
trap 'kill "${PIDS[@]}" 2>/dev/null' EXIT
WRANGLER_SEND_METRICS=false node node_modules/wrangler/wrangler-dist/cli.js dev worker/dev.ts -c worker/wrangler.jsonc --ip 127.0.0.1 --port 8787 --var ADMIN_KEY:mat-khau-thu-nghiem --persist-to "$(mktemp -d)" >/tmp/ccn-worker.log 2>&1 &
PIDS+=($!)
export VITE_FIREBASE_EMULATOR=127.0.0.1:9000 VITE_CF_URL=http://127.0.0.1:8787
port=4181
for net in cf fb ""; do
  out=$(mktemp -d)
  VITE_NET=$net VITE_CF_GAMES=cangua,baucua node node_modules/vite/bin/vite.js build --outDir "$out" --emptyOutDir >/dev/null 2>&1 || exit 1
  node node_modules/vite/bin/vite.js preview --outDir "$out" --host 127.0.0.1 --port $port --strictPort --bypass-lock >/dev/null 2>&1 &
  PIDS+=($!)
  port=$((port + 1))
done
for _ in $(seq 60); do curl -s -o /dev/null --noproxy '*' http://127.0.0.1:8787/ && break; sleep 0.5; done
node e2e/net.mjs
