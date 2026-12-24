# Nhật ký làm việc và đối chiếu lịch sử

Ngày tổng hợp: 24/09/2026; cập nhật gần nhất: 24/12/2026. Mốc khảo sát ban đầu: HEAD `b343840`.

### 24/12/2026 — AI chấm và công bố ngay, giao diện học sinh, cài app, tăng tốc lớp

- **AI chấm và công bố ngay** (`exams.aiAutoGrade`, mặc định tắt): học sinh bấm Hoàn tất thì `autoGradeEssay` (`src/lib/essayGrading.ts`) chấm, công bố và báo bằng chuông, thông báo đẩy, email. Chỉ công bố khi mọi câu đọc được, có đáp số hoặc thang chấm và AI không ghi "không chắc" (`src/utils/autoGradeDecision.ts`); còn lại chuyển giáo viên kèm lý do. Không chấm đè điểm giáo viên. Tối đa 3 lượt mỗi bài, kể cả khi máy chủ bị ngắt giữa chừng.
- Bài hết giờ mà học sinh không bấm Hoàn tất được `sweepAutoGrades` nhặt khi có người mở lịch sử/thông báo và ở cron nhắc hạn.
- Bài tập lớp có công tắc riêng `classes.aiAutoPublishAssignments`.
- Giáo viên tự công bố điểm giờ cũng gửi email cho học sinh (theo cài đặt `resultEmail` của học sinh); trước đây chỉ có chuông.
- **Xem lại đề**: câu tự luận hiện đúng loại. Nhập Word/PDF có câu chưa rõ loại thì cảnh báo và cho giáo viên chọn.
- **Học sinh**: trang chủ là "Hôm nay" (`/api/student/today`), thanh 4 mục dưới màn hình, trang Kết quả mới, trang `/cai-app`, manifest và icon PWA.
- Vòng điểm và lời nhận xét tính theo điểm tối đa của đề (`examMaxScore`), không mặc định thang 10.
- **Tốc độ**: JS (gzip) trang chủ 337 → 207 KB, trang lớp của học sinh 376 → 220 KB. API nội dung lớp phía học sinh 732 → 470 ms, xếp hạng 890 → 520 ms (trung vị, đo từ máy local).
- Kiểm tra: `tsc`, ESLint (0 lỗi), 193 test, build đều đạt; đã rà bảo mật các route mới. Chạy thử trên dữ liệu thật bằng đề demo `TZkLUmJchP9uJnLRpoaU` (không giao lớp nào).
- Chưa kiểm: cài app và thông báo đẩy trên điện thoại thật, email tới hộp thư, đăng nhập Google trong app đã cài trên iPhone, độ chính xác của AI trên chữ viết tay thật.

### 06/10/2026 — Sửa lưu đề on-tap-5 và chẩn đoán TikZ

- Log production xác nhận đề không lưu vì hình TikZ ở câu trả lời ngắn về chiếc đèn dùng `RSgold` và `RSgoldDeep`, nhưng renderer độc lập chưa nhận được định nghĩa hai màu từ bộ nhận diện Royal School.
- Bổ sung đầy đủ bảng màu Royal School vào cơ chế tự nhận diện preamble TikZ để các hình tách từ file con vẫn biên dịch được.
- Tự thử lại một lần khi dịch vụ render trả `429` hoặc `5xx`; lỗi LaTeX xác định (`4xx`) không bị thử lặp vô ích.
- Giao diện tạo đề nay hiển thị thông báo thật từ API, gồm số câu và trường TikZ lỗi, thay vì luôn che bằng thông báo chung.

### 04/10/2026 — Sửa upload file bài tập lên R2

- Xác minh bằng preflight thật: bucket R2 trả `204` cho `http://localhost:3000` nhưng trả `403` cho domain production, Vercel, `127.0.0.1` và `0.0.0.0`; đây là nguyên nhân trình duyệt báo `Failed to fetch`.
- Bổ sung upload dự phòng qua API cùng domain cho file tối đa 4 MB trên Vercel và tối đa 25 MB khi chạy local; quyền giáo viên/học sinh, loại file, hạn nộp và kích thước vẫn được kiểm tra ở máy chủ.
- Đổi thông báo lỗi file lớn thành hướng dẫn CORS cụ thể thay vì hiển thị lỗi mạng chung.
- Cập nhật mẫu CORS R2 với đầy đủ domain đang sử dụng. Khóa S3 hiện tại chỉ có quyền đọc/ghi object và không thể tự sửa cấu hình CORS bucket.

### 29/09/2026 — Mở rộng vùng học liệu và hỏi đáp theo bài đang xem

- Mở rộng trang chi tiết khóa học lên 1700px và thu cột chương trình từ 22rem xuống 18,5rem để PDF, Word, ảnh và slide có thêm không gian.
- Chuyển hỏi đáp khỏi danh sách bên trái xuống dưới trình xem tài liệu.
- Liên kết hỏi đáp với bài học chứa tài nguyên đang chọn; khi đổi file sang bài khác, hệ thống tự đổi và tải đúng luồng trao đổi của bài đó.

### 28/09/2026 — Sửa lưu đề qua API và chuẩn hóa giao diện toàn hệ thống

- Xác định lỗi “Missing or insufficient permissions” xuất hiện sau bước xử lý TikZ do trang chỉnh sửa gọi Firestore trực tiếp từ trình duyệt.
- Thêm `PATCH /api/exams/[examId]`: xác thực admin/giáo viên, kiểm tra tác giả, chuẩn hóa dữ liệu và lưu nội dung đề, lịch mở đề, chia sẻ, lớp nhận đề và mật khẩu trong cùng một batch Admin SDK.
- Chuyển thao tác cập nhật và nhân bản đề trên trang chỉnh sửa sang API máy chủ; lỗi trả về nay hiển thị nguyên nhân cụ thể.
- Cài skill `frontend-design` từ kho Anthropic và bổ sung định hướng “Bàn học Toán số” vào quy chuẩn thiết kế.
- Thêm app shell dùng chung cho toàn bộ trang: nền giấy/lưới nhẹ, chuyển trang tiết chế, biểu mẫu, bảng dữ liệu, focus, trạng thái disabled và vùng chạm mobile nhất quán.
- Áp lớp bố cục chung cho các trang quản trị, tạo/chỉnh đề, người dùng, lớp học, hồ sơ, lịch sử, review, onboarding và tham gia lớp.

### 28/09/2026 — R2 TikZ, giao diện khóa học và hỏi đáp bài học

- Chuyển pipeline TikZ sang lưu SVG/PNG đã render trong Cloudflare R2; Firestore giữ URL và object key.
- Dùng khóa SHA-256 để tránh tạo trùng object cho cùng một hình và bổ sung cơ chế chuyển ảnh Base64 cũ khi lưu lại đề.
- Thiết kế lại header bên trong khóa học bằng nền đồ họa nhẹ, bỏ ảnh bìa khỏi header; ảnh bìa chỉ hiển thị trên thẻ khóa học.
- Tách tên bài học/tài nguyên và nhóm nút quản trị thành hai hàng để giao diện không bị bó hẹp.
- Thêm nút thu gọn menu chính và bảng chương trình khóa học trên desktop.
- Thêm hỏi đáp dưới từng bài học. API chỉ cho giáo viên lớp, admin và học sinh đã được duyệt truy cập; tác giả được xóa bình luận của mình, giáo viên được kiểm duyệt toàn bộ.

### 28/09/2026 — Sửa lỗi lưu hồ sơ học sinh lần đầu

- Xác định trang onboarding ghi thẳng hồ sơ từ trình duyệt vào Firestore, khiến người dùng mới có thể bị từ chối khi rules đang triển khai chưa đồng bộ hoặc tài liệu hồ sơ tồn tại ở trạng thái chưa hoàn chỉnh.
- Chuyển thao tác sang `POST /api/profile/onboarding`: máy chủ xác minh Firebase ID token, kiểm tra họ tên, trường, lớp và số điện thoại, rồi ghi bằng Firebase Admin SDK.
- Bổ sung số điện thoại bắt buộc cho cả học sinh và giáo viên; chuẩn hóa số điện thoại, sinh từ khóa tìm kiếm và giữ nguyên vai trò của tài khoản đã tồn tại để tránh thay đổi quyền qua API onboarding.
- Biểu mẫu dùng submit chuẩn, thử làm mới token một lần khi phiên cũ, đồng thời hiển thị riêng lỗi dữ liệu, hết phiên và lỗi máy chủ.
- Kiểm tra cục bộ: ESLint hai file thay đổi đạt; TypeScript đạt; production build Next.js 16.3.6 đạt và nhận route `/api/profile/onboarding`; request không có token trả đúng HTTP 401 `UNAUTHENTICATED`.
- Giới hạn: chưa ghi hồ sơ bằng một tài khoản học sinh thử nghiệm riêng vì phiên kiểm thử hiện tại không có token của người dùng mới; localhost đang chạy tại `http://localhost:3000` để người dùng thử lại luồng đăng nhập thật.

### 28/09/2026 — Ổn định tạo lớp và các thao tác quản lý thành viên

- Nhật ký trình duyệt ghi nhận Firestore WebChannel bị ngắt và đăng nhập Google có lúc trả `auth/network-request-failed`; kiểm tra trực tiếp xác nhận service account, truy vấn, ghi và xóa Firestore vẫn hoạt động.
- Chuyển Firebase Admin sang HTTP/1.1 REST để tránh kết nối gRPC dài bị proxy, VPN hoặc mạng trường học ngắt. Firebase phía trình duyệt bật tự nhận diện long polling khi WebChannel không ổn định; thay đổi áp dụng cho toàn bộ API và các màn hình còn đọc Firestore trực tiếp.
- Bổ sung làm mới Firebase ID token một lần cho tạo/xóa lớp, tham gia bằng mã/link, tải và duyệt thành viên.
- Chuyển thêm học sinh và xóa học sinh khỏi hai lần ghi Firestore phía trình duyệt sang API thành viên có transaction. Danh sách UID trong lớp và tài liệu membership giờ được cập nhật nguyên tử, có kiểm tra quyền, tài khoản học sinh, trùng thành viên và sĩ số tối đa.
- Kiểm tra cục bộ: truy vấn Firestore đạt; bản ghi chẩn đoán tạo/xóa thành công; ESLint phần thay đổi và TypeScript đạt; bốn phương thức GET/POST/PATCH/DELETE của API thành viên đều trả đúng HTTP 401 khi thiếu token.

### 28/09/2026 — Sửa trình xem học liệu PNG, PDF, Word và PowerPoint

- Xác nhận PDF đang dùng trong khóa học trả HTTP 200, đúng `Content-Type: application/pdf` và hỗ trợ byte range; lỗi “This page has been blocked by Chrome” do trình xem PDF tích hợp bị đặt trong `iframe sandbox` dùng chung cho mọi loại học liệu.
- Tách trình xem theo định dạng: ảnh hiển thị trực tiếp với chế độ co vừa khung; PDF dùng trình xem PDF của trình duyệt không sandbox; DOC/DOCX và PPT/PPTX dùng Microsoft Office Online; video và liên kết embed khác tiếp tục dùng iframe hạn chế quyền.
- Bổ sung upload và nhận diện định dạng Word/PowerPoint cũ `.doc` và `.ppt`, đồng thời gán MIME chính xác tại API ký URL R2.
- Kiểm thử trên R2 bằng ba tệp giả lập không chứa dữ liệu riêng: PNG, DOCX, PPTX và PDF khóa học đều trả HTTP 200 với MIME đúng và byte range; Office Online trả HTTP 200 cho DOCX/PPTX. Ba tệp giả lập đã được xóa sau kiểm tra.

### 28/09/2026 — Đồng nhất danh sách lớp giữa localhost và Vercel

- Xác nhận localhost và Vercel cùng dùng Firestore project `test-website-5779f`; không tồn tại hai kho dữ liệu cần sao chép. Firestore hiện có bốn lớp nhưng chia cho hai UID đăng nhập: tài khoản giáo viên `nv.hoang@royal.edu.vn` sở hữu ba lớp và tài khoản admin `mrhoangblue@gmail.com` sở hữu một lớp.
- Thay truy vấn danh sách lớp trực tiếp bằng `GET /api/classes`, xác minh ID token và đọc bằng Firebase Admin. Giáo viên nhận lớp do mình sở hữu; admin nhận toàn bộ lớp và nhìn thấy tên giáo viên trên từng thẻ.
- API và request phía trình duyệt đều tắt cache, tự làm mới token một lần khi hết phiên và hiển thị lỗi tải thay vì âm thầm biến lỗi kết nối thành danh sách rỗng.

### 27/09/2026 — Kết nối Cloudflare R2 cho bucket LMS

- Xác nhận Cloudflare account `Frankii`, Account ID `d167c941879591d5f7226fddde596507` và bucket `lms` tại Asia-Pacific.
- Bật Public Development URL `https://pub-8570ef336c1a44e9a59d382b24202de6.r2.dev` cho giai đoạn kiểm thử.
- Thêm CORS cho `http://localhost:3000`, cho phép `GET`, `PUT`, `HEAD` và header `Content-Type`.
- Tạo Account API token `website-trac-nghiem-lms` với quyền Object Read & Write, giới hạn riêng bucket `lms`.
- Điền sáu biến `R2_*` vào `.env.local`; access key và secret tiếp tục được Git bỏ qua.
- Upload và đọc lại thành công `healthchecks/connection-2026-09-27.txt`; URL công khai trả HTTP 200.
- Viết lại tài liệu `CLOUDFLARE_R2_VA_NHAP_DE.md` theo cấu hình thật, kèm hướng dẫn production và xử lý sự cố.

### 27/09/2026 — Chuẩn hóa học liệu khóa học và R2

- Tách rõ hai nguồn học liệu: upload file lên R2 hoặc dán link/embed.
- Chặn MP4/WebM ở giao diện và API; video chỉ nhận YouTube, Vimeo hoặc Google Drive.
- Bổ sung upload ảnh bìa khóa học vào `course-assets/`.
- Lưu metadata R2 cho học liệu gồm object key, tên file, MIME và dung lượng.
- Dọn object R2 khi thay/xóa tài nguyên, xóa bài học hoặc xóa khóa học.
- Thêm Office Online Viewer cho DOCX/PPTX công khai.
- Kiểm thử presigned PUT và public GET cho ảnh bìa và PDF đều trả HTTP 200; file thử được xóa sau kiểm tra.

## 1. Phạm vi và độ đầy đủ

- Đã kiểm tra các file Markdown của dự án, ngoài node_modules, .git, .next và các worktree phụ. README trước đó là tài liệu Next.js mặc định; AGENTS.md là hướng dẫn làm việc; CLAUDE.md tham chiếu AGENTS.md. Chưa thấy nhật ký dự án tập trung trong phạm vi này.
- Đã truy xuất hết các lượt được cung cấp của 5 tác vụ cũ liên quan trực tiếp hoặc phụ trợ. Danh sách tác vụ lưu trữ trên host local trả về rỗng.
- Đã xuất toàn bộ 36 commit thuộc lịch sử HEAD hiện tại. Commit không tương đương một phiên làm việc; không suy diễn người thực hiện hoặc số giờ từ commit.
- Các phiên website cũ ở `Desktop/website trac nghiem` được đối chiếu theo nội dung chức năng và lịch sử Git của workspace hiện tại. Không khẳng định mọi thay đổi ở đường dẫn cũ đã được chuyển đầy đủ.
- Chưa truy xuất được toàn bộ hội thoại Claude, phiên ngoài Codex, lịch sử đã xóa, nhánh Git không thuộc HEAD hoặc nhật ký triển khai Firebase/Vercel. Không gọi bộ tài liệu này là toàn bộ lịch sử tuyệt đối.
- Bản lưu hội thoại giữ tin nhắn người dùng/trợ lý được công cụ cung cấp, không phải bản sao toàn bộ tool output. Nội dung lịch sử chưa được xác thực lại sẽ được ghi rõ.

## 2. Các phiên có thể truy xuất

### 29/04/2026 — Rà soát lỗi reload mobile

Nguồn: [6 lượt trao đổi](history/019dd8e6-c241-7160-9433-1717438a925c.md).

1. Rà soát hiện tượng reload: phiên cũ nhận định áp lực bộ nhớ từ render TikZ trên mobile là nghi vấn chính; ban đầu chưa sửa.
2. Thêm utility chuyển TikZ qua QuickLaTeX; utility ban đầu chưa được tích hợp vào lưu đề.
3. Người dùng báo chưa hoạt động: kiểm tra lại tìm thấy thiếu tích hợp; sửa cách lấy URL từ response.
4. Sau khi người dùng đồng ý, thêm API xử lý TikZ, tích hợp tạo/sửa đề, ưu tiên ảnh đã xử lý khi mở bài và dùng ảnh trong review.
5. Khi QuickLaTeX báo lỗi, đổi sang báo lỗi theo từng hình thay vì hủy toàn bộ request.
6. Đề xuất chuyển sang renderer riêng; không cam kết biên dịch mọi mã TikZ thành công tuyệt đối.

Phiên cũ báo TypeScript/lint phạm vi và một số request render đạt. Hiện tại utility đã chuyển sang Hugging Face, nên kết quả QuickLaTeX không đại diện dịch vụ hiện hành. Các tuyên bố “triệt để” trong lịch sử chỉ là lời báo cáo tại thời điểm đó.

### 29/04/2026 — Tạo microservice TikZ FastAPI

Nguồn: [2 lượt trao đổi](history/019dd924-c02e-7802-9459-d558813e6de6.md), thuộc workspace phụ trợ `Desktop/bien dich Tikz`.

- Phiên cũ báo tạo Dockerfile, requirements.txt và main.py: endpoint render, biên dịch trong thư mục tạm, timeout, chuyển PDF sang PNG/Base64 và tự dọn dữ liệu tạm.
- Kiểm tra được ghi nhận là cú pháp Python; không có căn cứ từ kiểm tra đó để kết luận Docker build hoặc tải đồng thời đã đạt.
- Lượt yêu cầu tích hợp vào website bị ngắt tại tác vụ này; phần tích hợp có phiên riêng bên dưới.

### 29/04/2026 — Tích hợp render TikZ

Nguồn: [5 lượt trao đổi](history/019dd93a-a409-7af1-97cc-b7804ead7611.md).

- Chuyển utility sang gọi renderer Hugging Face; thêm API upload tiền xử lý hình trong câu hỏi, lựa chọn và lời giải trước khi lưu.
- Người dùng xác nhận render thành ảnh đã hoạt động, rồi báo hydration mismatch do thuộc tính bị chèn vào html. Sau khi được đồng ý, phiên cũ bổ sung suppressHydrationWarning ở root.
- Sửa cuộn ngang bảng/KaTeX; viết lại email kết quả 5 cột và định dạng đáp án P2/P3.
- Lượt cuối yêu cầu tối ưu ô nhập P3 không có phản hồi kết luận trong dữ liệu truy xuất. Git ngày 29/04 có các commit P3 liên quan; chưa gán chúng là kết quả chắc chắn của lượt này.
- Phiên cũ báo build đạt sau khi cho phép tải font, lint riêng đạt; lint toàn repo còn lỗi. Không coi URL localhost trong bản lưu là server vẫn chạy hôm nay.

### 05/05/2026 — Phiên ID 019df66a-c6ec-7403-b4ab-6fffdcdfc7a2

Nguồn: [yêu cầu được lưu](history/019df66a-c6ec-7403-b4ab-6fffdcdfc7a2.md). Dữ liệu read_thread không có title; danh sách tác vụ dùng toàn bộ prompt dài làm tên, nên ở đây nhận diện bằng ID.

Yêu cầu: hồ sơ/số điện thoại giáo viên, sinh từ khóa tìm kiếm, trang chi tiết lớp, học sinh và bài nộp; giữ nguyên cách chấm P1/P2/P3. Dữ liệu chỉ có tin nhắn người dùng, không có kết luận triển khai. Các chức năng tương ứng hiện có trong mã và commit 1842a59/8778c5d, nhưng không đủ căn cứ gán tác giả hoặc khẳng định được hoàn thành ở chính phiên này.

### 24/09/2026 — Plan GPT-6 migration

Nguồn: [2 lượt, gồm bản dịch tiếng Việt](history/01a0d0ce-9572-7330-95f4-7b0a746b3061.md).

- Nhận định dự án chưa có tích hợp LLM để chuyển đổi; đề xuất tính năng hỗ trợ nhập đề bằng AI.
- Hướng đề xuất: giữ parser xác định, cho giáo viên xem và duyệt thay đổi, kiểm tra schema và lưu lịch sử đề xuất.
- Trạng thái: kế hoạch, chưa triển khai. Tên model, năng lực, giá hoặc API nêu trong hội thoại cũ chưa được xác minh lại trong lần lập hồ sơ; không đưa chúng vào quyết định kỹ thuật hiện hành.

### 24/09/2026 — Đánh giá chức năng dự án

Nguồn: tác vụ hiện tại `01a0d2a1-def5-70b0-96fa-50f77aacb45a`, yêu cầu khảo sát trước yêu cầu lập nhật ký.

- Đọc cấu trúc ứng dụng, auth, rules, API, parser, hooks, bài thi và lớp học.
- `npm run build`: đạt, gồm kiểm tra TypeScript. Chỉ là kết quả cục bộ.
- `npm run lint`: 102 lỗi, 62 cảnh báo, có quét worktree phụ. Kiểm tra riêng `src`: 26 lỗi, 16 cảnh báo ở 13 file có lỗi.
- Kiểm tra nhanh bằng Node/transpile TypeScript: parse P1 ngoặc lồng/phân số/lời giải, P2 đúng/sai, chuẩn hóa P3, định dạng đồng hồ, lưu/khôi phục/xóa nháp và tách người dùng đều đạt.
- Tái hiện `\\shortans[oly]{5{,}3}` cho đáp án rỗng.
- Phát hiện bất nhất quyền Firestore, chấm điểm client, lỗi email quản trị và hook chưa tích hợp. Chi tiết: [kế hoạch cải thiện](KE_HOACH_CAI_THIEN.md).
- Chưa thử end-to-end bằng các vai trò thật, chưa xác nhận rules đang triển khai và chưa đo hiệu năng trên thiết bị thật. Không sửa mã nguồn trong lượt khảo sát.

### 24/09/2026 — Lập và bổ sung hồ sơ dự án

- Kiểm tra nhật ký sẵn có; truy xuất 5 tác vụ, đối chiếu 36 commit và diff chưa commit.
- Bổ sung thư mục docs, 5 bản lưu hội thoại, danh sách commit, nhật ký, kế hoạch cải thiện và định hướng sản phẩm; thêm đường dẫn vào README.
- Tách kết quả đã kiểm tra khỏi báo cáo lịch sử và các đề xuất chưa triển khai. Kiểm tra liên kết nội bộ của bộ tài liệu mới và diff tài liệu; không chạy lại build vì không sửa mã ứng dụng.
- Việc tiếp theo đề xuất: xử lý P0/P1 và kiểm thử rules trên môi trường riêng trước khi mở rộng chức năng.

### 24–25/09/2026 — Thiết kế phong thủy và sửa quyền mở đề

- Đối chiếu quy chuẩn từ dự án “Website Gia Sư”: mệnh Lộ Bàng Thổ, tỷ lệ màu 60% nền ngà/cát, 30% hổ phách/nâu đất, 10% cam hoàng hôn; không dùng xanh lá làm màu trạng thái.
- Áp dụng hệ màu và kiểu chữ Be Vietnam Pro cho trang chủ, header, sidebar, footer, trang quản trị, lớp học, làm bài và review. Bổ sung tài liệu [hệ thống thiết kế](DESIGN_SYSTEM.md).
- Chuyển script dev sang Next Webpack vì Turbopack tìm sai thư mục gốc khi workspace nằm cạnh một dự án cha có cấu hình Tailwind.
- Sửa `FirebaseError: Missing or insufficient permissions` ở `/quiz/[id]`: trước đó Server Component gọi Firebase Web SDK mà không có phiên Auth của trình duyệt. Trang mới chỉ đọc đề phía client sau khi Auth hoàn tất; khách được yêu cầu đăng nhập; lỗi không tồn tại, thiếu quyền và lỗi dịch vụ có trạng thái riêng.
- Bổ sung rules cho onboarding, tìm giáo viên, học sinh vào lớp và `class_members`; khóa việc người dùng tự nâng vai trò qua cập nhật hồ sơ. Rules mới chỉ được lưu trong mã nguồn, chưa triển khai lên Firebase.
- Kiểm tra cục bộ: ESLint hai file sửa lỗi đạt; `tsc --noEmit` đạt; build production Webpack đạt đủ 17 route; mở `/quiz/test` khi chưa đăng nhập hiển thị đúng màn hình đăng nhập và console không có lỗi/cảnh báo; trang chủ đã kiểm tra desktop/mobile, không tràn ngang ở viewport 390 px.
- Trạng thái: giao diện đã commit tại `3ac4b5a`; sửa Firebase, bảo mật API/lớp học và bộ tài liệu nằm trong commit tiếp theo của cùng phiên. Localhost chạy tại `http://localhost:3000`.
- Giới hạn: chưa thử end-to-end với tài khoản học sinh/giáo viên thật; chưa chạy Firebase Emulator test cho rules; chưa triển khai Firebase rules hoặc website production.

### 25/09/2026 — Sửa chức năng xóa lớp

- Tái kiểm tra luồng `TeacherClassPanel → classroomService → Firestore`: phiên bản cũ đọc `class_members` và xóa trực tiếp từ browser, nên thất bại khi rules đang triển khai chưa cấp quyền collection này.
- Chuyển thao tác sang `DELETE /api/classes/[classId]`. API xác minh Firebase ID token, chỉ chấp nhận chủ lớp hoặc admin, xóa tài liệu thành viên theo batch, tách lớp khỏi nhóm rồi xóa lớp.
- Client gửi ID token hiện hành và hiển thị riêng lỗi hết phiên, không có quyền, không tìm thấy hoặc lỗi máy chủ.
- Kiểm tra cục bộ: ESLint các file thay đổi đạt; TypeScript đạt; build production đạt và nhận route API mới; request xóa không có token trả đúng HTTP 401 `UNAUTHENTICATED`.
- Giới hạn: không xóa thử lớp thật vì đây là thao tác mất dữ liệu; cần kiểm tra cuối với một lớp thử nghiệm khi đã đăng nhập giáo viên.

### 25/09/2026 — Nhật ký thời gian, mật khẩu và lịch mở đề

- Xác nhận hệ thống đã có `duration`, `startTime`, `endTime` và kiểm tra ở màn hình bắt đầu, nhưng chưa có mật khẩu; mốc đóng chưa giới hạn phiên đang làm và kiểm tra lịch chưa dựa hoàn toàn vào server.
- Thêm nhật ký tối đa 500 sự kiện cho mỗi bài: vào/rời câu, chọn đáp án, snapshot trả lời ngắn khi chuyển câu, số lượt xem và thời gian theo từng câu. Lưu tổng thời gian, tương tác cuối và khoảng không tương tác trước khi nộp.
- Trang giáo viên xem bài làm hiển thị tổng thời gian, bảng từng câu, timeline và cảnh báo khi không tương tác ít nhất 5 phút. Trang kết quả đề có cột thời gian và liên kết tới nhật ký.
- Thêm mật khẩu đề thi: tạo/đổi/gỡ; dùng salt + scrypt hash trong `exam_secrets`, không lưu mật khẩu rõ trong `exams`; rules chặn client đọc/ghi secrets.
- Thêm API mở đề xác minh Firebase ID token, giờ server và mật khẩu. Đề mới lưu thời gian ISO có timezone; dữ liệu `datetime-local` cũ được hiểu theo UTC+7.
- Khi đang làm, đồng hồ dùng mốc sớm hơn giữa thời lượng phiên và giờ đóng đề. Giáo viên có thể gia hạn nhanh tại trang kết quả hoặc chỉnh lịch trong trang sửa đề.
- Kiểm tra cục bộ: ESLint phần thay đổi không có lỗi, TypeScript và production build đạt; API mở đề không có token trả HTTP 401; hàm hash xác minh đúng mật khẩu và từ chối mật khẩu sai.
- Giới hạn: chưa chạy end-to-end bằng hai tài khoản giáo viên/học sinh thật; cảnh báo không tương tác chỉ là tín hiệu hỗ trợ, không tự kết luận gian lận.

### 25/09/2026 — Sửa chức năng tạo lớp

- Tái hiện từ ảnh người dùng và kiểm tra mã: form tạo lớp vẫn ghi trực tiếp vào Firestore từ trình duyệt, nên phụ thuộc vào bộ rules đang triển khai và chỉ trả thông báo lỗi chung khi bị từ chối quyền.
- Chuyển thao tác sang `POST /api/classes`. API xác minh Firebase ID token và vai trò `mod`/`admin`, tự lấy mã lớp duy nhất và danh tính giáo viên từ hồ sơ máy chủ, kiểm tra tên, mô tả và sĩ số trước khi ghi bằng Admin SDK.
- Client không còn gửi hoặc tin cậy `teacherId`/`teacherName`; bổ sung thông báo riêng cho hết phiên, thiếu quyền, dữ liệu không hợp lệ và lỗi máy chủ.
- Kiểm tra cục bộ: ESLint các file thay đổi đạt; TypeScript đạt; production build đạt và nhận route `/api/classes`; request tạo lớp không có token trả đúng HTTP 401 `UNAUTHENTICATED`.
- Giới hạn: không tự tạo dữ liệu lớp thật khi chưa có phiên đăng nhập giáo viên trong trình duyệt kiểm thử; người dùng cần thử lại thao tác tạo lớp bằng tài khoản hiện tại.

### 25/09/2026 — Khóa học, tài nguyên và bài thi trong lớp

- Bổ sung không gian học tập cho từng lớp với nhiều khóa học độc lập. Giáo viên có thể tạo, sửa, xuất bản hoặc giữ bản nháp và xóa khóa học.
- Mỗi khóa học nhận tài nguyên qua liên kết chia sẻ: PDF/tài liệu, video và PPTX/Slides. Hệ thống chuẩn hóa liên kết Google Drive, Google Slides, YouTube và Vimeo để xem nhúng; nguồn khác dùng URL xem công khai và luôn có nút mở liên kết gốc.
- Giáo viên có thể thêm, sửa, xóa và đổi thứ tự tài nguyên. Học sinh chỉ thấy khóa học đã xuất bản và chỉ khi đang là thành viên lớp.
- Hiển thị toàn bộ bài kiểm tra được giao qua `targetClassIds` hoặc trường `classIds` cũ; phân loại đang mở, sắp mở, đã đóng; lọc theo trạng thái và sắp xếp theo trạng thái, mới nhất hoặc cũ nhất.
- Với học sinh, bài đã nộp hiển thị điểm và liên kết xem kết quả; đề chưa mở hoặc đã đóng không có nút bắt đầu làm. Khi xóa lớp, API dọn cả dữ liệu khóa học liên quan.
- Kiểm tra cục bộ: ESLint phần thay đổi đạt; TypeScript đạt; production build đạt và nhận hai route động mới; 5 trường hợp chuẩn hóa liên kết Drive/YouTube/Vimeo/Slides và chặn protocol nguy hiểm đều đạt; API nội dung không có token trả đúng HTTP 401; trang chi tiết lớp khi chưa đăng nhập hiển thị đúng trạng thái yêu cầu đăng nhập.
- Giới hạn: chưa tạo dữ liệu khóa học thật vì trình duyệt kiểm thử không có phiên giáo viên; khả năng xem nhúng của nguồn lưu trữ ngoài phụ thuộc việc nguồn đó cho phép iframe và quyền chia sẻ công khai.

### 25/09/2026 — Bài học riêng trong từng khóa học

- Mở rộng cấu trúc thành `lớp → khóa học → bài học → tài nguyên`. Mỗi bài học có tên và mô tả riêng; giáo viên có thể tạo, sửa, xóa và đổi thứ tự bài học.
- PDF, video và PPTX/Slides được thêm vào từng bài học cụ thể; thứ tự tài nguyên được quản lý độc lập trong mỗi bài.
- Dữ liệu khóa học phiên bản cũ có tài nguyên trực tiếp được hiển thị dưới bài “Tài liệu khóa học” và tự chuyển sang cấu trúc mới khi giáo viên chỉnh sửa.
- Biểu mẫu bài học và tài nguyên dùng hộp thoại nổi để luôn nhìn thấy khi khóa học có nội dung dài.
- Kiểm tra cục bộ: ESLint phần thay đổi đạt; TypeScript đạt; production build đạt và giữ đủ các route lớp học.

### 25/09/2026 — Course Grid, ảnh bìa và lộ trình mở khóa tuần tự

- Tham khảo tài liệu chính thức LearnDash về Course Grid, thanh tiến độ và Linear Progression: học viên đánh dấu hoàn thành từng bước trước khi bước tiếp theo mở.
- Thiết kế lại khu vực khóa học thành lưới thẻ có ảnh bìa, mô tả, số bài học, số tài nguyên, trạng thái xuất bản và tiến độ học tập.
- Giáo viên có thể dán URL ảnh minh họa khi tạo hoặc sửa khóa học; form có xem trước ảnh và giao diện có nền mặc định khi không cung cấp ảnh.
- Bổ sung trình xem nội dung tập trung, chương trình học đánh số và ba trạng thái cho tài nguyên: đang mở, đã hoàn thành và bị khóa.
- Tiến độ được lưu riêng theo học sinh/lớp/khóa học. API chỉ chấp nhận hoàn thành tài nguyên khi mọi tài nguyên trước đó đã hoàn tất; URL thật của tài nguyên bị khóa không được gửi xuống trình duyệt học sinh.
- Khi xóa khóa học hoặc lớp, dữ liệu tiến độ liên quan được dọn cùng. Giáo viên luôn xem được toàn bộ nội dung để biên tập.
- Do tài nguyên nằm trên tên miền ngoài, hệ thống dùng nút “Đã học xong” thay cho việc tự suy đoán học sinh đã đọc hết PDF/video; đây cũng là mô hình hoàn thành thủ công của Linear Progression.
- Kiểm tra cục bộ: ESLint phần thay đổi đạt; TypeScript đạt; production build nhận route tiến độ mới; thứ tự làm phẳng tài nguyên và khóa document tiến độ đạt; request cập nhật tiến độ không có token trả đúng HTTP 401.

### 25/09/2026 — Sửa cảnh báo hydration do tiện ích Bitdefender

- Đối chiếu ảnh lỗi và nhật ký trình duyệt xác nhận HTML phía client bị tiện ích bảo mật chèn `bis_skin_checked`, `bis_register` và cờ `__processed_<uuid>__` trước khi React hydrate; đây không phải dữ liệu hoặc nhánh render không ổn định của ứng dụng.
- Thêm script `beforeInteractive` dạng tệp tĩnh để gỡ riêng các thuộc tính do tiện ích chèn trong 10 giây khởi động. Bỏ `suppressHydrationWarning` ở layout gốc để các lỗi hydration thật của ứng dụng vẫn được báo.
- Kiểm tra trực tiếp bằng cách tải lại `/teacher/classes` khi tiện ích vẫn bật: lớp phủ lỗi biến mất; phần nhật ký dev phát sinh sau lần tải lại chỉ còn thông báo React DevTools, không còn lỗi hydration hoặc cảnh báo script nội tuyến.
- Kiểm tra mã: ESLint file layout đạt; TypeScript và production build đạt.

### 25/09/2026 — Khôi phục avatar và thêm chân dung ở trang chủ

- Khôi phục chân dung thu nhỏ ở góc trái Header theo bố cục cũ, dùng bản avatar nền trong suốt và tối ưu hiển thị qua `next/image`.
- Thay minh họa hình học bên phải hero bằng ảnh chân dung thật của Thầy Hoàng Blue. Ảnh dùng khung trắng kép, lớp nền xoay nhẹ, nhãn tên và chi tiết Toán THPT để hòa với bảng màu nâu đất hiện tại.
- Bố cục ảnh tự chuyển xuống dưới nội dung trên màn hình hẹp; ảnh có kích thước nội tại và vùng cắt ổn định để tránh xê dịch giao diện khi tải.
- Kiểm tra trực tiếp trên localhost xác nhận avatar và ảnh hero tải thành công, khung trắng hiển thị đúng và nội dung mobile không tràn ngang. ESLint không có lỗi; TypeScript và production build đạt.

### 25/09/2026 — Tái cấu trúc trang chủ, Footer và phòng thi

- Viết lại trang chủ theo ba tầng rõ ràng: giới thiệu giá trị và CTA, quy trình học ba bước, sau đó mới đến kho đề có tìm kiếm và bộ lọc. Giữ nâu đất/kem làm màu nhận diện phong thủy nhưng tăng khoảng trắng, tương phản và tính phổ quát.
- Header đổi nội dung thành “Học Toán THPT · Cùng Thầy Hoàng Blue”. Footer chuyển thành ba cột gồm giới thiệu, liên kết học tập và thông tin liên hệ; bổ sung địa điểm và thanh bản quyền riêng.
- Phòng thi dùng bảng màu xanh lam–chàm trung tính cho tiến độ và thao tác chính, xanh lục/đỏ cho lựa chọn Đúng–Sai. Tách đồng hồ và danh sách câu thành khu điều hướng riêng; trên mobile, danh sách câu cuộn ngang để không chiếm chiều cao bài làm.
- Thẻ câu hỏi, đáp án, màn hình bắt đầu, thanh tiến độ và nút chuyển câu được chuẩn hóa lại về thứ bậc, trạng thái chọn và độ tương phản.
- Câu trả lời ngắn đặt nút dấu âm ở một hàng riêng phía trên. Dấu âm không còn chiếm một trong bốn ô đáp số; bốn ô chỉ nhận chữ số hoặc dấu phẩy và vẫn hỗ trợ gõ phím `-` để bật/tắt dấu âm.
- Kiểm tra trực tiếp localhost xác nhận trang chủ, Header và Footer hiển thị đúng. ESLint không có lỗi mới; TypeScript và production build đạt. Giới hạn: trình duyệt kiểm thử không có phiên học sinh nên chưa chạy toàn bộ thao tác làm/nộp một đề thật.

### 26/09/2026 — Cloudflare R2 và nhập đề DOCX/PDF

- Khảo sát xác nhận trước phiên này dự án chưa có SDK, biến môi trường hoặc API Cloudflare R2; học liệu lớp học chỉ nhận liên kết ngoài. Firestore lưu cấu trúc và metadata, không phải nơi phù hợp để chứa file nhị phân.
- Thêm kết nối R2 tương thích S3, API kiểm tra trạng thái và API tạo URL PUT ký tạm thời. Giáo viên tải file thẳng từ trình duyệt lên R2; máy chủ kiểm tra vai trò, phần mở rộng, dung lượng khai báo, MIME do server quyết định và dung lượng object thật trước khi đọc file đề.
- Form tài nguyên lớp học nhận upload trực tiếp PDF, DOCX, PPTX, video và ảnh tối đa 100 MB rồi điền URL R2 vào bài học. File đề DOCX/PDF tối đa 25 MB được giữ ở `exam-imports/`; Firestore lưu khóa object nguồn cùng đề.
- Thêm bộ nhập DOCX: tách câu theo `Câu n.`, đọc đáp án/lời giải, chuyển các cấu trúc Word Equation OMML phổ biến sang LaTeX và đưa ảnh/SVG nhúng lên `exam-assets/`. MathType/OLE cũ được phát hiện và cảnh báo để đổi sang Word Equation hoặc SVG trước khi nhập.
- Thêm bộ nhập PDF dựa trên lớp văn bản và tọa độ dòng, kèm cảnh báo bắt buộc xem trước với công thức, bố cục nhiều cột hoặc bản scan. OCR và nhận dạng công thức từ PDF scan được ghi là giai đoạn tiếp theo, chưa đánh dấu hoàn tất.
- Giao diện tạo đề có khu vực kéo/chọn DOCX/PDF, thống kê số câu/công thức/ảnh/trang, danh sách cảnh báo và xem trước ảnh. Phòng thi hiển thị ảnh được tách từ đề Word.
- Bổ sung tài liệu cấu hình biến môi trường, public/custom domain và CORS trong `CLOUDFLARE_R2_VA_NHAP_DE.md`.
- Nâng Next.js/eslint-config-next lên 16.3.6, Nodemailer lên 10.0.10 và Firebase Admin lên 14.5.0 sau khi audit phát hiện cảnh báo đã có bản vá; chuyển Firebase Admin sang API module. Audit production giảm từ 24 cảnh báo xuống còn 3, không còn critical. Còn 1 high ở `xlsx` không có bản vá trên npm và 2 moderate gián tiếp từ chuỗi Google Cloud Storage.
- Kiểm tra cục bộ: DOCX tổng hợp chuyển đúng phân số OMML, đáp án B và một SVG; PDF một trang được đọc không lỗi và cảnh báo khi không có cấu trúc câu; ESLint phần thay đổi không có lỗi; TypeScript đạt; production build Next.js 16.3.6 đạt và nhận đủ ba route R2/import mới.
- Giới hạn: chưa thể upload thật vì môi trường chưa có `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` và `R2_PUBLIC_BASE_URL`; trình duyệt kiểm thử không có phiên giáo viên nên trang bảo vệ quyền chỉ hiển thị yêu cầu đăng nhập.

### 26/09/2026 — Thiết kế lại trang tạo đề và nhập TEX

- Tổ chức lại trang “Tạo bài thi mới” thành bốn bước dễ quét: thông tin/phân loại, nội dung đề, thiết lập, xem trước. Bản xem trước bám theo màn hình trên desktop và là bước xác nhận trước khi lưu.
- Đổi “Phân loại đề thi” và “Loại đề” sang dropdown có label liên kết đúng với control; loại đề tự khóa với nhóm “Thi Thử TN THPT”. Bỏ chế độ và ba textarea nhập từng phần, giữ một Smart Input duy nhất.
- Thêm nhập file TEX. Máy chủ chỉ giữ các khối `ex`/`bt`, bỏ preamble, comment và nội dung ngoài câu hỏi, sau đó tự phân loại `choice`, `choiceTF`, `shortans`/`dapso` và đưa vào bản xem trước.
- Điểm trả lời ngắn mặc định đổi thành 3 điểm nhưng vẫn là ô số có thể chỉnh; API tạo đề cũng dùng 3 làm fallback mới.
- Bổ sung mô tả và ảnh minh họa đề. Giáo viên có thể dán URL hoặc upload PNG/JPG/WebP/SVG tối đa 8 MB lên R2; ảnh được lưu cùng đề, hiển thị trong bản xem trước và trên thẻ đề ở trang chủ.
- Tăng kiểm tra trước khi lưu: bắt buộc tên đề, ít nhất một câu hợp lệ và ít nhất một lớp khi chọn phạm vi lớp cụ thể.
- Kiểm tra parser tổng hợp: TEX có preamble/comment được rút còn đúng một câu `ex`, nhận đúng đáp án B và hai biểu thức; DOCX/OMML/SVG và PDF mẫu tiếp tục đạt.

### 26/09/2026 — Quản lý lớp, duyệt học sinh và menu theo vai trò

- Thiết kế lại thẻ lớp giáo viên theo lưới màu nâu đất, xanh teal, tím và olive; mã lớp không còn hiển thị ở trang danh sách. Mã và link mời chỉ xuất hiện sau khi giáo viên mở trang chi tiết lớp.
- Thiết kế lại trang lớp của học sinh: thẻ lớp nhấn mạnh tên giáo viên, số thành viên và lối vào lớp; bỏ mã lớp khỏi thẻ. Bổ sung khu riêng hiển thị các yêu cầu đang chờ duyệt.
- Chuyển tham gia bằng mã hoặc link sang API máy chủ. Yêu cầu mới được ghi `pending`, không thêm học sinh vào `classes.studentIds`; chỉ sau khi giáo viên nhấn duyệt trong trang chi tiết thì transaction mới đồng thời kích hoạt membership và thêm UID vào lớp. Giáo viên có thể từ chối; số lượng tối đa được kiểm tra lại lúc duyệt.
- Siết Firestore Rules để học sinh không thể tự thêm UID, tự tạo membership `active` hoặc tự sửa trạng thái duyệt từ client. API danh sách lớp giữ tương thích với dữ liệu cũ chỉ có `studentIds`.
- Tổ chức lại sidebar giáo viên theo Tổng quan, Giảng dạy, Ngân hàng đề, Quản trị và Cá nhân; sidebar học sinh theo Học tập và Ôn luyện theo khối. Thay emoji bằng icon nhất quán, thêm thẻ nhận diện người dùng và trạng thái active rõ hơn.
- Kiểm tra cục bộ: ESLint toàn bộ file thay đổi đạt; TypeScript đạt; production build Next.js 16.3.6 đạt và nhận ba route mới. Bản production đang chạy tại `http://localhost:3000`. Trình duyệt kiểm thử không có phiên đăng nhập nên chỉ xác nhận được route bảo vệ và bố cục công khai; luồng duyệt cần thử thêm bằng hai tài khoản thật sau khi triển khai Firestore Rules.

### 27/09/2026 — Kiểm thử nhập Word MathType và BlueMath

- Render và kiểm tra trực quan toàn bộ hai DOCX mẫu: Đề 04 dùng MathType OLE/MTEF cũ (22 trang) và Đề 10 dùng BlueMath SVG có metadata (20 trang). Nội dung tài liệu chỉ được dùng làm dữ liệu đề, không được coi là chỉ dẫn thực thi.
- Sửa bộ nhập DOCX để tách phần đề khỏi đáp án/lời giải, tránh tạo trùng 44 câu; nhận lựa chọn cùng dòng, nhận `Lời giải` không có dấu hai chấm và ghép lời giải với câu tương ứng.
- Bổ sung giải mã thuộc tính `BlueMathLatex:` Base64 thành LaTeX, đọc ba bảng đáp án và bỏ các ảnh công thức PNG/SVG trùng khỏi danh sách tài nguyên.
- Bổ sung đọc đáp án tô sáng và bảng đúng/sai cho mẫu MathType; chỉ lưu hình minh họa được tham chiếu thật sự thay vì toàn bộ media trong DOCX.
- Kiểm thử cục bộ không dùng R2: cả hai mẫu tách đúng 22 câu theo cơ cấu 12 nhiều lựa chọn, 4 đúng/sai, 6 trả lời ngắn. BlueMath đọc đủ công thức và toàn bộ đáp án; MathType đọc đủ đáp án nhiều lựa chọn/đúng-sai nhưng chưa chuyển được 499 công thức OLE và 6 đáp án ngắn nằm trong MathType.
- ESLint phần thay đổi và TypeScript đạt. Production build Next.js 16.3.6 bằng Webpack đạt đủ 23 trang; Turbopack trong sandbox không thể tạo tiến trình PostCSS vì bị chặn bind cổng, không phải lỗi mã ứng dụng. Báo cáo chi tiết và đường dẫn dữ liệu tạm được ghi tại `docs/KIEM_THU_NHAP_WORD_MATHTYPE_BLUEMATH.md`.

### 27/09/2026 — Pipeline ảnh MathType OLE và rà soát lời giải LaTeX

- Đổi pipeline MathType từ bỏ qua OLE sang lấy ảnh xem trước WMF/EMF, chuyển thành PNG và chèn đúng vị trí trong câu, lựa chọn và lời giải. Hình minh họa Word thông thường tiếp tục được giữ trong tài nguyên câu hỏi.
- Mẫu Đề 04 xử lý đúng 499 đối tượng OLE, chuyển 285 media WMF/EMF duy nhất, giữ đủ 6 đáp án ngắn dưới dạng ảnh và gắn cờ cần nhập giá trị để chấm tự động. Toàn bộ lần chạy local mất khoảng 1,1 giây, không dùng R2.
- Thêm kho `public/local-imports` chỉ cho môi trường phát triển để giáo viên có thể kiểm thử import qua localhost khi R2 chưa cấu hình; thư mục được ignore khỏi Git.
- Rà soát read-only 5 đề LaTeX/110 lời giải/1.194 biểu thức trong Firestore. Không có lỗi parse KaTeX; lỗi hiển thị tập trung ở `itemize`, `item`, `textbf`, delimiter khác chuẩn và cách renderer cũ dùng HTML thô.
- Thay renderer văn bản bằng React node an toàn, bổ sung danh sách, chữ đậm/nghiêng, delimiter `\\(...\\)`/`\\[...\\]` và ảnh inline. Admin preview và trang sửa đề dùng chung pipeline với phòng thi/xem lại.
- Báo cáo chi tiết: `docs/PIPELINE_WORD_OLE_VA_RA_SOAT_LOI_GIAI_LATEX.md`.

### 28/09/2026 — Tối ưu trải nghiệm lớp học và trang khóa học riêng

- Tách trang lớp và trang khóa học: trang lớp chỉ hiển thị thẻ tóm tắt khóa học cùng bài thi; nút “Quản lý/Bắt đầu/Học tiếp” mở route riêng theo đúng vai trò giáo viên hoặc học sinh.
- Trang khóa học dùng bố cục LMS hai vùng trên desktop: mục lục bài học và vùng xem tài liệu cuộn độc lập; trên mobile trở về một cột cuộn tự nhiên. Tiêu đề, tiến độ và nút quay lại lớp luôn giữ ngữ cảnh rõ ràng.
- API tổng quan không còn trả toàn bộ bài học/tài nguyên. API chi tiết chỉ đọc đúng một khóa học; các lượt đọc tiến độ và lớp của học sinh được gộp bằng `getAll` để loại bỏ chuỗi truy vấn N+1.
- Danh sách lớp giáo viên và học sinh dùng cache theo UID trong phiên trình duyệt, hiển thị ngay dữ liệu gần nhất rồi làm mới nền. Phía học sinh bổ sung tự làm mới token khi API trả 401.
- Khảo sát danh mục skill chính thức không thấy skill chuyên biệt cho LMS/course UX; không cài skill gần tên nhưng sai phạm vi. Thiết kế được áp dụng trực tiếp theo mô hình browse → course workspace → resource/progress.
- Kiểm tra: ESLint trên toàn bộ file thay đổi đạt, TypeScript đạt, production build Next.js 16.3.6 bằng Webpack đạt và nhận hai route khóa học mới. Giới hạn: phiên trình duyệt kiểm thử không có đăng nhập nên chưa chạy thao tác dữ liệu thật bằng tài khoản giáo viên/học sinh.

### 28/09/2026 — Sửa lỗi render TikZ dùng bảng màu Hoàng Blue

- Điều tra đề `uDJN8qshiqgMeCoIbSAo`: endpoint TikZ vẫn hoạt động và render mẫu cơ bản thành SVG; 4 hình của đề trả HTTP 400 vì dùng `HBdong`, `HBxam`, `HBson`, `HBcatDam` nhưng khối TikZ tách khỏi preamble không còn khai báo màu.
- Pipeline tự phát hiện các màu Hoàng Blue được sử dụng và gửi đúng `\\definecolor` qua `extra_preamble`. Biên dịch cục bộ bằng `pdflatex` xác nhận cả 4/4 hình của câu 9, 13, lời giải câu 15 và câu 16 thành PDF thành công.
- API đọc nội dung lỗi HTTP từ renderer thay vì chỉ ghi “Bad Request”; màn hình sửa đề chỉ rõ câu nào và phần đề bài/lời giải nào bị lỗi để lần sau có thể chẩn đoán macro hoặc thư viện thiếu.

### 03/10/2026 — Khôi phục đáp án trả lời ngắn và chấm lại bài đã nộp

- Điều tra đề `lC3yxob3W3OlS7DoQ3H2` (“Đề khảo sát chất lượng Lân 1”): nguồn LaTeX mã hóa trên R2 có đủ sáu đáp án `0, 20, 554, 1, 500, 60`, nhưng parser cũ không bỏ qua tham số tùy chọn `[00]` trong cú pháp `\shortans[00]{...}`, khiến Firestore lưu cả sáu `correctAnswer` thành chuỗi rỗng.
- Sửa parser để đọc cả `\shortans{...}`, `\shortans[...]{...}` và `\dapso`; đồng bộ chuẩn hóa đáp án ở API nộp bài để chấm đúng các giá trị có dấu `$`, dấu phẩy thập phân hoặc dấu trừ Unicode.
- Thêm cảnh báo trực quan tại trang tạo/sửa đề, chặn lưu ở cả giao diện và API nếu câu trả lời ngắn còn thiếu đáp án tự động.
- Khôi phục sáu đáp án từ nguồn R2 vào document đề và chấm lại toàn bộ bài đã hoàn thành của đề. Bài `5Qy4oguIh7dAPjsAoBWg` đúng 5/6 câu phần III, điểm tăng từ `5,5` lên `8,0`; dữ liệu được đánh dấu thời điểm và nguyên nhân chấm lại.
- Thêm công cụ vận hành `scripts/repair-exam-short-answers.mjs`, mặc định chạy dry-run và chỉ ghi dữ liệu khi có `--apply`, để phục hồi đáp án từ nguồn LaTeX mã hóa rồi chấm lại nhất quán.
- Kiểm tra: ESLint đạt, TypeScript đạt, production build Next.js 16.3.6 bằng Webpack đạt; dry-run sau cập nhật xác nhận điểm lưu và điểm tính lại cùng bằng `8,0`.

### 04/10/2026 — Kiểm tra điểm đề Kết thúc Chương I và ổn định pipeline bài nộp

- Kiểm tra trực tiếp đề `uDJN8qshiqgMeCoIbSAo` (“[TOÁN 12] Bài kiểm tra kết thúc Chương I”): có 3 bài `COMPLETED`, không có đáp án chuẩn bị thiếu và không có điểm sai lệch khi tính lại. Tổng điểm lần lượt là `7,5`, `9,0`, `9,5`.
- Xác định bảng điểm lớp dùng truy vấn Firestore kết hợp `examId + studentEmail in + status` nhưng `firestore.indexes.json` không có composite index tương ứng; lỗi truy vấn có thể khiến giao diện báo không có kết quả dù submission đã lưu đúng.
- Chuyển bảng điểm lớp sang API máy chủ đã xác thực, trả kèm điểm và thời gian nộp, lọc theo danh sách thành viên bằng email đã chuẩn hóa và vẫn chọn lần làm có điểm cao nhất.
- Bổ sung API khởi tạo và đọc trạng thái bài làm của chính học sinh. Tạo phiên, khôi phục bài `IN_PROGRESS` và đếm số lần làm không còn phụ thuộc truy vấn composite hoặc quyền ghi phía trình duyệt; API chỉ trả dữ liệu thuộc email trong token đăng nhập.
- Thêm công cụ kiểm toán `scripts/audit-submission-pipeline.mjs` để đối chiếu điểm lưu với điểm tính lại và phát hiện thiếu đáp án theo tên đề.
- Kiểm tra: ESLint đạt; production build Next.js 16.3.6 bằng Webpack đạt, bao gồm bước TypeScript.

## 3. Tiến trình Git

Chi tiết từng hash/thời gian/thông điệp: [36 commit](history/git-commits.txt). Nội dung dưới đây tóm tắt theo thông điệp commit, không xác nhận lại mọi diff hoặc deployment.

| Giai đoạn | Nội dung ghi nhận |
| --- | --- |
| 27–28/04 | Khởi tạo, hệ thống LMS, đăng nhập mobile/Safari, Wake Lock, tối ưu bộ nhớ, cấu hình Vercel |
| 29/04 | TikZ/mobile, hydration, tiện ích chấm/hiển thị, nhập P3 và nút dấu trừ |
| 05/05 | Quản lý lớp, drill-down, hồ sơ giáo viên, tìm kiếm tiếng Việt, DevPanel |
| 06/05 | Upload file và thay đổi Header; thông điệp ít chi tiết nên không suy diễn chức năng |
| 08/05 | Macro toán Việt Nam, xử lý lỗi TikZ, lời giải, bảng HTML, PNG/SVG và MIME |
| 14/05 | Link vào lớp, giao đề theo lớp, xuất điểm |
| 19/05 | Thêm/xóa học sinh, xuất bảng điểm, xem thử vai học sinh, cảnh báo rời bài, thư viện calc |
| 21/05 | Sửa link xem bài trong email theo origin request |

Diễn biến cần giữ đúng: thử chuyển bảng thành ảnh ngày 08/05 đã được thay bằng render bảng HTML; đổi MIME SVG đã được tiếp nối bằng xử lý PNG/SVG. Không ghi mọi thử nghiệm trung gian là kiến trúc hiện tại.

## 4. Thay đổi chưa commit tại lúc khảo sát

Không xác định được thời điểm/tác giả chỉ từ working tree; ghi nhận là đã có sẵn trước phiên lập tài liệu.

- Thêm firebase-admin, firebaseAdmin.ts, verifyAuth.ts, firebase.json và firestore.rules.
- API upload dùng Admin SDK; các API có xác thực; một số caller thêm Bearer token.
- Trang chủ lọc đề theo lớp ở client; thêm xóa lớp trong service và giao diện giáo viên.
- Điều chỉnh .gitignore/.npmrc/package lock; một số mục worktree bị đánh dấu xóa; có tài nguyên public chưa theo dõi.
- Đây là trạng thái chưa commit/chưa xác nhận triển khai, không ghi là bản phát hành mới. Không đưa nội dung secrets hoặc tài khoản dịch vụ vào nhật ký.

## 5. Quy ước bổ sung cho phiên tiếp theo

Mỗi phiên thêm một mục; không sửa báo cáo cũ thành “đã thành công” khi chưa có bằng chứng mới. Nếu đính chính, ghi mục đính chính và dẫn mục cũ. Một tính năng chỉ đánh dấu hoàn tất khi có kết quả kiểm tra tương ứng; deployment phải ghi môi trường và phiên bản riêng.

```text
Ngày/giờ và múi giờ:
Task ID / commit / branch:
Yêu cầu và phạm vi:
Hiện trạng đầu phiên:
Thay đổi thực hiện (file/chức năng):
Kiểm tra (lệnh/kịch bản, kết quả, giới hạn):
Trạng thái: đề xuất / đang làm / đã kiểm tra cục bộ / đã triển khai
Vấn đề còn lại và việc tiếp theo:
Quyết định đã được người dùng chấp thuận:
```
