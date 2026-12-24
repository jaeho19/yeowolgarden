# -*- coding: utf-8 -*-
"""가상 구획 배치(픽셀 좌표)를 경위도로 바꿔 data/site/site-2027.json 을 만든다.

사용: python scripts/site/build-geojson.py            (보관해 둔 지적도 경계 사용)
      python scripts/site/build-geojson.py --refresh  (브이월드에서 경계를 다시 받음)

- 지적도 경계는 브이월드 2D데이터 API(LP_PA_CBND_BUBUN)에서 받는다. 키는 .env.local 의
  NEXT_PUBLIC_VWORLD_KEY 에서 읽는다. 받은 경계는 data/site/cadastral-2027.json 에 보관한다.
- 픽셀 → 미터 변환은 6필지 중심점으로 닮음 변환(이동·회전·축척, 뒤집힘 허용)을 맞춘다.
- 구획 번호는 밭 1부터 차례로, 밭 안에서는 줄(북→남 또는 서→동) 순서로 매긴다.
필요: numpy, shapely
"""
import io
import json
import math
import os
import re
import sys
import urllib.parse
import urllib.request

import numpy as np
from shapely.geometry import Polygon, shape
from shapely.ops import unary_union

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
SRC = os.path.join(ROOT, "docs", "03-analysis", "site-layout-draft", "site-geometry.json")
CADASTRAL = os.path.join(ROOT, "data", "site", "cadastral-2027.json")
OUT = os.path.join(ROOT, "data", "site", "site-2027.json")
ENV = os.path.join(ROOT, ".env.local")

SEASON_YEAR = 2027
DOMAIN = "yeowolfarm.netlify.app"
LAT0, LON0 = 37.5138, 126.7935           # 농장 중심 (로컬 미터 좌표의 원점)
MX = 111320.0 * math.cos(math.radians(LAT0))
MY = 110574.0
PARCELS = ["111", "111-1", "111-2", "112", "112-1", "112-2"]
CORP = {"111": "KJFARM", "111-1": "KJFARM", "111-2": "KJFARM",
        "112": "HOJEONG", "112-1": "HOJEONG", "112-2": "HOJEONG"}
# 3평 46 + 5평 79 (운영자 2026-12-08). 밭 1·3·4가 3평이다(docs/03-analysis/site-layout-draft/layout.py)
EXPECTED = {"total": 125, "HOJEONG": 87, "KJFARM": 38, "3": 46, "5": 79}
# 구획 면적(㎡)의 허용 범위. 3평 3.0×3.3m = 9.9㎡, 5평 3.0×5.5m = 16.5㎡
AREA_RANGE = {3: (9.4, 10.4), 5: (15.5, 17.5)}


def to_m(lon, lat):
    return ((lon - LON0) * MX, (lat - LAT0) * MY)


def to_lnglat(x, y):
    return [round(LON0 + x / MX, 7), round(LAT0 + y / MY, 7)]


def fetch_cadastral():
    key = re.search(r"^NEXT_PUBLIC_VWORLD_KEY=(.+)$", open(ENV, encoding="utf-8").read(), re.M).group(1).strip()
    box = (LON0 - 0.0030, LAT0 - 0.0030, LON0 + 0.0030, LAT0 + 0.0030)
    query = urllib.parse.urlencode({
        "service": "data", "request": "GetFeature", "data": "LP_PA_CBND_BUBUN", "key": key,
        "domain": DOMAIN, "format": "json", "geometry": "true", "attribute": "true",
        "crs": "EPSG:4326", "size": "1000", "page": "1", "geomFilter": "BOX(%f,%f,%f,%f)" % box,
    })
    req = urllib.request.Request("https://api.vworld.kr/req/data?" + query, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        resp = json.loads(r.read())["response"]
    if resp.get("status") != "OK":
        raise SystemExit("브이월드 응답 오류: %s" % resp.get("error"))
    found = {}
    for f in resp["result"]["featureCollection"]["features"]:
        p = f["properties"]
        jibun = re.sub(r"[^0-9-]", "", p.get("jibun", ""))
        if "여월동" in (p.get("addr") or "") and jibun in PARCELS:
            found[jibun] = {"jibun": jibun, "pnu": p.get("pnu"), "addr": p.get("addr"), "geometry": f["geometry"]}
    missing = [k for k in PARCELS if k not in found]
    if missing:
        raise SystemExit("지적도에서 찾지 못한 지번: %s" % missing)
    os.makedirs(os.path.dirname(CADASTRAL), exist_ok=True)
    json.dump({"source": "브이월드 연속지적도 LP_PA_CBND_BUBUN", "parcels": [found[k] for k in PARCELS]},
              open(CADASTRAL, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("지적도 경계를 받아 보관함:", os.path.relpath(CADASTRAL, ROOT))


def load_cadastral():
    data = json.load(open(CADASTRAL, encoding="utf-8"))
    out = {}
    for p in data["parcels"]:
        g = shape(p["geometry"])
        polys = list(g.geoms) if g.geom_type == "MultiPolygon" else [g]
        out[p["jibun"]] = [Polygon([to_m(x, y) for x, y in poly.exterior.coords]) for poly in polys]
    return out


def fit_similarity(a, b):
    """b ≈ s * R * a + t 인 s, R, t (뒤집힘 허용, Umeyama)."""
    a, b = np.array(a, dtype=float), np.array(b, dtype=float)
    mu_a, mu_b = a.mean(0), b.mean(0)
    a0, b0 = a - mu_a, b - mu_b
    u, sv, vt = np.linalg.svd(a0.T @ b0 / len(a))
    best = None
    for flip in (1.0, -1.0):
        d = np.diag([1.0, flip])
        rot = vt.T @ d @ u.T
        s = float((sv * np.diag(d)).sum() / (a0 ** 2).sum() * len(a))
        t = mu_b - s * rot @ mu_a
        res = np.linalg.norm((s * (rot @ a.T)).T + t - b, axis=1)
        if best is None or res.mean() < best[3].mean():
            best = (s, rot, t, res)
    return best


def number_zone(polys):
    """밭 하나의 구획들을 줄 순서로 정렬한 인덱스 목록을 돌려준다.

    구획의 긴 변 방향(v)으로 줄이 나뉘고, 짧은 변 방향(u)으로 옆 구획이 이어진다.
    """
    if len(polys) == 1:
        return [0]
    xs, ys = polys[0].exterior.coords.xy
    edges = [np.array([xs[i + 1] - xs[i], ys[i + 1] - ys[i]]) for i in range(4)]
    long_edge = max(edges, key=lambda e: float(np.linalg.norm(e)))
    v = long_edge / np.linalg.norm(long_edge)
    u = np.array([-v[1], v[0]])
    # 번호가 북→남, 서→동으로 늘도록 방향을 맞춘다 (y는 북쪽이 +)
    if abs(v[1]) >= abs(v[0]):
        if v[1] > 0:
            v = -v
    elif v[0] < 0:
        v = -v
    if abs(u[0]) >= abs(u[1]):
        if u[0] < 0:
            u = -u
    elif u[1] > 0:
        u = -u
    cents = np.array([p.centroid.coords[0] for p in polys])
    cu, cv = cents @ u, cents @ v
    order = sorted(range(len(polys)), key=lambda i: cv[i])
    rows, current = [], [order[0]]
    for i in order[1:]:
        if cv[i] - cv[current[-1]] > 3.0:   # 줄 간격은 6.5m, 같은 줄 안의 차이는 0에 가깝다
            rows.append(current)
            current = [i]
        else:
            current.append(i)
    rows.append(current)
    return [i for row in rows for i in sorted(row, key=lambda k: cu[k])]


def feature(kind, poly, **props):
    ring = [to_lnglat(x, y) for x, y in poly.exterior.coords]
    return {"type": "Feature", "properties": {"kind": kind, **props},
            "geometry": {"type": "Polygon", "coordinates": [ring]}}


def main():
    if "--refresh" in sys.argv or not os.path.exists(CADASTRAL):
        fetch_cadastral()
    cad = load_cadastral()
    src = json.load(open(SRC, encoding="utf-8"))

    a = [Polygon(src["parcels"][k]).centroid.coords[0] for k in PARCELS]
    b = [unary_union(cad[k]).centroid.coords[0] for k in PARCELS]
    s, rot, t, res = fit_similarity(a, b)
    angle = math.degrees(math.atan2(rot[1, 0], rot[0, 0]))
    print("축척 %.4f m/px | 회전 %.2f° | 중심점 오차 평균 %.2f m, 최대 %.2f m" % (s, angle, res.mean(), res.max()))
    if not (0.24 < s < 0.26) or res.max() > 2.0:
        raise SystemExit("변환이 예상 범위를 벗어남. 원본 좌표나 지적도를 확인할 것")

    def px_poly(points):
        return Polygon([tuple(s * (rot @ np.array(pt, dtype=float)) + t) for pt in points])

    for k in PARCELS:
        mine, real = px_poly(src["parcels"][k]), unary_union(cad[k])
        print("  %-6s 겹침 %.3f" % (k, mine.intersection(real).area / mine.union(real).area))

    features = []
    for k in PARCELS:
        for poly in cad[k]:
            features.append(feature("parcel", poly, parcel=k, corp=CORP[k]))
    for name in sorted(src["structures"]):
        features.append(feature("structure", px_poly(src["structures"][name]), name=name))

    all_parcels = unary_union([p for k in PARCELS for p in cad[k]]).buffer(1.5)
    number, counts = 0, {"HOJEONG": 0, "KJFARM": 0, "3": 0, "5": 0}
    for zone in sorted(src["zones"], key=lambda z: int(z["id"])):
        zone_id, parcel, pyeong = int(zone["id"]), zone["parcel"], int(zone["pyeong"])
        features.append(feature("zone", px_poly(zone["polygon"]), zone=zone_id, parcel=parcel, name=zone["name"],
                                pyeong=pyeong))
        polys = [px_poly(p) for p in zone["plots"]]
        for i in number_zone(polys):
            number += 1
            if not all_parcels.contains(polys[i]):
                raise SystemExit("구획 %d 이 6필지 밖으로 나감" % number)
            low, high = AREA_RANGE[pyeong]
            if not (low < polys[i].area < high):
                raise SystemExit("구획 %d (%d평) 의 면적이 이상함: %.2f m2" % (number, pyeong, polys[i].area))
            counts[CORP[parcel]] += 1
            counts[str(pyeong)] += 1
            features.append(feature("plot", polys[i], plotNumber=number, zone=zone_id, parcel=parcel,
                                    corp=CORP[parcel], pyeong=pyeong))
        print("  밭 %d (%s, %s): %d평 구획 %d개, 번호 %d~%d" % (zone_id, parcel, zone["name"], pyeong, len(polys), number - len(polys) + 1, number))

    got = {"total": number, **counts}
    print("구획 합계:", got)
    if got != EXPECTED:
        raise SystemExit("구획 수가 예상(%s)과 다름" % EXPECTED)

    out = {"type": "FeatureCollection", "seasonYear": SEASON_YEAR,
           "source": "docs/03-analysis/site-layout-draft/site-geometry.json + 브이월드 연속지적도",
           "features": features}
    json.dump(out, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print("저장:", os.path.relpath(OUT, ROOT), "(%d bytes)" % os.path.getsize(OUT))


if __name__ == "__main__":
    main()
