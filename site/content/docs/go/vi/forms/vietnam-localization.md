---
title: Bản địa hoá Việt Nam & Bảo vệ PII
navTitle: Bản địa hoá Việt Nam
groupTitle: Hướng dẫn
description: Đọc số tiền bằng chữ tiếng Việt, kiểm tra và chuẩn hoá mã số thuế, số căn cước 12 số, số điện thoại ở máy chủ, che dữ liệu nhạy cảm trên mọi đường đọc/xuất và hiển thị lịch âm UTC+7 trong Go.
order: 44
---

Tinoleaf cung cấp bộ API bản địa hoá Việt Nam và bảo vệ dữ liệu cá nhân (PII) hoạt động mặc định tắt: khi không gọi các phương thức này, JSON schema và giao diện giữ nguyên không đổi. Toàn bộ khâu chuẩn hoá, kiểm tra hợp lệ và che dữ liệu đều chạy **ở máy chủ**; trình duyệt chỉ hiển thị gợi ý bàn phím và kết quả đã che.

## Đọc tiền bằng chữ (`InWords`) {#tien-bang-chu}

Gắn `.InWords()` lên `MoneyInput`, `MoneyColumn` hoặc `MoneyEntry` để hiển thị dòng đọc số tiền bằng chữ ngay bên dưới con số (tới `999_999_999_999_999`, xử lý chuẩn quy tắc tiếng Việt `lẻ`, `mốt`, `tư`, `lăm` và `nghìn tỷ`; khi bảng ở mật độ `compact`, chữ đọc tiền chuyển vào `title` của ô):

```go check="NewMoneyInput,NewMoneyColumn,NewMoneyEntry,Label,InWords"
input := tinoleaf.NewMoneyInput(&o.Total).Label("Tổng tiền").InWords()
column := tinoleaf.NewMoneyColumn(&o.Total).Label("Tổng tiền").InWords()
entry := tinoleaf.NewMoneyEntry(&o.Total).Label("Tổng cộng").InWords()
```

Trên `MoneyInput`, dòng chữ cập nhật tức thì theo từng chữ số người dùng gõ để hạn chế nhầm lẫn thừa hoặc thiếu chữ số `0`.

## Kiểm tra và chuẩn hoá định danh Việt Nam ở máy chủ {#kiem-tra-dinh-danh}

Các phương thức `.VN*()` trên `TextInput` thực hiện chuẩn hoá trước rồi kiểm tra hợp lệ trong một nguồn duy nhất ở máy chủ (form tạo/sửa, form quan hệ, hộp thoại action, `Repeater`, sửa nhanh ô và nhập CSV). Trình duyệt chỉ bật gợi ý bàn phím (`type="tel"` hoặc `inputmode="numeric"`) và **không tự kiểm tra lại** nhằm tránh lệch quy tắc giữa client và server. Thông báo lỗi `422` không bao giờ lặp lại giá trị thô người dùng vừa gửi.

```go check="NewTextInput,Label,Mono,VNTaxCode,VNEnterpriseTaxCode,VNIDCard,VNPhone,VNPhoneWithLandline,VNPhoneE164"
mst := tinoleaf.NewTextInput(&c.TaxCode).
	Label("Mã số thuế").
	Mono().
	VNTaxCode()

mstDN := tinoleaf.NewTextInput(&c.TaxCode).
	Label("MST doanh nghiệp").
	VNEnterpriseTaxCode()

cccd := tinoleaf.NewTextInput(&c.IDCard).
	Label("Số căn cước").
	Mono().
	VNIDCard()

phone := tinoleaf.NewTextInput(&c.Phone).
	Label("Điện thoại").
	VNPhone()

phoneE164 := tinoleaf.NewTextInput(&c.Phone).
	Label("Điện thoại quốc tế").
	VNPhoneWithLandline().
	VNPhoneE164()
```

### Mã số thuế (`VNTaxCode`, `VNEnterpriseTaxCode`) {#ma-so-thue}

Theo Luật Quản lý thuế 38/2019/QH14 và Thông tư 86/2024/TT-BTC (hiệu lực từ 06/02/2025; từ 01/07/2025 sử dụng số định danh cá nhân 12 chữ số thay cho mã số thuế của cá nhân, hộ gia đình):

- **Chuẩn hoá:** cắt khoảng trắng hai đầu, bỏ khoảng trắng quanh dấu gạch ngang (`"0100109106 - 001"` thành `"0100109106-001"`).
- **MST 10 chữ số và mã chi nhánh 13 ký tự (`NNNNNNNNNN-MMM`):** kiểm tra chữ số thứ 10 bằng tổng trọng số `[31, 29, 23, 19, 17, 13, 7, 5, 3]` theo modulo `11`. Khi phần dư `r = sum % 11` bằng `0` (tức `10 - r == 10`), mã bị **từ chối** đúng theo quy tắc cấp mã của Tổng cục Thuế / HTKK; khi `r > 0`, chữ số thứ 10 phải bằng `10 - r`. Hậu tố chi nhánh `MMM` phải nằm trong `001..999`.
- **MST cá nhân 12 chữ số:** `.VNTaxCode()` chấp nhận thêm định dạng số định danh cá nhân 12 chữ số; `.VNEnterpriseTaxCode()` chỉ chấp nhận mã doanh nghiệp/tổ chức 10 chữ số hoặc 13 ký tự.

### Số căn cước / định danh cá nhân 12 số (`VNIDCard`) {#can-cuoc}

Theo Luật Căn cước 26/2023/QH15 và Nghị định 70/2024/NĐ-CP:

- **Chuẩn hoá:** cắt khoảng trắng hai đầu và xoá dấu cách ASCII phân nhóm (`"079 201 001234"` lưu thành `"079201001234"`).
- **Quy tắc kiểm tra:** đúng 12 chữ số ASCII, 3 chữ số đầu khác `"000"`, chữ số thứ 4 (mã thế kỷ và giới tính) thuộc `'0'..'3'` (thế kỷ 20 và 21).
- **Không đóng cứng danh sách 63 mã tỉnh:** Tinoleaf chủ đích không khoá cứng bảng mã tỉnh để không chặn nhầm mã dành cho công dân Việt Nam khai sinh ở nước ngoài cũng như các mã địa phương thay đổi sau sắp xếp đơn vị hành chính. Chuỗi 9 chữ số (CMND cũ) bị từ chối với hướng dẫn nhập đủ 12 chữ số.

### Số điện thoại Việt Nam (`VNPhone`, `VNPhoneWithLandline`, `VNPhoneE164`) {#so-dien-thoai}

- **Chuẩn hoá:** bỏ khoảng trắng, dấu chấm `.`, gạch ngang `-`, dấu ngoặc `( )`; đổi đầu `+84` hoặc `84` (khi tổng 11–12 chữ số) về `0`. Nếu kết hợp `.VNPhoneE164()`, giá trị sau khi qua kiểm tra được lưu dưới dạng `+84...` (`Panel.Register` bắt buộc `.VNPhoneE164()` phải đi kèm `.VNPhone()` hoặc `.VNPhoneWithLandline()`).
- **Đầu số hợp lệ:** di động 10 số thuộc các dải `032..039`, `052`, `055`, `056`, `058`, `059`, `070`, `076..079`, `081..089`, `090..094`, `096..099`. Khi dùng `.VNPhoneWithLandline()`, chấp nhận thêm số cố định bắt đầu bằng `02` (10 hoặc 11 chữ số).

## Che dữ liệu nhạy cảm ở máy chủ & Xuất CSV dữ liệu gốc {#che-du-lieu}

Để đáp ứng yêu cầu hạn chế lộ lọt dữ liệu cá nhân theo Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 và Nghị định 356/2025/NĐ-CP, `TextColumn` hỗ trợ ba chế độ che ngay tại tầng chiếu dữ liệu máy chủ:

- `.MaskVNID()` — giữ 4 ký tự cuối (`"079201001234"` thành `"********1234"`).
- `.MaskVNPhone()` — giữ 3 chữ số đầu (hoặc 5 ký tự với `+8490`) và 4 chữ số cuối, che phần giữa bằng `"***"` (`"0901234567"` thành `"090***4567"`).
- `.Mask(keepStart, keepEnd)` — giữ `keepStart` ký tự Unicode đầu và `keepEnd` ký tự Unicode cuối, không cắt giữa byte UTF-8; chuỗi có độ dài `<= keepStart + keepEnd` được che toàn bộ thành `*`.

{{go-snippet:customer-table}}

### Mọi đường đọc và xuất đều đi qua bộ che {#pham-vi-che}

Giá trị gốc không bao giờ rời máy chủ trên các đường danh sách và tra cứu:

1. `GET /_rows/{resource}` (bao gồm cả trường hợp cột có `.Mask*()` được cột khác tham chiếu qua `.Description(..)`).
2. `GET /_search` (khi cột đã che dùng làm phụ đề tìm kiếm toàn cục).
3. `GET /_export/{resource}` mặc định và xuất theo dòng chọn `GET /_export/{resource}?ids[]=...` (luôn xuất bản đã che, kể cả khi quản trị viên tải).
4. `GET /_pages/{page}/_tables/{block}` (bảng trong trang tuỳ biến).
5. `GET /_widgets/{id}` (widget bảng trên trang Tổng quan).
6. `GET /_relations/{resource}/{key}/{relation}/_rows` (bảng quan hệ trên trang Xem/Sửa).

Khi một cột đã che có gắn `.URL(..)` (ví dụ `tel:...`, `sms:...`, `mailto:...` hoặc đường dẫn nội bộ chứa nguyên giá trị gốc, bản mã hoá phần trăm hay chuỗi chữ số từ 6 ký tự trở lên), máy chủ tự động gỡ liên kết đó khỏi `_urls` để tránh lộ dữ liệu qua thuộc tính đường dẫn.

**Phạm vi không che (lưu ý thiết kế):**

- Che dữ liệu **chỉ áp dụng cho bảng, tìm kiếm toàn cục và xuất CSV**. Cả **trang Xem** (`GET /_infolist/{resource}/{key}`, bảo vệ bởi `CanView`) và **trang Sửa** (`GET /_records/{resource}/{key}`, bảo vệ bởi `CanView` và `CanUpdate`) đều hiển thị **giá trị thật** cho người dùng được cấp quyền.
- Nhãn của ô chọn quan hệ (`GET /_options/...`) và cột `BelongsTo` lấy trực tiếp theo cột tiêu đề của resource đích — **tuyệt đối không dùng cột số căn cước hay số điện thoại làm cột tiêu đề của quan hệ**.

### Ràng buộc chống rò rỉ lúc khởi động (`Panel.Register`) {#panel-check}

`Panel.Register` từ chối khởi động panel nếu cấu hình cột che mở đường suy diễn hoặc ghi đè dữ liệu:

- **Trên cột `.MaskVNID()`:** cấm `.Searchable()`, `.Sortable()`, `.Editable()`, `.Copyable()`, `.DefaultSort(..)`, mọi bộ lọc bảng (`Filter`), mọi `FilterField` nâng cao cùng thuộc tính (bộ lọc nâng cao tự suy cũng tự bỏ qua cột `.MaskVNID()`), và cấm đưa cột `.MaskVNID()` hoặc trường `.VNIDCard()` vào `GlobalSearchColumns`.
- **Trên cột `.MaskVNPhone()` và `.Mask(..)`:** cấm `.Editable()` và `.Copyable()`.
- **Cảnh báo bảo mật khi bật `.Searchable()` trên cột số điện thoại đã che:** Tinoleaf vẫn cho phép gắn `.Searchable()` trên cột `.MaskVNPhone()` hoặc `.Mask(..)` để nhân viên tra cứu khách theo số điện thoại. Tuy nhiên, người dùng có quyền xem bảng có thể nhập thử từng cụm chữ số vào ô tìm kiếm để dò dần số đầy đủ. Chỉ bật `.Searchable()` khi nghiệp vụ bắt buộc phải tìm theo trường đó.

### Xuất CSV dữ liệu gốc có kiểm quyền (`CanExportUnmasked`) {#xuat-csv-goc}

Khi bảng có cả cột `.Mask*()` và `CSVExport.CanExportUnmasked(..)`, nút **Xuất CSV** hiển thị menu hai lựa chọn cho người dùng được cấp quyền: **Xuất CSV (đã che dữ liệu nhạy cảm)** và **Xuất CSV (dữ liệu gốc)** (`GET /_export/{resource}?unmasked=1`).

- Người dùng không thoả `CanExport` hoặc `CanExportUnmasked` gọi `?unmasked=1` (hoặc truyền giá trị `?unmasked=` bất kỳ khi chưa có quyền) luôn nhận **`403`** trước mọi kiểm tra tham số `422` và trước giới hạn tốc độ `429`.
- Tệp CSV dữ liệu gốc vẫn đi qua bộ khử công thức CSV (`=`, `+`, `-`, `@`, `\t`, `\r`) và gắn BOM UTF-8 để mở đúng tiếng Việt trong Excel.

## Lịch âm Việt Nam `UTC+7` (`Lunar`) {#lich-am}

Gắn `.Lunar()` lên `DateColumn`, `DateEntry`, `DatePicker` hoặc `DateTimePicker` để hiển thị ngày âm lịch Việt Nam trong khoảng năm `1900–2100`:

```go check="NewDateColumn,NewDateEntry,NewInputDatePicker,NewDateTimePicker,Label,Lunar"
col := tinoleaf.NewDateColumn(&o.PlacedAt).Label("Lúc đặt").Lunar()
entry := tinoleaf.NewDateEntry(&o.PlacedAt).Label("Đặt lúc").Lunar()
picker := tinoleaf.NewDateTimePicker(&o.PlacedAt).Label("Đặt lúc").Lunar()
dateOnly := tinoleaf.NewInputDatePicker("delivery_date", "Ngày giao").Lunar()
```

- **Thuật toán thiên văn tại `UTC+7`:** bộ hiển thị tính trực tiếp ngày Julius, thời điểm Sóc (New Moon) và kinh độ Mặt Trời (Đông Chí, tháng nhuận) theo múi giờ chuẩn Việt Nam `UTC+7` (`105°Đ`), **không** dùng lịch `chinese` của `Intl.DateTimeFormat` (`UTC+8`) vốn lệch ngày Mùng 1 Tết và tháng nhuận ở các năm điểm Sóc rơi vào khung `23:00–24:00 UTC+7`.
- **Quy đổi múi giờ cho `datetime`:** mốc thời gian RFC 3339 luôn được đổi sang ngày dương theo `panel.timezone` trước rồi mới tính ngày âm lịch.
- **Hiển thị:** `DateColumn` và `DateEntry` in nhãn phụ gọn (`01/10 ÂL`, hoặc `15/06N ÂL` với tháng nhuận); `DatePicker` và `DateTimePicker` in số ngày âm dưới từng ô lịch (tô nổi ngày Mùng 1 và Rằm 15) kèm dòng chú thích `Âm lịch: Ngày ... tháng ... năm ...` (Can Chi) bên dưới ô nhập.

:::cards
- forms/text-input | TextInput | Ô nhập văn bản một dòng và các chế độ bàn phím.
- forms/money-input | MoneyInput | Ô nhập tiền tệ số nguyên an toàn cho bộ gõ tiếng Việt.
- actions/exports-and-imports | Nhập & Xuất CSV | Cấu hình hạn mức, kiểm quyền và khử công thức CSV.
:::
