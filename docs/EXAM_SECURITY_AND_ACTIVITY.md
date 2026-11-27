# Mật khẩu, lịch mở đề và nhật ký thời gian

Cập nhật ngày 25/09/2026.

## Cấu hình đề thi

- `duration`: số phút làm bài tính từ lúc học sinh bắt đầu.
- `startTime`: thời điểm server cho phép mở đề; `null` nghĩa là mở ngay.
- `endTime`: thời điểm server đóng đề; `null` nghĩa là không giới hạn.
- Thời gian thực tế của một phiên là mốc sớm hơn giữa `duration` và `endTime`.
- Giáo viên có thể đổi giờ mở/đóng trong trang sửa đề hoặc gia hạn nhanh tại trang kết quả đề.

Mật khẩu không được lưu trong tài liệu `exams`. `exams.requiresPassword` chỉ là cờ hiển thị; salt và hash scrypt nằm trong `exam_secrets/{examId}`. Firestore Rules chặn toàn bộ client đọc/ghi collection này. API `/api/exams/[examId]/access` xác minh ID token, thời gian server và mật khẩu trước khi trả nội dung đề.

## Nhật ký bài làm

Bài nộp mới có thêm các trường:

- `activityLog`: tối đa 500 sự kiện vào câu, chọn/nhập đáp án, rời câu và nộp bài.
- `questionTimings`: tổng số giây, số lượt vào và thời điểm trả lời cuối theo từng câu.
- `totalElapsedSeconds`: tổng thời gian từ lúc bắt đầu tới lúc nộp.
- `lastInteractionAtSeconds`: thời điểm tương tác cuối tính từ lúc bắt đầu.
- `idleBeforeSubmitSeconds`: khoảng thời gian từ tương tác cuối tới lúc nộp.

Khi học sinh chuyển câu, snapshot nhật ký và đáp án được cập nhật vào bản ghi `IN_PROGRESS`. Khi nộp, thoát có lưu hoặc hết giờ, hệ thống ghi snapshot cuối cùng. Giáo viên xem bảng tổng hợp và timeline ở trang chi tiết bài làm.

Khoảng không tương tác từ 5 phút được đánh dấu để giáo viên xem xét. Đây là tín hiệu hỗ trợ, không phải kết luận gian lận: học sinh có thể đọc, tính nháp hoặc gặp vấn đề thiết bị mà không tạo sự kiện bàn phím/chuột.

## Tương thích

- Đề cũ không có `requiresPassword` được xem là không có mật khẩu.
- Chuỗi `datetime-local` cũ được API hiểu theo múi giờ UTC+7; dữ liệu mới lưu ISO có timezone.
- Bài nộp cũ vẫn xem được đáp án và điểm, nhưng hiển thị “Bài cũ chưa có nhật ký”.


## Công bố đáp án và lời giải

Khi tạo hoặc sửa đề, giáo viên chọn cách công bố trong **Thiết lập làm bài**:

- **Ngay sau khi học sinh nộp bài:** học sinh xem đúng/sai, đáp án và lời giải sau khi nộp.
- **Khi tất cả học sinh được giao đã nộp:** dùng với đề chỉ giao cho lớp. Máy chủ lưu danh sách học sinh lúc cấu hình chế độ và lớp nhận, tính một lần nộp hoàn tất cho mỗi học sinh, bỏ qua bài giáo viên xem thử. Giáo viên có thể công bố thủ công nếu có em vắng.
- **Khi giáo viên bấm công bố:** sau khi lưu thiết lập, mở trang sửa đề và bấm **Công bố đáp án**. Hết giờ làm bài không tự mở đáp án trong chế độ này.

Trong thời gian giữ đáp án, bài tự động chấm vẫn có tổng điểm. Điểm từng phần, kết quả từng câu, lời giải và email chi tiết được giữ theo cấu hình; đề có tự luận vẫn cần giáo viên chấm trước khi hiện kết quả đầy đủ. Đề cũ có giờ đóng giữ cách công bố theo giờ đóng, đề cũ không có giờ đóng vẫn xem được sau khi nộp.

Lịch sử và trang xem lại đọc qua API. Khi triển khai, đưa mã mới lên trước rồi áp dụng `firestore.rules` để chặn đọc trực tiếp dữ liệu chi tiết của bài nộp.
