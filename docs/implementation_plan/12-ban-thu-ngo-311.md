# 12 · Chạy và kiểm tra bản thử Ngõ 311

[Chỉ mục](README.md) · [Hồ sơ khảo sát](../../cities/laphu/row/README.md) · [Nhà trụ đỏ](../../cities/laphu/house-poc/README.md) · [Lemo](11-tai-su-dung-lemo.md)

Bản thử tích hợp nhà trụ đỏ vào thế giới có đường, giao thông và địa hình. Đây là bước triển khai thử G3. Việc duyệt đúng căn, đo ngoài thực địa và thử nhận dạng mù vẫn còn mở.

## Mở game

Từ gốc dự án, chạy `npm ci` nếu chưa có các gói phụ thuộc, sau đó chạy `npm run dev`. Dùng cổng Vite in ra. Các liên kết dưới đây dùng cổng mặc định.

| Liên kết | Mục đích |
|---|---|
| [Đi bộ ở Ngõ 311](http://127.0.0.1:5173/?city=laphu&village=1&start=ngo-311) | Nhìn về cổng trụ đỏ, đi bằng WASD, giữ Shift để chạy. Mở bản đồ để đổi điểm đến |
| [Xem riêng nhà](http://127.0.0.1:5173/?city=laphu) | Tách nền làng, giữ mô hình gốc để đối chiếu ảnh |
| [Lái xe trong làng](http://127.0.0.1:5173/?city=laphu&village=1) | Chọn điểm xuất phát bình thường. Ngõ 311 có trong danh sách |
| [So với làng gốc](http://127.0.0.1:5173/?city=laphu&village=1&row=0) | Bỏ toàn bộ phần ghép mới, kể cả va chạm nhà mẫu |
| [Mở rộng thử nghiệm](http://127.0.0.1:5173/?city=laphu&village=1&start=ngo-311&facades=all) | Thêm chi tiết cho các mặt tiền đủ chỗ trong những ô đang tải ở cự ly gần |

## Phân loại dữ liệu

Ảnh ngày 15/11/2023, dấu mái Overture bản 16/12/2026 và mạng đường OSM lưu ngày 28/12/2026 có thể khác nhau về hiện trạng. Mã nhà trong dãy là mã tạm phục vụ khảo sát. Không dùng cho địa chính.

| Hồ sơ | Số căn | Xử lý |
|---|---:|---|
| lp-row-04 | 1 | Dùng hình học và atlas G2 đã có từ 10 ảnh. Giữ tọa độ mét của mô hình. 14 ảnh kiểm tra tách khỏi tập dựng |
| lp-row-05 | 1 | Giữ các đặc điểm đã suy ra từ ảnh trong ô gốc |
| 01, 02, 03, 07, 09, 11, 12, 13 | 8 | Dựng cổng, cửa, gờ, mái che, lan can theo chiều ngang và khoảng trống. Màu, kiểu và vị trí cửa đều là ước lượng |
| 06, 08, 10, 14 | 4 | Giữ chi tiết nền do khoảng trống tính được dưới 20 cm |

Dấu mái của nhà mẫu lệch khoảng 10 m so với mốc ảnh trong hồ sơ G1. Khi ghép vào làng, game ẩn đúng một vỏ nhà theo ID và thay vùng va chạm của nó. [street-fit.json](../../cities/laphu/row/street-fit.json) giữ lối vào lõm của G2, nối về tường sau ước lượng, bổ sung thân và cành dưới tán cây. Các cột trùng cổng được lọc khi chạy. Cần kiểm tra lại ranh đường và góc tường bằng [tuyến chụp bổ sung](../../cities/laphu/row/reshoot.json). Hai vết ghép cạnh nhà và kích thước thực địa còn cần đối chiếu.

## Dựng lại và kiểm thử

1. Kiểm tra `cities/laphu/row/row.json`, `street-fit.json`, `public/cities/laphu/house-poc/` và các ô bản đồ hiện có. Không cần token khi chạy các lệnh dưới đây với dữ liệu đã đóng gói.
2. Chạy `npm run street:build`. [Trình biên dịch](../../scripts/laphu-street.mjs) đọc 475 ô, ghép ID, lấy mẫu dọc mặt tường cách nhau tối đa 40 cm và kiểm tra chiều vươn mỗi 10 cm đến 1 m. Khoảng trống chỉ là ước lượng theo đa giác. Nếu dấu mái, cạnh khảo sát, phiên bản hoặc mốc ghép sai, dừng và rà lại trước khi thay bản cũ. Lệnh `city:build` cũng làm bước này trong thư mục tạm khi đủ hồ sơ.
3. Kiểm tra `public/cities/laphu/house-poc/street.json` và `test-results/laphu-street/{tiles,batch}.json`. Danh sách mặc định gồm 150 hồ sơ ưu tiên kiểm tra, xếp dãy khảo sát trước rồi đến công trình gần nhà mẫu. Đổi số lượng bằng `npm run street:build -- 50`. Danh sách này chưa được duyệt.
4. Chạy `node --test tests/laphu-street.test.mjs tests/g0-hardening.test.mjs` hoặc `npm test`. Với Vite đang chạy và Chromium của Playwright đã cài, chạy `npm run street:check`. Nếu dùng cổng khác, đặt biến môi trường `GAME_URL` cho tiến trình kiểm thử. Lệnh chụp các góc nhìn, kiểm tra 8 mặt tiền, đi bộ, đi xa và quay về. Mở `test-results/laphu-street/smoke.json`, `walk.jpg`, `west.jpg`, `east.jpg`, `side.jpg`.
5. Chạy `npm run build` và `npm run preview` để kiểm tra gói công khai. Danh mục phải giữ `housePoc`, loại `furniture.json` cục bộ của La Phù và các tệp phụ macOS. Kịch bản kiểm tra tự động dùng các hàm chỉ có trên máy chủ phát triển.

## Xuất GLB bằng công cụ Lemo

Lệnh `npm run street:export` dùng bản Lemo bên cạnh dự án hoặc thư mục do biến `LEMO_ROOT` trỏ tới. Cài phụ thuộc bằng `npm ci` tại `framework/lemo-animation/integrations/environment` trong bản Lemo tin cậy nếu chưa có. Trở lại gốc La Phù để chạy lệnh xuất. Game, bộ kiểm thử mặc định và bản build chạy độc lập với Lemo.

[Trình xuất](../../scripts/street-export.mjs) gọi trực tiếp `checkGLB(bytes)` từ `import.mjs` của Lemo và dùng glTF Transform trong cùng gói. Bỏ mặt nền phố trùng với nền làng, giữ tọa độ, ghép thành hai nhóm vật liệu, chuyển trục V cho glTF. Khi đọc lại, so từng tọa độ, UV, màu, chế độ cắt alpha và SHA-256 ảnh. Không chạy bước tự đặt lại tâm và tỷ lệ của `produce`.

Đầu ra trong `test-results/laphu-street/` gồm `house.glb` và `house.glb.json` với nguồn ảnh, giấy phép texture, mã phiên bản Lemo, hash của module, vùng va chạm và kết quả kiểm tra. Lượt xuất đầu có 1.402 tam giác, 4.545.544 byte, 0 lỗi và 0 cảnh báo. Mô hình nằm ở tọa độ làng, trục Y hướng lên, mặt đất Y = 0. Khi nhập vào công cụ khác, chọn vật thể và đưa camera về vật được chọn. Không nạp thêm GLB vào cảnh đang hiển thị mô hình JSON.

## Phạm vi kết quả

Toàn bộ 22.641 công trình có 8 hồ sơ với bằng chứng ảnh trong các ô nền. Có 7.711 ứng viên mặt tiền đủ khoảng trống theo phép lấy mẫu. Con số này không đo mức giống nhà thật. Chưa chạy mô hình AI mới, chưa xử lý ảnh hàng loạt hoặc tái tạo quang trắc toàn làng.

Nhà ghép dùng hai lưới, tải atlas trong 65 m và nhả khi ra ngoài 85 m. Khi thiếu ảnh, game giữ hình học màu cơ bản. Khi thiếu hồ sơ hoặc sai mã nhà, game giữ làng gốc. Kết quả thử chạy bằng SwiftShader khi lái xe đạt 3,4 FPS trong một lượt có tác vụ khác chạy đồng thời. Cần đo lại trên GPU mục tiêu trước khi mở rộng mặc định. Dùng cùng tuyến và cấu hình để so sánh ba chế độ làng gốc, dãy thử và toàn làng.
