# Đường La Phù · Ủy ban và trường tiểu học

Mốc là [ảnh 360° do người dùng chọn](https://www.mapillary.com/app/?pKey=1076488206700812) và 14 ảnh lân cận do bemaps2_hn chụp ngày 15/11/2023. Bản dựng mô tả giai đoạn đó. Không có thông tin xác minh hiện trạng mới hơn.

## Vào cảnh

Chạy `npm run dev` rồi dùng một trong các đường dẫn sau. Thay cổng 5173 bằng cổng Vite thông báo nếu khác.

- [Cổng UBND xã La Phù](http://127.0.0.1:5173/?city=laphu&village=1&start=uy-ban&row=0)
- [Cổng Trường Tiểu học La Phù](http://127.0.0.1:5173/?city=laphu&village=1&start=tieu-hoc&row=0)
- [Nhìn dọc đường](http://127.0.0.1:5173/?city=laphu&village=1&start=truong-va-uy-ban&row=0)

Ba nút phía trên chuyển điểm đứng. Phím W và S đi tới, đi lùi. A và D đổi hướng. M mở bản đồ. Tham số `row=0` tắt phần dựng thử Ngõ 311. Để đối chiếu bản nền, dùng `?city=laphu&village=1&row=0&civic=0`.

## Cách dựng và giới hạn

- [civic-survey.mjs](../../../scripts/civic-survey.mjs) đọc 15 ID cố định với Mapillary Graph API, tải ảnh gốc có làm mờ từ nguồn, ghi tệp vào `data/raw/laphu-civic`. Ảnh tải về và các hình chiếu phục vụ đo đạc ở lại máy. Dùng phép quay camera Mapillary và chiếu theo hai hướng 97° và 277°. Điểm chính ở (480, 322), tiêu cự quy đổi 380 px.
- Đường ngắm tâm bốn trụ được đánh dấu bằng tay trên nhiều góc nhìn. Ước lượng giao điểm bằng bình phương tối thiểu. Chọn đoạn OSM 212243849 làm trục, dịch chung 4,65 m theo phương ngang để ghép đường xe chụp với đường OSM. Sai số giữa các tia không bao gồm sai số địa lý tuyệt đối. Khoảng lệch dọc đường giữa tâm hai cổng ước tính 15,5 m.
- [laphu-civic.js](../../../src/laphu-civic.js) dùng mét. Chiều rộng 9,1 m trên đoạn 52 m là giá trị thử theo vị trí cổng và mép hè. Chưa đo thực địa. Tuyến lái xe giữ đường tim OSM. Tám khối nền được thay tại thời điểm chạy, bao gồm vỏ trường học và dấu mái chồng đường. Cổng cơ quan thông vào sân, cổng trường đóng như ảnh. Không dựng nội thất.
- Biển lớn, tranh tường, gạch và đá ốp lấy mẫu từ ảnh. Chữ chính được viết lại cho dễ đọc. Mặt khuất, cao độ, vị trí dãy phía sau và cây được ước lượng. Ảnh đóng góp của bemaps2_hn và texture chuyển thể theo [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). ID và tác giả từng ảnh nằm trong [scene.json](../../../public/cities/laphu/civic/scene.json) và mục nguồn trong game.
- Bản dựng dùng bộ tạo cây có sẵn và gộp các chi tiết kiến trúc theo vật liệu. Chỉ hai tài sản `facades.jpg` và `scene.json` được đưa vào thư mục công khai của khu này. Không gửi ảnh tới OpenAI.

## Tái tạo và kiểm tra

1. Để chơi, chỉ cần dữ liệu đã đóng gói. Khi cần dựng lại atlas, cài phụ thuộc của dự án và Chromium của Playwright, cấu hình `MAPILLARY_TOKEN` trong `.env.local` nếu chưa có các ảnh trong bộ nhớ đệm. Chạy `npm run civic:survey`. Nếu đổi ảnh phải đánh dấu lại vị trí các trụ và vùng lấy mẫu.
2. Chạy `node --test tests/laphu-civic.test.mjs` để kiểm tra vị trí, va chạm tại hai cổng, lòng đường, tọa độ texture và các tài sản sẽ phát hành.
3. Với Vite đang chạy, dùng `GAME_URL=http://127.0.0.1:5173 npm run civic:check` trên macOS. Xem ảnh và báo cáo đi bộ ở `test-results/civic`. Chạy `npm test` và `npm run build` để kiểm tra cả dự án.
