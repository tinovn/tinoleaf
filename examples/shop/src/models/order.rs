use laravel::Enum;
use laravel::model::{BelongsTo, Faker, IntoCreate, create, factory, model};
use laravel::time::Timestamp;
use serde::{Deserialize, Serialize};

use crate::models::Customer;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum)]
#[serde(rename_all = "snake_case")]
pub enum OrderStatus {
    /// Chờ xử lý.
    New,
    /// Đang giao.
    Ship,
    /// Đã thanh toán.
    Paid,
    /// Đã huỷ.
    Cancel,
    /// Hoàn tiền.
    Refund,
}

#[model]
pub struct Order {
    pub id: u64,
    pub code: String,
    pub customer_id: Option<u64>,
    pub items_count: u32,
    /// Đồng, không có phần lẻ.
    pub total: i64,
    pub status: OrderStatus,
    pub note: Option<String>,
    pub placed_at: Timestamp,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub customer: BelongsTo<Option<Customer>>,
}

#[factory(Order)]
pub struct OrderFactory;

impl OrderFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<Order> {
        create!(Order {
            customer: Customer::factory(),
            code: fake.unique().alphanumeric(8),
            items_count: fake.number(1u32..=5),
            total: fake.number(10..=2_000i64) * 1_000,
            status: OrderStatus::New,
            placed_at: laravel::now(),
        })
    }

    /// Đã thanh toán.
    pub fn paid(self) -> Self {
        self.state(|order, _| order.status(OrderStatus::Paid))
    }

    /// Đơn của khách vãng lai (không gắn khách hàng).
    pub fn guest(self) -> Self {
        self.state(|order, _| order.customer_id(None::<u64>))
    }
}
