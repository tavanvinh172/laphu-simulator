# 01 · Kiến trúc và đường cơ sở

[Chỉ mục](README.md) · [Kế hoạch thực hiện](02-lo-trinh.md)

## 1. Những gì có thể xác minh

| Bằng chứng | Quan sát | Hệ quả thiết kế |
|---|---|---|
| [city.json](../../cities/laphu/city.json) và [danh mục](../../public/cities/index.json) | Tâm 105.7315° Đ, 20.98319° B, bán kính 2.000 m, trạng thái draft. 3.332 mục đường, 18.919 cạnh đường, 14.890 cạnh đi bộ, 267 cây, 46 vùng nước | Sử dụng đồ thị hiện có, kiểm tra riêng chiều rộng ngõ và vật cản |
| [reconstruction.json](../../public/cities/laphu/reconstruction.json) | 22.641 công trình trong bản dựng, Overture bổ sung 21.935, bỏ 286 trùng. 475 ô trong [chỉ mục 3D](../../public/cities/laphu/buildings3d-index.json) | Số bản ghi hình học khác số hộ, số căn và số mặt tiền |
| Cùng báo cáo | 27.571 bản ghi ảnh, 8.630 góc ứng viên. Trong cache AI có 0 góc tự động đã phân tích. Tổng hợp riêng 11 góc đã duyệt, 17 phát hiện, loại 8, còn 9 ghép cho 8 công trình | `photoSupported=8` nghĩa là có bằng chứng thuộc tính. Chưa thể gọi đây là tám nhà quét 3D. `withoutPhoto` là chưa ghép, chưa khẳng định thiếu ảnh |
| [Nhà mẫu](../../public/cities/laphu/house-poc/house.json) | 24 góc phối cảnh trong cache riêng, 10 bản ghi nguồn trong mô hình, 19 điểm đo, 35 mảnh, 22 dùng ảnh trực tiếp, 13 bọc ước lượng. Atlas RGBA 4.096² | Tách kết quả một nhà khỏi báo cáo cả làng |
| [Hồ sơ khảo sát](../../cities/laphu/house-poc/README.md) | Tâm mái Overture lệch khoảng 4,06 m theo hướng bắc so với tâm khối chính ước lượng từ ảnh | Lưu hai giả thuyết và sai số. Không dịch cả khu phố theo một trường hợp |
| `test-results/laphu-house-poc/report.json` cục bộ | 4 đối chiếu, 295 khung đi bộ, spawn trên đường, dừng sau 6,727 m, tốc độ 0, ngoài collider, mảng lỗi rỗng | Chứng minh đường đi mẫu từng chạy. Chưa kiểm tra đi xuyên hông, LOD hoặc góc độc lập |
| `test-results/laphu-reconstruction/report.json` cục bộ | 4 góc đã lưu, 30,6–36,6 FPS, p95 33,4–33,5 ms, 242–268 draw calls, mức chất lượng thay đổi | Không dùng làm cam kết thiết bị. Chạy lại cùng máy, khóa cấu hình và tách hai chế độ |

Các tệp trong `test-results`, `data/raw` không đi cùng bản clone. Ảnh spawn lưu cục bộ cho thấy nhận ra trụ đỏ, cửa xếp và vòm. Tán cây vẫn nằm trên mặt phẳng, dây và cột dính vào hình chiếu. Dùng các lỗi này để kiểm tra độ sâu khi di chuyển ngang.

## 2. Đâu là hệ thống đang chạy

**Nhà mẫu** mở tại `/?city=laphu`. Trong [main.js](../../src/main.js) tra `pocActive`. Khi `city.housePoc` có giá trị và `village` khác `1`, game nạp [house-poc.js](../../src/house-poc.js), thay danh mục ô nhà bằng danh sách rỗng, thay buildings, collision, landmarks và extensions, chuyển sang đi bộ. Mức nhìn 1,66 m khác độ cao hiệu chuẩn ảnh. Đây là cảnh kiểm tra tách biệt.

**Cả làng** mở tại `/?city=laphu&village=1`. Game nạp vỏ nhà gộp, bổ sung chi tiết gần bằng [reconstruction-detail.js](../../src/reconstruction-detail.js). Bỏ qua nhánh PoC nên chưa có cơ chế tự chèn nhà mẫu vào dãy nhà. `quality=0` yêu cầu chất lượng ban đầu đầy đủ. Khi không chỉ định, thành phố tái tạo khởi động ở mức 4. Cần ghi cả mức thực tế sau điều chỉnh.

**Hai rủi ro tái lập đã xác định từ mã**.

- [city-build-tools.mjs](../../scripts/city-build-tools.mjs) chỉ mang sang `extensions`, `places` và `furniture.json` theo `CARRIED`. `keepRegistered` có thể giữ khóa `housePoc` trong khi tài sản biến mất sau `stage.commit()`. [city-build.mjs](../../scripts/city-build.mjs) ghi registry và thực hiện một số bước sau khi đổi thư mục. Phạm vi giao dịch hiện nay chưa bao phủ cả bản phát hành.
- [reconstruction-compare.mjs](../../scripts/reconstruction-compare.mjs) mở `/?city=<id>` và kiểm tra `startup.reconstruction`. Chế độ mặc định của La Phù bỏ tải báo cáo này. Ngoài ra, kiểm thử ghi mọi HTTP ≥400 bên dưới đường dẫn thành phố. Tệp `furniture.json` có thể bị thiếu theo chủ ý trong bản công khai. Không phân loại mọi lỗi 404 là vô hại.

## 3. Kiến trúc đích đề xuất

```mermaid
flowchart TD
    O[OSM, Overture, địa hình] --> G[Chuẩn hóa GIS và mạng đường]
    I[Mapillary, ảnh tự chụp] --> P[Kiểm quyền, camera, lọc ảnh]
    G --> B[Hồ sơ công trình và các mặt]
    P --> V[Phân đoạn, quan sát và ghép đa ảnh]
    V --> B
    B --> A[Đo đa ảnh]
    B --> H[Mô hình theo tham số]
    B --> C[Quy tắc địa phương]
    A --> M[Biên dịch hình học, UV, va chạm]
    H --> M
    C --> M
    M --> T[Ô cơ sở và chi tiết có phiên bản]
    T --> Q[Đo sai số, nhận dạng, hiệu năng và quyền]
    Q -->|đạt| R[Kho tĩnh và Three.js]
    Q -->|cần sửa| B
```

| Ranh giới | Tận dụng | Việc cần bổ sung |
|---|---|---|
| Thu thập | [Overture](../../scripts/overture-download.mjs), [Mapillary](../../scripts/reconstruction-imagery.mjs), [địa hình](../../scripts/city-terrain.mjs) | Danh sách ảnh cho phép, bộ kiểm kê phiên bản và vùng thiếu |
| GIS | [xử lý trùng](../../scripts/overture-buildings.mjs), [không gian](../../src/geo.js), [va chạm](../../scripts/city-footprints.mjs) | ID công trình ổn định, quan hệ nhiều mái, chỉnh sai lệch có kiểm soát |
| Quan sát | [điều phối](../../scripts/reconstruct-street.mjs), [Vision](../../scripts/reconstruction-vision.mjs), [ghép tia](../../scripts/reconstruction-matching.mjs) | Bộ chạy mô hình mở, mặt nạ, quản lý thời điểm, điểm đánh giá độc lập |
| Dựng | [nhà mẫu Python](../../scripts/build-house-poc.py), [tạo khối](../../scripts/reconstruction-buildings.mjs) | Dựng theo từng bộ phận, thư viện cổng và hiên địa phương, xuất tài sản cận |
| Trình duyệt | [định dạng ô](../../src/reconstruction-tile.js), [LOD](../../src/tile-lod.js), [xếp việc](../../src/tile-streaming.js), PlayerTravel | Thay một phần vỏ nhà an toàn, phân bổ bộ nhớ và hủy tải |
| Phát hành | Vite, [quản lý cache](../../src/cache-bust.js), [hướng dẫn hosting](../HOSTING.md) | Đóng gói từ danh sách cho phép, kiểm nguồn, kiểm tra bản sạch, quay lui theo phiên bản |

**Vì sao chọn kiến trúc này.** Giữ định dạng ô cho hàng nghìn nhà giảm số yêu cầu và chi phí khởi tạo. GLB chỉ dành cho tài sản đặc biệt khi nó giúp chỉnh sửa hoặc giảm công dựng. Một máy Node + Python và kho tệp theo phiên bản đủ cho thử nghiệm. Thêm cơ sở dữ liệu không gian và hàng đợi phân tán khi đo thấy tranh chấp ghi, thời gian truy vấn hay tải công việc vượt ngưỡng ở [09](09-san-xuat.md). Trình duyệt không cần khóa API, Python, Lemo hay máy chủ suy luận.
