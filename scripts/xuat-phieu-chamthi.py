"""Xuất phiếu của chamthi.hoclieutot.com cho bản thử tô phiếu: hình SVG + toạ độ ô (theo tỉ lệ 0..1).
Chỉ ĐỌC mã của app chấm. Chạy:  python3 -B scripts/xuat-phieu-chamthi.py "<thư mục app chấm>"
"""
import json, sys
from pathlib import Path
import fitz
APP, ROOT = Path(sys.argv[1]).resolve(), Path(__file__).resolve().parent.parent
sys.path.insert(0, str(APP))
import a5_layout as A  # noqa: E402
from sheet_a5 import MM  # noqa: E402
from sheet_maker import _fit, make_sheets, template  # noqa: E402

out = {}
def save(sid, ten, counts, bubbles, r, make, doi):
    """doi(trang) -> (tỉ lệ, dời x, dời y): toạ độ mẫu ra điểm trên trang PDF thật (trang có lề/cắt vài điểm so với mẫu)."""
    for brand in ("hlt", "royal"):
        page = fitz.open(stream=make(brand), filetype="pdf")[0]
        (ROOT / "public/phieu" / f"{brand}-{sid}.svg").write_text(page.get_svg_image(text_as_path=True), encoding="utf-8")
    W, H = page.rect.width, page.rect.height
    k, ox, oy = doi(page.rect)
    out[sid] = {"ten": ten, "counts": counts, "ratio": round(W / H, 5),
                "bubbles": [[b["sec"], b["key"], b["lab"], round((b["x"] * k + ox) / W, 5), round((b["y"] * k + oy) / H, 5),
                             round((b.get("r") or r) * k / W, 5)] for b in bubbles]}
for mau, c in A.MAU.items():
    save(f"a5n-{mau}", "A5 ngang " + A.name(mau), list(c), A.layout(mau)["bubbles"], A.R,
         lambda b, m=mau: make_sheets(b, "a5n", None, {}, m, "thuong"), lambda _: (MM, 0, 0))
t = template()
save("a4", "A4 – mẫu 40 câu", [40, 8, 6], t["bubbles"], 4.193, lambda b: make_sheets(b, "a4"), _fit)
toan = [b for b in t["bubbles"] if not (b["sec"] == "P1" and int(b["key"]) > 12) and not (b["sec"] == "P2" and int(b["key"][:-1]) > 4)]
save("toan", "A4 – riêng môn Toán", [12, 4, 6], toan, 4.193, lambda b: make_sheets(b, "toan"), _fit)
(ROOT / "src/lib/toPhieu/phieu.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
