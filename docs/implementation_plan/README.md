# Kế hoạch triển khai La Phù Simulator 3D

**Mốc khảo sát 29/12/2026 · [La Phù 35110d2](https://github.com/tavanvinh172/laphu-simulator/commit/35110d2f27083d10066f394faa774d19c3230b2a) · Lemo cục bộ b32d715**

Mục tiêu đầu tiên là để một người quen La Phù đi bộ từ đầu ngõ, nhận ra đúng dãy nhà và tìm được cổng cần đến từ cả hai chiều. Phép thử này chi phối cách chọn ảnh, phân biệt hai căn liền kề, dựng độ sâu hiên và quyết định chi tiết nào được tải khi đến gần.

**Bản thử đã chạy** · [Ngõ 311 trong cảnh làng, cách kiểm thử và xuất GLB bằng Lemo](12-ban-thu-ngo-311.md). Các mục kế hoạch bên dưới ghi lại mốc khảo sát ban đầu.

## Quyết định cần giữ xuyên suốt

1. Phát triển trên Worldhood hiện có. Giữ Three.js, Vite, định tuyến, vật lý, địa hình, định dạng ô 3D và trình tải. Xử lý ảnh, AI và dựng hình ở máy sản xuất. Người chơi chỉ tải tài sản tĩnh.
2. Chọn phương pháp **theo từng mặt và từng bộ phận**. Một nhà có thể có cổng đo từ nhiều ảnh, ban công dựng theo tham số và lưng nhà ước lượng. Mỗi bộ phận có nguồn hình học và nguồn vật liệu riêng.
3. Ưu tiên đúng căn, đúng vị trí tương đối với đường và đúng dấu hiệu nhận dạng trước khi tăng độ phân giải. Cho phép bỏ qua ghép mơ hồ. Một đa giác mái có thể chứa nhiều căn và một căn có thể gồm nhiều khối.
4. Dùng quy trình đa ảnh bán tự động cho các công trình quan trọng. Dùng mặt đứng theo tham số cho phần lớn dãy nhà. Dùng quy tắc địa phương có thể tái tạo cho vùng thiếu ảnh. Đầu tư quét dày khi kết quả đo chứng minh có lợi.
5. Mở rộng theo thứ tự **1 căn → 10 căn → 100–200 m phố → 100–200 căn → vùng chơi bán kính 2 km**. Không cam kết tỷ lệ nhà giống thực trước khi kiểm kê mặt tiền có thể quan sát.

## Cách dùng bộ tài liệu

| Khi cần | Mở | Kết quả cần lấy |
|---|---|---|
| Tiếp nhận dự án | [01 · Hiện trạng và kiến trúc](01-kien-truc.md) | Giới hạn phiên bản, sơ đồ hệ thống, điểm nối mã |
| Chia việc | [02 · Các giai đoạn](02-lo-trinh.md) | Phụ thuộc, người phụ trách, đầu ra, điều kiện chuyển giai đoạn |
| Thiết lập máy và tái lập | [03 · Sổ tay vận hành](03-van-hanh.md) | Các lệnh hiện có, đầu vào riêng, cờ cấu hình và khôi phục |
| Chọn địa bàn và lấy dữ liệu | [04 · GIS và ảnh đường phố](04-du-lieu.md) | Hệ tọa độ, độ phủ, thu thập, quyền sử dụng |
| Thiết kế dữ liệu | [05 · Định danh và hợp đồng dữ liệu](05-hop-dong.md) | ID, bằng chứng, ngoại lệ, định dạng kết nối |
| Chọn mô hình, ghép ảnh | [06 · Thị giác và AI](06-thi-giac.md) | Đánh giá mô hình mở, quy tắc ghép, duyệt thủ công |
| Dựng công trình và cảnh | [07 · Tái tạo 3D](07-tai-tao.md) | Ba phương pháp, chi tiết kiến trúc, vật liệu, Lemo |
| Tích hợp trò chơi | [08 · Runtime và hiệu năng](08-runtime.md) | Ô dữ liệu, LOD, va chạm, đo tài nguyên |
| Sản xuất và cập nhật | [09 · Tự động hóa và phát hành](09-san-xuat.md) | Cache, hàng đợi, CI, chi phí, triển khai và quay lui |
| Quyết định phát hành | [10 · Kiểm thử và rủi ro](10-nghiem-thu.md) | Định nghĩa phép đo, ma trận lỗi, biên bản nghiệm thu |
| Lấy mã hoặc tham khảo Lemo | [11 · Tái sử dụng Lemo](11-tai-su-dung-lemo.md) | Đường dẫn và tên hàm, điểm cần sửa, giấy phép và bộ thử khi chuyển mã |

**Cách đọc trạng thái.** “Hiện có” chỉ phần thấy trong mã hoặc dữ liệu ở mốc khảo sát. “Đã lưu” chỉ kết quả của lần chạy trước. “Đề xuất” là công việc tương lai, gồm cả hợp đồng dữ liệu, mã nhiệm vụ, ngưỡng nghiệm thu và ước lượng công sức. Các ví dụ JSON là thiết kế minh họa. Chỉ [sổ tay vận hành](03-van-hanh.md) liệt kê chuỗi lệnh dự án đã có. Chưa cài công cụ, gọi dịch vụ ảnh/AI, chạy lại build hoặc thay đổi mã trong đợt lập kế hoạch này.

## Phần dự kiến lấy từ Lemo

Ưu tiên kiểm tra GLB bằng `checkGLB` và trích phần thống kê tài sản từ `produce`. Thử `placeProp` cho đạo cụ tĩnh và `habitatScatter` cho cây nền. Việc dựng nhà theo mét, ghép ảnh và kiểm tra mốc địa lý thuộc La Phù. Đọc [bảng phân loại từng tệp](11-tai-su-dung-lemo.md) trước khi chuyển mã, đặc biệt quy tắc về tâm mô hình, UV và giấy phép.

## Ba việc trước khi tăng quy mô

- Bảo vệ mô hình nhà mẫu khi dựng lại làng và tách kiểm thử hai chế độ. Xem [G0](02-lo-trinh.md#g0).
- Chọn các điểm chụp kiểm chứng chưa dùng để đo hoặc lấy texture. Cả bốn ảnh so sánh cũ đều xuất hiện trong danh sách nguồn của mô hình.
- Chốt đoạn ngõ quanh căn trụ đỏ bằng bản đồ và ảnh, kiểm tra từng lối vào. Chỉ khởi động xử lý hàng loạt sau khi phân biệt được hai nhà chung mái và xác nhận chi phí trên một căn đạt.

**Ngoài phạm vi bản đầu** gồm nội thất khuất hoàn toàn, xác định chủ sở hữu, giá trị trắc địa hay địa chính, đồng bộ thời gian thực, nhiều người chơi và sinh cảnh bằng AI trong trình duyệt. Các chức năng di chuyển có sẵn phải tiếp tục hoạt động. Nguồn tham khảo được đặt ngay tại quyết định kỹ thuật sử dụng chúng.
