# Kế hoạch sửa bảo mật (audit 2026-11-04)

Quy tắc áp dụng: coi mọi endpoint/Server Action là cổng công khai; thứ tự Auth → Zod → Ownership/IDOR → Execute → Sanitized output; `import 'server-only'` cho tầng DB/secret/service; không để `'use server'` chung file `'use client'`; kết quả `{success:true,data}|{success:false,error,code?}`.
Dự án: Trắc nghiệm = `~/Documents/WORKSPACE/1_Projects/website trac nghiem`; Gia Sư = `~/Documents/WORKSPACE/1_Projects/Website Gia Su/web`.

## Bước 1 — Trắc nghiệm: firestore.rules + /api/submissions (làm trước)
- [x] `users`: bỏ `allow create, update, delete: if isAdminOrMod()`; mod không được đổi `role`/xóa admin. Chỉ admin đổi role (tốt nhất qua API Admin SDK).
- [x] `submissions`: client không tạo/sửa `status`, `scores`, `part*Results`; chỉ cho ghi tiến độ (answersJson, activityLog…) khi IN_PROGRESS. Việc chấm điểm chỉ ở `/api/submissions`.
- [x] `exams`, `classes`, `class_members`: giáo viên chỉ sửa/xóa của chính mình (authorEmail/teacherId), admin mới sửa mọi thứ; staff không đọc bài nộp của GV khác (rules chỉ cho chính chủ đọc `submissions`; staff qua API).
- [x] `/api/submissions` (start + submit): kiểm tra lại giờ mở/đóng, lớp đích (`isClassOnly`), mật khẩu/đã qua access, và `maxRetries` ở máy chủ.
- [x] Triển khai rules bằng `firebase deploy --only firestore:rules` (đã deploy 2026-11-14, xem Nhật ký).

## Bước 2 — Trắc nghiệm: không gửi đáp án cho học sinh
- [x] `/api/exams/[id]/access`: bỏ `correctAnswer`, lời giải, `rawLatex` khỏi payload học sinh (giáo viên/admin giữ nguyên).
- [x] `QuizClient.tsx`: bỏ tính điểm ở client (dòng ~705–770, 860–935), dùng điểm/chi tiết do `/api/submissions` trả về; đổi nguồn gửi email kết quả (`send-result`) sang dữ liệu máy chủ.
- [x] Chế độ xem lại (review) chỉ lấy đáp án sau khi nộp (hoặc sau khi GV công bố).
- [x] Đóng đường đọc trực tiếp `exams` cho học sinh trong rules (trong file, CHƯA deploy) (chỉ staff đọc client; học sinh qua API).
- [ ] Thử bằng trang preview dữ liệu giả hoặc Playwright mock; không start/submit đề thật.

## Bước 3 — Thư viện + vệ sinh
- [x] Trắc nghiệm: `npm audit fix` (next, sharp, busboy, nodemailer), xem `--force` cho `@grpc/grpc-js`; thay/loại `xlsx` (không có bản vá npm) hoặc cô lập chỉ chạy trên file GV tin cậy.
- [x] Gia Sư: nâng `zod` 3 → 4 (breaking), chạy lại test/tsc.
- [x] Trắc nghiệm: thêm header bảo mật (CSP tối thiểu, X-Frame-Options, nosniff, Referrer-Policy) trong `next.config.ts`; cân nhắc bỏ SVG khỏi upload công khai.
- [x] Trắc nghiệm: `/api/system/firebase-health` chỉ admin; thêm `import 'server-only'` cho `firebaseAdmin.ts`, `r2Storage.ts`, `verifyAuth.ts`, `examAccess.ts`, `examSourceStorage.ts`; thêm Zod cho các route nhận body; rate limit `send-result`.
- [x] Chuyển file `*-firebase-adminsdk-*.json` ra ngoài thư mục dự án (git đã ignore, chưa bị lộ); cân nhắc xoay khóa nếu từng chia sẻ.
- [~] Gia Sư: `sessionVersion` để thu hồi phiên CHƯA làm (cần cột mới + migration DB thật, chờ người dùng đồng ý). MOD được `createTutorManually`: đúng chủ ý (`requireStaff` = ADMIN hoặc MOD). Vai/trạng thái tài khoản vốn đã đọc lại từ DB mỗi request nên thu hồi quyền/khoá tài khoản có hiệu lực ngay.

## Quy trình bắt buộc cho mỗi lần build lớn và mỗi lần commit (người dùng yêu cầu 2026-11-04)
- Trước mỗi build lớn (xong một Bước, hoặc thay đổi nhiều file/route/rules) và trước mỗi commit: chạy skill `security-review` trên các thay đổi chưa commit. Đối chiếu thêm bộ quy tắc ở đầu file này (Auth → Zod → IDOR → Execute → Sanitized output, `server-only`, không lộ secret ra client).
- Sau đó chạy `npx tsc --noEmit` và `npm run build`. Chỉ báo "xong" khi có kết quả thật (dùng skill `superpowers:verification-before-completion`).
- Ghi kết quả security-review (phát hiện + cách xử lý) vào mục "Nhật ký" bên dưới, rồi mới commit.
- Áp dụng cho cả hai dự án (Trắc nghiệm và Gia Sư).

## Nhật ký thực hiện
- 2026-11-04 Bước 1 (code xong, CHƯA commit, CHƯA deploy rules):
  - Sửa `firestore.rules`, `src/app/api/submissions/route.ts`, `QuizClient.tsx`, `QuizPageClient.tsx`.
  - Kiểm tra: `npx tsc --noEmit` sạch; `npm run build` thành công; `firebase deploy --only firestore:rules --dry-run --project test-website-5779f` biên dịch rules thành công. Chưa thử hành vi rules bằng emulator (máy không có Java).
  - security-review: không có lỗ hổng độ tin cậy ≥8. Ghi nhận mức thấp: (1) trả `scores` khi gửi lại bài tự luận đã nộp (nên ẩn khi có `gradingStatus`, làm ở Bước 2); (2) hai lượt `start` song song có thể tạo 2 phiên IN_PROGRESS (cân nhắc transaction).
  - Còn dở: staff vẫn đọc được mọi `submissions` (mục "staff không đọc bài nộp của GV khác" chuyển sang Bước 2, vì cần chuyển các trang admin sang API). Cần thử rules bằng tài khoản thật (HS làm bài, admin duyệt GV) ngoài giờ thi rồi mới deploy; thứ tự: đưa code lên Vercel trước, deploy rules sau.

- 2026-11-04 Đợt sửa tự luận + bộ chuyển LaTeX (chưa commit): thêm `src/utils/latexNormalize.ts`; sửa `latexParser`, `textProcessor`, `tikzToImage`, `ReviewMode`, trang xem lại của giáo viên, trang kết quả, create/edit-exam. `tsc` sạch, `npm run build` thành công. Rà soát bảo mật thủ công: ảnh TikZ chỉ nhận `https://`, `/local-imports/` hoặc `data:image/(svg+xml|png);base64`; không dùng `dangerouslySetInnerHTML`; API essay vẫn do máy chủ kiểm quyền.

- 2026-11-04 Nhận dạng tự luận bằng `\dapso{}` + giáo viên đặt điểm từng câu (chưa commit): `smartParseLatex`/`parseLatexExam` coi khối có `\dapso` là tự luận khi bật Phần IV (đề 3 phần vẫn coi như `\shortans`); đáp số tự luận bị bỏ khỏi dữ liệu gửi học sinh ở `/api/exams/[id]/access` (còn đọc được qua Firestore trực tiếp cho tới Bước 2). `tsc`, eslint, `npm run build` đều sạch.

- 2026-11-04 Bước 2 (code xong, CHƯA commit, CHƯA deploy rules):
  - Mới: `src/lib/examAnswerKey.ts` (dựng câu hỏi, gỡ đáp án, bảng chi tiết email), `src/app/api/submissions/review/route.ts` (đáp án sau khi nộp). Sửa: `/access`, `/api/submissions`, `/api/send-result`, `QuizClient`, trang xem lại của học sinh, `examVersions`, `firestore.rules` (`exams` chỉ staff đọc).
  - `/access` cho học sinh: không còn đáp án, lời giải, `rawLatex`, `rawLatexSource`, `authorEmail`. `/api/submissions` chấm trên đúng bộ câu hỏi học sinh nhận. Client không chấm nữa, dùng `scores` của máy chủ. `send-result` chỉ nhận `submissionId`, tự dựng nội dung, mỗi bài gửi một lần (`resultEmailSentAt`).
  - security-review: 1 phát hiện mức vừa (nộp trắng rồi lấy đáp án khi đề còn mở). Đã xử lý: đề có `endTime` thì giữ đáp án đến khi đề đóng (423 `ANSWERS_NOT_RELEASED`); đề không có giờ đóng vẫn hiện sau khi nộp. Còn lại, đề không giờ đóng + nhiều lượt vẫn lộ đáp án cho lượt sau (chấp nhận, cần cờ "công bố đáp án" nếu muốn chặt hơn).
  - Kiểm tra: `tsc` sạch, eslint sạch trên file đã sửa, `npm run build` thành công (trước bản vá giữ đáp án). Chưa thử bằng tài khoản thật.
  - Chưa làm trong Bước 2: các trang admin/giáo viên vẫn đọc `submissions` trực tiếp qua Firestore nên staff vẫn đọc được bài nộp của giáo viên khác.

- 2026-11-04 Chuyển trang admin sang API + Bước 3 (chưa deploy rules):
  - API mới: `/api/staff/submissions/[id]`, `/api/staff/students/[id]/submissions`, `/api/staff/exam-submission-counts`, `/api/admin/user-submission-counts`; client dùng `src/lib/staffApi.ts`. Các trang users, dashboard, exam-list, teacher/students, teacher/review không còn đọc `submissions` qua Firestore. Rules: `submissions` chỉ chính chủ đọc.
  - Bước 3 Trắc nghiệm: `npm audit fix` + override `@grpc/grpc-js`, thay `xlsx` bằng `write-excel-file` (chỉ ghi); header bảo mật + CSP tối thiểu (frame-ancestors, base-uri, object-src, form-action; chưa siết script-src); `firebase-health` chỉ admin; `server-only` cho các module máy chủ; Zod cho body `/api/submissions`; escape HTML khi in bảng điểm (XSS lưu qua tên học sinh); file adminsdk chuyển sang `~/.config/trac-nghiem/`. Còn lại: Zod cho các route khác (đã kiểm tay bằng typeof), siết `script-src`, bỏ SVG khỏi upload (chỉ staff upload, phục vụ từ domain R2).
  - Gia Sư: zod 3.24.1 → 4.6.7 (sửa `errorMap` ở 5 chỗ), `npm audit fix` (vite/vitest) → 0 lỗ hổng; test 234/234, tsc, build sạch.
  - security-review: không có phát hiện ≥8. Ghi nhận mức thấp: giáo viên bất kỳ gọi API học sinh theo id sẽ thấy tên/email (đã đọc được qua rules `users` từ trước).
  - Kiểm tra: tsc, eslint (0 lỗi), `npm run build`, `firebase deploy --dry-run` biên dịch rules đều thành công.

- 2026-11-14 Deploy `firestore.rules` lên production (`test-website-5779f`):
  - Phát hiện: luật đang chạy vẫn là bản 05/06/2026 (`allow read: if true` cho mọi collection, kể cả không đăng nhập; ghi đã hết hạn từ 08/06). Toàn bộ `exams` (đáp án, hướng dẫn chấm), `users`, `submissions` đọc được công khai.
  - Trước khi deploy đã rà mọi chỗ client đọc Firestore trực tiếp (`submissions` của chính chủ, `users` role mod/admin, `classes`, `exams` ở trang staff): đều khớp luật mới.
  - Sau deploy: đọc ẩn danh `exams`/`users`/`submissions`/`classes` qua REST đều trả 403. Chưa thử bằng tài khoản học sinh và giáo viên thật trên trình duyệt; nếu có trang báo thiếu quyền thì bản luật cũ còn trong lịch sử Firebase Console (ruleset `0d076d8a`).

- 2026-11-14 Đề chỉ tự luận, thang chấm `\buoc`, chấm nháp bằng AI:
  - Mới: `src/utils/essayRubric.ts`, `src/lib/aiGrading.ts` (`server-only`), `POST/GET /api/submissions/[id]/ai-grade`, `AiGradeDetail`, `RubricList`. Sửa: `examStructure`, `latexParser`, `examAnswerKey`, trang tạo/sửa/chấm đề, `QuizClient`, `EssayUploadStage`.
  - security-review (rà tay trên diff chưa commit): không có phát hiện độ tin cậy ≥8. Đã kiểm: route AI chỉ cho tác giả đề/admin (học sinh chủ bài nhận 403); kết quả AI lưu ở `essay_ai_grading` (luật catch-all chặn client); `rubric` bị gỡ khỏi `/access` cùng đáp án và chỉ trả qua `/review` sau khi chấm xong; khoá Gemini chỉ ở máy chủ, gửi qua header, không ghi log; file gửi AI lấy theo key đã được kiểm lúc attach; đầu ra AI được Zod kiểm và kẹp điểm theo thang chấm thật; nội dung AI hiển thị qua React (không `dangerouslySetInnerHTML`).
  - Ghi nhận mức thấp: (1) chữ trong bài làm có thể cố "ra lệnh" cho AI để nâng điểm nháp; giáo viên duyệt trước khi công bố. (2) Có từ trước: điểm nháp của giáo viên (`grading`) nằm trong tài liệu bài nộp nên học sinh tự gọi Firestore có thể đọc trước khi công bố.
  - Kiểm tra: `tsc` sạch, eslint 0 lỗi, `npm run build` thành công; gọi thật Gemini trên bài mẫu trả kết quả đúng định dạng.

- 2026-11-14 Điểm nháp tự luận lưu riêng (chưa commit):
  - `PUT /api/submissions/[id]/grade` khi lưu nháp ghi vào `essay_grading_drafts/{submissionId}` (luật catch-all chặn client) thay vì trường `grading` của bài nộp; khi Hoàn tất mới ghi `grading` vào bài nộp và xoá bản nháp. `GET .../essay` trả bản nháp cho giáo viên, học sinh chỉ nhận điểm đã công bố.
  - Dữ liệu thật: 1 bài đang chờ chấm, không bài nào còn điểm nháp kiểu cũ, nên không cần chuyển dữ liệu.
  - Kiểm tra: `tsc` sạch, eslint 0 lỗi, `npm run build` thành công. Chưa thử lưu nháp trên trình duyệt.

- 2026-11-26 Rà soát LMS trước commit:
  - Siết quyền ghi lớp và thành viên qua API. Kiểm tra chủ lớp trước khi gửi thông báo đề mới. Giới hạn endpoint Web Push và bỏ nội dung điểm khỏi thông báo trên thiết bị.
  - Tách tệp bài tập mới vào bucket R2 riêng. Xác minh người tải, lớp, bài tập, MIME và dung lượng. Chặn dùng khóa R2 của người khác khi gắn hoặc xóa tài liệu khóa học.
  - Nộp lại đồng thời xóa điểm và nét chấm cũ. Nét chấm đã công bố lưu riêng. Bỏ kết quả AI đến muộn sau khi đổi bài nộp, kiểm tra dung lượng trước khi tải, giữ điểm trong giới hạn. Tạo/thu hồi link phụ huynh trong giao dịch.
  - Nâng Firebase Admin và KaTeX, bỏ react-latex-next không dùng. npm audit fix báo 0 cảnh báo. TypeScript và git diff --check đạt. ESLint 0 lỗi, 4 cảnh báo ảnh. Vitest 135 đạt, 4 bỏ qua. Firestore Emulator đạt 10/10. Build Webpack đạt. Turbopack bị môi trường chặn mở cổng nội bộ.
  - Chưa thử R2/Gemini/email/Web Push trên môi trường thật. Bucket riêng cần cấu hình trước khi upload mới. Cần xử lý các tệp cũ có dữ liệu học sinh nếu bucket cũ đang công khai. Chưa commit, push hoặc deploy.

- 2026-11-27 Công bố đáp án theo cấu hình đề:
  - Xem lại, email và chi tiết điểm dùng cùng quy tắc công bố. Lịch sử lấy điểm đã lọc qua API; Firestore chặn đọc bài nộp trực tiếp và vẫn cho chính chủ lưu tiến độ.
  - Chế độ tự công bố đếm người trong danh sách giao đề, bỏ qua bài thử/lượt trùng. Chỉ tác giả hoặc admin công bố thủ công.
  - TypeScript, build Webpack và git diff --check đạt. Vitest 140 đạt, 4 bỏ qua. Firestore Emulator 11/11. ESLint 0 lỗi, 4 cảnh báo ảnh.

## Ghi chú vận hành
- Commit chỉ khi người dùng bảo; Gia Sư: dump DB trước migration, push main sau mỗi track (Vercel tự deploy).
- Làm từng bước, báo kết quả + bằng chứng trước khi sang bước sau.
