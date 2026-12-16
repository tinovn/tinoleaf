//! Đơn cần chuẩn bị: đơn đang chờ xử lý, chỉ xem. Xác nhận, huỷ và sửa đơn làm ở panel quản trị.

use laravel::db::Builder;
use tinoleaf::prelude::*;

use crate::admin::resources::status_badge;
use crate::models::{Order, OrderStatus, User};
use crate::policies::WarehousePolicy;

pub struct PreparingOrderResource;

impl Resource for PreparingOrderResource {
    type Model = Order;
    type User = User;
    type CreateInput = NoOrderInput;
    type UpdateInput = NoOrderInput;

    const SLUG: &'static str = "orders";
    const ICON: Icon = Icon::Clipboard;

    fn label() -> &'static str {
        "đơn cần chuẩn bị"
    }

    fn plural_label() -> &'static str {
        "Đơn cần chuẩn bị"
    }

    // docs:start order-note-limit
    fn table(table: Table<Order>) -> Table<Order> {
        table
            .column(TextColumn::make(Order::code).label("Đơn").mono().searchable())
            .column(NumberColumn::make(Order::items_count).label("Số món").suffix("món"))
            .column(TextColumn::make(Order::note).label("Ghi chú").limit(40))
            .column(status_badge())
            .column(DateColumn::make(Order::placed_at).label("Lúc đặt").sortable())
            .default_sort(Order::placed_at, SortDirection::Asc)
            .action(ViewAction)
    }
    // docs:end

    fn form(form: Form<Order>) -> Form<Order> {
        form
    }

    fn infolist(infolist: Infolist<Order>) -> Infolist<Order> {
        infolist.section(
            InfolistSection::make("Đơn cần chuẩn bị")
                .columns(2)
                .entry(TextEntry::make(Order::code).label("Mã đơn").mono().copyable())
                .entry(NumberEntry::make(Order::items_count).label("Số món").suffix("món"))
                .entry(DateEntry::make(Order::placed_at).label("Đặt lúc"))
                .entry(
                    TextEntry::make(Order::note)
                        .label("Ghi chú")
                        .placeholder("Không có")
                        .column_span_full(),
                ),
        )
    }

    fn query(_user: &User) -> Builder<Order> {
        // Chỉ đơn chờ xử lý: đơn đã giao, đã thanh toán hay đã huỷ không còn việc ở bếp.
        Order::query().filter(Order::status.eq(OrderStatus::New))
    }

    fn can_view_any(user: &User) -> bool {
        WarehousePolicy::view_panel(user)
    }

    fn can_view(user: &User, _record: &Order) -> bool {
        WarehousePolicy::view_panel(user)
    }

    fn can_create(_user: &User) -> bool {
        false
    }

    fn can_update(_user: &User, _record: &Order) -> bool {
        false
    }

    fn can_delete(_user: &User, _record: &Order) -> bool {
        false
    }

    async fn create(_input: NoOrderInput) -> laravel::Result<Order> {
        Err(laravel::abort(403))
    }

    async fn update(_record: Order, _input: NoOrderInput) -> laravel::Result<Order> {
        Err(laravel::abort(403))
    }

    async fn delete(_record: Order) -> laravel::Result<()> {
        Err(laravel::abort(403))
    }

    async fn navigation_badge(user: &User) -> laravel::Result<Option<u64>> {
        Ok(Some(Self::query(user).count().await?))
    }
}

/// Đơn không tạo hay sửa ở panel này.
#[laravel::input(fills = Order)]
#[validate(authenticated)]
pub struct NoOrderInput {}
