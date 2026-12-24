# -*- coding: utf-8 -*-
import sys, os, io
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import Polygon
import layout as L
out = sys.argv[1]
X0, Y0, X1, Y1, S = 765, 150, 1150, 975, 3
im = Image.open("satellite.png").convert("RGB").crop((X0, Y0, X1, Y1)).resize(((X1-X0)*S, (Y1-Y0)*S), Image.LANCZOS)
ov = Image.new("RGBA", im.size, (0, 0, 0, 0))
d = ImageDraw.Draw(ov)
def F(sz, bold=False):
    for name in (("malgunbd.ttf" if bold else "malgun.ttf"), "malgun.ttf", "arial.ttf"):
        try: return ImageFont.truetype(name, sz)
        except Exception: pass
    return ImageFont.load_default()
def T(pts): return [((x-X0)*S, (y-Y0)*S) for x, y in pts]
PCOL = {"111": (255, 90, 255), "111-1": (120, 255, 120), "111-2": (255, 160, 40), "112": (60, 220, 255), "112-1": (255, 110, 110), "112-2": (255, 215, 0)}
# 필지 경계
for k, p in L.PAR.items():
    d.line(T(p) + [T(p)[0]], fill=PCOL[k] + (255,), width=3)
# 시설
for k, p in L.STRUCT.items():
    d.polygon(T(p), fill=(230, 40, 40, 95), outline=(255, 60, 60, 255))
# 밭 구역 + 구획
res = L.run()
n = 0
for r in res:
    zp = list(r["zone"].exterior.coords)
    d.line(T(zp), fill=(255, 255, 255, 230), width=2)
    # 줄(행) 순서대로 번호: 위→아래, 왼→오른
    plots = sorted(r["plots"], key=lambda g: (round(g.centroid.y / 14), g.centroid.x))
    for g in plots:
        n += 1
        pts = T(list(g.exterior.coords))
        col = (80, 200, 255) if r["pyeong"] == 3 else (255, 235, 60)
        d.polygon(pts, fill=col + (80,), outline=col + (255,))
        c = g.centroid
        d.text(((c.x-X0)*S, (c.y-Y0)*S), str(n), fill=(255, 255, 255, 255), font=F(13, True), anchor="mm", stroke_width=2, stroke_fill=(0, 0, 0, 255))
im = Image.alpha_composite(im.convert("RGBA"), ov)
d = ImageDraw.Draw(im)
# 라벨
LAB = {"112-1": (1010, 172), "112-2": (950, 413), "112": (958, 462), "111-1": (1000, 575), "111-2": (1040, 790), "111": (870, 700)}
for k, (x, y) in LAB.items():
    d.text(((x-X0)*S, (y-Y0)*S), f"{k} ({L.OFFICIAL[k]:,}㎡)", fill=PCOL[k], font=F(20, True), anchor="mm", stroke_width=3, stroke_fill=(0, 0, 0))
SL = {"하우스 A (2동 연결)": (905, 368, "하우스 A"), "하우스 B": (858, 447, "하우스 B"), "하우스 C (긴 하우스)": (883, 630, "하우스 C"), "창고·작업장": (826, 431, "창고"), "관리동·자재": (948, 795, "관리동·자재")}
for k, (x, y, t) in SL.items():
    d.text(((x-X0)*S, (y-Y0)*S), t, fill=(255, 255, 255), font=F(17, True), anchor="mm", stroke_width=3, stroke_fill=(150, 0, 0))
for r in res:
    c = r["zone"].representative_point()
    zx = {"1": (862, 186), "2": (975, 196), "3": (878, 300), "4": (1000, 400), "5": (962, 498), "6": (992, 532), "7": (1000, 660), "8": (1000, 946)}[r["id"]]
    d.text(((zx[0]-X0)*S, (zx[1]-Y0)*S), f"밭{r['id']} · {r['pyeong']}평 {len(r['plots'])}구획", fill=(255, 255, 255), font=F(17, True), anchor="mm", stroke_width=3, stroke_fill=(0, 0, 0))
# 제목·범례·축척
W, H = im.size
d.rectangle([0, 0, W, 78], fill=(0, 0, 0, 200))
c3 = sum(len(r["plots"]) for r in res if r["pyeong"] == 3)
d.text((14, 8), f"여월농장 가상 구획 배치 — 5평 {n - c3}개 + 3평 {c3}개 = {n}구획", fill=(255, 255, 255), font=F(26, True))
d.text((14, 46), "5평 3.0×5.5m · 3평 3.0×3.3m · 구획 사이 0.5m · 줄 사이 1.0m · 위쪽이 북", fill=(230, 230, 230), font=F(17))
bx, by = W - 300, H - 40
d.rectangle([bx - 14, by - 34, W - 10, H - 8], fill=(0, 0, 0, 190))
d.line([(bx, by), (bx + 20 / L.M * S, by)], fill=(255, 255, 255), width=4)
d.text((bx, by - 28), "20 m", fill=(255, 255, 255), font=F(17, True))
d.rectangle([10, H - 146, 330, H - 8], fill=(0, 0, 0, 190))
d.rectangle([22, H - 134, 46, H - 118], fill=(80, 200, 255)); d.text((56, H - 138), "3평 구획 (10만 원)", fill=(255, 255, 255), font=F(16))
d.rectangle([22, H - 106, 46, H - 90], fill=(255, 235, 60), outline=(255, 240, 0)); d.text((56, H - 110), "5평 구획 (15만 원)", fill=(255, 255, 255), font=F(16))
d.rectangle([22, H - 80, 46, H - 64], fill=(230, 40, 40), outline=(255, 60, 60)); d.text((56, H - 84), "비닐하우스·창고 (제외)", fill=(255, 255, 255), font=F(16))
d.line([(22, H - 46), (46, H - 46)], fill=(255, 255, 255), width=2); d.text((56, H - 58), "밭 구역 경계", fill=(255, 255, 255), font=F(16))
d.text((22, H - 32), "색 선 = 필지 경계 (지적편집도 기준)", fill=(255, 255, 255), font=F(16))
im.convert("RGB").save(out, quality=92)
print(out, im.size, n)
