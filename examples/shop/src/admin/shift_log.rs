//! Hai thẻ của mục "Sổ ca": ghi chú cho ca sau (component React của Shop, khối `shop.demo`) và các đơn đang giao.

use serde_json::json;
use tinoleaf::prelude::*;

use super::resources::OrderResource;
use crate::models::{Customer, Order, OrderStatus, User};
use crate::policies::OrderPolicy;

/// Component `shop.demo` nằm ở `panel/src/shift-note.tsx`. Gói giao diện dựng sẵn của `tinoleaf-react` không có
/// component này nên trang hiện ô "chưa hỗ trợ"; gói riêng của Shop (`panel/`) mới vẽ được.
pub fn shift_note_page() -> CustomPage<User> {
    CustomPage::make("shift-note", "Ghi chú ca")
        .icon(Icon::Doc)
        .can_access(OrderPolicy::view_any)
        .app(
            "shop.demo",
            |user: &User| json!({ "note": format!("{} nhận ca. Kiểm tủ lạnh số 2 trước khi đóng cửa.", user.name) }),
        )
}

pub fn delivering_page() -> CustomPage<User> {
    CustomPage::make("delivering", "Đơn đang giao")
        .icon(Icon::Clipboard)
        .can_access(OrderPolicy::view_any)
        .navigation_badge(|user| {
            let query = OrderResource::query(user).filter(Order::status.eq(OrderStatus::Ship));
            async move {
                let delivering = query.count().await?;
                Ok((delivering > 0).then_some(delivering))
            }
        })
        .table(
            PageTable::<OrderResource>::make("delivering-orders", "Đơn đang giao")
                .narrow(|query, _user| query.filter(Order::status.eq(OrderStatus::Ship)))
                .table(|table| {
                    table
                        .column(TextColumn::make(Order::code).label("Mã đơn").mono())
                        .column(
                            TextColumn::make(Order::customer_id)
                                .label("Khách hàng")
                                .belongs_to(Customer::name),
                        )
                        .column(MoneyColumn::make(Order::total).label("Tổng").vnd())
                        .view_action()
                        .per_page(10)
                }),
        )
}
