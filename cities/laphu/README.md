# Tái tạo La Phù trong Worldhood

Mở `http://127.0.0.1:5173/?city=laphu` sau khi chạy `npm run dev`. Khu vực chơi lấy tâm và bán kính 2 km từ [city.json](city.json). Đường giao thông, vỉa hè và đồ thị định tuyến tiếp tục lấy từ OpenStreetMap.

Kinh nghiệm mặc định của La Phù hiện là PoC tái tạo một ngôi nhà thực từ ảnh Mapillary: [Nhà góc ngõ có trụ viền đỏ](house-poc/README.md). Hồ sơ ghi rõ phần dựng từ ảnh, phần ước lượng, độ lệch so với Overture và kết quả kiểm thử.

## UBND và Trường Tiểu học La Phù

[Mở cảnh giữa hai cổng](http://127.0.0.1:5173/?city=laphu&village=1&start=uy-ban&row=0). Chọn **Ủy ban**, **Tiểu học** hoặc **Dọc đường** ở đầu màn hình. [Hồ sơ ảnh, phương pháp, giới hạn và kiểm thử](civic/README.md).

## Đi bộ ở Ngõ 311

Mở [nhà trụ đỏ trong làng](http://127.0.0.1:5173/?city=laphu&village=1&start=ngo-311) để xem nhà mẫu trong cảnh có giao thông. Tám mặt tiền lân cận được dựng theo quy tắc ước lượng. Xem [hướng dẫn dựng lại, kiểm thử và xuất GLB bằng Lemo](../../docs/implementation_plan/12-ban-thu-ngo-311.md).

## Dựng và cập nhật

Cài Node theo `.node-version`, FFmpeg trên `PATH` và Python 3.11 trở lên có Overture CLI. Bản thử dùng Python 3.12. Nếu máy có nhiều bản Python, đặt `OVERTURE_PYTHON` thành đường dẫn tới bản đã cài CLI.

```powershell
npm ci
py -3.12 -m pip install overturemaps==2.2.0
$env:OVERTURE_PYTHON = py -3.12 -c "import sys; print(sys.executable)"
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm run city:build -- laphu
```

Điền `MAPILLARY_TOKEN` từ [Mapillary Developers](https://www.mapillary.com/dashboard/developers) để cập nhật ảnh và vật thể. Điền `OPENAI_API_KEY` để phân tích ảnh bằng OpenAI Responses API. Model mặc định là `gpt-4.1-mini`. Ảnh gửi cho API dưới dạng phối cảnh đã cân bằng, với `store: false`. Hai khoá chỉ được đọc bởi script dựng.

- Lần dựng đầu tải bản Overture mới nhất qua STAC và chỉ truy vấn đường bao trong hộp tọa độ bao quanh vùng chơi. Các lần dựng sau dùng cache theo phạm vi và bản phát hành. Nếu Overture trùng công trình OSM, giữ hình học OSM và lưu liên kết GERS khi mức chồng lấn đủ cao.
- Ảnh Mapillary lấy theo ô và phân trang. Pipeline lưu tọa độ gốc đã chọn, nguồn tọa độ, hướng, ma trận tư thế, thời điểm chụp, tác giả và ID ảnh. Ảnh 360° được chiếu thành phối cảnh có hướng tuyệt đối. Góc mở của ảnh được dùng lại khi ghép và khi chụp đối chiếu.
- Vision nhận diện mặt tiền riêng biệt và các ô bao cửa sổ, ban công, cửa chính, biển hiệu, đồng thời ghi màu tường, màu mái, kiểu mái, số tầng và vật liệu nếu nhìn thấy. Ghép không gian dùng nhiều tia cắt mặt tường gần nhất. Các kết quả mơ hồ bị loại. Kết quả hợp nhất lưu ảnh nguồn, mức đồng thuận và điểm tin cậy. Điểm này dùng để lọc và xếp hạng, chưa được hiệu chuẩn thành xác suất.
- Mỗi lần dựng phân tích tối đa 60 góc nhìn mới theo mặc định. Đặt `RECONSTRUCTION_VISION_BUDGET` trong `.env.local` để thay đổi chi phí mỗi lần chạy. Chạy lại để xử lý các góc nhìn còn lại. Các ô API, ảnh, kết quả Vision và bản địa hình đã tính được lưu trong `data/raw/cities/laphu/`.
- Đặt `RECONSTRUCTION_REFRESH=1` để kiểm tra bản Overture mới và làm mới cache Mapillary. `npm run city:build -- laphu --refresh` cũng làm mới OSM và nguồn địa hình. Trên Windows, dừng Vite trước khi dựng để trình theo dõi tệp không giữ thư mục đích.
- Khi thiếu khoá, build có thể dùng bằng chứng đã cache. Công trình thiếu ảnh lấy số tầng, màu và vật liệu từ thẻ bản đồ nếu có, sau đó mới dùng mẫu hình học và bảng màu cục bộ. Chiều cao suy từ số tầng, độ dốc mái và kích thước cửa vẫn là ước tính. Kích thước cửa có cờ riêng khi được hiệu chỉnh về kích thước hợp lý. Worldhood tắt vạch sơn tự sinh ở La Phù. Mặt tường có ảnh không tự suy ra cấu tạo phía sau. Một footprint có thể bao nhiều căn nhà liền kề.
- Đèn, cột điện, biển báo và thùng rác lấy từ tọa độ do Mapillary ước lượng bằng nhiều ảnh. Pipeline lọc các vật thể cũ và trùng, kiểm tra giao cắt với nhà, dời điểm nằm sai trên lòng đường khi tìm thấy mép đường gần đó và lưu cả vị trí gốc lẫn độ dời.

## Kiểm tra chất lượng

Bộ mẫu [reconstruction-observations.json](reconstruction-observations.json) lưu các thuộc tính đã đọc trực tiếp từ ảnh QA, kèm tác giả và ID ảnh. Bộ mẫu này có thể được dựng lại khi cache Vision còn trống.

```powershell
npm run dev
# Trong terminal thứ hai
npm run city:compare -- laphu --limit=4
```

Kết quả nằm trong `test-results/laphu-reconstruction/`. Ảnh đối chiếu ghép ảnh Mapillary với góc máy 3D cùng tọa độ, hướng nhìn và góc mở. Cao độ camera được ước tính ở 2,3 m so với mặt đất. Nếu footprint chặn điểm chụp, báo cáo ghi khoảng dịch tối thiểu tới vị trí đứng gần đó. Báo cáo JSON có các ghép polygon đã chấp nhận, ô 3D đã tải, draw calls, tam giác, FPS và một lần dịch chuyển kiểm tra streaming. Số FPS phụ thuộc GPU, driver, độ phân giải và chế độ headless. La Phù khởi động với cấu hình ưu tiên FPS. Thêm `&quality=0` vào URL để bắt đầu ở chất lượng đầy đủ. Kiểm tra ảnh trực quan để đánh giá silhouette, khoảng lùi mặt tiền và chi tiết nhìn thấy.

`public/cities/laphu/reconstruction.json` ghi độ phủ toàn vùng và số công trình có bằng chứng ảnh. Chỉ mục 3D giữ hộp bao mỗi ô. Mỗi `.pack` nén chứa mesh cùng nguồn, thuộc tính và bằng chứng theo từng công trình. Lớp hiển thị dùng một mesh shell màu đỉnh mỗi ô, chi tiết mặt tiền dùng instancing và chỉ xuất hiện gần camera, còn Worldhood tải và loại bỏ ô theo khoảng cách.

## Nguồn dữ liệu và mã tham khảo

- Đường và footprint OpenStreetMap theo ODbL 1.0. Công trình bổ sung theo ODbL của theme Buildings. Ghi công Overture Maps Foundation và các nguồn công trình liệt kê trong bản dựng. [OpenStreetMap](https://www.openstreetmap.org/copyright), [Overture Buildings](https://docs.overturemaps.org/guides/buildings/), [Overture Attribution](https://docs.overturemaps.org/attribution/), [overturemaps-py](https://github.com/OvertureMaps/overturemaps-py).
- Ảnh Mapillary theo CC BY-SA 4.0. Ảnh đối chiếu ghi ID, tác giả, ngày chụp, nguồn và thao tác chiếu lại. Ảnh và thumbnail nằm trong cache QA, còn bộ thuộc tính bản đồ suy ra từ ảnh được gắn ODbL. Điểm `map_features` có nguồn và điều khoản Mapillary riêng, được ghi trong manifest vật thể. Kiểm tra điều khoản hiện hành khi phân phối lại phần trích xuất API. [Giấy phép ảnh](https://help.mapillary.com/hc/en-us/articles/115001770409-CC-BY-SA-license-for-open-data), [Dữ liệu dẫn xuất](https://help.mapillary.com/hc/en-us/articles/115001777705-OpenStreetMap-compatibility), [Map Features](https://help.mapillary.com/hc/en-us/articles/115002332165-Map-features), [Điều khoản Mapillary](https://www.mapillary.com/terms).
- Kiểm tra endpoint và quy ước camera với ví dụ API và SDK mã nguồn mở. Phép chiếu dùng quy ước OpenSfM và thư viện Three.js có sẵn. Ghép footprint dùng thư viện polygon-clipping có sẵn. [Mapillary API Demo](https://github.com/mapillary/api-demo), [Mapillary Python SDK](https://github.com/mapillary/mapillary-python-sdk), [MapillaryJS Coordinates](https://mapillary.github.io/mapillary-js/docs/theory/coordinates/), [OpenSfM](https://github.com/mapillary/OpenSfM), [polygon-clipping](https://github.com/mfogel/polygon-clipping), [Three.js](https://github.com/mrdoob/three.js).
- Vision dùng JSON Schema để kiểm tra đầu ra trước khi hợp nhất. Playwright dùng đường kiểm tra camera và streaming của game trong Vite dev. [OpenAI Vision](https://developers.openai.com/api/docs/guides/images-vision), [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs), [Playwright Screenshots](https://playwright.dev/docs/screenshots).
