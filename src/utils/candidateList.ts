import type { StudentRow } from "@/components/classroom/ClassStudents";

/** Danh sách SBD của lớp. Tên cột đúng như phần mềm chấm phiếu đọc được, nên tải lên đó dùng ngay. */
export async function downloadCandidateList(className: string, students: StudentRow[]): Promise<void> {
  const { default: writeExcelFile } = await import("write-excel-file/universal");
  const header = ["STT", "SBD", "Họ và tên", "Lớp"].map((value) => ({ value, fontWeight: "bold" as const }));
  const rows = students.map((student, index) => [student.roll ?? index + 1, student.number ?? "", student.fullName, className]);
  const blob = await writeExcelFile([header, ...rows], { sheet: "Danh sách SBD", columns: [6, 12, 30, 16].map((width) => ({ width })) }).toBlob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `so-bao-danh-${className}.xlsx`.replace(/\s+/g, "_");
  link.click();
  URL.revokeObjectURL(url);
}
