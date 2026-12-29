# 07 · Dựng công trình, vật liệu và cảnh đường phố

[Chỉ mục](README.md) · [Quyết định A/B/C](06-thi-giac.md) · [Tích hợp Lemo](11-tai-su-dung-lemo.md)

## 1. Từ tọa độ camera đến mặt kiến trúc

**Quy ước**. Ảnh phối cảnh dùng tọa độ pixel từ trái trên. Với ảnh thẳng hóa, điểm chính giữa ảnh và pixel vuông, `f = W / (2 tan(hFOV/2))`, đổi độ sang radian trước khi tính. Ma trận `P = K[R | −RC]` chiếu điểm thế giới tới pixel, trong đó R đưa hệ thế giới vào hệ camera, C là tâm máy. Đổi từ panorama theo mô hình [OpenSfM](https://opensfm.org/docs/geometry.html) trước khi áp pinhole. Không đưa equirectangular thẳng vào bộ giải pinhole.

**Quy trình hiện có của căn trụ đỏ**.

1. [house-reference.py](../../scripts/house-reference.py) chiếu các ảnh 360° thành 1.200×900, pitch 15°, hfov 92°. Giữ kích thước và góc đúng với tracks. Đổi ảnh thì gán điểm lại.
2. [build-house-poc.py](../../scripts/build-house-poc.py) chọn cặp tâm xa nhất trên từng track, từ chối baseline dưới 1 m, dùng [OpenCV triangulatePoints](https://docs.opencv.org/4.x/d9/d0c/group__calib3d.html) rồi SciPy least_squares với soft_l1 và f_scale 4. Tối ưu từng điểm với camera cố định. Đây là phạm vi hẹp hơn bundle adjustment đồng thời pose và điểm.
3. Tính cao độ mắt từ trung vị các điểm groundTracks. Tệp hiện tại cho 1,617 m, khác mặc định toàn làng. Dùng SVD khớp tường đứng, mặt ngang hoặc mặt song song có độ lùi. Chiếu tia cắt mặt để tìm đỉnh patch, hoặc dùng đỉnh đã chỉ định.
4. Lấy mẫu texture trên lưới mét của từng mặt. [OpenCV remap và warpPerspective](https://docs.opencv.org/4.x/da/d54/group__imgproc__transform.html) phục vụ chiếu và chỉnh phối cảnh. `fillFrom` bổ sung từ góc khác. `retainSourceAtGaps` có thể đưa cột hoặc vật che trở lại, cần xem mặt nạ. Mật độ hiện giới hạn 130 pixel/m cho ảnh, 56 cho mẫu lặp, chiều lớn nhất theo công thức 1.200 pixel trước đệm. Bộ đóng atlas thử 2.048 rồi 4.096.
5. [house-poc.js](../../src/house-poc.js) dựng mỗi patch thành BufferGeometry, đảo V, tam giác hóa bằng earcut, MeshBasicMaterial dùng atlas sRGB, alphaTest 0,48 và hai mặt. Có thể dùng để so màu ảnh nguồn. Không có phản ứng chiếu sáng bề mặt như vật liệu PBR.

**Chẩn đoán G2**. Trong 19 track, RMS trung vị 3,44 px. `side_join_upper` là 19,53 px và `side_join_grille_base` là 26,44 px. Vẽ lại tia trên từng ảnh và kiểm đó là cùng giao điểm vật lý, không phải mép mái ở góc này và lưới ở góc khác. Thử loại từng ảnh khỏi khớp rồi chiếu ngược vào ảnh đó. Nếu lỗi vẫn lớn, hạ trạng thái điểm và chụp thêm từ ngõ bên. Không xóa điểm chỉ để cải thiện trung vị.

## 2. A · Đủ ảnh nhiều góc

**A1, lựa chọn mặc định cho cạnh thẳng.** Gán điểm chân cột, mép cửa, đỉnh mái và góc tường. Ưu tiên ≥3 tâm máy có đường ngắm khác nhau. Thử ngưỡng góc giao tối thiểu 5° ở điểm cần đo, kiểm độ nhạy với sai số pixel và pose. Loại điểm sau camera, tia gần song song và điểm bị che. Khớp mặt bằng RANSAC nếu có nhiều điểm, sau đó bình phương tối thiểu bền vững. Ép đứng hoặc song song khi có căn cứ. Không ép mọi ngõ vuông góc. Lưu residual từng ảnh và độ dao động khi bỏ một camera.

**A2, nhánh quét dày cho bề mặt phức tạp**. Chỉ đầu tư nếu A1 không mô tả được mái chạm, trụ hoa văn hoặc công trình mốc và có ảnh đủ thị sai.

| Thứ tự | Công cụ và cách làm | Kiểm kết quả |
|---|---|---|
| 1 | Dùng ảnh phối cảnh gốc đã hiệu chuẩn. Nếu chỉ có panorama, chọn một hướng nhìn ổn định cho cùng mặt tại mỗi tâm, hoặc dùng OpenSfM với camera spherical. Tách vật chuyển động và trời khỏi vùng khớp | Không đưa nhiều crop cùng tâm vào như nhiều máy độc lập |
| 2 | [COLMAP](https://colmap.github.io/tutorial.html) chạy feature_extractor, sequential_matcher cho tuyến có thứ tự hoặc exhaustive_matcher cho cụm nhỏ, mapper và kiểm sparse model. Lưu database, intrinsics, poses, tracks | Kiểm ảnh đăng ký, phần tách thành nhiều cụm, cửa lặp và reprojection. Nếu quỹ đạo gãy, tăng góc xiên hoặc chia cụm |
| 3 | Khớp phép đồng dạng 7 tham số cho kết quả SfM tự do, dùng ≥3 mốc không thẳng hàng, ưu tiên ≥6 phân bố hai đầu và cao thấp. Giữ thêm mốc kiểm chứng riêng. Dùng chiều dài độc lập để kiểm tỷ lệ | Khi chỉ có GPS và không có mốc thực, ghi độ chính xác tuyệt đối chưa xác minh. Không thay đổi tỷ lệ từng nhà để ép vừa mái |
| 4 | Trên máy tương thích, dùng image_undistorter, patch_match_stereo và stereo_fusion. Cắt đám mây điểm theo mặt nạ và khối công trình, dùng [Open3D](https://github.com/isl-org/Open3D) lọc ngoại lai, nhóm mặt phẳng, kiểm cạnh | [COLMAP ghi rõ giới hạn khi thiếu CUDA](https://colmap.github.io/faq.html). Trên Mac mặc định A1 hoặc SfM thưa. [OpenMVS](https://github.com/cdcseacave/openMVS) là phương án nghiên cứu riêng, xem AGPL và phụ thuộc trước khi đưa vào quy trình |
| 5 | Dùng lưới quét làm tham chiếu trong Blender. Làm lưới nhẹ cho tường, mái, cửa và phần nhô. Chiếu màu, bake normal cho chi tiết nông, kiểm ở 1 m, 5 m và 20 m | Đo sai số trên ảnh giữ lại và chi phí so A1. Không giao lưới quét thô trực tiếp cho runtime |

Giữ mô hình đa giác làm dữ liệu chính vì cần tách từng căn, đổi ánh sáng và có va chạm. NeRF hoặc Gaussian splatting chỉ đáng thử làm đối chứng hình ảnh ở một địa điểm nhiều góc nếu sau này có nhu cầu, không là phụ thuộc triển khai.

## 3. B · Mặt đứng có ảnh, chiều sâu thiếu

Tạo hệ trục theo mặt. Chọn hai chân tường A, B, `T = normalize(B−A)`, U hướng lên, N hướng ra đường xác nhận bằng vị trí máy. Với chiều ngang chuẩn hóa s, cao y và độ nhô d, điểm nằm tại `A + s·|B−A|·T + y·U + d·N`. Độ lùi mang dấu âm. Chiếu cửa vào mặt đúng, giữ hình lăng trụ riêng cho hàng rào, hiên và khối nhà.

| Bộ phận nhà mẫu | Cách làm | Sai lệch phải ngăn |
|---|---|---|
| Hai trụ kem viền đỏ | Khóa hai chân theo track, đo đỉnh và mặt hông. Dựng trụ có bề dày, chỉ đỏ bằng dải vật liệu, mũ trụ riêng | Trụ phẳng, dịch cổng sang căn bên |
| Cửa xếp, lưới kim loại | Khung chính có độ sâu, thanh lặp gần bằng instancing, xa dùng alpha được lọc. Đặt hai lá gấp lùi có ghi ước lượng | Biến cửa xếp thành cửa cuốn, lưới che kín hoặc rung ở xa |
| Mái hiên tôn | Khớp mép và hướng dốc, dựng mặt dưới và bịt cạnh, gân tôn dùng normal map | Thấy xuyên trời từ dưới hoặc nước mái chảy sai hướng |
| Vòm đôi và cửa lá sách | Cắt lỗ mở theo nhịp, extrude hồi cửa, tạo bóng trong hốc. Khóa số vòm, vị trí, màu viền | Cửa nổi trên tường hoặc lặp ban công sai tầng |
| Cánh mái dốc, cột và hoa giấy | Tách mặt lùi, cột, đầu hồi và tán cây. Dựng tán có thể tích đơn giản với nhiều cụm lá | Tán cây dính phẳng lên ban công khi đi ngang |
| Hông, lưng, mái khuất | Bọc mặt bằng tường trát và mẫu ngói cùng căn. Giới hạn theo mặt đo, khoảng không và nhà cạnh | Bịa cửa hậu, chi tiết riêng tư hoặc xâm lấn ngõ |

**Vá bề mặt**. Ưu tiên pixel từ góc khác cùng thời kỳ bằng kiểm độ sâu, hướng và độ nét. Cân màu tại vùng chung, đặt đường nối ở góc tường. Tiếp theo dùng mẫu vật liệu cùng căn. Có thể thử [LaMa](https://github.com/saic-mdal/lama) cho vùng tường nhỏ sau khi kiểm quyền checkpoint. Chỉ vá một lần trên UV chuẩn, lưu mask suy luận, so trước và sau. Cấm tạo số nhà, biển, người, cửa mới hoặc dùng ảnh sinh làm điểm đo.

**Ánh sáng**. Tách bóng đổ cố định và phản sáng khỏi màu nền khi có đủ ảnh. So atlas không chiếu sáng với MeshStandardMaterial dưới nắng và trời râm. Nếu không tách được bóng, giữ bản màu đối chứng, giảm chi tiết ánh sáng chồng. Đệm UV theo mip, dãn màu ra vùng trong suốt và thử ở xa để tránh viền đen.

## 4. C · Sinh nhà theo đặc điểm địa phương

1. Chọn mẫu đủ quyền theo đường chính, ngõ nhỏ, sân và khu sản xuất. Ghi loại mái, tỷ lệ chiều rộng/sâu, số tầng, khoảng lùi, tỷ lệ đặc/rỗng, cổng, màu và vật liệu. Công bố số mẫu mỗi nhóm. Khi quá ít, dùng mẫu trung tính có nhãn thay cho phân bố giả.
2. Chọn loại theo dữ liệu quan sát được. Nhà ống ưu tiên nhịp cửa theo bề rộng và ban công trước. Nhà thấp dùng hiên, sân hoặc mái dốc khi phù hợp. Xưởng dùng cửa hàng hóa và nhịp khung. Nhà góc có hai mặt được xử lý riêng. Đền, đình, chùa và công trình đặc thù cần duyệt riêng.
3. Kế thừa [outlineProfile, buildingMesh, estimatedFrontage](../../scripts/reconstruction-buildings.mjs). Thêm bộ tham số có version, hạt giống từ ID và phiên bản quy tắc. Lấy mẫu có điều kiện theo loại và chiều rộng. Không xáo ngẫu nhiên vị trí cửa đã biết.
4. Chọn trục tiếp cận đường có đường nhìn, định đoạn đặc và rỗng, chừa biên tường. Kiểm cửa không vượt bề rộng, ban công không đâm nhà bên, mái có chiều thoát và cửa không mở vào tường chung. Nếu vô nghiệm, giảm số nhịp, bỏ phần nhô rồi trả về vỏ trung tính.
5. Đo độ hợp lý theo nhóm, phân bố và tỷ lệ lặp. Không chấm “nhận ra đúng nhà” cho C. Khi ảnh mới đến, chỉ thay mặt và trường có bằng chứng tốt hơn.

## 5. Cảnh phố và bàn giao

Dựng theo thứ tự nền, mặt đường, vỉa, ngõ, ranh sân, tường, hiên, cây, cột, dây, biển và đồ rời. Giữ tim đường và mạng đi bộ liên thông. Dây cần hai điểm neo có căn cứ, dạng võng giữa trụ, giảm chi tiết xa, không vẽ xuyên ban công. Kiểm cột và tán đã tách khỏi texture để tránh nhân đôi. Với xe hoặc người lọt ảnh, dùng mô hình động của game và phục hồi tường sau khi che dữ liệu riêng tư.

Mỗi căn giao bản chỉnh sửa, hồ sơ mặt, atlas có nguồn, vỏ nhẹ, chi tiết gần, collider và ảnh từ camera đã chốt. Dùng [glTF-Blender-IO](https://github.com/KhronosGroup/glTF-Blender-IO) khi xuất GLB, kiểm quy đổi Z-up của Blender sang Y-up đúng một lần. Thử bằng mô hình bất đối xứng có đầu hướng bắc và thước 1 m. [Kế hoạch Lemo](11-tai-su-dung-lemo.md) mô tả chính xác đoạn nào trích được và các bước chuẩn hóa cần loại bỏ.
