# TÀI LIỆU USE CASE TỔNG THỂ ERP - BÃI VLXD THỐNG NHẤT (ĐÃ CẬP NHẬT THỰC TẾ)
**Mục tiêu:** Bản thiết kế bám sát 100% tình hình kinh doanh thực tế tại bãi của bạn (Tài xế lương tháng, Khách hàng phân nhóm Công trình/Bán lẻ).

Hệ thống ERP mini cho Bãi VLXD sẽ bao gồm **6 Module Cốt Lõi**:

---

##  MODULE 1: BÁN HÀNG & PHÂN NHÓM KHÁCH HÀNG (Sales & Pricing)
**Mục đích:** Xử lý lên đơn hàng, áp giá tự động dựa trên loại khách hàng.

### Tính năng & Business Logic:
1. **Phân Loại Khách Hàng (2 Nhóm Chính):**
   - **Khách Công Trình (Nhà Thầu):** Mua số lượng lớn, được áp dụng **Bảng Giá Sỉ** và được phép mua nợ (Công nợ).
   - **Khách Bán Lẻ (Vãng lai):** Mua lẻ tẻ, áp dụng **Bảng Giá Lẻ** (thường cao hơn) và bắt buộc thanh toán tiền mặt ngay.
2. **Cước Vận Chuyển Theo Khu Vực:**
   - Hệ thống có bảng `shipping_zones` (Ví dụ: Tân Phước, Châu Pha). Lên đơn chọn khu vực nào, tiền cước xe tự nhảy theo khu vực đó.
3. **Thu Tiền Mặt Ngay:**
   - Đối với Khách Bán Lẻ (hoặc Công trình trả tiền ngay), hệ thống tự động sinh 1 Phiếu Thu bắn thẳng vào Sổ Quỹ (Module 4) để chốt tiền mặt.

---

## MODULE 2: ĐIỀU PHỐI XE & THEO DÕI NHIÊN LIỆU (Fleet & Dispatching)
**Mục đích:** Quản lý số chuyến xe chạy thực tế để khoán dầu và theo dõi chi phí xe (Do tài xế đã ăn lương tháng nên không tính tiền lương chuyến).

### Tính năng & Business Logic:
1. **Khởi tạo Chuyến Xe Từ Đơn Hàng:**
   - Số chuyến xe được kéo trực tiếp từ Đơn Bán Hàng (Sales Order). Đơn hàng cần đi 5 chuyến = Xe đó được ghi nhận chạy 5 chuyến.
2. **Khoán Dầu Theo Khu Vực Giao:**
   - Dù tài xế ăn lương tháng, nhưng chi phí đổ dầu của xe phụ thuộc vào độ xa/gần. Hệ thống tự tính: *Chạy Tân Phước khoán dầu 20k/chuyến, Châu Pha khoán 50k/chuyến.*
   - Cuối ngày chốt sổ xem Xe 01 hôm nay chạy được bao nhiêu tiền dầu để cấp phát hoặc đối chiếu.
3. **Chi Phí Sửa Chữa (Vehicle Maintenance):**
   - Tạo phiếu chi sửa xe, thay lốp, thay nhớt gắn với từng Biển Số Xe để tính đúng chi phí vận hành bãi.

---

##  MODULE 3: NHÂN SỰ & LƯƠNG BỔNG (HR & Payroll)
**Mục đích:** Quản lý chấm công, ứng lương, và chốt bảng lương cuối tháng cho toàn bộ nhân sự (Lương Tháng).

### Tính năng & Business Logic:
1. **Quản Lý Lương Tháng Cố Định:**
   - Tất cả nhân sự (Văn phòng, Kế toán, Tài xế, Quản lý) đều được cài đặt một mức `Lương Cơ Bản` (VD: 8,000,000đ/tháng).
   - Có thể thêm các khoản `Phụ Cấp Cố Định` (Ăn trưa, trách nhiệm).
2. **Tạm Ứng Lương Liên Thông Sổ Quỹ:**
   - Khi tài xế xin ứng 2 triệu. Hệ thống sinh phiếu ứng, TỰ ĐỘNG tạo 1 lệnh chi 2 triệu ở Sổ Quỹ Tiền Mặt (Module 4).
3. **Chốt Bảng Lương Cuối Tháng:**
   - Cuối tháng nhấn "Chốt Lương". Hệ thống tự tính: `Thực Lĩnh = Lương Tháng Cố Định + Phụ Cấp - Tạm Ứng`. 
   - Sau khi chốt, dữ liệu tạm ứng bị khóa, không được sửa đổi.

---

##  MODULE 4: SỔ QUỸ & CÔNG NỢ CÔNG TRÌNH (Cashbook & Debt)
**Mục đích:** Quản lý Dòng Tiền (Cashflow) và thu nợ chuyên sâu cho nhóm Khách Công Trình.

### Tính năng & Business Logic:
1. **Sổ Quỹ Tập Trung (Central Cashbook):**
   - Nơi duy nhất ghi nhận tiền mặt ra vào. Bán lẻ thu ngay, Công trình trả nợ, chi ứng lương, chi sửa xe... đều quy về đây để chủ bãi biết két sắt đang có bao nhiêu.
2. **Gạch Nợ Theo Hóa Đơn (Cho Khách Công Trình):**
   - Khách Công Trình nợ Bill #1 (10tr) và Bill #2 (15tr). Khách đem 20tr tới trả. 
   - Kế toán chọn Gạch 10tr cho Bill #1 (thành Đã thanh toán), và 10tr cho Bill #2 (còn nợ 5tr).
3. **Khóa Công Nợ Vượt Hạn Mức:**
   - Nếu Khách Công Trình nợ vượt quá hạn mức cho phép (VD: > 100tr), hệ thống cảnh báo và khóa quyền lên đơn nợ mới.

---

##  MODULE 5: QUẢN TRỊ KHO & HAO HỤT (Inventory & Shrinkage)
**Mục đích:** Quản lý tồn kho thực tế, quy đổi đơn vị.

### Tính năng & Business Logic:
1. **Quy Đổi Đơn Vị Tự Động:**
   - Nhập vật liệu từ sà lan/mỏ tính bằng Tấn. Bán ra tính bằng Khối. Hệ thống dùng tỷ trọng (VD: 1.4 Tấn = 1 Khối) để tự động quy đổi khi cộng kho.
2. **Kiểm Kê Hao Hụt (Stocktake):**
   - Hàng tháng kiểm kê thực tế bãi. Nếu hụt do lún/gió bay, tạo "Phiếu Xuất Hao Hụt" để trừ kho trên phần mềm cho khớp với bãi, khoản hụt này tính vào chi phí tổn thất.

---

##  MODULE 6: BÁO CÁO THUẾ & CẢNH BÁO HÓA ĐƠN ĐỎ (Tax & Invoice Reporting)
**Mục đích:** Giám sát tồn kho VAT để đối phó với cơ quan Thuế.

### Tính năng & Business Logic:
1. **Tách Bạch Bán Nội Bộ và Bán VAT:**
   - Khách Công Trình thường yêu cầu VAT. Đơn hàng bán ra có đánh dấu `[x] Yêu cầu xuất hóa đơn VAT`.
2. **Cân Đối Đầu Vào - Đầu Ra VAT:**
   - Hệ thống theo dõi `Tồn kho VAT` = (Tổng hàng nhập đầu vào CÓ hóa đơn) - (Tổng hàng bán ra YÊU CẦU hóa đơn).
3. **Cảnh Báo Thiếu Hóa Đơn (Invoice Warning):**
   - Bãi thực tế còn hàng, nhưng nếu `Tồn kho VAT` bị âm (Xuất đỏ ra nhiều hơn nhập đỏ vào) -> Hệ thống báo động đỏ yêu cầu kế toán mua thêm hóa đơn đầu vào để cân đối sổ sách thuế.

---

##  MODULE 7: BÁO CÁO QUẢN TRỊ & LỢI NHUẬN (Management & P&L Reporting)
**Mục đích:** Báo cáo "sức khỏe" tài chính của bãi VLXD theo thời gian thực để chủ bãi nắm bắt dòng tiền và lợi nhuận.

### Tính năng & Business Logic:
1. **Báo Cáo Chi Phí & Dòng Tiền Hàng Ngày (Daily Cashflow):**
   - *Logic:* Tổng hợp tự động các khoản chi từ Sổ Quỹ (Module 4) trong ngày hôm nay. Tách rõ ràng từng khoản mục: Tiền mua dầu, Tiền tạm ứng lương, Tiền ăn uống/tiếp khách, Phí sửa xe.
   - *Mục tiêu:* Cuối ngày, chủ bãi mở phần mềm là biết ngay hôm nay thu vào bao nhiêu tiền mặt, và "đốt" hết bao nhiêu tiền chi phí hoạt động.
2. **Báo Cáo Lời Lỗ Theo Quý / Năm (Quarterly P&L):**
   - *Logic:* Báo cáo tự động tính toán dồn tích theo từng Quý (Q1, Q2, Q3, Q4).
     - `Lợi Nhuận Gộp = Tổng Doanh Thu Bán Hàng - Tổng Giá Vốn Hàng Nhập`
     - `Lợi Nhuận Ròng (Lãi thực đút túi) = Lợi Nhuận Gộp - Tổng Chi Phí (Lương, Dầu, Khấu hao, Hao hụt kho)`
   - *Mục tiêu:* Xem biểu đồ so sánh các quý để biết mùa mưa hay mùa khô lời nhiều hơn, từ đó chuẩn bị vốn nhập hàng cho quý sau.
3. **Phân Tích Tuổi Nợ (Aging Debt Report):**
   - *Logic:* Không chỉ báo cáo tổng nợ, mà bóc tách nợ của Khách Công Trình thành: Nợ an toàn (< 30 ngày), Nợ chú ý (30-60 ngày), Nợ Xấu (> 90 ngày).
   - *Mục tiêu:* Cảnh báo chủ bãi gọi điện đòi nợ ngay trước khi công trình "bỏ trốn".
