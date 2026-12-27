import { matchesSearch } from "@/utils/examCatalog";

/** Cú chỉ trả lời cách dùng web, từ các câu soạn sẵn. Không giải bài, không trò chuyện tự do. */
export const PET_HELP: ReadonlyArray<{ q: string; a: string; href?: string; go?: string }> = [
  { q: "Làm sao để có hạt cho cú?", a: "Nộp một bài tập được 1 hạt, nộp một đề được 1 hạt, làm đúng 3 câu ở Luyện câu sai được 1 hạt. Mỗi ngày tối đa 3 hạt.", href: "/student/luyen-lai", go: "Luyện câu sai" },
  { q: "Nộp bài tập bằng cách nào?", a: "Vào lớp, mở tab Bài tập, chọn bài rồi chụp ảnh hoặc chọn tệp PDF. Tối đa 10 trang.", href: "/student/classes", go: "Mở lớp học" },
  { q: "Em lỡ thoát khi đang làm bài thì sao?", a: "Mở lại đề đó. Các câu đã chọn vẫn còn, nhưng đồng hồ vẫn chạy nên em vào lại sớm nhé.", href: "/", go: "Xem bài đang làm" },
  { q: "Xem lời giải ở đâu?", a: "Vào Kết quả rồi bấm vào bài. Có đề giáo viên hẹn ngày công bố, tới lúc đó lời giải mới hiện.", href: "/student/history", go: "Mở Kết quả" },
  { q: "Vì sao bài của em chưa có điểm?", a: "Đề có phần tự luận phải chờ chấm. Chấm xong em sẽ nhận thông báo ở chuông.", href: "/student/history", go: "Mở Kết quả" },
  { q: "Vì sao bài học bị khóa?", a: "Mục trước chưa xong, hoặc bài kiểm tra trước chưa đạt điểm yêu cầu. Dưới tên mục có ghi cần làm gì.", href: "/student/classes", go: "Mở lớp học" },
  { q: "Em muốn hỏi thầy cô về bài học", a: "Mở bài học đó, vào phần Hỏi đáp rồi viết câu hỏi. Đang xem video thì gắn được đúng phút em chưa hiểu.", href: "/student/classes", go: "Mở lớp học" },
  { q: "Vào lớp mới bằng mã lớp", a: "Mở Lớp học, bấm Vào lớp khác rồi nhập mã giáo viên gửi. Giáo viên duyệt xong là vào được.", href: "/student/classes", go: "Mở lớp học" },
  { q: "Chữ trong đề nhỏ quá", a: "Vào Tài khoản, mục Học tập, chọn cỡ chữ lớn hơn.", href: "/tai-khoan?tab=study", go: "Mở Tài khoản" },
  { q: "Ẩn tên em trên bảng xếp hạng", a: "Vào Tài khoản, mục Học tập, bật Ẩn tên trên bảng xếp hạng lớp.", href: "/tai-khoan?tab=study", go: "Mở Tài khoản" },
  { q: "Đưa web ra màn hình chính điện thoại", a: "Có hướng dẫn riêng cho iPhone và Android.", href: "/cai-app", go: "Xem hướng dẫn" },
  { q: "Tắt cú ở trang Hôm nay", a: "Vào Tài khoản, mục Học tập, tắt Hiện cú ở trang Hôm nay. Hạt và đồ của cú vẫn còn.", href: "/tai-khoan?tab=study", go: "Mở Tài khoản" },
];

export const findHelp = (query: string) => (query.trim() ? PET_HELP.filter((item) => matchesSearch(`${item.q} ${item.a}`, query)) : PET_HELP);
