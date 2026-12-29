# 05 · Định danh, bằng chứng và hợp đồng dữ liệu

[Chỉ mục](README.md) · [Quan sát ảnh](06-thi-giac.md) · [Tích hợp](08-runtime.md)

## 1. Giữ tương thích với dữ liệu hiện tại

| Đầu vào hoặc đầu ra | Hợp đồng đang có | Nơi đọc và ghi |
|---|---|---|
| `cities/laphu/city.json` | schemaVersion 1, origin, radiusMetres, terrainZoom, overtureBuildings, reconstruction, starts | [city-build](../../scripts/city-build.mjs) |
| `reconstruction-observations.json` | Danh sách observations gồm view, observer và facades. view giữ imageId, xy, heading, kích thước, hfov và eyeHeight | [mẫu đã duyệt](../../cities/laphu/reconstruction-observations.json), [hợp nhất](../../scripts/reconstruct-street.mjs) |
| `house-poc/reference.json` | Tên, vị trí, nguồn mái, điểm spawn, collision, tracks theo ID ảnh, groundTracks, planes, patches, comparisonViews, uncertainty | [đặc tả nhà mẫu](../../cities/laphu/house-poc/reference.json) |
| `house.json` và atlas | Mỗi patch có xyz, uv, plane, photo và confidence dạng mô tả. Gồm trackEvidence, planeEvidence, nguồn và cảnh báo | [bộ dựng](../../scripts/build-house-poc.py), [bộ đọc](../../src/house-poc.js) |
| `public/cities/index.json` | Các mục city với id, dataRoot, projection, counts, terrain và tài sản tùy chọn | [danh mục](../../public/cities/index.json) |
| `buildings3d-index.json` | Với La Phù, mỗi ô có file, bbox và reconstruction. Chi tiết parts nằm trong tệp pack | [mã hóa và giải mã](../../src/reconstruction-tile.js) |
| `city.pack` và `mobility.json` | Mặt bằng, hình va chạm, mốc, mạng đường và dữ liệu di chuyển. Hình va chạm có thể đã được cắt khác vỏ nhà | [city-footprints](../../scripts/city-footprints.mjs), [city-pack](../../src/city-pack.js) |

Tệp `buildings3d/<số>.pack` dành cho reconstruction nén gzip, sau giải nén có độ dài JSON theo byte dạng uint32 little-endian, JSON UTF-8 của parts, đệm tới bội số 4 rồi Float32 xen kẽ `x,y,z,u,v`. `start` và `count` tính theo đỉnh, không theo byte. Kiểm phần dư chia hết cho 20, khoảng đỉnh nằm trong buffer, tam giác đủ bộ ba, hữu hạn và đúng hướng. Không đổi cách đọc ô cũ của thành phố khác. Mỗi part có id, bbox, height và có thể có roof, features, frontage, provenance. Tên ô số có thể đổi khi thứ tự duyệt thay đổi.

## 2. Mô hình sản xuất đề xuất

Giữ bản ghi chi tiết trong kho riêng theo công trình. Chỉ biên dịch trường cần vẽ hoặc ghi công sang bản chạy. Dùng JSON Schema version hóa, kiểm tra hình học bổ sung bằng thư viện GIS. Khi có nhiều người biên tập, dùng cùng ID và ràng buộc trong PostGIS.

| Thực thể | Khóa | Dữ liệu tối thiểu và quan hệ |
|---|---|---|
| Source | sourceId và revision | Nhà cung cấp, ID ngoài, ngày, mã băm, giấy phép, được phép xử lý cục bộ / cloud / công khai, tình trạng thu hồi |
| Capture | captureId | sourceId, tâm máy, hệ trục, phép quay, loại ống kính, thời gian, sequence, chất lượng. Một ảnh 360° có một captureId |
| View | viewId | captureId, phiên bản phép chiếu, heading, pitch, hfov, width, height, crop, hash đầu vào và phân tập |
| Observation | observationId | viewId, model hoặc reviewer, box/mask, thuộc tính nullable, loại bỏ, lý do và phiên bản |
| Building | buildingId | ID nội bộ bất biến, danh sách footprint nguồn theo phiên bản, quan hệ tách/gộp, mốc, hình va chạm, hiệu lực theo thời gian |
| Surface | surfaceId | buildingId, vai trò, mặt phẳng hoặc mesh, đoạn cạnh, nguồn hình học, nguồn texture và từng trường suy luận |
| Link | observationId + surfaceId | Người duyệt, số tia, sai số, phương án cạnh tranh, ngày hiệu lực và quyết định |
| Asset | assetId + revision | Danh sách surfaceId, LOD, định dạng, đường dẫn, kích thước, hash, tệp nguồn, quyền, trạng thái QA |
| Tile và Release | tileKey + releaseId | Bbox, phần tử sở hữu, phụ thuộc lân cận, tài sản, ngân sách, phiên bản trình đọc và đường quay lui |

**Quy tắc định danh.** Cấp ID nội bộ một lần sau duyệt. `overture-<id>-<part>`, ID OSM và thứ tự cạnh là tham chiếu phiên bản. So sánh vòng cũ và mới bằng chồng lấn, khoảng cách hai đầu mặt, thứ tự theo tuyến, nguồn và hướng pháp tuyến. Khi đổi chiều ring, đảo tham số `s → 1−s`. Tách một mái thành hai căn thì lưu hai ID mới và quan hệ kế thừa, giữ miền mặt đứng riêng. Khi chưa đủ bằng chứng, cho phép nhiều mặt dùng chung một vỏ có nhãn chưa phân giải. Không phỏng đoán ranh giới quyền sở hữu.

## 3. Ví dụ bản ghi bộ phận đề xuất

Ví dụ tối giản cho cổng, một phần của hồ sơ sản xuất. Các mã nội bộ và trạng thái minh họa. Không nạp trực tiếp mẫu này bằng loader hiện tại.

```json
{
  "schemaVersion": 1,
  "buildingId": "lp-demo-001",
  "revision": 2,
  "surfaceId": "lp-demo-001/gate",
  "role": "entrance",
  "frame": "laphu-local-x-east-y-up-z-south-m",
  "method": "B",
  "geometry": {
    "kind": "parametric",
    "basis": "triangulated",
    "trackIds": ["left_pier_ground", "right_pier_ground"],
    "setbackM": null,
    "setbackBasis": "unknown"
  },
  "appearance": {
    "gateType": "folding-metal",
    "basis": "observed",
    "captureIds": ["3634175706844496", "1032166334733908"],
    "textureMode": "projected"
  },
  "review": {
    "status": "needs-review",
    "reason": "verify-side-junction",
    "releaseAllowed": false
  }
}
```

- ID ngoài lưu kiểu chuỗi để bảo toàn chữ số. Khoảng cách bằng mét, góc ghi rõ độ hay radian, mốc thời gian ISO 8601 UTC. Box chuẩn hóa theo toàn ảnh từ góc trên trái, u sang phải, v xuống dưới. Pixel gốc giữ nguyên để kiểm sai số. Màu đầu vào sRGB, chuyển không gian màu một lần.
- Nguồn thuộc tính nhận `surveyed`, `triangulated`, `observed`, `mapped`, `inferred`, `procedural` hoặc `unknown`. Giá trị chưa biết là `null`. Điều chỉnh kích thước theo quy tắc phải giữ giá trị thô và lý do. Điểm phù hợp, sai số hình học và tình trạng duyệt là ba trường khác nhau.
- Các trạng thái `draft → needs-review → accepted → published`. Chuyển `blocked` khi thiếu quyền, mâu thuẫn nghiêm trọng hoặc thiếu nguồn. Dữ liệu nguồn thay đổi đưa bản kế tiếp về needs-review. Mọi sửa tay giữ tác giả, lý do, phiên bản cơ sở và phạm vi. Không tự ghi đè sửa tay khi nạp bản đồ mới.
- Validate trước khi ghép và trước khi đóng gói. Từ chối khóa không biết ở schema nghiêm ngặt, ID mồ côi, tham chiếu vòng, capture kiểm chứng lọt vào tài sản, URL có token, đường dẫn thoát thư mục, polygon tự cắt và alias trùng hai căn đã duyệt mà không có quan hệ tách.

## 4. Ranh giới xuất bản

**Đề xuất** thêm chỉ mục chi tiết tùy chọn bên cạnh ô cơ sở. Mỗi mục chứa phiên bản, tileKey, buildingId, revision của vỏ được thay, danh sách bộ phận thay thế, anchor, bbox, LOD, URL tương đối có hash, kích thước, yêu cầu decoder, ID ghi công. Chỉ mục phiên bản lạ hoặc lệch revision giữ vỏ cũ. Phân phối attribution theo asset và theo gói, không chuyển ảnh thô hoặc toàn bộ nhật ký suy luận vào game.

**Kiểm tương thích**. Đọc lại một pack hiện tại sau encode/decode, so số phần tử và tọa độ. Mở pack cũ khi không có chỉ mục bổ sung. Thử hỏng sidecar, thiếu texture, đảo winding, đổi ID Overture, tách nhà và gộp lại. Kết quả mong muốn là vỏ hợp lệ liên tục, một collider được quản lý cho mỗi phần vật lý và khả năng truy nguyên từ ảnh hiển thị đến phiên bản nguồn.
