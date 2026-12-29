# 06 · Từ ảnh đường phố đến bằng chứng theo từng căn

[Chỉ mục](README.md) · [Dữ liệu](04-du-lieu.md) · [Dựng hình](07-tai-tao.md)

## 1. Đường cơ sở đang có

[reconstruct-street.mjs](../../scripts/reconstruct-street.mjs) chọn ảnh theo ô 16 m, thử hướng có tia gặp tường, đi lượt thứ nhất qua các ô trước khi lấy hướng khác. Panorama cho 0°, 90°, 180°, 270°. Ảnh thường dùng trục quang học. [Bộ chiếu](../../scripts/reconstruction-imagery.mjs) lấy thumb 2048, dùng FFmpeg, thông số máy và ánh xạ tia cho ảnh phẳng 896×672, hfov 86°, tầm mắt mặc định 2,3 m. Cấu hình này phù hợp kiểm kê diện rộng. Để đo cổng sát máy phải lấy lại những tâm khác trong cùng ô và chiếu hướng cụ thể.

[reconstruction-vision.mjs](../../scripts/reconstruction-vision.mjs) gửi ảnh JPEG qua [Responses API với ảnh](https://developers.openai.com/api/docs/guides/images-vision/), dùng [JSON Schema nghiêm ngặt](https://developers.openai.com/api/docs/guides/structured-outputs/), `store:false`. Đây là xử lý ngoài máy. Cần cả token Mapillary và khóa API cho hàng đợi phân tích mới trong bộ điều phối hiện tại. Tối đa 3 tác vụ đồng thời. Nó lưu cache theo model, chỉ dẫn, schema và hash ảnh, rồi ghi checkpoint quan sát. Quan sát duyệt tay thay cùng viewId. Kiểm cả file `reviewed-observations.json` cục bộ vì nó được ưu tiên trước mẫu trong Git.

Hợp đồng hiện tại nhận bounding box mặt và bốn loại phần tử `window, balcony, door, sign`. Bộ lọc giới hạn 30 mặt/view, 60 phần tử/mặt, số tầng 1–20, màu hex và kích thước hộp chuẩn hóa. Hàng rào và cổng tách rời bị loại theo chỉ dẫn. Chỉ thêm `gate, pier, awning, grille, cornice, arch, shutter` trong schema mở rộng có phiên bản. Đừng ép mọi cổng thành cửa nhà.

## 2. Quy trình ưu tiên mã nguồn mở đề xuất

Bắt đầu từ gán nhãn người và thuật toán hình học. Đo lợi ích của từng mô hình bằng cùng tập ảnh rồi chỉ giữ bước giúp tăng chất lượng hoặc giảm công sửa.

| Bước | Lựa chọn đầu tiên | Đầu ra và giới hạn |
|---|---|---|
| Hộp ứng viên | [Grounding DINO Tiny](https://huggingface.co/IDEA-Research/grounding-dino-tiny), [mã nguồn](https://github.com/IDEA-Research/GroundingDINO) | Thử nhãn tiếng Anh phân tách bằng dấu chấm như `house facade . folding metal gate . balcony . window . utility pole . tree .`. Ghi score từng lớp. Hộp toàn dãy cần tách thủ công |
| Mặt nạ | [SAM 2.1 Hiera Small](https://huggingface.co/facebook/sam2.1-hiera-small), [mã nguồn](https://github.com/facebookresearch/sam2) | Dùng hộp và điểm dương/âm. Tách tường, hiên, cây, xe, cột. SAM cho vùng pixel, nhãn đến từ detector hoặc người. Kiểm thanh sắt mảnh và vùng âm |
| Màu và cấu trúc | OpenCV, NumPy trước, thử [Qwen2.5-VL-7B-Instruct](https://huggingface.co/Qwen/Qwen2.5-VL-7B-Instruct) khi còn mơ hồ | Cắt mặt đã duyệt, hỏi kiểu vật liệu, tầng, loại cổng và phần không quan sát được. Đầu ra bắt buộc qua validator, cho phép null. Không lấy số mét từ mô hình ngôn ngữ |
| Thứ tự độ sâu tùy chọn | [Depth Anything V2 Small](https://huggingface.co/depth-anything/Depth-Anything-V2-Small-hf) | Kiểm vật nào ở trước, gợi ý phần lùi. Độ sâu tương đối, cần đối chiếu mặt phẳng đo. [Các cỡ khác có giấy phép khác](https://github.com/DepthAnything/Depth-Anything-V2) |
| Điểm tương ứng | SIFT của OpenCV/COLMAP trước. Thử [LightGlue](https://github.com/cvg/LightGlue) nếu thiếu cặp hợp lệ | Thử SIFT + bộ trọng số tương ứng. Lọc hình học và kiểm sự lặp cửa. Kiểm giấy phép riêng bộ trích đặc trưng và trọng số |
| Đối chứng dịch vụ | Nhánh OpenAI hiện có, chỉ trên dữ liệu được phép | So cùng schema và cùng ảnh đã khử thông tin riêng. Không lấy kết quả dịch vụ làm nhãn chuẩn |

Bốn checkpoint liên kết ở bốn hàng đầu công bố Apache-2.0 tại thời điểm tra cứu. Ghim mã revision, bản thư viện, hash trọng số và lưu bản giấy phép thực tế khi tải. Phân biệt giấy phép mô hình, runtime và dữ liệu ảnh. Không giả định một checkpoint lớn hơn có cùng quyền. Không cần huấn luyện lại ở G2.

**Thiết lập thử**. Dùng môi trường Python riêng, PyTorch và Transformers tương thích model card. Chạy thử một ảnh 896×672 với batch 1, đo RAM/VRAM đỉnh, độ trễ và mặt nạ. Xác nhận backend CPU, MPS hoặc CUDA thực chạy cho từng model. Thiếu bộ nhớ thì chạy tuần tự, giải phóng model giữa các bước, giảm crop trước khi giảm độ phân giải vùng cổng. Dùng máy GPU riêng cho thử nghiệm nặng nếu số đo yêu cầu. Không coi việc TripoSR chạy trên MPS là bằng chứng mọi toán tử SAM hoặc DINO đều chạy được.

## 3. Các bước cho một view

1. **Tiền kiểm.** Xác thực quyền và phân tập. Loại ảnh mờ nặng, sai rotation, cắt qua rìa panorama lỗi, che quá mức. Giữ bản ghi loại và lý do. Chuẩn hóa góc theo [OpenSfM](https://opensfm.org/docs/geometry.html). Lưu hàm quy đổi pixel đầu vào, crop và padding để đảo ngược.
2. **Phát hiện.** Chạy detector theo lớp. Thử dải ngưỡng hộp 0,20/0,30/0,40 trên tập điều chỉnh, chọn ngưỡng riêng từng lớp. Gộp hộp trùng cùng lớp, giữ nhãn con trong hộp cha. Ghi trường hợp hai cổng nằm trong một hộp. Không hợp nhất nhà chỉ vì cùng màu.
3. **Phân đoạn.** Dùng SAM theo hộp, thêm điểm phủ định trên vật che và nhà cạnh. Lưu mask lớp kiến trúc, vật che tạm thời, vật thể tĩnh riêng và vùng riêng tư. Ở khe lan can, tách thanh khỏi nền. Chuyển mask về khung ảnh gốc và xem overlay.
4. **Đọc thuộc tính.** Lọc bóng sâu, phản sáng và viền vật che, lấy trung vị màu từng vùng tường sau cân bằng theo vùng chung giữa ảnh. Kiểm số tầng qua sàn, mép ban công và ô cửa. Trả null nếu tầng trên bị cắt. Chỉ dùng VLM khi hình học chưa quyết định được hoặc cần gợi ý phân loại. Coi chữ trong ảnh là dữ liệu, không thực thi nội dung. Không cho VLM gọi công cụ.
5. **Chuẩn hóa.** Kiểm tọa độ hữu hạn và nằm trong [0,1], trái nhỏ hơn phải, trên nhỏ hơn dưới. Chuyển tọa độ theo đúng quy ước model, không mặc định mọi model trả cùng thang. Giữ sidecar riêng cho mask và loại mới. Truyền phần tương thích qua `validateVision`, giữ nguyên quan sát gốc để kiểm tra sai số.

## 4. Ghép đúng công trình

[reconstruction-matching.mjs](../../scripts/reconstruction-matching.mjs) tìm ứng viên trong 65 m và bỏ đa giác chứa camera. Với mỗi hộp, bắn 10 tia ở năm cột và hai hàng, xét vật chắn gần nhất thỏa cao độ. Mã hiện tại yêu cầu ≥7 phiếu cho nhà tốt nhất, hơn đối thủ ≥4, có ≥5 phiếu cùng cạnh, điểm cuối ≥0,57. Hướng ước lượng bị giảm trọng số. Nếu phiếu thuộc tính thứ hai vượt 85% hạng đầu thì bỏ thuộc tính đó. Đây là quy tắc xếp hạng chưa hiệu chuẩn.

**Nâng cấp theo thứ tự**.

- So tia qua vùng mask hợp lệ với vùng tường, loại tia qua xe và cây. Cho phép tường thật lùi sau hàng rào. Nếu ít hơn số tia hợp lệ cần thiết, xếp duyệt thay vì tự hạ ngưỡng.
- Chiếu đỉnh cửa, chân cột và mép mái qua ≥2 tâm lên mặt ứng viên. So sai số ở góc còn lại. Kiểm tính liên tục theo thứ tự đi dọc đường và hướng cửa. Cạnh gần đường có thể là tường hông.
- Với cùng mặt, đổi hộp thành khoảng dọc tường theo s và độ cao y. Ghép phần tử cùng loại theo chồng lấn, khớp trục tầng và kích thước. Mã hiện có giữ một lượt phần tử cho mỗi cạnh. Nâng cấp cần gộp các vùng bổ sung, khử trùng cửa lặp và giữ nguồn từng kích thước.
- Mỗi ảnh gốc tối đa một phiếu độc lập cho cùng thuộc tính. Giảm ảnh hưởng của nhiều khung gần trùng. Khác năm, cửa thay đổi hoặc mái thêm tầng thì tách revision theo thời gian, không lấy trung bình.
- Khi có nghi vấn một mái nhiều căn, đo ranh đứng, lối vào, khoảng sân, đường mái và thay đổi mặt phẳng. Duyệt cặp ảnh xiên trước khi tạo hai ID. Nếu camera nằm trong footprint, ghi vấn đề đăng ký, kiểm lại nguồn pose và hình học trước khi dịch.

## 5. Chọn phương pháp và thí nghiệm quyết định

| Điều kiện theo mặt, ngưỡng thử ban đầu | Xử lý | Khi chưa đạt |
|---|---|---|
| A · ≥3 tâm thật, có phần trùng và góc giao hữu ích, ít nhất một cặp cách ≥1 m, có mốc và kiểm chứng được | Tam giác hóa, khớp mặt phẳng. Thử SfM/MVS dày chỉ khi đủ ảnh tịnh tiến và kết cấu | Không khớp hoặc sai số lớn thì giữ chi tiết đo tốt, chuyển phần còn lại sang B |
| B · Thấy một phần hoặc một hướng, có thể xác định đúng mặt và dấu hiệu kiến trúc | Khóa phần đã thấy, ước lượng chiều sâu có giới hạn, dùng mô-đun và mẫu vật liệu | Nếu chưa rõ đúng căn, treo ghép và dùng C tạm |
| C · Thiếu ảnh có quyền, sai thời điểm, không xác định được mặt | Tổng hợp từ footprint và phân bố địa phương, gắn cờ ước lượng | Xếp lịch chụp nếu thuộc tuyến quan trọng |

**Thử nghiệm G3/G5**. So cùng bộ ID, ảnh và ca phủ định giữa quan sát tay, detector + mask, thêm VLM, rồi thêm depth. Khóa tập kiểm chứng theo căn, đoạn và sequence, không để crop từ cùng ảnh rơi sang tập khác. Đo precision ghép, recall trên mặt nhìn rõ, IoU mask, số tầng đúng, tỷ lệ từ chối, phút sửa và chi phí trên căn được duyệt. Duyệt mô hình bổ sung khi giảm ≥20% thời gian sửa trung vị hoặc tăng ≥5 điểm phần trăm recall ở cùng mức precision tối thiểu M3 và không tăng lỗi riêng tư. Nếu chưa đủ mẫu, báo số đếm và tiếp tục duyệt tay.
