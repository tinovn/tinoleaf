use laravel::db::{self, col, seeder, values};
use laravel::model::create;
use laravel::time::{Dates, ToSpan};
use serde_json::json;

use crate::models::{Customer, Order, OrderStatus};

const ORDER_COUNT: usize = 300;
const FIRST_CODE: usize = 10_183;

const ORDER_NOTES: [&str; 4] = [
    "Giao giờ hành chính, gửi tại lễ tân toà nhà nếu khách đang họp và giữ lạnh bánh.",
    "Viết chữ Chúc mừng sinh nhật lên mặt bánh, kèm bộ 5 nến nhỏ và dao cắt bánh.",
    "Khách nhận tại tiệm lúc 18 giờ, đóng hộp quà kèm ruy băng đỏ.",
    "Ít ngọt, không rắc hạt.",
];

/// 300 đơn hàng cố định trải khoảng 50 ngày; đơn mới nhất là `10482`.
#[seeder]
pub async fn orders() -> laravel::Result<()> {
    super::customers().await?;

    let customers = Customer::query().order_by(Customer::id).get().await?;
    let now = laravel::now();

    for i in 0..ORDER_COUNT {
        let code = (FIRST_CODE + i).to_string();
        let offset_minutes = ((ORDER_COUNT - 1 - i) * 4 * 60 + (i % 3) * 17) as i64;
        let placed_at = now.minus(offset_minutes.minutes()).timestamp();

        let customer_id = match i {
            299 => Some(customers[0].id),
            298 => Some(customers[1].id),
            297 => Some(customers[2].id),
            296 => Some(customers[3].id),
            _ if i % 25 == 24 => None,
            _ => Some(customers[(i * 7) % customers.len()].id),
        };

        let items_count = (1 + (i * 3) % 5) as u32;
        let total = match i {
            299 => 515_000,
            298 => 390_000,
            297 => 268_000,
            _ => (((i * 53) % 40 + 5) * 10_000 + 20_000) as i64,
        };

        let status = match i {
            299 => OrderStatus::New,
            298 => OrderStatus::Paid,
            297 => OrderStatus::Ship,
            _ if offset_minutes < 48 * 60 => {
                if i % 2 == 0 {
                    OrderStatus::New
                } else {
                    OrderStatus::Ship
                }
            }
            _ if i % 15 == 0 => OrderStatus::Cancel,
            _ if i % 40 == 7 => OrderStatus::Refund,
            _ => OrderStatus::Paid,
        };

        let note = if i == 299 {
            Some("Giao trước 17 giờ, gọi điện trước khi tới cổng chung cư toà B và viết chữ Chúc mừng sinh nhật.")
        } else if status == OrderStatus::New || i % 5 == 0 {
            Some(ORDER_NOTES[i % ORDER_NOTES.len()])
        } else {
            None
        };

        create!(Order {
            code,
            customer_id,
            items_count,
            total,
            status,
            note,
            placed_at,
            created_at: placed_at,
            updated_at: placed_at,
        })
        .await?;
    }

    let existing_shortcut = db::table(tinoleaf::saved_views::TABLE)
        .filter(col("panel_id").eq("admin"))
        .filter(col("resource").eq("orders"))
        .filter(col("is_shared").eq(true))
        .filter(col("name").eq("Đơn lớn từ 500k"))
        .count()
        .await?;
    if existing_shortcut == 0 {
        let state = json!({
            "tab": "all",
            "rules": {
                "match": "all",
                "rules": [
                    { "field": "total", "op": "gte", "value": 500_000 }
                ]
            },
            "sort": "total",
            "dir": "desc"
        })
        .to_string();
        let ts = now.timestamp();
        db::table(tinoleaf::saved_views::TABLE)
            .insert(values! {
                panel_id: "admin",
                resource: "orders",
                owner_id: "system",
                name: "Đơn lớn từ 500k",
                is_shared: true,
                state: state,
                position: 0i32,
                created_at: ts,
                updated_at: ts,
            })
            .await?;
    }

    Ok(())
}
