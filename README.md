# Hạnh Phúc Center — Node.js

Ứng dụng chạy bằng Next.js trên Node.js, dùng MySQL cho dữ liệu và Google OAuth để đăng nhập. Giao diện và các nghiệp vụ trung tâm có thể chạy bằng `pnpm dev`; WordPress plugin/ZIP ở `wordpress-plugin/` và `hanh-phuc-center-wordpress.zip` là bản trước, không tham gia luồng chạy Node.

## Yêu cầu

- Node.js 22.13 trở lên
- MySQL 8.0+ hoặc MariaDB tương thích
- Google OAuth Web Client có redirect URL `http://localhost:3000/api/auth/google/callback`

## Cấu hình local

Tạo `.env.local` dựa trên `.env.example`, rồi điền thông tin MySQL và Google OAuth. Tài khoản có email trùng `CENTER_ADMIN_EMAIL` sẽ được cấp Admin khi đăng nhập lần đầu.

```sh
corepack pnpm install
corepack pnpm db:init
corepack pnpm dev
```

Mở `http://localhost:3000`. `db:init` tạo các bảng nghiệp vụ nếu chưa có; lệnh không xóa dữ liệu hiện hữu.

## Chức năng

Dashboard, học viên, nhân sự, khóa học, lớp học, tài khoản và vai trò trung tâm, tiếp nhận đầu vào, học phí/giảm giá, phân lớp, chấm công và báo cáo tháng.

## Build và chạy production

```sh
corepack pnpm build
corepack pnpm start
```

Ứng dụng Node và WordPress plugin dùng các database/schema riêng theo cấu hình kết nối. Không trỏ `MYSQL_URL` vào database có dữ liệu thật khi thử local.

## CI/CD (GitHub Actions)

`.github/workflows/deploy.yml`: mỗi lần push lên `main`, GitHub build bản production rồi gửi lên server qua SSH. `scripts/deploy-server.sh` giải nén vào thư mục mới, giữ `.env.local` của server, cài thư viện, đổi thư mục `/opt/hanhphuc` rồi `pm2 restart hanhphuc`. Nếu app không trả HTTP 200, script tự quay lại bản trước (bản trước lưu ở `/opt/hanhphuc-prev`). Push lên `develop` và pull request chỉ build để kiểm tra, không deploy.

Secrets cần có trong repo (Settings → Secrets and variables → Actions): `SSH_HOST`, `SSH_USER`, `SSH_PRIVATE_KEY`, `SSH_KNOWN_HOSTS`, và `SSH_PORT` nếu SSH không chạy ở cổng 22.
