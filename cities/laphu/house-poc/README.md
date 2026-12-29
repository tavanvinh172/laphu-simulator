# PoC tái tạo một ngôi nhà thực: Nhà góc ngõ có trụ viền đỏ

Đây là phạm vi duy nhất của PoC: một ngôi nhà tại La Phù, không mở rộng sang công trình thứ hai. Toàn bộ hình học và texture được xây từ ảnh Mapillary thật, các mặt không nhìn thấy chỉ được bọc bằng bề mặt ước lượng trơn có ghi rõ trong `house.json`.

> **Trạng thái G2:** `public/cities/laphu/house-poc/house.json` hiện là **schemaVersion 2** (bản tham số cải tiến: 35 mảnh ảnh + 17 khối có độ sâu, tán cây thể tích, bề mặt trung tính). Bản v1 gốc (35 mảnh, không có khối độ sâu) được đóng băng nguyên vẹn trong `test-results/g2/v1/` để đối chiếu và làm đối chứng va chạm. Mục 1–7 dưới đây mô tả bản v1; chi tiết bản cải tiến và kết quả QA G2 ở mục 8.

## 1. Ngôi nhà được chọn

- Tên dùng trong game: **Nhà góc ngõ có trụ viền đỏ**
- Đặc điểm nhận dạng từ ảnh: nhà 2 tầng mặt tiền lệch góc, tầng trên có hệ vòm đôi, cửa sổ lá sách, diềm trang trí; tầng dưới có cửa xếp kim loại gấp, trụ ốp viền đỏ, lưới sắt trước hiên, mái hiên tôn dốc; bên phải là nhà có gác lửng mái dốc đứng trang trí hoa văn, cột tròn, ban công, tường có bảng thông báo và cửa chớp, một cây hoa giấy lớn phủ phía trên; hông trái có tường kem, cửa sổ lá sách và diềm chỉ đỏ.
- Ảnh nguồn: 24 ảnh Mapillary 360° cùng tác giả **bemaps2_hn**, chụp ngày **2023-11-15**, giấy phép **CC BY-SA 4.0**. Bốn ảnh dùng để đối chiếu:
  - `3634175706844496` – chính diện
  - `1032166334733908` – chính diện lệch phải
  - `7026511420742354` – cận cảnh cổng/lưới hiên từ phải
  - `6878686365543355` – hông trái từ ngõ bên
- Dữ liệu công trình: Overture Maps release **2026-12-16.0**, id `442ccd1e-ec93-44c2-b100-90792dd9c6e2`, nguồn `Google Open Buildings via Overture`.

## 2. Tọa độ, kích thước và độ lệch so với Overture

Hệ tọa độ cục bộ của thành phố La Phù (mét, trục `y` hướng lên). Mặt đất hiệu chuẩn ở `y = 0`; cao độ mắt camera ảnh là 1,617 m.

- Điểm mốc mặt tiền (`anchor`): `x = 48.72, z = 71.73`
- Vị trí spawn mặc định: `x = 50.05, z = 79.5`, nhìn về `(50.45, 3.7, 70.55)` – trên mặt đường trước nhà, cách mép va chạm nhà khoảng 6,73 m.
- Hình học đo từ ảnh (19 điểm dò tam giác đa ảnh, sai số RMS ghi trong `house.json`):
  - Khối chính: mặt đứng trên trên mặt phẳng nghiêng góc **−18,0°** so với trục `x`, dài 7,78 m; hông trái gần song song trục `z` (lệch 4,4°); sâu khoảng 4,7 m; đỉnh diềm/mái trước cao **11,72 m**, nóc mái cao **12,60 m** (điểm `upper_roof_right` tam giác `[52.73, 12.60, 62.89]`); nóc gác lửng `[55.58, 9.77, 71.53]`, diềm gác lửng cao khoảng 7,8 m.
  - Mặt tiền tầng dưới/hàng rào: dài 11,04 m từ trụ trái `(47.26, 71.08)` đến góc tường phải `(58.23, 69.81)`, góc −6,6°; mái hiên tôn vươn tới `z ≈ 73.45`.
  - Vị trí các góc chính (xấp xỉ): tây bắc khối chính `(46.57, 62.4)`, tây nam `(46.93, 67.05)`, đông nam mặt đứng trên `(53.50, 64.57)`, đông bắc `(53.50, 59.68)`; gác lửng/cánh hiên phải trải tới `x ≈ 57,2–58,0`, `z ≈ 65,2–71,4`.
- Đường bao mái Overture (`localRoofprint`): hình chữ nhật **16,84 m × 5,22 m**, cạnh trước góc **−15,4°**, tâm `(50.29, 59.37)`.
- **Độ lệch**:
  - Tâm đường bao Overture nằm lệch về bắc khoảng **4,06 m** (Δz ≈ −4,06 m, Δx ≈ +0,16 m) so với tâm khối chính đo từ ảnh.
  - Cạnh trước đường bao Overture nằm cách mặt đứng trên đo từ ảnh khoảng **3,3–3,6 m** về phía bắc; cách hàng rào/mặt tiền hiên khoảng **7,9–9,6 m**.
  - Kích thước Overture (16,84 × 5,22 m) rộng và nông hơn nhiều so với khối nhà đo được (khối chính ~7,8 × 4,7 m cộng cánh hiên và mái che phía trước); nhiều khả năng đường bao này gộp cả phần mái liền kề hoặc bị lệch đăng ký. Vì vậy mô hình ảnh **không bị kéo biến dạng theo Overture**; trạng thái này được ghi trong `overture.status` của `house.json`.

## 3. Phương pháp và công nghệ mã nguồn mở

1. `scripts/house-reference.py`: chiếu ảnh 360° Mapillary thành ảnh phối cảnh 1200×900 (hFOV 92°, pitch 15°) từ tư thế OpenSfM; dò pixel các điểm đặc trưng qua nhiều ảnh.
2. `scripts/build-house-poc.py`: tam giác hóa đa ảnh (`cv2.triangulatePoints` + `scipy.optimize.least_squares`, loss `soft_l1`), hiệu chuẩn mặt đất, khớp mặt phẳng bằng SVD, chiếu texture phẳng từ ảnh gốc theo đa giác vẽ tay, đóng gói atlas 2048/4096 PNG. Với bề mặt ước lượng, texture được lấy từ mẫu tường trát hoặc ngói thật của chính ngôi nhà (swatch lặp gương, có thể nghiêng màu nhẹ) – không sinh texture procedural.
3. `src/house-poc.js` (Three.js): dựng một `BufferGeometry` cho mỗi mảnh từ atlas UV, vật liệu `MeshBasicMaterial` alpha-test, đổ bóng kép; dựng vòng va chạm từ `collision`.
4. Kiểm thử: Playwright + Chrome headless, FFmpeg ghép video; `scripts/house-poc-qa.mjs`.

Không dùng nhà mẫu hay khối hộp procedural để thay thế công trình; các chi tiết kiến trúc nhìn thấy trong ảnh được giữ nguyên từ pixel ảnh thật (cửa xếp kim loại gấp, lưới sắt, trụ viền đỏ, diềm vòm, cửa lá sách, mái hiên tôn, bảng thông báo, gác lửng, cột, hoa văn, cây hoa giấy).

## 4. Phân biệt phần tái tạo từ dữ liệu thực và phần ước lượng

Tổng cộng 35 mảnh trong `public/cities/laphu/house-poc/photo-atlas.png` / `house.json`. Trường `confidence` của từng mảnh ghi rõ loại.

### Từ ảnh thật (22 mảnh)

`Front plaster and red-framed infill`, `Front metal grille`, `Right plaster wall with side shutter`, `Attached notice board`, `Left red-trim pier`, `Right red-trim pier`, `Grille transom above entrance`, `Left folded metal gate leaf`, `Right folded metal gate leaf`, `Recess visible through the gate`, `Terracotta tiled threshold`, `Sheet-metal awning underside`, `West side painted base`, `West side metal lattice`, `West wall plaster and louver`, `Upper arches, twin windows and decorated eaves`, `Tiled gable and decorative medallion`, `Upper veranda column`, `Recessed upper veranda wall`, `Veranda junction and balcony sill`, `Concrete at the street threshold`, `West upper wall above the cornice`.

Lưu ý: một số mảnh trong nhóm này có vị trí/độ lùi ước lượng (cửa xếp gấp, bậc thềm, mái hiên, mặt lùi ban công, cây hoa giấy trên mặt phẳng ban công) nhưng pixel vẫn là ảnh thật; chi tiết ghi trong `confidence`.

### Ước lượng do thiếu dữ liệu (13 mảnh, đều có tiền tố `Estimated`)

`Estimated main front backing wall`, `Estimated main west wall and upper flank`, `Estimated main rear wall`, `Estimated main east wall`, `Estimated main roof front slope`, `Estimated main roof back slope`, `Estimated main roof west hip`, `Estimated main roof east hip`, `Estimated veranda wing roof west slope`, `Estimated veranda wing roof east slope`, `Estimated veranda wing west wall`, `Estimated veranda wing east wall`, `Estimated veranda backing wall`.

Các mặt này chỉ dùng mẫu tường trát hoặc ngói lấy từ chính ảnh ngôi nhà, không bịa cửa sổ/cửa đi/hoa văn; chúng đóng vai trò bọc khối phía sau, mái phía sau và phía đông bị cây che. Hình học gần đúng, có thể sai lệch vài decimét.

## 5. Kiểm thử và kết quả QA

Chạy lại: `npm run dev` (Vite ở `127.0.0.1:5173`), sau đó `node scripts/house-poc-qa.mjs`. Kết quả trong `test-results/laphu-house-poc/` (tệp trong thư mục này được sinh lại bởi lệnh trên):

- Ảnh spawn mặc định: [spawn.jpg](../../../test-results/laphu-house-poc/spawn.jpg)
- Đối chiếu cùng vị trí, hướng, FOV (trái: ảnh Mapillary gốc CC BY-SA 4.0; phải: game):
  - [3634175706844496-compare.jpg](../../../test-results/laphu-house-poc/3634175706844496-compare.jpg)
  - [1032166334733908-compare.jpg](../../../test-results/laphu-house-poc/1032166334733908-compare.jpg)
  - [7026511420742354-compare.jpg](../../../test-results/laphu-house-poc/7026511420742354-compare.jpg)
  - [6878686365543355-compare.jpg](../../../test-results/laphu-house-poc/6878686365543355-compare.jpg)
- Video nhân vật đi bộ quanh nhà (295 khung, 12,29 giây, 16,03 m, 5 điểm mốc, controller `Worldhood PlayerTravel`): [laphu-house-walkthrough.mp4](../../../test-results/laphu-house-poc/laphu-house-walkthrough.mp4)
- Báo cáo máy đọc: [report.json](../../../test-results/laphu-house-poc/report.json)

Kết quả kiểm tra va chạm walking: nhân vật giữ `W` đi từ spawn tới khi chạm vòng va chạm `laphu-house-poc`, dừng ở `(50.350, 72.780)` (cách nhà 6,727 m theo kiểm tra hiện có), tốc độ 0, `inside: false`; spawn nằm trên đường (`isRoad: true`). Không có lỗi runtime.

## 6. Hạn chế và độ không chắc chắn

- Tọa độ tuyệt đối neo theo hệ SfM của Mapillary, không phải đo đạc trắc địa; kích thước tương đối từ tam giác và chiếu phẳng.
- Phía sau, mái sau và hông phải bị cây che chưa có ảnh nên được bọc ước lượng như mục 4; nội thất sau cổng chỉ là mặt lùi vài mét nhìn thấy qua khe.
- Cây hoa giấy được chiếu từ ảnh 1410 cùng mặt phẳng ban công ước lượng, là ảnh thật nhưng là mặt phẳng chiếu, không phải mô hình 3D của tán cây.
- Độ dốc mái hiên tôn, độ lùi cửa/cổng, diềm và vòng va chạm là xấp xỉ; khu phố xung quanh (nhà hàng xóm, đường, cây) không được tái tạo trong PoC.
- Đường bao Overture không khớp mặt bằng ảnh (mục 2) và không được dùng để bóp méo mô hình; cần khảo sát thực địa nếu muốn tọa độ chính xác tuyệt đối.

## 7. Ghi công

- Ảnh: **bemaps2_hn** / Mapillary, CC BY-SA 4.0, ID ảnh và thời điểm chụp lưu trong `reference.json` và `house.json`. Texture trong `photo-atlas.png` là tác phẩm phái sinh theo CC BY-SA 4.0.
- Đường bao công trình: Overture Maps Foundation / Google Open Buildings, ODbL 1.0.
- Thư viện: Three.js, OpenCV, NumPy, SciPy, Playwright, FFmpeg.

## 8. G2 · Bản tham số cải tiến và kết quả nghiệm thu

### 8.1 Thay đổi so với v1 (đóng băng tại `test-results/g2/v1/`)

- `scripts/build-house-g2.py` đọc cấu hình khai báo `cities/laphu/house-poc/g2.json` và dựng lại `house.json` schema 2 (vẫn 35 mảnh nền ảnh) thêm **17 khối có độ sâu** (`parts`): trụ trái/phải + mũ đỏ (4), cánh cổng xếp + thanh giằng (3), tấm + diềm mái hiên tôn (2), khối mặt vòm + diềm + gờ (3), bản ban công (1), cột hiên (3 khối), và tán cây thể tích (1 cụm nhiều khối).
- Cây hoa giấy tách khỏi tường: v1 chiếu cây dính vào mặt ban công (thẻ phẳng); v2 cắt lỗ trên mặt tường, vá trung tính và thêm tán thể tích dùng ô atlas `leaf` (crop từ ảnh build-set `1041426900431907`).
- 4 mảnh ghép nhiều góc (mặt trát + khung đỏ, lưới sắt trước, lưới hông tây, vòm đôi + cửa + diềm) và bề mặt trung tính `plaster-neutral` (basis `procedural-neutral`) cho vùng mất quan sát, không bịa cửa.
- Vòng va chạm, spawn, anchor và atlas giữ nguyên bố cục 4096×4096; vòng va chạm so khớp từng byte với v1.

### 8.2 Vai trò ảnh

- Tập dựng 10 ảnh (7 donor thật trong `sources`), tập điều chỉnh 0, tập kiểm chứng 14 ảnh. Hai góc kiểm chứng chính `361895486201905`, `249848458097020` **không bao giờ** là donor texture, không dùng cho pose/tỉ lệ hay sửa hình học; chúng chỉ chấm điểm và kiểm tra tỉ lệ pixel cổng.

### 8.3 Kiểm thử M1 · M2 · M4 (chạy offline, Vite `http://127.0.0.1:5188`)

| Hạng mục | Lệnh | Kết quả | Nguồn |
| --- | --- | --- | --- |
| Âm bản gốc | `test-results/g2/v1/` | schema 1, 35 mảnh, 0 khối; sha256 `bf69883e…` / `f2a54abe…` | `SHA256SUMS` |
| M2 tập dựng | `~/.cache/laphu-venv/bin/python scripts/g2-qa-metrics.py` | 17/19 track đạt: trung vị **3,13 px**, max **7,31 px** (≤4 / ≤10); 2 track nối hông 26,44 / 19,53 px giữ `needs-review`, không phải điểm chủ chốt | `test-results/g2/qa/metrics.json` |
| M2 góc `361895486201905` | nt | 12 mốc (9 dưới, 3 trên), trung vị **4,05 px**, p90 **5,83**, max **8,66**; IoU **0,8873**; sai tỉ lệ pixel cổng **3,9%** | `iou-…jpg`, `landmarks-…jpg` |
| M2 góc `249848458097020` | nt | 15 mốc (9 dưới, 6 trên), trung vị **5,61 px**, p90 **8,96**, max **11,0** (mép mái trái); IoU **0,8829**; sai tỉ lệ pixel cổng **0,45%** | nt |
| M1 đường/cổng | `node scripts/g2-m1-road.mjs` | trụ trái/phải/giữa cách tim đường 3,338 / 2,770 / 3,685 m; mép gần suy ra từ lane 1,625 m = **2,06 m**; góc cổng–đường 36,44°; khứ hồi toạ độ max **0,0001 m** | `test-results/g2/qa/m1-road.json` |
| M4 đi bộ | `node scripts/g2-walk-qa.mjs` | 9 ca × 3 vòng giống hệt nhau, **đạt 9/9**: chặn ở 2 trụ + hốc cổng có mái (tốc độ 0, ngoài collider), đi ngang 2 chiều 5,67 / 5,88 m, ngõ bên 2 chiều 6,02 / 5,57 m, đi 2,0 m/s, chạy 4,8 m/s; spawn trên đường; đi thật bằng phím `W` dừng ở (50,351, 72,763) cách 6,74 m, `inside=false`; LOD đổi không đổi collider; đối chứng v1 (schema 1) cho cùng điểm dừng | `test-results/g2/qa/walk.json` |
| So cũ–mới | `node scripts/g2-compare.mjs` | 9 camera (4 dựng + 5 kiểm chứng), v1 vs v2 đặt cạnh nhau, 0 lỗi trang | `test-results/g2/compare/*-v1-vs-v2.jpg` |
| Báo cáo tổng | `node scripts/g2-report.mjs` | M2 đạt, M4 đạt, M1 **đạt một phần** (tương đối đạt; tỉ lệ mét tuyệt đối và vị trí so với mép đường đo đạc chưa xác minh) | `test-results/g2/report.json` |
| Gói xuất | `node scripts/g2-export.mjs` | 12 tệp (gồm `manifest.json` sha256): mô hình, atlas, vật liệu, mặt, va chạm (local + WGS84 + GeoJSON), vỏ nhẹ/chi tiết gần, nguồn, camera, QA; không có GLB | `cities/laphu/house-poc/export/` |

- **Không có lỗ trời qua tường, cột nhân đôi, mặt đảo** trong 9 camera so sánh và 3 ảnh đi bộ; tán cây v2 là cụm thể tích, không phải thẻ luôn quay về camera (khác v1). Hạn chế thẩm mỹ: tán v2 tròn/khối hơn ảnh thật; đường mái lệch ~10–25 px ở 2 góc kiểm chứng; tường phải/đế lộ phần ngoài quan sát do đất phẳng và người đỗ xe che.
- **Chưa xác minh:** tuyệt đối mét (chỉ có ảnh), vị trí cổng so với mép đường khảo sát (≤0,5 m) — ghi `unverified`, không ghi đạt; chiều cao trụ (không có số đo độc lập); lượt duyệt B của người; thời gian sửa tay theo bộ phận do người bấm giờ (G2 dựng bằng pipeline tự động: số tham số khai báo theo nhóm + thời gian dựng lại 3,7 s, xem `report.json`).
- **Chưa sản xuất:** quét đa ảnh (không có pipeline MVS/GPU offline) → giữ bản tham số v2 là phương án chi phí thấp nhất đạt ngưỡng tương đối; GLB (chương 11 ghi tuỳ chọn).
- **Chờ chụp bù:** tuyến S1–S8 trong `cities/laphu/house-poc/reshoot.json` (đặc biệt S2/S3 ngõ bên, S4/S5 góc trên) để có góc kiểm chứng mới và đo thực địa.

### 8.4 Tái lập

```bash
npm run dev -- --port 5188 --host 127.0.0.1      # cửa sổ 1
~/.cache/laphu-venv/bin/python scripts/build-house-g2.py   # dựng lại house.json + atlas từ reference.json + g2.json
~/.cache/laphu-venv/bin/python scripts/g2-qa-metrics.py
node scripts/g2-walk-qa.mjs
node scripts/g2-compare.mjs
node scripts/g2-m1-road.mjs
node scripts/g2-export.mjs && node scripts/g2-report.mjs
```

Thư mục tạm/ảnh cắt phóng to trong `test-results/g2/qa/_*.jpg` và `test-results/g2/qa/ref-*.jpg` chỉ là bản nháp tra cứu, không nằm trong báo cáo.
