use laravel::db::seeder;
use laravel::model::create;
use laravel::time::{Dates, ToSpan};

use crate::models::{Customer, Order, OrderStatus};

const ORDER_COUNT: usize = 300;
const FIRST_CODE: usize = 10_183;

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

        create!(Order {
            code,
            customer_id,
            items_count,
            total,
            status,
            placed_at,
            created_at: placed_at,
            updated_at: placed_at,
        })
        .await?;
    }

    Ok(())
}
