#!/usr/bin/env bash
# Chạy trên server (GitHub Actions gọi qua SSH). Tham số 1: đường dẫn file app.tgz đã build sẵn.
# Giải nén ra thư mục mới, cài thư viện, rồi đổi thư mục và restart PM2. Lỗi thì quay lại bản cũ.
set -euo pipefail

TARBALL="${1:?Thiếu đường dẫn app.tgz}"
APP_DIR=/opt/hanhphuc
NEW_DIR=/opt/hanhphuc-new
PREV_DIR=/opt/hanhphuc-prev
PM2_APP=hanhphuc
HEALTH_URL=http://127.0.0.1:3000/

export PM2_HOME=/root/.pm2
export NEXT_TELEMETRY_DISABLED=1
# Dùng chung kho thư viện giữa các lần deploy để cài nhanh hơn.
export SITES_PNPM_SHARED_STORE=/root/.cache/hanhphuc-pnpm-store

echo "==> Giải nén bản build vào $NEW_DIR"
rm -rf "$NEW_DIR"
mkdir -p "$NEW_DIR"
tar -xzf "$TARBALL" -C "$NEW_DIR"

echo "==> Giữ nguyên cấu hình .env.local của server"
cp "$APP_DIR/.env.local" "$NEW_DIR/.env.local"

echo "==> Cài thư viện"
cd "$NEW_DIR"
pnpm install --frozen-lockfile

echo "==> Chuyển sang bản mới"
cd /
rm -rf "$PREV_DIR"
mv "$APP_DIR" "$PREV_DIR"
mv "$NEW_DIR" "$APP_DIR"
pm2 restart "$PM2_APP"

echo "==> Kiểm tra app"
for i in $(seq 1 30); do
  code=$(curl -s -o /dev/null -w '%{http_code}' "$HEALTH_URL" || true)
  if [ "$code" = "200" ]; then
    echo "App trả về HTTP 200 sau ${i} lần thử"
    pm2 save
    rm -f "$TARBALL"
    exit 0
  fi
  sleep 2
done

echo "!! App không lên (HTTP $code). Quay lại bản trước." >&2
rm -rf "$NEW_DIR"
mv "$APP_DIR" "$NEW_DIR"
mv "$PREV_DIR" "$APP_DIR"
pm2 restart "$PM2_APP"
exit 1
