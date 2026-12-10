# Cảnh báo nộp bài sớm (đã duyệt 10/12/2026)

**Mục đích:** nhắc học sinh không nộp bài sớm; đề 90 phút thì cảnh báo trước phút 80. Chỉ nhắc, không khóa nút nộp.

## Thiết kế
- Trường `exams/{id}.warnEarlySubmit: boolean`. Đề không có trường này = tắt. Nút gạt ở trang tạo đề (bật sẵn) và sửa đề.
- Cảnh báo khi thời gian còn lại lớn hơn khoảng cuối giờ: 10 phút; đề dưới 50 phút thì 20% thời lượng.
- Thời gian còn lại tính như đồng hồ làm bài, gồm cả giờ đóng đề (vào trễ thì không bị nhắc oan).
- Bảng: "{Thầy|Cô} {họ tên tác giả} cảnh báo: em không nên nộp bài sớm!", số phút còn, số câu chưa làm, [Làm tiếp] / [Vẫn nộp bài].
- Danh xưng lấy từ `users/{uid}.honorific` do giáo viên tự chọn ở Tài khoản hoặc khi đăng ký; chưa chọn thì ghi "Thầy/Cô". Không đoán theo tên.
- Hết giờ vẫn tự nộp, không hỏi. Bảng thoát giữa chừng có cùng lời nhắc vì thoát cũng là nộp.
- Tên tác giả do `/api/exams/[examId]/access` tra từ `users`; không gửi email tác giả cho học sinh. Tra lỗi thì vẫn mở đề, cảnh báo không kèm tên.

## Cách đã cân nhắc
- Công tắc theo từng đề (chọn).
- Khóa nút nộp: quá mức yêu cầu. Cài theo tài khoản: không bật/tắt được từng đề.

## Các bước
- [x] `src/utils/earlySubmitWarning.ts` + `tests/earlySubmitWarning.test.ts`
- [x] API: `upload-quiz` (tạo), `exams/[examId]` PATCH settings (thiếu trường thì giữ giá trị cũ), `access` (tên tác giả)
- [x] `ExamRulesFields`, trang tạo đề, trang sửa đề
- [x] `QuizPageClient`, `QuizClient`: bảng cảnh báo và bảng thoát
- [x] test, lint, tsc, build, thử trên trình duyệt; đưa lên web; bật cho 6 đề K11/K12 đang mở
