# Hạnh Phúc Center — WordPress plugin

Plugin quản lý trung tâm qua shortcode `[hanh_phuc_center]`. Backend dùng WordPress REST API, nonce, tài khoản WordPress và `$wpdb`. Giao diện được biên dịch sẵn thành JS/CSS; hosting không cần Node.js.

## Cài đặt

1. Cài WordPress trên hosting và bật HTTPS.
2. Tải ZIP plugin lên tại **Plugins → Add New Plugin → Upload Plugin**, rồi kích hoạt.
3. Plugin tạo các bảng riêng với tiền tố WordPress `hpc_` (ví dụ `wp_hpc_students`). Bảng cũ không bị xóa hoặc ghi đè.
4. Tạo trang quản lý, thêm shortcode `[hanh_phuc_center]`, rồi xuất bản trang.
5. Dùng tài khoản WordPress Admin để cấp role trung tâm cho nhân sự. Tài khoản được tạo trong màn hình quản lý sẽ nhận email đặt mật khẩu.

## Roles

Plugin tạo role Admin, Quản lý, Thu ngân và Giáo viên. WordPress Administrator có quyền Admin trong ứng dụng. Tài khoản Giáo viên phải liên kết với hồ sơ nhân sự.

## Build lại giao diện

Trong source project, chạy:

```sh
corepack pnpm install
corepack pnpm build
```

Build tạo tài nguyên trong `assets/`. Để phát hành, nén thư mục `wordpress-plugin/`.

## Dữ liệu

Plugin tạo schema mới trong database WordPress và không tự nhập dữ liệu từ database ứng dụng cũ. Hãy sao lưu và lập kế hoạch chuyển dữ liệu trước khi dùng dữ liệu thật.
