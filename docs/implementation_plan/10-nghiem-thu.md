# 10 · Kiểm thử, quyết định phát hành và quản trị rủi ro

[Chỉ mục](README.md) · [Mốc G0–G6](02-lo-trinh.md) · [Vận hành](03-van-hanh.md)

Đây là **ngưỡng đề nghị để bắt đầu thử**, chưa phải kết quả cam kết. Ở G0 đo lại nền, ở G1 chốt dữ liệu, ở G2 ghi lý do nếu cần thay ngưỡng trước khi mở tập kiểm chứng tiếp theo. Không đổi ngưỡng sau khi xem kết quả để hợp thức hóa một lô.

## Chuẩn bị bằng chứng

- Mỗi ca có mã, release, commit, nguồn, thời điểm, thiết bị, bản trình duyệt, độ phân giải, DPR, mức chất lượng đầu và cuối, seed, tuyến hoặc pose, điều kiện mạng và kết quả. Giữ log riêng tại máy sản xuất. Tạo bộ rút gọn đã duyệt khi chia sẻ.
- Chia tập **dựng / điều chỉnh / kiểm chứng** theo capture và vùng. Ở G2 cùng một nhà cần góc giữ lại, ưu tiên một chuỗi chụp độc lập. G5 cần cả tuyến và căn chưa từng dùng để chỉnh ngưỡng. Không cho ảnh giữ lại làm donor texture, fit pose hình học của nhà, chọn mô hình hay sửa tay. Hiệu chuẩn máy kiểm chứng bằng mốc ngoài nhà. Khi dùng ảnh để sửa, chuyển nó sang tập dựng và bổ sung ảnh giữ lại mới.
- So ảnh ở cùng vị trí, độ cao, hướng, pitch, tỷ lệ khung và FOV. Với Three.js dùng `vFOV = 2 atan(tan(hFOV/2) × H/W)` và đổi đơn vị thích hợp. Ghi vị trí gốc và độ dời nếu camera bị đẩy khỏi tường. Không dùng cặp ảnh đã dịch cho chỉ số pixel ở pose gốc. Đánh dấu mask vật che riêng trước khi chấm.
- Phân biệt ba mức bằng chứng gồm kiểm tra dữ liệu tự nhất quán, kiểm với ảnh độc lập và kiểm với đo thực địa. Mỗi báo cáo nêu mẫu số, tỷ lệ bỏ qua và lý do. “Không đủ bằng chứng” không phải đạt.

## M1 · Đúng vị trí và tỷ lệ

1. Kiểm khứ hồi tọa độ, trục và ID theo [04](04-du-lieu.md). Tại mỗi nhà quan trọng lưu ít nhất hai chân trụ, mép hiên, chân tường và mép đường. Kiểm riêng độ lùi cổng và khối trên.
2. Đo sai số chiều rộng cổng, mặt tiền và chiều cao khi có mốc độc lập. Mục tiêu G2 cho chiều rộng là sai khác tuyệt đối ≤ giá trị lớn hơn giữa 0,15 m và 5% kích thước đo. Chiều cao sai ≤10% nếu có số đo kiểm chứng. Sai số đặt cổng tương đối so với hai mép đường kiểm tra ≤0,5 m. Đây là tiêu chí mô phỏng.
3. Nếu chỉ có ảnh, báo tỷ lệ tương đối, phần đo mét chưa xác minh. Cần thêm mốc trước khi ghi “đã xác nhận kích thước”. Lệch do chuyển định dạng mesh ≤1 cm tính riêng, không cộng lẫn với GPS.

## M2 · Hình học và dấu hiệu nhận dạng

- Với mỗi điểm, tính RMS bằng căn bậc hai của trung bình bình phương khoảng cách 2D giữa pixel gán tay và điểm chiếu. Chuẩn hóa về bề rộng 1.200 px khi so các ảnh cùng FOV. Nếu FOV khác, dùng sai số góc tia hoặc chiếu lại về cùng camera. Mục tiêu tập dựng là trung vị ≤4 px và không có điểm cấu trúc chủ chốt >10 px chưa xử lý.
- Trên ≥2 góc độc lập ở G2, đánh dấu ≥6 mốc phân bố ở cả tầng dưới và trên mỗi góc nếu nhìn thấy. Với cùng khung chuẩn, mục tiêu trung vị sai số mốc ≤8 px, p90 ≤20 px, IoU silhouette phần quan sát ≥0,85. Báo riêng điểm bị che. Hạ trạng thái nếu không đủ góc. Không chấm trùng phần nền hoặc bầu trời.
- Bảng đặc điểm nhà mẫu gồm trụ kem viền đỏ, cửa xếp gấp, lưới sắt, mái tôn nhô, vòm đôi, cửa lá sách và cánh mái dốc. Chọn trước chi tiết bắt buộc của từng góc. Tất cả chi tiết bắt buộc nhìn thấy phải đúng loại và vị trí tương đối. Không có lỗ trời qua tường, cột bị nhân đôi, tán cây dán phẳng khi đi ngang hoặc mặt bị đảo.
- Kiểm màu trên vùng tường đã tránh bóng, đối chiếu sRGB cùng điều kiện sáng. Nếu có thẻ màu và ánh sáng hiệu chuẩn, dùng sai khác màu CIEDE2000 ở vùng vật liệu đồng nhất, thử ngưỡng trung vị ≤8. Nếu thiếu thẻ, chấm nhóm màu và độ tương phản viền bằng người, không khẳng định độ chính xác màu tuyệt đối.

## M3 · Đúng căn, đúng mức tự động

Đếm theo mặt thật và theo ID ảnh gốc. Một ghép đúng phải khớp cả buildingId và surfaceId. Ghép hai lần cùng mặt không làm tăng số đúng. Ghi riêng mặt mơ hồ, bị che và bị từ chối.

| Đo trước khi người sửa | Ngưỡng thử G5 | Phản ứng |
|---|---|---|
| Precision = ghép đúng / tất cả ghép được nhận | ≥95% toàn bộ và báo từng nhóm | Dưới ngưỡng thì tắt tự nhận của nhóm, duyệt tay |
| Recall = mặt đúng đã nhận / mặt thật đủ quan sát có nhãn | ≥80% | Kiểm ảnh đầu vào, hướng ray và ngưỡng, không tăng recall bằng ghép bừa |
| IoU mask = giao / hợp pixel với mask tay, riêng tường và cổng | Trung vị ≥0,80 theo lớp | Sửa prompt hoặc bổ sung click, xem phân bố lỗi ở dây và lưới |
| Tầng khớp / số mặt thấy đủ tầng có nhãn | ≥90% | Mặt bị cắt mái trả null và báo riêng |
| Tỷ lệ phải sửa, phút sửa, giá/căn | Ghi p50, p90, tách A/B/C | Quyết định mô hình nào giữ theo [06](06-thi-giac.md) |

G3 kiểm 10/10 và giải quyết mọi ghép sai trước khi duyệt. G5 duyệt toàn bộ 100–200 căn ở lượt hiệu chuẩn đầu nếu có thể. Với lô lớn hơn, kiểm 100% trường hợp tranh chấp, mặt quan trọng, ảnh khác thời điểm và nhóm mới, thêm mẫu ngẫu nhiên tối thiểu 20% còn lại, tối thiểu 30 căn mỗi nhóm nếu đủ. Khi tính tỷ lệ toàn vùng, báo riêng tập rủi ro và tính trọng số theo quy mô tầng. Không xem nhiều ảnh một căn là nhiều căn độc lập. Báo khoảng tin cậy Wilson 95% cho tỷ lệ trên các căn độc lập, ghi số đúng/tổng với nhóm nhỏ. Chưa bật tự duyệt nếu nhóm có dưới 50 căn độc lập hoặc cận dưới precision <90%. Nếu phát hiện lỗi có hệ thống, cách ly và duyệt lại toàn bộ nhóm.

## M4 · Va chạm và di chuyển

- Spawn trên đường hợp lệ, ngoài mọi collider. Đi thẳng vào trụ, kiểm tốc độ về gần 0, vị trí không trong tường. Kiểm hai hướng song song mặt nhà, hông, ngõ và vị trí có mái che. Dùng tốc độ đi bộ và xe riêng.
- Chạy ba vòng cho mỗi hướng, đổi chế độ đi và lái, dừng ở biên ô, quay lại khi request chưa hoàn thành. Không xuyên vật rắn, không chặn lối hợp lệ, không thay đổi collider khi LOD đổi. Giữ kiểm thử cũ của một nhà làm đối chứng, không mặc định mọi nhà đều có khoảng dừng 6,727 m.
- Ghi mỗi điểm lỗi bằng tọa độ, hướng, object ID, ảnh và bước tái hiện. Không phát hành tuyến nếu có lỗi kẹt hoặc xuyên kiến trúc chính.

## M5 · Người địa phương có nhận ra không

1. Trước test lập bảng tương ứng ảnh thực ↔ căn ↔ đoạn đường, giữ kín với người thử. Chọn ít nhất 5 người thông thạo khu vực, không tham gia dựng. Mỗi người đánh giá ít nhất 8 lượt A/B nếu đủ mẫu, đảo thứ tự. Ghi mã người thử ẩn danh.
2. Hiện một góc game chưa dùng dựng, tắt minimap, ghim tên nhà hoặc chú thích QA. Cho chọn trong 4 ảnh tham chiếu các căn tương tự ở góc khác, thêm “không chắc”. Che dữ liệu riêng và số nhà. Ghi lựa chọn đầu, thời gian và dấu hiệu dựa vào. Tính cả “không chắc” vào mẫu số.
3. Mục tiêu ≥80% lượt đúng trên ≥40 lượt A/B, phân tích riêng theo căn, người và hướng. Hai căn thường bị nhầm lẫn phải được xem lại dù tổng đạt. Với C, chấm hợp cảnh 1–5 và kiểm chi tiết vô lý, mục tiêu trung vị ≥4.
4. G4 thêm nhiệm vụ đi từ đầu tuyến tới một cổng xác định từ ảnh, không hiển thị đường dẫn. Mục tiêu ít nhất 4/5 người tới đúng cổng không cần nhắc. Ghi ngã rẽ sai. Nếu không đủ người hoặc ảnh, báo chưa nghiệm thu nhận dạng.

## M6 · Hiệu năng có thể so sánh

| Hồ sơ thử ban đầu | Điều kiện | Mục tiêu khung hình khi di chuyển |
|---|---|---|
| Máy tính phổ thông | 1.920×1.080, DPR 1, WebGL2, ghi chip/GPU/RAM và trình duyệt cụ thể | FPS trung vị ≥30, p95 ≤40 ms |
| Máy cấu hình thấp hoặc điện thoại thực | 1.280×720 hoặc độ phân giải gần nhất ghi rõ, cấu hình tiết kiệm | FPS trung vị ≥24, p95 ≤50 ms |

Ở G0 chốt ít nhất một thiết bị thực mỗi nhóm. Nếu nền đã vượt ngưỡng, mở nhiệm vụ tối ưu nền và công bố giới hạn thay vì bỏ qua. Kết quả headless/SwiftShader chỉ dùng tìm hồi quy. Không dùng thời gian video quay fixed-step để suy FPS.

- Dùng 3 lần chạy nguội và 3 lần ấm trên từng thiết bị, cùng release và tuyến. Mô phỏng mạng 30 Mbps, RTT 60 ms cho tải đầu nếu có thể. Chốt mốc điều khiển được khi nhân vật, va chạm, mặt đường và vỏ quanh spawn sẵn sàng. Mục tiêu thử ≤15 giây tải nguội, ≤5 giây tải ấm. Đo thời gian riêng tới chi tiết gần khả dụng.
- Mỗi lần chạy ổn định 15 giây rồi đo ít nhất 90 giây gồm đứng, đi sát, chạy xe qua biên, quay đầu, nhìn toàn cảnh. Báo median FPS theo cửa sổ 1 giây, p95/p99 frame time theo tất cả khung đo và số giật >100 ms. Ghi từng lần, dùng lần xấu nhất cho quyết định. Tách cấu hình khóa chất lượng và cấu hình tự điều chỉnh, ghi các lần tụt mức.
- Đi lặp tối thiểu 10 vòng. Sau khi ổn định, số texture, geometry và ô không tăng đều qua 3 vòng cuối. Heap sau thu gom cùng điều kiện không vượt 110% mốc vòng 3. Nếu không đo được heap trên thiết bị, dùng bộ đếm tài nguyên cùng phân tích bộ nhớ bằng profiler và ghi giới hạn. So thêm ngân sách [08](08-runtime.md).

## M7 · Tái lập, tương thích và phục hồi

Chạy cùng đầu vào hai lần. Với dữ liệu quyết định, so hash geometry, danh sách ID, tọa độ, UV và seed sau khi bỏ timestamp. Với suy luận không tất định, khóa bản quan sát cho build phát hành và lưu revision model. Kiểm chạy lại một đoạn sau ngắt không gọi lại API cho kết quả hợp lệ. Thử pack bị cắt, MIME HTML 200, mất decoder, ảnh 404, mạng chậm và đổi phiên bản khi tab đang mở. Phải có vỏ hoặc bản trước hoạt động và lỗi chẩn đoán được. Không có lỗi console chưa phân loại, 404 tài sản bắt buộc hoặc ô lẫn phiên bản. Bản sạch mở được khi không có SSD Lemo và không khóa.

## M8 · Quyền và phát hành

Đối chiếu từng nguồn tới asset, đủ tên, phiên bản, URL, giấy phép, biến đổi và quyền. Yêu cầu 100% tệp phát hành truy nguyên được, không có ảnh gốc riêng, khóa, URL ký, người hoặc biển số nhận dạng chưa xử lý, dữ liệu bị chặn hoặc mảnh texture thiếu quyền. Kiểm cả atlas, gói nén, cache, bảng nguồn UI và host preview. Ghi người duyệt và kết quả thử thu hồi một sourceId. Chưa xác minh thì dừng phát hành tài sản liên quan.

## Ma trận phát hiện lỗi sớm

| Rủi ro | Tín hiệu | Người xử lý và hành động |
|---|---|---|
| Lệch đăng ký cả tuyến | Nhiều điểm lệch cùng hướng dù reprojection thấp | GIS kiểm pose và mốc độc lập, đóng băng cập nhật lân cận |
| Ghép nhầm nhà chung mái | Một footprint có hai cổng, ID đổi qua góc nhìn | GIS và người địa phương duyệt thứ tự dọc đường, tách mặt |
| Ảnh cũ hoặc thiếu góc | Số tầng mâu thuẫn, tia gần song song | Nhóm dữ liệu tách thời kỳ, chụp thêm hoặc chuyển B/C |
| AI tự thêm chi tiết | Thuộc tính không có ảnh chứng minh | Nhóm AI đổi null, trả về mẫu trung tính, ghi lỗi theo model |
| Nứt vỏ hoặc chữ dính lên tường | Xuất hiện ở góc xiên, khi mờ mip hoặc LOD đổi | 3D kiểm UV, mask, mặt lùi và hình học che thay thế |
| Mất nhà sau rebuild | Registry có đường dẫn nhưng thiếu atlas | Build khôi phục cùng bản, kiểm staging và các bước sau đổi |
| Chi phí tăng | Cache miss cao, nhiều view gần trùng, HTTP 429 | Vận hành ngừng lô mới, so hash, đối soát chi phí và giảm đồng thời |
| Phụ thuộc Lemo không tương thích | Mất UV, bbox khác, vật liệu ngoài | Kỹ sư asset giữ bản chưa tối ưu và thử lại [ca hợp đồng](11-tai-su-dung-lemo.md) |
| Tụt FPS hoặc OOM | Giật lúc vào ô, GPU texture tăng mãi | Runtime giảm trang ảnh, hủy công việc cũ, kiểm cache sở hữu |
| Nguồn bị thu hồi | ID bị khóa còn trong bản đóng gói | Phụ trách phát hành cô lập release, thay nguồn và xóa cache |

## Mẫu biên bản mỗi mốc

| Trường | Nội dung cần điền |
|---|---|
| Phạm vi | Giai đoạn, releaseId, commit, bbox, ngày, danh sách ID và phương pháp |
| Điều kiện | Thiết bị, camera, tuyến, phiên bản nguồn và công cụ, phân tập, hạn mức |
| Kết quả | Từng M1–M8 áp dụng, số đo, mẫu số, ngưỡng, đạt/chưa đạt/chưa kiểm/không áp dụng kèm lý do |
| Bằng chứng | Hash và đường dẫn báo cáo, cặp ảnh, video, phân tích mạng, ca lỗi |
| Quyết định | Người duyệt, ngày, phát hành/giữ lại/hạ mức, điểm còn mở, người sửa, mốc thử lại, release dự phòng |

Bộ kiểm thử nền gồm [reconstruction](../../tests/reconstruction.test.mjs), [city-build](../../tests/city-build.test.mjs), [footprints](../../tests/city-footprints.test.mjs), [terrain](../../tests/terrain.test.mjs), [tile-lod](../../tests/tile-lod.test.mjs), [streaming](../../tests/world-streaming.test.mjs) và [thông báo giấy phép](../../tests/third-party-licenses.test.mjs). Cần bổ sung các ca G0–G6 nêu trên ở giai đoạn triển khai. Qua unit test không tự xác nhận hình ảnh giống thực.
