# Phần khai báo chưa có ở bản Go và PHP

Ba bản dùng chung hợp đồng JSON và renderer. Go và PHP có đủ kiểu của `schema/v1` và đọc được mọi fixture; các phần dưới đây mới có hàm khai báo ở bản Rust. Gọi tên hàm không có thì Go không biên dịch và PHP báo phương thức không tồn tại, nên không có trường hợp khai mà im lặng không chạy. Lý do chung ở `docs/quyet-dinh.md` §18.

| Phần | Rust | Schema |
| --- | --- | --- |
| Chữ phụ có màu dưới ô | `.note(..)` ở mọi cột | 1.23 |
| Dòng hai từ một liên kết khác | `TextColumn::description_related(..)` | 1.23 |
| Ô icon đầu dòng | `TextColumn::tile(..)` | 1.23 |
| Tên của bản ghi | `Resource::record_title()` | 1.23 |
| Nút đầu trang là liên kết | `HeaderAction::url(..)` | 1.23 |
| Tháng | `TextColumn::month()`, `MonthFilter` | 1.23 |
| Chỉ hiện ngày hoặc chỉ hiện giờ | `.date_only()`, `.time_only()` của `DateColumn`, `DateEntry` | 1.23 |
| Đầu trang chi tiết và dải dữ kiện | `Infolist::tile`, `badge`, `subtitle`, `facts` | 1.23 |
| Khối và dữ kiện đọc từ bản ghi liên quan | `InfolistSection::related`, `.lead`, `.lead_related`, `.link`, `Fact::related` | 1.23 |
| Chữ dựng ở máy chủ, màu của giá trị | `TextEntry::display(..)`, `.color(..)` ở mục chữ, số, tiền, ngày | 1.23 |
| Nút của bản ghi mở trang ngoài | `Action::external_url()` | 1.23 |
| Ẩn mục trống | `Infolist::hide_empty()` | 1.23 |
| Danh sách gọn, thẻ của trang chi tiết | `.compact()`, `.compact_aside()`, `Infolist::relation_tabs()` | 1.23 |
| Số trên thẻ ngay khi mở trang; vài dòng đầu ở thẻ Tổng quan | tự có; `.preview(n)` | 1.23 |
| Thẻ của trang chi tiết vẽ bằng component React | `RelationManager::app(..)` | 1.23 |
| Đếm riêng cho trình duyệt đã đăng nhập xong | có sẵn, không cần khai | không thuộc schema |
| Bản ghi cùng nhóm | `RelationManager::siblings(..)` | 1.23 |
| Điều kiện riêng cho "chứa" ở bộ lọc nâng cao | `FilterField::text(..).contains_using(..)` | không đổi schema |
| Cách tìm của bảng có thể báo lỗi | `Table::try_search_using(..)`, `UserMessage` | không đổi schema |

Có ở cả ba bản từ 1.23: liên kết ra ngoài (`.external_url()`), chữ thay ô trống của panel (`empty_entry_text`), và ô trống đứng cuối khi xếp giảm dần.

Có ở cả ba bản từ 1.24: bề rộng tối thiểu của cột chữ (`min_width`) và lựa chọn dải thẻ sát mép của panel (`flush_tabs`). Riêng nhóm trang dạng thẻ (`Panel::tabs`) vẫn mới khai được ở bản Rust, nên ở Go và PHP `flush_tabs` chưa làm đổi trang nào.

Có ở cả ba bản từ 1.25: ẩn cột phụ của bảng dưới 1280 px (`Breakpoint::Xl`).
