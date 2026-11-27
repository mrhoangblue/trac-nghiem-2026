# Lộ trình hoàn thiện LMS (bắt đầu 2026-11-14)

Người dùng yêu cầu làm toàn bộ các mục dưới đây; ngân hàng câu hỏi để sau. Commit chỉ khi được bảo; trước mỗi commit chạy security-review, tsc, build và ghi Nhật ký ở `SECURITY_AUDIT_PLAN.md`.

Quyết định đã chốt:
- Nút gạt "AI tự chấm" ở Bài tập lớp: bật thì AI chấm nháp ngay khi học sinh nộp; giáo viên duyệt rồi mới công bố điểm.
- Thông báo ngoài web: Web Push + chuông thông báo trong trang (Zalo/Telegram chưa làm vì cần tài khoản OA/bot).

## A. Bài tập lớp có chấm điểm
- [x] A1. Chấm tay trên ảnh/PDF bài nộp (dùng lại `EssayAnnotator`), điểm + nhận xét, công bố cho học sinh
- [x] A2. Chấm nháp bằng AI cho bài tập (dùng lại `src/lib/aiGrading.ts`)
- [x] A3. Nút gạt bật/tắt AI tự chấm trong giao diện lớp của giáo viên

## B. Sửa cái đang có
- [x] B1. "Hoàn thành" tài liệu theo thời gian xem thật
- [x] B2. Bài kiểm tra là một bước trong khoá học, đạt điểm sàn mới mở bài sau
- [x] B3. (= A) Bài tập lớp có điểm
- [~] B4. Thông tin lớp chỉ thành viên/giáo viên đọc được: code + API `/api/classes/public` xong, `firestore.rules` đã sửa và biên dịch được NHƯNG CHƯA DEPLOY (phải deploy code trước, rồi mới deploy rules, rồi thử bằng tài khoản thật)
- [x] B5. Bảng tóm tắt kết quả theo học sinh–đề để mở lớp không đọc toàn bộ bài nộp
- [x] B6. Thử luật Firestore: test rules bằng emulator (đã chạy qua); thử tài khoản thật do người dùng làm sau khi deploy

## C. Bổ sung
- [x] C7. Sổ điểm theo lớp (học sinh × bài), xuất Excel
- [x] C8. Thông báo: chuông trong trang, Web Push, email (bài mới, bài đã chấm, sắp hết hạn)
- [x] C9. Báo cáo cho phụ huynh qua link riêng (không cần tài khoản)
- [x] C10. Kiểm thử tự động: vitest (19 test: thang chấm, cấu trúc đề, gỡ đáp án, parser) + CI GitHub đã xong; test rules bằng emulator (`npm run test:rules`, 9 test) chạy cả trên CI

## Nhật ký
