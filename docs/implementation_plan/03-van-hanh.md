# 03 · Sổ tay tái lập trên máy phát triển

[Chỉ mục](README.md) · [Nguồn dữ liệu](04-du-lieu.md)

Các lệnh dưới đây dành cho vòng triển khai sau, chạy từ gốc repo trên macOS hoặc Linux. Dùng bản sao làm việc tách biệt, nhất là khi dựng thành phố. Windows dùng môi trường Python tương ứng, đặt biến trong PowerShell và dừng Vite khi thay thư mục. Tại mốc khảo sát không thấy `.env.example` và `.node-version` ở gốc. Dùng hướng dẫn dưới đây thay cho tham chiếu tới hai tệp đó.

## 1. Chơi và kiểm tra bản có sẵn

Dùng Node.js ≥22 theo [README gốc](../../README.md), npm, Git và trình duyệt WebGL2. Ghi chính xác phiên bản đã dùng và hệ điều hành. [package-lock.json](../../package-lock.json) khóa Three.js 0.183.2, Vite 7.3.6, Playwright 1.63.0, proj4 2.22.0, polygon-clipping 0.15.7 và meshoptimizer 0.22.0. Dùng `npm ci` trên bản sạch vì lệnh này thay thư mục phụ thuộc hiện tại.

```sh
git rev-parse HEAD
git status --short
node --version
npm --version
npm ci
npm test
npm run build
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

- Mở [nhà mẫu](http://127.0.0.1:5173/?city=laphu) và [cả làng](http://127.0.0.1:5173/?city=laphu&village=1). Thử cả [làng chất lượng đầy đủ lúc khởi động](http://127.0.0.1:5173/?city=laphu&village=1&quality=0). Không yêu cầu token.
- Ghi camera, ảnh, thời gian và lỗi mạng của từng chế độ. Thử các tình huống ít gặp như quay đầu ngay lúc đang tải ô. Giữ riêng log tiến trình dựng và log trình duyệt.
- `npm run build` tạo `dist` từ `public` và nguồn ứng dụng. Lệnh này không dựng lại dữ liệu địa lý. Kiểm bản thực tế bằng `npm run preview -- --host 127.0.0.1 --port 4173 --strictPort`. Các móc kiểm thử chỉ có ở DEV phải chạy với Vite dev.
- Nếu tệp thông báo thư viện sai, dùng `node scripts/third-party-licenses.mjs --check`, đối chiếu khóa phiên bản và LF. Chỉ tái sinh thông báo khi đã hiểu khác biệt.

## 2. Máy xử lý dữ liệu riêng

Cài Python 3.12, FFmpeg, Chrome và đủ dung lượng cho bản gốc, cache, staging, hai bản phát hành. Kiểm tra `ffmpeg -version`, `python3.12 --version`. Môi trường thử đầu tiên có thể tạo như sau.

```sh
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install overturemaps==2.2.0 numpy scipy opencv-python-headless
python -m pip check
python -m overturemaps download --help
export OVERTURE_PYTHON="$PWD/.venv/bin/python"
```

Phiên bản Overture theo [hồ sơ địa phương](../../cities/laphu/README.md). Kiểm CLI có các cờ trong [trình tải](../../scripts/overture-download.mjs), gồm `--release`, `--connect_timeout` và `--request_timeout`. Nếu khác, thử trên bbox nhỏ bằng CLI độc lập trước khi cập nhật bộ gọi. Sau khi chạy được, lưu phiên bản thực của NumPy, SciPy, OpenCV, FFmpeg, hệ điều hành và lock Python theo nền tảng. Môi trường GPU cho AI, Blender và Lemo tách riêng. Không cài đồng thời hai gói cung cấp `cv2`.

Trên máy thiếu `sips`, [trình giải mã địa hình](../../scripts/city-terrain.mjs) dùng Chromium mặc định của Playwright. Khi đó cài bằng `npx playwright install chromium` sau `npm ci`. Các script QA mặc định tìm kênh Chrome riêng, cần Chrome hoặc một kênh Playwright đã thử được chỉ định qua `PW_CHANNEL`.

Trên SSD ngoài macOS, kiểm tệp `._*` trước khi dựng. Git bỏ qua chúng nhưng Vite có thể sao chép chúng từ `public`. Nên dựng từ checkout sạch trên ổ nội bộ, đưa vào chỉ cache cần dùng.

## 3. Quản lý nguồn và chi phí

[scripts/env.mjs](../../scripts/env.mjs) lấy biến tiến trình trước, rồi `.env.local`. Dùng tệp chỉ đọc bởi người vận hành, ngoài thư mục tĩnh. Không dùng tiền tố `VITE_` cho khóa. Các biến chỉ đọc trực tiếp từ `process.env` cần được export trong shell.

| Biến | Ý nghĩa hiện tại |
|---|---|
| `OVERTURE_PYTHON` | Python có module overturemaps, mặc định `python` |
| `MAPILLARY_TOKEN` | Gọi Graph API, lấy ảnh và có thể lấy cả Map Features |
| `OPENAI_API_KEY` | Khóa nhánh phân tích ảnh qua dịch vụ ngoài. Chỉ bật sau khi duyệt nội dung gửi |
| `RECONSTRUCTION_VISION_MODEL` | Mặc định mã hiện tại là `gpt-4.1-mini`. Xác nhận khả dụng và giá trước mỗi chiến dịch |
| `RECONSTRUCTION_VISION_BUDGET` | Số view mới mỗi lần dựng, mặc định 60, hợp lệ 0–10.000. Giá trị 0 chặn phân tích Vision mới, vẫn có thể truy vấn dữ liệu khác |
| `RECONSTRUCTION_REFRESH=1` | Yêu cầu làm mới nguồn tái tạo. Cùng release có thể vẫn dùng cache. Không đảm bảo tải lại từng pixel |
| `RECONSTRUCTION_OFFLINE=1` | Trong luồng đã đọc, chỉ ràng buộc tải Overture. Không đảm bảo các dịch vụ khác ngoại tuyến |
| `FFMPEG`, `PW_CHANNEL`, `GAME_URL` | Đường dẫn chương trình, kênh trình duyệt và gốc máy chủ QA. Mặc định ffmpeg, chrome, http://127.0.0.1:5173 |

Kiểm tên biến ở cả shell và tệp cấu hình mà không in giá trị. Muốn chắc chắn không gọi cloud, dùng môi trường không khóa, chặn mạng và kiểm tra cache tối thiểu. Thiếu cache phải báo rõ nguồn thiếu. Không thay bằng bộ dữ liệu rỗng.

## 4. Dựng lại một nhà từ dữ liệu riêng

**Điều kiện** có [reference.json](../../cities/laphu/house-poc/reference.json), `data/raw/laphu-house/candidates.json` và ảnh `<id>.jpg` đúng phiên bản, đủ quyền. Nếu còn `views.json` và `<id>-view.jpg` khớp hiệu chuẩn có thể bỏ qua việc chiếu lại. Kiểm ID của tất cả tracks, patches, fillFrom và comparisonViews. Khi chiếu lại, sao chép bộ nguồn vào vùng làm việc để tránh ghi đè cache gốc. Dùng tên đợt mới nếu `test-results/house-replay` đã tồn tại. Dừng ngay khi có lệnh lỗi.

```sh
mkdir -p test-results
mkdir test-results/house-replay && mkdir test-results/house-replay/input
cp data/raw/laphu-house/candidates.json test-results/house-replay/input/
find data/raw/laphu-house -type f -name '[0-9]*.jpg' ! -name '*-view.jpg' -exec cp {} test-results/house-replay/input/ +
python scripts/house-reference.py test-results/house-replay/input --width 1200
python scripts/build-house-poc.py cities/laphu/house-poc/reference.json test-results/house-replay/input test-results/house-replay/output
```

Kiểm cảnh báo và số lượng ảnh đầu ra vì [house-reference.py](../../scripts/house-reference.py) bỏ qua ảnh thiếu, không phải panorama 2:1 hoặc thiếu rotation. Để phát hiện thiếu ảnh, thư mục input nên chỉ có ảnh gốc tên số và manifest trước khi chiếu, không trộn các ảnh view cũ. Đầu ra `house.json` và `photo-atlas.png` phải đi cùng nhau. So sánh số mảnh, RMS, UV, alpha, eyeHeight và tập tác giả.

**Điểm thiếu trong clone mới**. Chưa tìm thấy lệnh tạo đầy đủ `candidates.json` trong scripts. Cần khôi phục bản lưu riêng hoặc bổ sung bước xuất ở G1. Dùng `imageRecord`, `cameraMatrix` từ [reconstruction-imagery.mjs](../../scripts/reconstruction-imagery.mjs), thêm `target=[x,z]` theo tâm cần nhìn, `R` là mảng 16 số theo Three.js Matrix4, `group`, `alt` nếu có. Kiểm cách Python chuyển vị R và đo lại pixel nếu ảnh, tư thế, target hoặc FOV khác. Không suy ngược các điểm kiểm chứng từ chính mesh.

**QA**. [house-poc-qa.mjs](../../scripts/house-poc-qa.mjs) đọc đường dẫn cố định `public/cities/laphu/house-poc` và `data/raw/laphu-house`. Lệnh sau kiểm **bộ đang phục vụ**. Để thử output mới phải đưa cặp tệp và ảnh đối chứng tương ứng vào đúng vị trí trên bản sao cách ly trước khi chạy. Vite dev chạy ở terminal khác.

```sh
node scripts/house-poc-qa.mjs test-results/laphu-house-poc
```

Kiểm `report.json`, `spawn.jpg`, bốn cặp ảnh và video. Không dùng lại thư mục QA cũ làm bằng chứng nếu lệnh mới bị ngắt.

## 5. Dựng lại làng và xử lý lỗi

**Chỉ trong checkout dùng thử**. Dừng Vite, giữ bản trước của `public/cities/laphu`, registry, README, bản đồ docs và cache có version. Kiểm `house-poc` đã được giữ qua staging hoặc phục hồi cặp tệp từ bản trước sau khi dựng và kiểm lại registry. Xem [rủi ro G0](01-kien-truc.md). Lần đầu có thể cần mạng cho OSM, Overture và địa hình.

```sh
RECONSTRUCTION_VISION_BUDGET=0 npm run city:build -- laphu
```

- Đối chiếu `city.pack`, `terrain.pack`, `mobility.json`, chỉ mục nhà và mặt đất, `reconstruction.json`, số ô, nguồn, đường dẫn nhà mẫu. So thay đổi bản đồ và tài liệu sinh kèm bằng `git status`. Lệnh `npm run city:build -- laphu --refresh` làm mới cả nguồn nền, chỉ dùng có chủ đích.
- Cần thử AI ngoài thì duyệt ảnh và chi phí trước. Bắt đầu ngân sách 1–3 góc. Mã hiện tại tự lấy các góc còn thiếu theo thứ tự, **ngân sách không giới hạn khu phố hoặc danh tính ảnh**. Khi cần giới hạn chính xác, chờ thêm danh sách cho phép hoặc chạy bộ quan sát riêng theo G3.
- Sau khi xử lý G0, chạy `npm run city:compare -- laphu --limit=4` với Vite dev. Cần `data/raw/cities/laphu/reconstruction/matching.json` cùng ảnh `views/v1/<viewId>.jpg` hoặc token. Hiện tại dùng URL làng kiểm thủ công nếu script mở sai chế độ. `--only=...` chọn view, `--quality=0` đặt chất lượng, `--out=...` đặt thư mục. Không nối tham số vào `GAME_URL` vì script tự thêm đường dẫn.
- Nếu build lỗi trước khi đổi thư mục, kiểm bản cũ và staging. Nếu lỗi sau đổi, phục hồi đồng bộ thư mục thành phố, registry và tệp phát sinh từ cùng phiên bản. Cấm trộn các bản chỉ mục và ô. Báo cáo thay đổi trước khi phát hành theo [09](09-san-xuat.md).
