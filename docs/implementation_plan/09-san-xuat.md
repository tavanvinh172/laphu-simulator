# 09 · Tự động hóa, mở rộng và phân phối

[Chỉ mục](README.md) · [Nghiệm thu](10-nghiem-thu.md) · [Tái sử dụng Lemo](11-tai-su-dung-lemo.md)

## 1. Phân tách ba môi trường

| Môi trường | Chứa gì | Được làm gì |
|---|---|---|
| Kho Git và CI không khóa | Mã, cấu hình, fixture được phép, dữ liệu công khai, attribution | Kiểm thử, build Vite và kiểm gói tĩnh trên checkout sạch |
| Máy sản xuất riêng | Ảnh gốc, cache, checkpoint AI, thông tin quyền, công cụ GIS, Blender | Thu thập có hạn mức, phân tích, chỉnh sửa, kết xuất gói ứng viên |
| Preview và production | Nội dung được cho phép, JS, CSS, asset, nguồn và phiên bản phát hành | Phục vụ tĩnh, kiểm phiên bản. Không đọc cache thô hoặc gọi dịch vụ AI |

G0–G3 dùng các lệnh hiện có và biên bản theo lô. G4 thêm manifest và bước kiểm điều kiện tự động. G5 thử [Snakemake](https://snakemake.readthedocs.io/en/stable/snakefiles/rules.html) nếu nhiều bước cần chạy lại riêng, dùng input/output, tài nguyên CPU, RAM, GPU và giới hạn song song theo dịch vụ. Không cần chuyển toàn bộ script Node sang Python. Bộ điều phối gọi công cụ hiện có trong đúng thư mục công việc. Các tên bước dưới đây mô tả nhiệm vụ tương lai.

## 2. Đồ thị sản xuất đề xuất

| Bước | Đọc → ghi | Điều kiện chạy lại và cách kiểm |
|---|---|---|
| 01. Kiểm nguồn | Vùng, phiên bản, quyền, ngân sách → manifest đầu vào | Chặn khi không biết nguồn hoặc phạm vi xử lý. Lưu quyết định riêng cho máy nội bộ và cloud |
| 02. Lấy bản đồ | OSM, Overture, DEM → snapshot có ngày và checksum | Tách tác vụ theo nguồn. Kiểm bbox, tải đủ trang và số đối tượng. Giữ bản tốt gần nhất |
| 03. Chuẩn hóa | Snapshot → lớp GIS, đường, nền, ID và danh sách mặt | Đổi CRS hoặc thuật toán cắt làm mất hiệu lực mọi sản phẩm phụ thuộc. Đổi nhỏ cập nhật cụm và biên |
| 04. Ảnh | Chỉ mục camera, phân tập → ảnh hợp lệ, view và mask riêng tư | Tái chiếu khi đổi pixel, pose, crop, hướng, FOV hay mã. Ghi cả ca bị loại |
| 05. Suy luận | View đã duyệt → observation thô và chuẩn hóa | Khóa cache theo hash ảnh, checkpoint, prompt, schema, tham số và tiền xử lý. Sai schema không ghi trạng thái thành công |
| 06. Liên kết | GIS + observations → ghép, điểm số, hàng chờ duyệt | Chạy lại khi đổi pose, lân cận, luật ghép hoặc sửa tay. Đưa mâu thuẫn vào danh sách, không tự duyệt |
| 07. Dựng | Hồ sơ đã duyệt → mặt, vật liệu, mô-đun, collider | Cache theo ID và revision bộ phận. Kiểm finite, hướng, khe hở, giới hạn và bằng chứng |
| 08. Đóng gói | Asset + profile thiết bị → ô, chỉ mục, gói ghi công | Thử giải mã lại. Kiểm phụ thuộc và số byte. Không ghi đè bản đang phục vụ |
| 09. QA | Gói ứng viên + ảnh giữ lại + tuyến → báo cáo M1–M8 | Chạy lại các tuyến cắt bbox ảnh hưởng và một tuyến đối chứng. Kiểm phiên bản công khai không khóa |
| 10. Phát hành | Gói đã duyệt → bản bất biến và con trỏ hiện hành | Chỉ chuyển khi toàn bộ phụ thuộc tồn tại và đã thử khôi phục |

Trong G0, `city:build` vẫn phối hợp nhiều bước và dựng toàn bộ thành phố. Chỉ tách chạy từng ô sau khi có bộ kiểm so kết quả với build đầy đủ. Tên pack theo số tăng dần có thể đổi khi thêm công trình, do đó phải thêm ánh xạ tileKey ổn định trước khi cập nhật vi sai.

**Bố trí kho tương lai**. Giữ nguyên `data/raw/cities/laphu` và `data/raw/laphu-house` khi gọi công cụ cũ. Dùng kho riêng ngoài Git cho `runs/<runId>/`, `sources/<sourceId>/<revision>/`, `assets/<buildingId>/<revision>/`, `releases/<releaseId>/`. Kiểm soát quyền theo người dùng, mã hóa lưu trữ, định hạn lưu và ghi người được phép khôi phục. Chỉ đưa tập con đã duyệt vào cây phục vụ. Không giả định tên thư mục mới tự được Git bỏ qua.

## 3. Chạy lại an toàn và sửa sai

- Mỗi job giữ runId, loại tác vụ, ID phạm vi, input digests, config digest, commit và revision công cụ, số lần thử, thời gian bắt đầu/kết thúc, mã lỗi, bytes, thời gian CPU/GPU và output digests. Chuyển qua queued, running, review, accepted, failed hoặc blocked. Chỉ reuse khi có tệp, hash đúng và quyền còn hiệu lực.
- Một tiến trình ghi cho mỗi cache dùng chung. Worker tạo tệp tạm, kiểm rồi đổi tên trên cùng filesystem. Khóa theo tileKey và release. Nếu hết thời gian thuê, kiểm output trước khi nhận lại. Không để nhiều lệnh `city:build` cùng ghi vào một checkout.
- [reconstruction-io.mjs](../../scripts/reconstruction-io.mjs) đã có ghi nguyên tử và retry có giới hạn cho một số HTTP. Bổ sung hàng đợi chờ theo Retry-After nếu vượt khoảng đợi nội bộ, giảm đồng thời khi 429, thêm jitter, không lặp 401/403. Timeout sau gửi dịch vụ tính phí có thể đã bị tính tiền, đánh dấu cần đối soát trước khi gửi lại.
- `observations.json` có settingsKey theo phiên bản view, vision, bbox, spacing và model. Khi thay chỉ dẫn, tăng revision hoặc tạo namespace mới. Nếu không, viewId đã hoàn tất có thể bỏ qua cả bước đối chiếu hash mới ở cache Vision. Lưu chính xác bản duyệt tay đã thắng.
- Ví dụ đổi màu cửa từ ảnh mới chỉ cần tái tính observation, mặt cửa, atlas, ô sở hữu, ghi công và QA khu vực. Đổi tim đường cần cập nhật hướng mặt tiền, va chạm, địa hình, tuyến xe và ngõ lân cận. Nếu thay đổi vượt ranh phụ thuộc đã biết, dựng đầy đủ.
- Khi một ảnh bị thu hồi, truy ngược sourceId → capture → view → surface → asset → tile → release. Gỡ cả ảnh so sánh, bản sao lưu theo chính sách và cache phân phối. Nếu phiên bản trước cũng bị ảnh hưởng phải quay về gói sạch hơn hoặc dựng lại không dùng nguồn đó.

## 4. Đo chi phí trước khi nhân rộng

Lập báo cáo theo nhóm A, B, C và từng đoạn. Đo số ảnh tải, số view thực gửi, số lần gửi lại, token do dịch vụ báo, giờ GPU, giờ người thu thập, gán nhãn, sửa và QA, bytes lưu, bytes tải và tỷ lệ thành công. Mỗi lần chạy có hạn mức view và trần chi phí riêng. Tạm dừng trước khi lô kế tiếp có thể vượt trần.

- Chi phí lô = chi phí cố định + giờ người × đơn giá + giờ máy × đơn giá + chi phí API theo hóa đơn + lưu trữ và truyền tải. Với phần cứng sẵn có ghi cả giờ máy để so khả năng đáp ứng.
- Chi phí/căn đạt = toàn bộ chi phí kể cả lần thất bại chia số căn duyệt đạt. Nếu chưa có căn nào đạt, ghi chưa xác định. Không đếm trùng chi phí một view khi view chứa nhiều căn.
- Ví dụ giả định 100 căn gồm 10 A, 60 B, 30 C. Nếu sửa và duyệt lần lượt 90, 20 và 3 phút/căn thì cần 2.190 phút, tức 36,5 giờ người, chưa gồm khảo sát và chờ máy. Thay bằng p50 và p90 đo ở G5 để xây hai kịch bản.
- Với 8.630 view ứng viên cũ và ngân sách 60, xử lý tất cả sẽ cần tối thiểu 144 lượt nếu danh sách cố định và mọi lượt đủ thành công. Đây là lý do phải chọn view có giá trị mới, bỏ ảnh gần trùng và dừng khi đủ bằng chứng cho các mặt ưu tiên.
- Lập kế hoạch G6 theo số **căn đã phân giải** và số mặt thiếu trong từng cụm. Ước lượng ngày theo tổng giờ từng vai trò chia giờ hữu ích/ngày. Tính đường phụ thuộc thu thập → duyệt → sửa, không chia đều giờ GPU và giờ người.

**Khi nào nâng hạ tầng**. Chuyển từ GeoPackage sang PostGIS khi có từ hai tiến trình cần ghi đồng thời hoặc truy vấn không gian là nút thắt qua profiler. Đặt GiST cho geometry đã chiếu theo mét, thử [ST_DWithin](https://postgis.net/docs/ST_DWithin.html) trước rồi kiểm tia chính xác. Dùng snapshot vùng từ [Geofabrik](https://www.geofabrik.de/data/download.html) khi cần build OSM lặp quy mô lớn. Chuyển PBF cần bước chuyển đổi và bộ so sánh quan hệ, topology, IDs với Overpass trước khi thay nguồn. Không tăng số truy vấn công cộng để bù cho cache thiếu.

## 5. Phát hành tĩnh có kiểm soát

1. Tạo bản dựng từ checkout sạch và tập đầu vào được duyệt. **Gitignore không loại tệp khỏi Vite**. Tệp `public/cities/laphu/furniture.json` đang có trên máy có thể lọt vào `dist` khi build. Kiểm cả tệp và mục registry tương ứng, kiểm các tệp GeoJSON/JSON phụ, ảnh, metadata, glTF và nội dung nằm trong pack. Chặn khóa, URL ký, bản gốc, dữ liệu bị thu hồi, `._*`, báo cáo riêng và nội dung chưa cấp quyền.
2. Chạy kiểm schema, test, build, smoke test bản tĩnh từ thư mục trống. So các tệp thực với danh sách cho phép. Kiểm `NOTICE.md`, `THIRD_PARTY_LICENSES.txt`, bảng nguồn trong game và link ảnh. Không xuất thông tin nhạy cảm trong log CI.
3. Tải tài sản bất biến lên vùng preview trước, chỉ mục và HTML sau. Trỏ root theo đúng các URL tuyệt đối `/cities`, `/models`, `/data` và `/materials`. Với host theo subpath, cần đổi và thử toàn bộ đường dẫn trước. Giữ HTTP 404 cho tệp thiếu thay vì trang HTML mã 200.
4. [public/_headers](../../public/_headers) đặt cache dài cho assets có hash, một ngày cho một số thư mục dữ liệu. [vite.config.js](../../vite.config.js) tạo hash theo tệp hoặc nhóm thư mục. [cache-bust.js](../../src/cache-bust.js) bổ sung query cho fetch dạng chuỗi. Kiểm CDN có phân biệt query và cả ảnh tải qua TextureLoader. Đề xuất URL có hash nội dung hoặc releaseId cho tài sản bất biến, revalidate HTML và manifest. Thử tab đang mở qua một lần cập nhật.
5. Với pack, kiểm byte trả về thực, không cấu hình nén kép. `unpack` nhận magic gzip hoặc byte đã được trình duyệt giải nén. Kiểm MIME JavaScript, WebAssembly, GLB, KTX2 và CORS nếu dùng CDN riêng.
6. Chạy M4–M8 ở preview, sau đó chuyển một con trỏ phát hành. Giữ ít nhất bản tốt gần nhất còn quyền. Nếu lỗi boot, tài sản bắt buộc 404, sai revision hoặc hỏng va chạm, trả con trỏ về bộ HTML, mã và dữ liệu đồng bộ, làm mới manifest, chạy lại hai URL và ghi thời gian phục hồi.
