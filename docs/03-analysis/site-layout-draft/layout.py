# -*- coding: utf-8 -*-
"""여월농장 가상 구획 배치 (초안). 좌표 단위: 카카오맵 레벨1 화면 픽셀, 1px = 0.25m."""
import sys, os, json, math, io
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
from shapely.geometry import Polygon, box, Point
from shapely import affinity
from parcels import PARCELS

M = 0.25                      # m per px
PY = 3.3058                   # m2 per 평
PLOT_W, PLOT_H = 3.0, 5.5     # 5평 구획 3.0m x 5.5m = 16.5m2
SMALL_W, SMALL_H = 3.0, 3.3   # 3평 구획 3.0m x 3.3m = 9.9m2 (운영자 2026-12-08)
# 3평으로 나누는 밭. 모양이 들쭉날쭉해 작은 구획이 훨씬 잘 들어간다(12→24, 6→11, 5→11).
# 나머지 밭은 5평. 5평이 더 많게 (운영자 2026-12-08: 3평 46, 5평 79)
SMALL_ZONES = {"1", "3", "4"}
GAP_SIDE, GAP_END = 0.5, 1.0  # 구획 사이 통로 0.5m, 줄 사이 통로 1.0m
INSET = 0.5                   # 밭 가장자리 여유

OFFICIAL = {"111": 2429, "111-1": 674, "111-2": 770, "112": 1580, "112-1": 3324, "112-2": 1048}
PAR = {"111": PARCELS["111"], "111-1": PARCELS["111-U"], "111-2": PARCELS["111-L"],
       "112": PARCELS["112"], "112-1": PARCELS["112-1"], "112-2": PARCELS["112-2"]}

# 비닐하우스·시설 (위성 사진에서 읽은 바닥 면)
STRUCT = {
 "하우스 A (2동 연결)": [(854,370),(941,320),(963,370),(875,418)],
 "하우스 B":            [(801,461),(906,405),(919,432),(814,489)],
 "하우스 C (긴 하우스)": [(812,503),(878,520),(955,758),(903,768)],
 "창고·작업장":          [(801,417),(852,417),(852,445),(801,445)],
 "관리동·자재":          [(915,765),(950,765),(992,803),(992,820),(931,815),(920,800)],
}
# 현재 밭으로 쓰는(트여 있는) 구역
ZONES = [
 ("1", "112-1", "윗밭 서쪽",   [(828,198),(898,198),(898,301),(848,301),(848,275),(828,275)]),
 ("2", "112-1", "윗밭 동쪽",   [(906,210),(1005,206),(1035,240),(1045,265),(1070,272),(1072,300),(1030,314),(906,306)]),
 ("3", "112-2", "하우스 북쪽",  [(834,304),(940,310),(940,318),(856,366),(840,358)]),
 ("4", "112-2", "하우스 동쪽",  [(962,312),(1029,315),(1017,392),(968,388)]),
 ("5", "112",   "하우스 B 아래", [(872,462),(915,440),(935,445),(945,480),(940,510),(925,535),(912,553),(898,537),(880,520),(850,508),(852,472)]),
 ("6", "111-1", "긴 하우스 동쪽(위)", [(912,556),(956,510),(962,520),(970,560),(975,600),(978,621),(940,645),(922,639),(911,629),(909,600)]),
 ("7", "111-2", "긴 하우스 동쪽(아래)", [(921,689),(983,665),(1004,738),(985,765),(972,771),(960,747),(925,710)]),
 ("8", "111",   "남쪽 빈 밭",   [(946,836),(980,827),(1000,821),(1020,835),(1034,853),(1042,882),(1057,917),(1022,933),(1000,929),(962,912),(940,868)]),
]
TANK = Point(993, 359).buffer(7)   # 112-2 동쪽 밭의 물탱크

def fit(poly, w, h, gs, ge):
    """poly 안에 w x h 구획을 격자로 최대한 배치. 반환: 구획 Polygon 목록"""
    best = []
    mrr = poly.minimum_rotated_rectangle
    xs, ys = mrr.exterior.coords.xy
    base = math.degrees(math.atan2(ys[1]-ys[0], xs[1]-xs[0]))
    c = poly.centroid
    for ang in (base, base + 90):
        rp = affinity.rotate(poly, -ang, origin=c)
        minx, miny, maxx, maxy = rp.bounds
        for (pw, ph, sx, sy) in ((w, h, gs, ge), (h, w, ge, gs)):
            px, py = pw + sx, ph + sy
            ox = 0.0
            while ox < px:
                oy = 0.0
                while oy < py:
                    rects = []
                    x = minx - px + ox
                    while x < maxx:
                        y = miny - py + oy
                        while y < maxy:
                            r = box(x, y, x + pw, y + ph)
                            if rp.contains(r): rects.append(r)
                            y += py
                        x += px
                    if len(rects) > len(best):
                        best = [affinity.rotate(r, ang, origin=c) for r in rects]
                    oy += 2
                ox += 2
    return best

def run(gs=GAP_SIDE, ge=GAP_END, small_zones=SMALL_ZONES):
    out = []
    for zid, par, name, pts in ZONES:
        z = Polygon(pts).intersection(Polygon(PAR[par]))
        if zid == "4": z = z.difference(TANK)
        zin = z.buffer(-INSET / M)
        if zin.geom_type == "MultiPolygon": zin = max(zin.geoms, key=lambda g: g.area)
        small = zid in small_zones
        w, h = (SMALL_W, SMALL_H) if small else (PLOT_W, PLOT_H)
        plots = fit(zin, w / M, h / M, gs / M, ge / M)
        out.append({"id": zid, "parcel": par, "name": name, "zone": z, "plots": plots,
                    "pyeong": 3 if small else 5, "plotArea": w * h})
    return out

if __name__ == "__main__":
    res = run()
    scale = None
    print("== 필지별 (도면 계산 면적 / 공부상) ==")
    tot_calc = 0
    for k in ["111", "111-1", "111-2", "112", "112-1", "112-2"]:
        a = Polygon(PAR[k]).area * M * M; tot_calc += a
        print(f"{k:6s} {a:7.0f} / {OFFICIAL[k]}  ({a/OFFICIAL[k]*100:.1f}%)")
    print(f"합계   {tot_calc:7.0f} / {sum(OFFICIAL.values())}")
    print("== 시설 ==")
    allpar = None
    from shapely.ops import unary_union
    allpar = unary_union([Polygon(p) for p in PAR.values()])
    st_tot = 0
    for k, p in STRUCT.items():
        g = Polygon(p); a = g.area * M * M; ain = g.intersection(allpar).area * M * M; st_tot += ain
        per = {q: round(g.intersection(Polygon(PAR[q])).area * M * M) for q in PAR if g.intersection(Polygon(PAR[q])).area > 4}
        print(f"{k:14s} {a:6.0f} m2 (6필지 안 {ain:.0f})  {per}")
    print(f"시설 합계(6필지 안) {st_tot:.0f}")
    print("== 밭 구역 ==")
    zt = 0; pt = 0
    for r in res:
        a = r["zone"].area * M * M; zt += a; pt += len(r["plots"])
        print(f"{r['id']} {r['parcel']:6s} {r['name']:12s} {a:6.0f} m2 ({a/PY:5.0f}평)  {r['pyeong']}평 구획 {len(r['plots']):3d}  효율 {len(r['plots'])*r['plotArea']/a*100:.0f}%")
    print(f"밭 합계 {zt:.0f} m2 ({zt/PY:.0f}평)  구획 합계 {pt}")
    print({size: sum(len(r['plots']) for r in res if r['pyeong'] == size) for size in (3, 5)})
    byp = {}
    for r in res:
        d = byp.setdefault(r["parcel"], [0, 0]); d[0] += r["zone"].area * M * M; d[1] += len(r["plots"])
    print({k: (round(v[0]), v[1]) for k, v in byp.items()})
    # 통로를 좁히거나 넓힌 경우
    for (gs, ge, lab) in ((0.4, 0.8, "통로 좁게 0.4/0.8m"), (0.6, 1.2, "통로 넓게 0.6/1.2m")):
        n = sum(len(r["plots"]) for r in run(gs=gs, ge=ge))
        print(lab, n)
    json.dump({"unit": "px (kakao level1, 0.25 m/px), origin = screenshot top-left",
               "parcels": PAR, "structures": STRUCT,
               "zones": [{"id": r["id"], "parcel": r["parcel"], "name": r["name"], "pyeong": r["pyeong"], "polygon": [list(map(lambda v: round(v, 1), c)) for c in r["zone"].exterior.coords[:-1]],
                          "plots": [[list(map(lambda v: round(v, 1), c)) for c in p.exterior.coords[:-1]] for p in r["plots"]]} for r in res]},
              open("site-geometry.json", "w", encoding="utf-8"), ensure_ascii=False)
