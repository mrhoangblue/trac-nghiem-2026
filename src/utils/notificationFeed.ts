/** Chia thông báo theo việc: cần làm, tin mới, đã xem. */
const WORK_ORDER = ["assignment_due", "exam_new", "assignment_new", "essay_review_needed", "join_request"];

export interface FeedItem { id: string; type: string; read: boolean; url: string }
export interface FeedSection<T> { key: "work" | "news" | "seen"; title: string; items: T[] }

export function feedSections<T extends FeedItem>(items: T[]): FeedSection<T>[] {
  const work = items.filter((item) => !item.read && WORK_ORDER.includes(item.type));
  // Bài sắp hết hạn lên đầu; các việc khác giữ thứ tự mới trước.
  work.sort((a, b) => Number(b.type === "assignment_due") - Number(a.type === "assignment_due"));
  const sections: FeedSection<T>[] = [
    { key: "work", title: "Cần làm", items: work },
    { key: "news", title: "Tin mới", items: items.filter((item) => !item.read && !WORK_ORDER.includes(item.type)) },
    { key: "seen", title: "Đã xem", items: items.filter((item) => item.read) },
  ];
  return sections.filter((section) => section.items.length > 0);
}

/** Đang mở đúng trang mà thông báo dẫn tới (cùng đường dẫn, đủ các tham số như tab; "bai" chỉ để cuộn tới bài). */
export function isPageOfNotice(url: string, pathname: string, search: string): boolean {
  const [path, query = ""] = url.split("?");
  if (path === "/" || path !== pathname) return false;
  const current = new URLSearchParams(search);
  return [...new URLSearchParams(query)].every(([key, value]) => key === "bai" || current.get(key) === value);
}
