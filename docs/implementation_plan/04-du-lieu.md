# 04 · Thu thập, chuẩn hóa và kiểm kê dữ liệu

[Chỉ mục](README.md) · [Hợp đồng](05-hop-dong.md) · [AI và ghép ảnh](06-thi-giac.md)

## 1. Chốt vùng và thời điểm

**Đơn vị sản xuất** là đoạn đường có hai đầu nhận ra được trên ảnh, danh sách mặt giáp đường hai bên và một vành đệm đủ thấy các vật che. G1 lấy ngõ bên nhà mẫu làm mốc. G4 đo chiều dài theo đường tim, lưu tuyến bằng chuỗi điểm mét. Không dùng ranh giới hành chính chưa xác minh thay cho bán kính chơi. Với từng đoạn, lưu thời điểm muốn tái hiện và khoảng ngày chụp chấp nhận được. Nhà mẫu dùng ảnh ngày 15/11/2023. Ảnh 2025 và footprint bản phát hành 2026 có thể mô tả hiện trạng khác.

**Thiết lập GIS**. Dùng [QGIS và GeoPackage](https://docs.qgis.org/latest/en/docs/user_manual/managing_data_source/supported_data.html) cho lượt duyệt đầu. Một lớp cho mỗi loại đối tượng gồm footprint gốc, footprint hiệu chỉnh, tâm chụp kèm hướng, mặt tiền, lối vào, tim đường, vật cản và điểm kiểm tra. Giữ lớp gốc chỉ đọc. Dùng ID chuỗi, ngày, nguồn, sai số và trạng thái duyệt. Lọc lớp nghi vấn theo cụm thay cho sửa trực tiếp dữ liệu gốc.

- Đầu vào GeoJSON là WGS84 `[lon,lat]`. Tạo CRS dự án với `+proj=tmerc +lat_0=20.98319 +lon_0=105.7315 +k=1 +x_0=0 +y_0=0 +ellps=GRS80 +units=m +no_defs`. Trong GIS trục ngang là Đông, Bắc. Trong game `X=Đông, Y=lên, Z=−Bắc`. Cặp `xy` trong metadata La Phù là `[X,Z]`. Chuyển trục đúng một lần và làm tròn cm ở ranh giới xuất.
- Thử tâm → (0,0), điểm phía đông → X dương, phía bắc → Z âm. Kiểm tọa độ ảnh `3634175706844496` tại `[105.73198761169,20.982496395074]` cho gần `[50.70,76.79]` m. Chọn thêm bốn điểm ở rìa, chiếu khứ hồi sai dưới 2 cm so với số trước làm tròn. Sai số chuyển đổi tách biệt sai số GPS.
- [city-build.mjs](../../scripts/city-build.mjs) tạo ô vuông nửa cạnh 1,25R = 2.500 m, truy vấn OSM quanh tâm tới khoảng 3.550 m. [areaBox](../../scripts/reconstruction-io.mjs) lấy bốn góc ±R, trả bbox tây, nam, đông, bắc. Bbox Overture trong cache là `[105.712263,20.965124,105.750737,21.001253]`. Mapillary sau đó lọc tâm chụp trong vòng tròn. Với Overpass bbox phải chuyển sang nam, tây, bắc, đông. Gắn phạm vi chính xác cho mọi con số.

## 2. Xây lớp nền theo thứ tự

| Nguồn | Các bước và công cụ | Kiểm tra trước bước tiếp |
|---|---|---|
| [OpenStreetMap](https://www.openstreetmap.org/copyright) qua [Overpass](https://dev.overpass-api.de/overpass-doc/en/preface/commons.html) | Dùng các truy vấn hiện có cho areas, highways, nodes, điểm quan tâm, stops và transit. Lưu phản hồi và thời điểm. Ghép multipolygon outer/inner, phân loại cầu và lớp đường. Dựng đồ thị xe và đi bộ riêng | Kiểm đường một chiều, hẻm, ngõ cụt, đường giao nhau khác cao độ, khoảng trống trước cổng, thiếu thành viên relation |
| [Overture Buildings](https://docs.overturemaps.org/guides/buildings/) | [CLI Python](https://docs.overturemaps.org/getting-data/overturemaps-py/) theo bbox và release. Giữ ID gốc, nguồn, confidence, height, num_floors, vật liệu, kiểu mái nếu có. Trình tải đọc STAC khi cần. Ghim release trong bản cấu hình dựng thử hoặc dùng cache đã xác minh | Giải thích được số lượng gốc, bị loại, trùng và thêm mới. Báo riêng nhà chung mái, nhà xưởng và mái che |
| [Mapterhorn](https://mapterhorn.com/) | [city-terrain.mjs](../../scripts/city-terrain.mjs) lấy WebP Terrarium, giải mã và nội suy, xử lý độ dốc đường. Tệp `terrain.pack` hiện có ô 3 m, zoom 12, base 11 m | Ghi zoom thực dùng nếu hạ mức. Lưới 3 m là bước lấy mẫu, không phải độ chính xác đo cao. Kiểm chân tường, bậc và sân bằng dữ liệu cục bộ |
| [Mapillary API](https://github.com/mapillary/api-demo) hoặc ảnh đã được phép | Lập chỉ mục trước, lấy pixel sau. Dùng sequence và rotation, ghi tác giả, phiên bản và quyền theo ID | Kiểm phương vị bằng mốc ngã ba, phân loại chất lượng, tách ảnh kiểm chứng |
| Đo tại chỗ | Chụp từ vị trí được phép, ghi một kích thước nhìn thấy như khoảng hai mép trụ và một kích thước độc lập để kiểm tra. Lưu cách đo và dung sai | Không dùng cùng chiều dài vừa đặt tỷ lệ vừa chứng minh tỷ lệ |

### Hòa giải footprint

1. Kiểm ring kín, ít nhất 3 đỉnh phân biệt, không tự cắt, lỗ nằm trong vỏ. Gắn cờ hình học lỗi để sửa trong GIS. Giữ liên kết phần tách với ID cha. Không làm trơn mất góc cổng.
2. [overture-buildings.mjs](../../scripts/overture-buildings.mjs) cắt theo vùng, xử lý Polygon và MultiPolygon, bỏ công trình ngầm và phần ≤0,05 m². Giữ OSM khi đã có. IoU là diện tích giao chia diện tích hợp. Mã coi trùng khi IoU ≥0,42 hoặc phủ ≥82% đa giác nhỏ hơn đồng thời IoU ≥0,20. Ghi alias khi IoU ≥0,55. Đưa các trường hợp một–nhiều vào danh sách QA trước khi dùng kết quả loại trùng.
3. So các góc ổn định như chân trụ, giao tường và mép đường trên ≥3 căn. Nếu cùng lệch, ước lượng dịch và xoay 2D bằng các điểm tương ứng, dùng khớp bền vững và giữ điểm kiểm tra độc lập. Chỉ duyệt hiệu chỉnh nếu giảm sai số ngoài mẫu và không đẩy nhà lấn đường. Nếu mái, hiên và hàng rào nằm trên các mặt khác nhau, giữ từng mặt riêng.
4. Nguồn chiều cao ưu tiên đo có mốc, dữ liệu bản đồ có nguồn, ước tính tầng, rồi quy tắc. Ghi cờ nếu thay thế. Mã Overture hiện dùng tầng × 3,2 m hoặc 6,5 m khi trống, giới hạn 120 m. [outlineProfile](../../scripts/reconstruction-buildings.mjs) có nhánh tầng từ ảnh × 3,25 + 0,2 m. Chuẩn hóa sau khi có mẫu đo. Không cộng mái lần nữa nếu nguồn đã là chiều cao tới đỉnh.

## 3. Lập chỉ mục và chọn ảnh

[reconstruction-imagery.mjs](../../scripts/reconstruction-imagery.mjs) chia ô 0,004°, yêu cầu tối đa 500 bản ghi/trang, theo phân trang, phát hiện cursor lặp và loại trùng theo ID. Ưu tiên computed_geometry và computed_compass_angle, giữ nguồn gốc khi dùng GPS hoặc EXIF. Hướng quay chuẩn OpenSfM khác góc Euler. Giữ nguyên dữ liệu gốc. Model spherical, perspective và fisheye được kiểm riêng, orientation hiện phải bằng 1. Chuẩn hóa hoặc loại ảnh xoay sai, ghi lý do.

**Đo từ bản cache địa phương.** Dùng đúng proj4 của game, tính trọng tâm diện tích polygon phẳng, giữ trọng tâm cách gốc ≤2.000 m. Với mỗi trọng tâm, đếm các cặp `xy` khác nhau của camera spherical trong khoảng cách Euclid 20 và 30 m, không nhân bốn theo hướng cắt. Dùng lưới băm cạnh 30 m và xét 9 ô lân cận. Đếm một lần cho mỗi feature. Không áp dụng lọc tầm nhìn ở phép đo này.

| Phép đếm | Số lượng |
|---|---:|
| Feature Overture trong tệp gốc, release 2026-12-16.0 | 22.221 |
| Trọng tâm trong bán kính 2 km | 17.722 |
| Trong nhóm trên, có num_floors khác rỗng và khác 0 | 65 |
| Bản ghi panorama trong chỉ mục ảnh vùng chơi | 20.182 |
| Công trình có ≥3 vị trí panorama trong 20 m | 3.119 (17,6%) |
| Công trình có ≥3 vị trí panorama trong 30 m | 4.963 (28,0%) |
| Công trình không có vị trí panorama trong 30 m | 12.413 (70,0%) |
| Trong 100 m quanh gốc, có ≥3 vị trí trong 20 m | 34/104 |

Phép đếm bỏ qua ảnh perspective, mái rộng, vật cản, sai số tọa độ và chênh ngày. Dùng để ước lượng công khảo sát. Khi quyết định dựng, thay trọng tâm bằng điểm trên từng mặt, kiểm mặt quay về camera, tia gặp đúng tường đầu tiên, tỷ lệ mặt nằm trong ảnh, mật độ pixel và góc giao giữa các tia. Với nhà xưởng dài, lấy nhiều điểm dọc theo mặt. Xuất lớp màu theo điểm nhìn hữu dụng và mặt còn thiếu.

**Chụp bù**. Đi theo tuyến an toàn, không vào khu vực riêng. Giữ tiêu cự ổn định, ảnh gốc, thời gian, thứ tự, hướng và chiều cao máy. Chụp xiên trái, chính diện, xiên phải từ vị trí khác nhau, thêm góc thấy hông và mép mái khi được phép. Bắt đầu với chồng lấn 70–80%, kiểm lại ngay các điểm trùng thật. Ưu tiên sáng tán xạ, không rung và ít phản sáng. Tại ngõ hẹp, chụp thêm theo chiều dọc phố để lộ độ lùi. Không tính nhiều crop từ một panorama là nhiều tâm máy. Nếu thiếu góc, hạ phương pháp thay vì tự bổ sung ảnh làm bằng chứng.

## 4. Quyền dữ liệu và riêng tư

- Ghi nguồn, thời điểm tải, giấy phép, liên kết, biến đổi và người duyệt theo [NOTICE](../../NOTICE.md). Kiểm ghi công [OSM](https://www.openstreetmap.org/copyright), [Overture theo nguồn và theme](https://docs.overturemaps.org/attribution/) và [địa hình theo khu vực](https://mapterhorn.com/attribution). Tách dữ liệu bản đồ, texture ảnh và mã khi lập danh mục phát hành.
- [Mapillary công bố giấy phép ảnh](https://help.mapillary.com/hc/en-us/articles/115001770409-CC-BY-SA-license-for-open-data). Với texture dẫn xuất đang dùng, lưu ID, tác giả, ngày, URL, thay đổi và CC BY-SA 4.0 như hồ sơ nhà mẫu. Kiểm [điều khoản](https://www.mapillary.com/terms) và [hướng dẫn dữ liệu trích xuất](https://help.mapillary.com/hc/en-us/articles/4407521157138-Downloading-map-data-via-the-Mapillary-web-app) riêng. Chưa xác nhận quyền phân phối Map Features thì không đưa các bản ghi đó vào gói công khai, kể cả đã đổi định dạng. Giữ ghi công bắt buộc trong giao diện.
- Ảnh tự thu cần biên bản nguồn, mục đích, phạm vi được phép dùng, gửi xử lý ngoài và phân phối. Mặc định xử lý nội bộ. Kiểm mặt người, biển số, thông tin cá nhân, hình qua cửa và dữ liệu EXIF trước khi xuất hoặc gửi dịch vụ. Làm mờ từ bản sao, xem lại atlas và các mip. Chỉ dùng chữ cửa hàng công khai đã duyệt.
- Khi hết quyền hoặc có yêu cầu gỡ, khóa ID nguồn, tìm tất cả tài sản phụ thuộc qua [05](05-hop-dong.md), thay bằng vật liệu được phép, tái dựng và xóa bản phân phối cũ khỏi cache theo quy trình [09](09-san-xuat.md).
