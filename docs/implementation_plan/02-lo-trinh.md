# 02 · Thứ tự công việc và điều kiện chuyển giai đoạn

[Chỉ mục](README.md) · [Cách chấm đạt](10-nghiem-thu.md)

Tất cả giai đoạn dưới đây là kế hoạch. Mỗi mã nhiệm vụ có thể dùng làm đầu việc riêng. Người duyệt so sánh bằng chứng với [các chỉ số](10-nghiem-thu.md) trước khi tăng phạm vi. Một người có thể đảm nhiệm nhiều vai trò. Với đánh giá nhận dạng, mời người quen địa bàn chưa tham gia dựng.

| Giai đoạn | Phụ thuộc | Chủ trì và phối hợp | Dự toán ngày công ban đầu |
|---|---|---|---:|
| G0 · Tái lập | Bản sạch và cache riêng nếu có | Kỹ sư build, QA | 2–4 |
| G1 · Khảo sát | G0 | GIS, khảo sát hiện trường, quản lý nguồn | 3–6 |
| G2 · Một nhà | G1 | Thị giác máy tính, họa sĩ 3D | 5–10 |
| G3 · Mười nhà | G2 | GIS, AI, 3D, Three.js | 8–16 |
| G4 · Một đoạn phố | G3 | Three.js, môi trường, QA | 6–12 |
| G5 · Lô 100–200 căn | G4 | Hạ tầng dữ liệu, QA, 3D | 10–20 cộng thời gian sửa từng căn |
| G6 · Toàn vùng | G5 | Vận hành, GIS, QA, phát hành | Tính từ năng suất và độ phủ thực đo |

Dự toán dành cho lập kế hoạch nhân lực, giả định có quyền dùng ảnh, máy phát triển, người duyệt và công cụ nền đang hoạt động. Chưa cộng chờ cấp quyền, thu thập bù, chờ GPU hoặc vận hành dài hạn. Đánh giá lại sau G2 và G4 theo giờ người, giờ máy và tỷ lệ phải làm lại.

<a id="g0"></a>
## G0 · Khóa đường cơ sở

1. **G0.1** Kiểm kê bản clone sạch và bản máy sản xuất theo [03](03-van-hanh.md). Ghi commit, lockfile, trình duyệt, phần cứng, hash tệp công khai và nguồn riêng khả dụng.
2. **G0.2** Chạy kiểm thử và build tĩnh trước. Đo cả hai URL trên cùng thiết bị, lưu ảnh, log mạng, FPS, heap và lộ trình. So với báo cáo đã lưu, không trộn kết quả.
3. **G0.3** Trong vòng triển khai tới, bảo toàn thư mục nhà mẫu khi đổi bản dựng. Thêm kiểm thử tệp bị thiếu, lỗi sau đổi thư mục, URL toàn làng, nguồn tùy chọn bị loại khỏi bản công khai. Xác thực đường dẫn thực sự tồn tại trước khi chuyển phiên bản.
4. **G0.4** Thử khôi phục từ bản trước. Dùng lại tập cache riêng trên bản dựng thử, kiểm tra có thể vận hành không khóa.

**Bàn giao** gồm danh sách phụ thuộc, ảnh đối chứng hai chế độ, bảng độ trễ, ma trận đầu vào bắt buộc và biên bản khôi phục. **Đạt** khi kiểm thử hiện có qua, hai chế độ mở đúng, một lần dựng lại trong bản sao giữ nhà mẫu, thử ngắt giữa chừng vẫn mở được bản cũ. Nếu mất cache riêng, tiếp tục kiểm tra bản đóng gói và lập danh sách cần chụp lại. Chưa xác nhận tái lập phép đo.

<a id="g1"></a>
## G1 · Dữ liệu và mặt tiền chuẩn

1. **G1.1** Khoanh dãy quanh điểm `x=48.72, z=71.73` bằng QGIS. Vẽ hai mép đường, ngõ rẽ, mái, chân tường, cổng và đối tượng che. Chọn ít nhất 10 căn liên tiếp có thể phân biệt bằng khảo sát. Lập mã riêng nếu cùng mái.
2. **G1.2** Đóng băng phiên bản OSM, Overture và metadata ảnh. Kiểm hộp bao và trục. Lập ma trận từng mặt × vị trí chụp theo [04](04-du-lieu.md). Chọn ngày mục tiêu cho từng đoạn.
3. **G1.3** Lấy ảnh cần thiết, làm mờ và kiểm quyền. Tách trước ảnh dựng, ảnh điều chỉnh và ảnh kiểm chứng. Đánh dấu mặt bị cây, dây, cửa đóng hoặc trùng hình.
4. **G1.4** Hai lượt duyệt độc lập cho các ranh giới chưa rõ. Đưa phần chưa phân giải vào danh sách cần khảo sát. Chốt bảng 5–8 đặc điểm nhận dạng mỗi căn có đủ căn cứ và các kích thước kiểm chứng.

**Bàn giao** gồm dự án GIS, danh mục ảnh, danh sách điểm đo, hồ sơ [05](05-hop-dong.md) và tuyến chụp bù. **Đạt** khi toàn bộ mặt giáp đường trong mẫu có trạng thái, nguồn và lý do chọn A/B/C, không trùng ảnh giữa tập dựng và tập kiểm chứng. Nhà G2 có ít nhất hai góc kiểm chứng mới và một chiều dài kiểm tra độc lập nếu muốn xác nhận đơn vị mét.

<a id="g2"></a>
## G2 · Một căn hoàn chỉnh

1. **G2.1** Tái lập căn trụ viền đỏ từ dữ liệu riêng. Kiểm lại hai điểm nối hông có RMS trên 19 px. Đóng băng bản cũ để đối chiếu.
2. **G2.2** Dựng cổng, trụ, mái hiên, vòm và ban công thành các khối có độ sâu. Tách cây và cột khỏi tường, vá nhiều góc, dùng bề mặt trung tính ở vùng mất quan sát.
3. **G2.3** So cùng camera giữa bản cũ, bản tham số cải tiến và quét đa ảnh nếu đủ điều kiện. Giữ phương án có chi phí thấp nhất đạt tiêu chí. Xuất mô hình, vật liệu, va chạm và dữ liệu nguồn. Nếu dùng GLB, áp dụng bộ kiểm và ca thử trong [chương Lemo](11-tai-su-dung-lemo.md).
4. **G2.4** Đi bộ sát cổng, đi ngang và từ ngõ bên, chụp hai góc độc lập. Ghi thời gian sửa tay theo bộ phận.

**Bàn giao** gồm một nhà có thể dựng lại, hồ sơ sai số, ảnh đối chứng và tài sản chỉnh sửa được. **Đạt** khi qua M1, M2 và M4 của [10](10-nghiem-thu.md), không còn lỗ nhìn xuyên ngoài chủ ý. Nếu thiếu góc mới, ghi trạng thái “đã đối chiếu ảnh nguồn”, chờ nghiệm thu độc lập.

<a id="g3"></a>
## G3 · Mười căn liền kề

1. **G3.1** Lấy mẫu gồm nhà chung tường, nhà góc, nhà thiếu góc, nhà bị che và nhà thiếu ảnh. Nếu dãy thiếu một nhóm, bổ sung ca ngoài dãy cho kiểm thử, giữ mẫu chính cố định.
2. **G3.2** Đo quy tắc hiện tại, mô hình mở và duyệt tay trên cùng tập. Cố ý giấu một số ảnh của căn đủ dữ liệu để thử B và C, báo riêng nhóm giả lập.
3. **G3.3** Dựng theo hồ sơ từng mặt, kiểm tiếp giáp và cửa, bổ sung chi tiết vào ô nền. Khôi phục vỏ cũ khi tải chi tiết thất bại. Kiểm tra tắt chi tiết giữ nguyên vị trí va chạm.
4. **G3.4** Duyệt 100% ghép. Chạy bài nhận dạng mù và ghi số phút sửa. Đổi một thuộc tính căn giữa rồi xác nhận các căn không liên quan giữ nguyên.

**Bàn giao** gồm 10 hồ sơ, danh mục mô-đun ban đầu, 1 cảnh liên tục, bảng sai ghép và chi phí. **Đạt** khi không có ghép sai còn tồn tại, qua M3–M5, không phát sinh tường đôi hoặc đường cụt giả. Nếu ghép thiếu nhiều, ưu tiên sửa camera và chụp bù trước khi thay mô hình.

<a id="g4"></a>
## G4 · Đoạn đường 100–200 m

1. **G4.1** Mở rộng hai phía, đủ đầu và cuối đoạn, ít nhất một ngõ rẽ. Chốt mặt đường, cao độ, sân, thoát nước nhìn thấy và cây trước khi đặt cột, dây và biển.
2. **G4.2** Hoàn thiện vật liệu giữa các căn, khoảng lùi, chiều sáng và tầm nhìn. Kiểm nhịp điệu dãy phố ở hai đầu. Dùng cụm vật thể có chung vật liệu và LOD.
3. **G4.3** Thực hiện đi bộ và lái xe hai chiều, quay đầu, đổi chất lượng và qua biên ô. Nếu tuyến nằm trọn một ô, thêm đoạn thử nối xuyên biên.
4. **G4.4** Đo tải nguội, tải ấm và máy yếu. Nhờ người địa phương dẫn đường trong game, ghi chỗ nhầm ngã rẽ và nguyên nhân.

**Bàn giao** gồm đoạn phố chơi được, tuyến phát lại, bảng tài nguyên và đánh giá người dùng. **Đạt** khi qua M4–M7, không chắn ngõ, không mất nhà khi tải chậm. Hạ chi tiết phụ hoặc chia texture trước khi giảm chất lượng cổng và dấu mốc chính.

<a id="g5"></a>
## G5 · Sản xuất thử

- **G5.1** Chọn 100–200 căn phân tầng theo khu vực và độ phủ. Tách tuyến chưa dùng chỉnh mô hình. Chạy lô 10 → 25 → phần còn lại sau khi duyệt mẫu.
- **G5.2** Dùng [quy trình tự động](09-san-xuat.md), thử một tác vụ bị gián đoạn, một ảnh bị thu hồi và một bản đồ đổi ID. Đo chi phí xử lý lại.
- **G5.3** Duyệt tất cả xung đột và căn nổi bật. Lấy mẫu ngẫu nhiên theo nhóm còn lại. Lập phân bố p50, p90 thời gian và chi phí, tách chi phí một lần khỏi chi phí tăng thêm.
- **G5.4** Thử đóng gói công khai từ thư mục trống, kiểm dữ liệu cấm, triển khai thử và diễn tập quay lui.

**Đạt** khi có báo cáo M1–M8 đúng phạm vi, đạt ngưỡng cho từng nhóm được phép tự động, lô lỗi có thể chạy tiếp và có ngân sách G6. Nhóm thiếu mẫu vẫn duyệt tay.

<a id="g6"></a>
## G6 · Toàn vùng và bảo trì

1. **G6.1** Lập danh mục tất cả mặt giáp đường trong vòng chơi. Xếp ưu tiên theo tuyến bắt đầu, giao lộ, công trình cộng đồng, lượng mặt quan sát được và mức độ ảnh hưởng tới dẫn đường.
2. **G6.2** Phủ vỏ nhà ước lượng trước. Nâng cấp theo cụm liên thông, giữ tối thiểu một vòng ô lân cận để thử biên. Duyệt độc lập từng cụm, dừng mở rộng nếu chi phí hoặc sai ghép vượt ngưỡng G5.
3. **G6.3** Xuất từng phiên bản bất biến, công khai nguồn và độ phủ theo phương pháp. Mở tuyến thử trước, so sánh với bản trước rồi mới đổi phiên bản mặc định.
4. **G6.4** Tiếp nhận báo sai qua ID công trình và vị trí trong game. Truy ngược nguồn, đề xuất sửa, kiểm thử vùng ảnh hưởng và lưu lịch sử.

**Đạt** khi mọi ô có trạng thái, tuyến chính thử được hai chiều, tất cả bản ghi công khai đủ quyền, có thống kê phần đo và phần ước lượng riêng, M4–M8 đạt trên bộ tuyến phát hành. Chỉ mô tả “đã nhận dạng” cho nhóm có bằng chứng kiểm chứng.
