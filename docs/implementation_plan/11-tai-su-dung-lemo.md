# 11 · Lấy mã nào từ Lemo và tham khảo phần nào

[Chỉ mục](README.md) · [Dựng nhà](07-tai-tao.md) · [Runtime](08-runtime.md) · [Kiểm thử](10-nghiem-thu.md)

**Đã tích hợp trong bản thử** · [street-export.mjs](../../scripts/street-export.mjs) gọi trực tiếp hàm `checkGLB` trong kho Lemo cục bộ khi xuất ngoại tuyến. Mã nguồn Lemo vẫn ở kho riêng. Xem [cách chạy và kết quả](12-ban-thu-ngo-311.md#xuất-glb-bằng-công-cụ-lemo).

**Quyết định đề xuất**. Ở G2, ưu tiên trích hàm kiểm GLB và phần thống kê tài sản nếu chọn xuất GLB. Ở G3, thử hàm đặt đạo cụ và cách xây tường có lỗ mở. Ở G4, thử phân bố cây có seed. Ở G5, áp dụng cách khóa phiên bản và kiểm kê giấy phép. Phần đo nhà theo tọa độ địa lý vẫn do La Phù quản lý. Chưa chuyển mã hoặc tài sản trong đợt lập tài liệu.

## 1. Xác định chính xác nguồn

Đã đọc bản cục bộ tại `/Volumes/SSK SSD/lemo-opuscar`, HEAD `b32d715879b31717b9ad06cfed7a5e9cdeab63c4`. Các đường dẫn bên dưới tính từ `framework/lemo-animation/` trong kho đó. [Kho Lemo công bố](https://github.com/lemomo-ai/lemo-opuscar) là điểm tra cứu nguồn gốc. Chưa xác minh nhánh công khai có toàn bộ thay đổi trên máy. Khi bàn giao cho máy khác cần cung cấp bản nguồn có quyền truy cập tương ứng.

Để tra lại, mở thư mục gốc Lemo rồi dùng `git show b32d715:framework/lemo-animation/integrations/environment/import.mjs`. Với mỗi tệp dự định lấy, so `git diff b32d715 -- <đường dẫn từ gốc>` và kiểm tệp ngoài Git. Ghi phiên bản tệp thực tế. Không lấy toàn bộ repo, thư mục ảnh, trọng số hoặc cảnh phim làm dependency của Vite.

## 2. Bảng quyết định đến mức hàm

| Nguồn Lemo | Hình thức | Đầu vào, thao tác và nơi nối bên La Phù |
|---|---|---|
| `integrations/environment/import.mjs` → `checkGLB(bytes)` | **Trích hàm** cùng phần khởi tạo NodeIO và validateBytes nếu qua kiểm quyền | Nhận byte GLB tự chứa, từ chối lỗi validator và tài nguyên ngoài, trả doc và report. Gắn ở bước duyệt trước và sau tối ưu, chạy ngoài trình duyệt |
| Cùng tệp → `produce(cache,dest,spec)` | **Trích từng đoạn có kiểm thử** | Dùng lại kiểm scene tĩnh, normal, tam giác suy biến, thống kê bbox, hash, texture, bytes và triangles. Tách riêng khối simplify. Xuất manifest theo [05](05-hop-dong.md) |
| `runtime/environments/hybrid.mjs` → `placeProp` | **Thử dùng trực tiếp với đạo cụ tĩnh đã chuẩn hóa** | Scene GLB, record và vị trí, yaw, scale. Hàm clone cảnh, kiểm bbox và biến đổi anchor. Thử chậu cây, cột độc lập hoặc ghế ở [lớp môi trường](../../src/main.js). Phần tử lặp nhiều chuyển sang instancing |
| `runtime/environments/production/layout.mjs` → `seededRandom`, `patchField`, `habitatScatter` | **Tái sử dụng chọn lọc** nếu game chưa có hàm tương đương | Hạt giống theo ID vùng, bounds, heightAt, density, clearance. Dùng cho cây nền trong vùng được phép. Bổ sung kiểm polygon đường, cổng, lối đi, mặt nước và trùng cây OSM. Không tự di chuyển cây đã đo |
| `integrations/environment/indoor-kit/architecture.mjs` → `shell(ctx)` và hàm con `wallPiece` | **Tham khảo cấu trúc, trích toán học nếu phù hợp** | Chia mảng tường quanh cửa, mép tường và phào. Thay chiều phòng cố định bằng tham số dọc cạnh s, chiều cao y và độ lùi d. Kết nối [reconstruction-buildings](../../scripts/reconstruction-buildings.mjs) và [reconstruction-detail](../../src/reconstruction-detail.js) |
| `integrations/environment/indoor-kit/kit.mjs` → `tools`, `config.mjs` → `resolveRoom`, `surfaces.mjs` | **Tham khảo** | Học cách kiểm cấu hình, gom geometry và chia sẻ vật liệu. `kit.mjs` phụ thuộc `indoor-geometry` và helper nội bộ. Bỏ bầu trời giả, bối cảnh sân khấu, phông và ánh sáng đã đặt sẵn |
| `integrations/environment/production/build.mjs`, `catalog.mjs`, `release.json` | **Tham khảo quy trình phát hành** | Kiểm revision nhà cung cấp, hash registry, danh sách model và thông báo giấy phép. Dùng khi xuất gói tĩnh, tránh kéo cơ chế bundle phim vào game |
| `integrations/hybrid/assets.py` → `reconstruct`, `asset`, `prepare.py` | **Công cụ tùy chọn bên ngoài** | TripoSR dựng bản nháp từ PNG tách nền bằng máy cục bộ. Dùng cho vật thể bất quy tắc có quyền, sửa trong Blender và qua bộ kiểm GLB. Không dùng một ảnh để quyết định kích thước, hướng hoặc lưng nhà |
| `integrations/environment/factory.py`, `haven.py` | **Thử nghiệm riêng nếu cần** | Khảo sát tài sản cây, đá và vật liệu khi thư viện game thiếu. Kiểm riêng nguồn, phiên bản Blender, giấy phép từng tài sản và chi phí tam giác trước khi nhận |
| `runtime/environments/assets/neighbourhood.jsx`, `MODELING-STRATEGY.md`, `ENVIRONMENT-STANDARD.md` | **Chỉ tham khảo** | Nhịp điệu hình khối, duyệt góc ngang, góc xiên, kiểm tiếp xúc. Mẫu nhà JSX dùng kích thước và bố cục dựng sẵn. Không dùng làm mẫu nhận dạng nhà La Phù |

### Những khác biệt bắt buộc xử lý

1. **Đơn vị và pivot.** `produce` đổi kích thước theo width và đưa tâm đáy bbox về gốc. Với đạo cụ cách này hữu ích. Với nhà đã đo, giữ mét và mốc chân cổng. Ghi ma trận biến đổi cục bộ ↔ thành phố, kiểm hai đầu trụ sau xuất. `placeProp` yêu cầu `pivot=bottom-center`, `units=m`, `up=+Y`, scene tĩnh và không animation. Không sửa nhãn để lách kiểm tra. Tạo bộ đặt nhà theo mốc riêng.
2. **Vật liệu và định danh.** Nhánh color trong `produce` có thể bỏ texture và UV. Chuỗi flatten/join có thể gộp mất ranh giới cổng, trụ và tường. Khóa UV, ID mặt, nhóm vật liệu và phần tử chuyển động. Chỉ gộp sau khi lưu ánh xạ phần tử vào dải đỉnh. Đối chiếu ảnh trước và sau.
3. **Va chạm.** Hộp AABB mặc định chỉ dùng lọc thô. Cổng lõm hình chữ U cần vòng va chạm và kiểm lối đi. Dùng [city-footprints](../../scripts/city-footprints.mjs) và kiểm bằng [PlayerTravel](../../src/player-travel.js).
4. **Giấy phép.** Danh sách license trong `produce` chấp nhận CC0-1.0, BSD-3-Clause và original. Không đổi nhãn texture Mapillary thành original. Quản lý quyền theo thành phần độc lập với bộ kiểm binary. Tài sản có quyền chưa rõ ở trạng thái blocked.
5. **Phụ thuộc.** `integrations/environment/package.json` ghim @gltf-transform/core và functions 4.5.1, gltf-validator 2.0.0-dev.3.10, meshoptimizer 1.3.0. La Phù hiện khóa meshoptimizer 0.22.0. Dùng môi trường build biệt lập, thử khả năng giải mã ở đúng phiên bản trình duyệt trước khi đổi gói. NodeIO cần đăng ký extension tương ứng khi nhận GLB nén. Không kéo React, Remotion hoặc một bản Three.js thứ hai vào runtime.

## 3. Quy trình nhận mã ở giai đoạn triển khai

1. Xem `LICENSE`, `LICENSES/MIT.txt` và `REUSE.toml` tại gốc Lemo, tiêu đề của từng tệp và các ngoại lệ. Bản địa phương phân biệt mã thuộc Lemo theo MIT với tài liệu Markdown theo CC BY-NC 4.0 và tài sản bên thứ ba theo nguồn riêng. Xác minh quyền ở đúng revision, nhất là tệp bổ sung nội bộ. Giữ thông báo bản quyền và giấy phép khi trích mã. Ghi nguồn gốc và thay đổi vào danh mục bên thứ ba của dự án.
2. Xác định hàm tối thiểu cần dùng. Nếu thư viện gốc đã cung cấp trực tiếp khả năng cần thiết, ưu tiên [glTF Validator](https://github.com/KhronosGroup/glTF-Validator), [glTF Transform](https://gltf-transform.dev/cli) và [meshoptimizer](https://github.com/zeux/meshoptimizer). Lấy phần kiểm tra và quy ước riêng của Lemo khi tăng giá trị. Không dùng liên kết tuyệt đối sang SSD trong mã phát hành.
3. Tạo bộ ca hợp đồng trong vòng triển khai. Chạy cùng dữ liệu trên bản gốc và bản tách. Lưu bảng khác biệt và giải thích thay đổi có chủ đích. Nếu không xác minh được quyền tệp, dùng API thư viện gốc và đặc tả độc lập.
4. Với mỗi lần nâng cấp, ghi repo, commit, đường dẫn, tên hàm, hash, license, phụ thuộc, thay đổi cục bộ, chủ sở hữu, lệnh thử và kết quả. Chỉ nhận bản mới sau khi so sánh bằng cùng bộ cảnh.

| Ca thử | Điều kiện chấp nhận |
|---|---|
| GLB nguyên vẹn và GLB có ảnh tham chiếu ngoài | Bản tự chứa đọc được, bản ngoài bị từ chối, có lý do |
| Nhà trụ đỏ trước và sau tối ưu | Hai mốc chân trụ lệch do chuyển định dạng ≤1 cm, không mất UV, không mất khe cửa hoặc vật liệu alpha |
| Đặt đạo cụ ở bốn hướng và trên nền dốc | Anchor đúng phép biến đổi, không nhân đôi góc xoay hay scale, tháo một bản không làm mất vật liệu của bản khác |
| Cây nền của hai ô chung biên | Cùng seed cho cùng bố trí, không chặn lối vào, không sinh trùng ở biên |
| Clone La Phù khi không gắn ổ Lemo | Chơi, kiểm thử và build bản công khai không truy cập đường dẫn Lemo. Tái sản xuất tài sản mới chỉ phụ thuộc gói công cụ đã khai báo |

**Điểm dừng**. Nếu G2 chỉ cần mô hình patch và PNG hiện tại, chưa cần trích pipeline GLB. Vẫn dùng được quy trình kiểm mốc, góc nhìn và quản lý phiên bản. Không tìm thấy bộ xử lý đầy đủ cho ghép OSM–Mapillary, SfM đô thị và nhận diện từng nhà trong các module Lemo đã khảo sát.
