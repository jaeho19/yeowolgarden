# 홈 개선 (2026-12-24)

| 파일 | 내용 |
|---|---|
| `index.html`, `a.html`, `b.html` | 비교 화면과 시안 두 가지. 운영자가 '나'(`b.html`)를 골랐다 |
| `sources.zip` | 첫 화면 '농장 전경' 영상, 새 약도, 농장 사진을 만든 소스 |

운영자 결정: '나'안으로 하되 오른쪽 사진은 3D와 타임랩스로 바꾼다. 그 그림은 인위적이지 않고 자연스러워야 한다. '역에서 걸어오는 길' 영상 오른쪽 위에는 키맵을 둔다. 갤러리 문구는 비교 화면의 제안대로 고친다. 현수막이 보이는 정문 사진 두 장은 뺀다.

## 농장 전경 영상 다시 만들기 (`sources.zip` 의 `natural/`)

첫 화면 그림은 세 번 바뀌었다. 한 칸짜리 텃밭 모형(Blender) → 농장 전경(Three.js) → 지금의 농장 전경(Blender). 앞의 전경은 공처럼 둥근 나무와 매끈한 땅 때문에 인위적으로 보인다는 운영자 의견(2026-12-24)이 있어, 나무·풀·흙을 실물 스캔 자료로 바꾸고 하늘에는 실제 하늘 사진을 썼다. 보는 자리도 26m 높이에서 숲 가장자리의 7m 높이로 낮췄다. 모두 무료 도구다. Blender 4.5(휴대판), Python(numpy, opencv), ffmpeg.

1. `natural/get.py`: 재료를 `ph/` 에 내려받는다(약 1.4GB). Poly Haven(polyhaven.com)의 CC0 자료라 출처를 적지 않아도 되지만 여기 남긴다. 나무 `tree_small_02`, `jacaranda_tree`, `island_tree_01`, `island_tree_02`, 덤불 `shrub_01`, `shrub_02`, `didelta_spinosa`, 풀 `grass_medium_01`, `grass_bermuda_01`, `weed_plant_02`, `nettle_plant`, `dandelion_01`, 땅 `farm_soil`, `dry_ground_01`, `raked_dirt`, `leafy_grass`, `forrest_ground_01`, 하늘 `kloofendal_48d_partly_cloudy_puresky`
2. `pano/prep.py`: 부지 도형(신청 지도와 같은 좌표)과 높이 자료로 땅과 숲 자리를 계산해 `pano/pano.npz` 를 만든다. `natural/nat.py` 는 옆 폴더 `../pano`, `../dio/geo` 를 읽는다. 비닐하우스와 작물을 놓는 코드는 `pano/pano.py` 에서 가져다 쓴다
3. 시험 장면: `bash go.sh <폴더> 7.05,10.6 960 720 24`. 숫자는 달(7.05는 7월 초), 가로, 세로, 샘플. 보는 자리와 빛은 `CAM`, `SUN` 환경 변수로 바꿔 볼 수 있다
4. 하늘 한 바퀴: `blender -b --factory-startup -P nat.py -- skyeq <폴더 b3> 5760 2880 4`
5. 전체: `STEP=6 blender ... nat.py -- loop <폴더 f1> 0 336 336 1440 1080 24` 와 `... 3 336 ...` 을 차례로 돌린다(3장 간격 112장). RX 7800 XT 로 25분쯤 걸린다. 이미 있는 장은 건너뛴다
6. `python fin.py f1 out1`: 사이 장면을 채우고, 하늘을 천천히 흘리고, 11월에서 4월로 넘어가는 장면을 겹쳐 이어 1440px, 960px 영상을 만든다. 첫 장면 그림은 1920px 로 따로 뽑아 `poster.py` 로 하늘과 합친다

구획 125개와 시설은 실제 자리이고 언덕은 실제 높이다. 나무 하나하나의 자리와 나무 종류, 작물 종류는 지어낸 것이라 그림 아래에 '실제 모습과 조금 다를 수 있습니다'라고 적었다. 카메라 앞을 가리는 나무는 걷어 내고 그 자리를 풀밭으로 두었다.
작물이 자라는 때는 `pano/pano.py` 의 `CAL` 에 있다. 재배 규칙에 맞춰 덩굴 작물, 키 큰 작물, 비닐 멀칭은 넣지 않는다.
시작하는 달과 길이를 바꾸면 `lib/farm-film.ts` 도 같이 고치고, 파일 이름을 새로 짓는다(1년 캐시).

`pano/` 의 `app.js`, `render.cjs`, `go.sh`, `opt.json`, `finish.py` 는 앞서 쓰던 Three.js 전경의 소스이고 `dio/` 는 한 칸짜리 텃밭 모형의 소스다. 화면에는 쓰지 않는다.

## 약도 (`map/`)

`map.py` 가 높이 자료로 언덕(`map.json`)을 만들고, `osm.py` 가 건물과 길 이름(OpenStreetMap)을 `osm.json` 에 받고, `gen.py` 가 셋을 모아 `lib/walk-map.ts` 를 쓴다.

2026-12-24에 운영자가 “등고선은 알겠는데 그 위의 내용이 잘 이해가 안 된다, 도로를 회색으로” 라고 해서 다시 그렸다. 등고선을 빼고 도로를 테두리 있는 회색 면으로 바꾸었다. 역과 5번 출구, 횡단보도, 사거리, 길 이름, 경찰서와 아파트에 이름을 붙이고 아래에 범례를 두었다. 출구와 길의 위치는 카카오맵과 견주어 확인했다. 길을 찾는 데 쓰이지 않는 막다른 길은 뺐다.

## 농장 사진 (`photo/`)

원본(`사진/`)을 Real-ESRGAN(무료, `realesrgan-x4plus`)으로 4배 키운 것과 원본을 68:32 로 섞고, 그늘과 색을 다듬은 뒤 자른다(`grade.py`, 다시 다듬은 두 장은 `grade2.py`). 물건을 지우거나 그려 넣지 않았다. 결과는 `public/photos/`, 목록은 `lib/photos.ts`.
