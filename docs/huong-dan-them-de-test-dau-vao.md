# Hướng dẫn thêm đề test đầu vào

Tài liệu này mô tả cách soạn đề, gắn đề vào khóa học và lưu ý khi học viên làm bài trong **Hạnh Phúc Center**.

## Ai làm được việc gì?

| Việc | Quyền trong **Phân quyền** |
|------|----------------------------|
| Mở menu, xem nội dung đề | **Xem đề test đầu vào** (`entrance_exam.view`) |
| Tạo/sửa/xóa đề, thêm phần thi, câu hỏi, tải audio | **Quản lý đề test đầu vào** (`entrance_exam.manage`) — kèm quyền xem khóa học |
| Gắn đề vào khóa | **Quản lý khóa học** (`courses.manage`) |
| Cho học viên làm và chấm test | **Tổ chức và chấm test đầu vào** (`entrance_test.manage`) |

Vai trò **Quản lý** / **Admin** thường có đủ quyền soạn đề. **Giáo viên** thường chỉ xem đề và làm/chấm test, không soạn đề — trừ khi được tick thêm **Quản lý đề test đầu vào**.

---

## Tổng quan luồng

```mermaid
flowchart LR
  A[Soạn đề] --> B[Gắn đề vào khóa học]
  B --> C[Tiếp nhận học viên]
  C --> D[Chờ test / Làm test]
  D --> E[Thu học phí / Xếp lớp]
```

1. Tạo **một đề** (có thể dùng cho nhiều khóa).
2. Ở **Khóa học**, chọn đề trong trường **Đề test đầu vào**.
3. Khi tiếp nhận học viên vào khóa đó, hệ thống gán đề mặc định; giáo viên mở **Học viên → Chờ test** để **Làm test**.

Đề được lưu **độc lập** với khóa. Mã đề (ví dụ `DE-…`) do hệ thống tự sinh khi tạo.

---

## Bước 1 — Tạo đề mới

1. Vào menu **Học viên → Đề test đầu vào**.
2. Bấm **Tạo đề mới**.
3. Nhập:
   - **Tên đề** (bắt buộc), ví dụ: *Starters placement test*.
   - **Nghe / Đọc / Nói (phút)** — thời gian gợi ý hiển thị khi học viên làm bài (mặc định lần lượt 30 / 35 / 2).
   - **Ghi chú** (tuỳ chọn, nội bộ).
4. Bấm **Tạo**. Đề xuất hiện ở danh sách bên trái; chọn đề để soạn nội dung.

### Trạng thái đề

- **Đang dùng** (`active`): đề dùng được khi gắn khóa và khi chọn đề thủ công lúc làm test (nếu khóa chưa gắn đề).
- **Tạm ẩn** (`inactive`): không xuất hiện trong danh sách chọn đề khi làm test; khóa đã gắn vẫn giữ liên kết — nên đổi trạng thái hoặc gắn đề khác trước khi ẩn đề cũ.

Sau khi sửa tên, thời gian, ghi chú hoặc trạng thái, bấm **Lưu thông tin đề**.

---

## Bước 2 — Thêm phần thi (Part)

Mỗi đề gồm một hoặc nhiều **phần**, theo kỹ năng:

| Kỹ năng | Ghi chú |
|---------|---------|
| **Nghe (Listening)** | Bắt buộc **một file audio** cho cả phần; mọi câu trong phần là trắc nghiệm A/B/C. |
| **Đọc (Reading)** | Có thể có đoạn đọc chung (*stimulus*), câu trắc nghiệm, ghép đáp án, điền từ. |
| **Viết (Writing)** | Câu chấm tay; khai báo số từ tối thiểu/tối đa. |
| **Nói (Speaking)** | Học viên ghi âm; khai báo giới hạn thời gian ghi âm (giây). |

Dùng khối **Thêm phần thi — nhiều câu hỏi cùng lúc** (phía trên danh sách part đã tạo):

1. Chọn **Kỹ năng**, **Số part**, **Tiêu đề** (tuỳ chọn).
2. Nhập **Hướng dẫn** (hiện cho học viên, ví dụ: *Questions 1–5. You will hear…*).
3. Với **Đọc / Viết / Nói**: dán **Đoạn đọc / đoạn điền từ** vào ô *stimulus* nếu cần.
4. Với **Nghe**: chọn **file nghe** (MP3, M4A, WAV, WEBM…).
5. Khai báo từng **câu** trong phần (có thể **+ Thêm câu**).
6. Bấm **Lưu phần + N câu**.

### Sửa sau khi đã tạo phần

- **Nghe**: có thể **Lưu hướng dẫn phần nghe**, **Đổi file nghe**, và **Thêm câu** vào cùng file audio.
- Mỗi câu có nút **Sửa** (số câu, điểm, nội dung, lựa chọn, đáp án đúng).

---

## Bước 3 — Loại câu hỏi và cách nhập

### Trắc nghiệm A/B/C (`mcq`)

- **Nội dung câu hỏi**: mô tả hoặc câu hỏi đầy đủ.
- **Lựa chọn**: mỗi dòng một đáp án, định dạng `A. Nội dung` (cũng chấp nhận `A) …` hoặc `A|…`).
- **Đáp án đúng**: một chữ cái, ví dụ `A`.

Phần **Nghe** luôn dùng dạng này (hệ thống không cho đổi loại câu trong phần nghe).

### Ghép đáp án A–G (`matching`)

- Khai báo **Đáp án dùng chung** ở cấp phần (ô *matching* khi tạo phần **Đọc**), mỗi dòng `A. …`, `B. …`.
- Từng câu: **đáp án đúng** là chữ cái khớp với danh sách chung (ví dụ `C`).

### Điền từ (`fill`)

Hai cách dùng:

1. **Chọn A/B/C** (đề giấy cloze):  
   - Gõ **cả đoạn** có chỗ trống `(16)`, `(17)…` vào **stimulus** của phần.  
   - Với mỗi chỗ trống, tạo một câu loại **Điền từ**: **không bắt buộc** ô “câu hỏi”; chỉ cần **số câu** (= số trong ngoặc), **lựa chọn** `A. in`, `B. on`, `C. at`, **đáp án đúng** `B`.

2. **Gõ chữ**: để **lựa chọn A/B/C trống** hoặc không khai báo; **đáp án đúng** là từ hoặc cụm từ. Có thể ghi nhiều đáp án chấp nhận, cách nhau bằng `|` (ví dụ `colour|color`).

Hệ thống chấm không phân biệt hoa thường và gộp khoảng trắng thừa khi so khớp chữ.

### Viết (`writing`) và Nói (`speaking`)

- Không chấm tự động; giáo viên chấm trong màn làm test.
- **Viết**: đặt **Từ tối thiểu / tối đa** (gợi ý cho học viên).
- **Nói**: đặt **Giới hạn ghi âm (giây)**.

Điểm tối đa tự động = tổng điểm các câu **không** phải viết/nói; phần viết/nói cộng vào **điểm chấm tay**.

---

## Bước 4 — Gắn đề vào khóa học

1. Vào **Khóa học**.
2. **Thêm khóa học** hoặc sửa khóa có sẵn.
3. Ở **Đề test đầu vào**, chọn đề trong danh sách (hiển thị tên + mã đề).
4. **Lưu khóa học**.

Học viên tiếp nhận vào khóa này sẽ được hệ thống gán đề đã chọn. Nếu để **— Chưa gắn đề —**, lúc **Làm test** người tổ chức phải chọn một đề **đang dùng** thủ công.

Một đề có thể gắn cho **nhiều khóa**. Trong danh sách đề, dòng phụ hiển thị *N khóa đang dùng*.

---

## File nghe — lưu ý quan trọng

- Mỗi **phần nghe** = **một file** phát cho mọi câu trong phần đó.
- Nên dùng **MP3** hoặc định dạng trình duyệt đọc đúng; tránh đổi tên file sai đuôi (ví dụ file MP3 nhưng lưu `.webm`) vì có thể không phát được.
- Có thể tải lại file sau khi tạo phần qua vùng **Đổi file nghe**.

---

## Xóa đề

Ở màn chi tiết đề, **Xóa đề** sẽ xóa toàn bộ phần và câu hỏi, đồng thời **gỡ liên kết** trên các khóa đang dùng đề đó. Thao tác không hoàn tác — chỉ xóa khi chắc chắn.

---

## Kiểm tra nhanh sau khi soạn xong

1. Đề **Đang dùng**, đủ part theo ma trận mong muốn (nghe/đọc/viết/nói).
2. Mỗi câu trắc nghiệm/điền có **đáp án đúng**; phần nghe đã có **file** và nghe thử trên giao diện soạn đề.
3. Khóa học thử đã **gắn đề**.
4. Tạo hồ sơ tiếp nhận thử → **Chờ test** → **Làm test** để xem giao diện học viên và thử nộp bài.

---

## Gặp lỗi thường gặp

| Hiện tượng | Hướng xử lý |
|------------|-------------|
| Không thấy menu **Đề test đầu vào** | Cấp **Xem đề test đầu vào** cho vai trò của bạn. |
| Không có nút **Tạo đề mới** | Cần **Quản lý đề test đầu vào**. |
| *Máy chủ chưa cập nhật API đề test* | Deploy lại bản Node mới hoặc cập nhật plugin WordPress (nếu chạy trên WP). |
| *Phần nghe cần một file audio* | Chọn file trước khi lưu phần nghe. |
| Học viên không nghe được | Kiểm tra định dạng file; tải lại bằng file MP3 đúng đuôi. |

---

*Tài liệu bám theo giao diện **Đề test đầu vào** và màn **Khóa học** trong mã nguồn Hạnh Phúc Center.*