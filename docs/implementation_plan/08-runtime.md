# 08 · Tích hợp vào Three.js và giữ tốc độ khung hình

[Chỉ mục](README.md) · [Hợp đồng ô](05-hop-dong.md) · [Kế hoạch Lemo](11-tai-su-dung-lemo.md)

## 1. Giữ vỏ nhà, bổ sung chi tiết có điều kiện

**Hiện có**. [city-build.mjs](../../scripts/city-build.mjs) cho mỗi nhà vào ô 200 m theo tâm bbox và lưu bbox thực phủ tất cả phần tử. [main.js](../../src/main.js) tại `buildRoof` giải mã ô, gọi `createMergedShells` cho reconstruction, giữ các phần có features hoặc frontage. `detailTile` và [buildReconstructionDetails](../../src/reconstruction-detail.js) tạo chi tiết gần dạng instance và atlas biển. Đường này khác nhánh worker cho các thành phố khác. Trình tải lấy thông tin texture từ `t.parts` trước khi đọc pack, trong khi ô La Phù giữ parts trong pack. Chỉ gán tên texture vào part sẽ không đủ.

**Đề xuất G3**. Thêm chỉ mục chi tiết tùy chọn, giữ vỏ nền đọc được bằng đường hiện tại. Mỗi nhà có điểm neo và hộp bao. Tách nhận dạng của `buildingId` khỏi `tile.file`. Chỉ ô sở hữu được phép tạo nhà. Ô khác chứa chỉ dẫn tải trước nếu nhà vắt qua biên.

1. Biên dịch vỏ nền khớp chính xác kích thước mới và collision ngay lúc dựng. Chọn một trong hai chế độ cho từng mặt. **Bổ sung** giữ tường nền và thêm phần nhô. **Thay thế** dùng khi có hốc thật, lỗ cổng hoặc khác silhouette. Không phủ một bức tường trong suốt lên tường đặc.
2. Nạp bộ chỉ mục trước khi xếp chi tiết. Tải geometry, ảnh và dữ liệu nguồn theo version. Theo dõi request bằng mã phiên và tileKey. Nếu camera đi xa, hủy việc chưa bắt đầu và bỏ kết quả về trễ.
3. Khi chi tiết sẵn sàng, kiểm bbox, mốc, revision và texture. Đổi trong một khung hình. Với thay cả nhà, thử mở rộng `createShellMask` của [tile-lod.js](../../src/tile-lod.js) cho nhánh reconstruction. Nếu chỉ thay mặt, tách dải đỉnh mặt đó khi biên dịch. Tắt cửa và biển instance trùng. Cùng quy tắc phải áp dụng khi vẽ bóng.
4. Khi lùi xa hoặc lỗi, hiện vỏ trước, tháo chi tiết sau. Dọn geometry, vật liệu, bitmap và texture theo bộ đếm tham chiếu. GLB lồng nhiều node cần duyệt cây hoặc disposer riêng. Đường hủy ô hiện xử lý mesh con trực tiếp. Không gọi dispose lên tài sản còn được ô khác dùng.
5. Giữ URL một nhà cho QA. Trong chế độ làng, thay chi tiết tại đúng ID, không xóa `roofIndex.tiles` và không thay toàn bộ `data.buildings`. Nếu nguồn Overture gộp mái, phân chia vỏ trước khi che một phần.

## 2. Khoảng cách và lưu trú bộ nhớ

Hiện tại `runTilePass` xếp ô có ưu tiên dưới 430 m, nhóm tải 4, xét điểm dự báo từ [tile-streaming.js](../../src/tile-streaming.js), gỡ ô khi khoảng cách bbox trên 1.000 m. [LOD cơ sở](../../src/tile-lod.js) có near 240, far 290, visible 550 m, giữ trạng thái cũ ở giữa. [Bộ điều chỉnh chất lượng](../../src/quality-governor.js) có thể làm thay đổi cấu hình trong lúc chạy.

Đề xuất lớp chi tiết theo khoảng cách tới **bbox căn nhà**. Đây là ngưỡng thử ở G4, khác LOD của ô. Cần đo lại trên màn hình nhỏ, góc nhìn rộng và tốc độ xe.

| Vào khi gần hơn | Ra khi xa hơn | Nội dung |
|---:|---:|---|
| 20 m | 28 m | Trụ, lưới, cửa lùi, vòm, diềm, bậc và ảnh chi tiết |
| 60 m | 75 m | Ban công có khối, bảng cửa, mái hiên và màu thật, atlas vừa |
| 130 m | 155 m | Nhịp mặt tiền, mái, cửa chính, tín hiệu màu và vật liệu, ít vật thể |
| Xa hơn | Theo LOD ô | Vỏ gộp đồng nhất hình dáng và màu. Giữ công trình mốc theo ngân sách |

Tải trước ở dải rộng hơn khi di chuyển. Kiểm `near` của ô không vô hiệu hóa chi tiết cần thiết sớm hơn dự định. Tăng khoảng ra khi thấy rung chuyển mức, không giữ mọi tài sản đến ngưỡng gỡ ô 1 km. Khi cạn ngân sách, loại texture xa trước, tiếp đến chi tiết trang trí và bóng. Duy trì đường, lối rẽ, vỏ nền, va chạm và vật thể gameplay.

## 3. Ngân sách kỹ thuật thử nghiệm

**Bắt đầu bằng phép tính bộ nhớ**. Atlas 4.096 × 4.096 × 4 byte cần 64 MiB RGBA8, gần 85,3 MiB nếu đủ mipmap. Mười căn cùng cỡ có thể chiếm khoảng 853 MiB chỉ cho màu, chưa tính bitmap CPU, depth và bộ đệm khác. Dung lượng PNG trên đĩa không đại diện cho VRAM.

| Khoản | Mức khởi điểm cho cấu hình phổ thông | Cách điều chỉnh |
|---|---|---|
| Nhà thông thường ở gần | ≤8.000 tam giác chi tiết, ≤2 nhóm vật liệu sau gộp, atlas tương đương 1.024² | Dùng module và atlas theo cụm, nhóm lưới màu và chi tiết alpha riêng |
| Nhà mốc | ≤30.000 tam giác, 2.048² trong game, bản nguồn 4.096² giữ riêng | Vượt phải có so sánh hình ảnh và ngân sách toàn cảnh còn dư |
| Texture tăng thêm cho nhà gần | 128 MiB desktop, 64 MiB cấu hình thấp, tính cả mip | Theo dõi kích thước sau giải mã từng texture và phần chia sẻ. Hạ mức khi chạm ngưỡng |
| Tải và upload | Khởi điểm 2 công việc upload hoặc 2,5 ms mỗi khung, chi tiết đồng thời tối đa 2 | Dựa trên [hàng đợi hiện có](../../src/tile-streaming.js). Ghi thời gian giải nén, parse, tạo mesh, upload riêng |
| Tác động cảnh G4 | Mục tiêu tăng ≤15% draw calls và ≤20% tam giác tại cùng camera so với nền, đồng thời đạt M6 | Nếu vượt, gộp mesh tĩnh theo ô và vật liệu, chia sẻ geometry cho cổng, cửa, trụ và lan can |

**Nén có kiểm chứng**. Ưu tiên tương thích với định dạng hiện có. Dùng [glTF Transform](https://gltf-transform.dev/cli) giảm đỉnh trùng, kiểm UV, normal, mặt alpha và tên phần tử. Đo Meshopt và KTX2 trên một cụm trước khi quyết định. [GLTFLoader](https://threejs.org/docs/pages/GLTFLoader.html) cần setMeshoptDecoder khi tài sản dùng EXT_meshopt_compression. [KTX2Loader](https://threejs.org/docs/pages/KTX2Loader.html) cần đường dẫn transcoder, detectSupport(renderer) và đăng ký với GLTFLoader. Phục vụ decoder cục bộ đúng phiên bản, kiểm trình duyệt không hỗ trợ và đường lùi. Màu là sRGB, normal và roughness là dữ liệu tuyến tính. Chỉ bật nén khi giảm thời gian hoặc bộ nhớ mà vẫn qua so sánh cổng và chữ.

## 4. Vật lý và khả năng chơi

- Tạo collision độc lập LOD theo vòng chân tường. Giữ kết quả cắt đường và lối có mái của [city-footprints](../../scripts/city-footprints.mjs). Gắn collider mới trước khi xây chỉ mục không gian. Bật lớp hiển thị collider khi QA để kiểm tra độ lệch với vật rắn. Không coi toàn bộ mái vươn hoặc tán cây là tường.
- Tính cao độ nền theo [terrain](../../src/terrain.js) tại từng chân cổng và hai đầu tường. Dùng bậc và chân tường bù độ dốc. Không uốn thẳng đứng cả nhà theo mỗi đỉnh địa hình. Dùng một quy ước Y tuyệt đối hoặc tương đối với anchor trong mỗi gói, không cộng độ cao hai lần.
- Quyết định cổng nào tương tác. Nếu cửa mở nhưng nội thất chưa làm, có điểm dừng nhìn thấy được ở giới hạn truy cập. Không mở đường giả hoặc tạo tường vô hình ngay giữa lối. Bản đầu hỗ trợ tầm nhìn đường phố, không yêu cầu mở mọi cửa.
- Chạy lại điều khiển [PlayerTravel](../../src/player-travel.js), quay xe, đổi phương tiện, kiểm camera xuyên tường, đường đi bộ, xe AI và NPC. Kiểm cả tuyến thiếu chi tiết khi tải bị hủy. Cố định cùng vị trí xuất phát và tốc độ khi đối chiếu.

## 5. Khi hiệu năng kém

Ghi CPU frame, GPU nếu trình duyệt cung cấp, p50/p95/p99, số lần vẽ, tam giác, heap, texture, ô sống và byte mạng. CPU cao khi camera đứng yên thì kiểm draw calls, shadow và khâu cập nhật instance. Giật khi vào ô thì đo giải nén, JSON, tạo texture và biên dịch shader. GPU cao khi tăng độ phân giải thì kiểm overdraw của lá, alpha, bóng và hậu kỳ. Heap tăng đều sau đi vòng thì kiểm hàng đợi bị bỏ, texture chia sẻ và listener. So cùng tuyến bằng [quy trình M6](10-nghiem-thu.md) sau từng thay đổi.
