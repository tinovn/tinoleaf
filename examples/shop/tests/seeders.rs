use std::collections::HashSet;
use std::time::{Duration, Instant};

use app::models::{Customer, Order, OrderStatus, Product};
use app::seeders;
use laravel::testing::prelude::*;
use laravel::time::tz::TimeZone;

#[laravel::test]
async fn database_seeder_populates_fixed_shop_data(app: Application) -> laravel::Result<()> {
    let started = Instant::now();
    app.seed(seeders::database).await;
    let elapsed = started.elapsed();
    assert!(
        elapsed < Duration::from_secs(10),
        "seeding took {elapsed:?}, expected under 10s"
    );

    // 1. Counts: 6 categories, 60 products on sale plus 2 in the trash, 150 customers, 300 orders.
    app.assert_database_count("categories", 6).await;
    app.assert_database_count("tags", 4).await;
    app.assert_database_count("products", 62).await;
    assert_eq!(
        Product::query()
            .filter(Product::deleted_at.is_not_null())
            .count()
            .await?,
        2
    );
    app.assert_database_count("customers", 150).await;
    app.assert_database_count("orders", 300).await;

    // 2. Customer emails, masked phones, and distinct names.
    let customers = Customer::all().await?;
    assert_eq!(customers.len(), 150);

    let mut names = HashSet::with_capacity(customers.len());
    for customer in &customers {
        assert!(
            names.insert(customer.name.as_str()),
            "duplicate name: {}",
            customer.name
        );
        assert!(
            customer.email.ends_with("@example.vn"),
            "unexpected email domain: {}",
            customer.email
        );
        assert!(
            customer.email.is_ascii() && customer.email == customer.email.to_ascii_lowercase(),
            "email must be lowercase ASCII: {}",
            customer.email
        );
        assert!(
            matches!(customer.tier.as_str(), "vip" | "new" | "regular"),
            "unexpected tier: {}",
            customer.tier
        );

        let phone = customer.phone.as_deref().expect("seeded customer must have phone");
        assert!(
            phone.len() == 10 && phone.starts_with('0') && phone.chars().all(|c| c.is_ascii_digit()),
            "phone must be normalized 10-digit VN mobile: {phone}"
        );
        if let Some(tax_code) = customer.tax_code.as_deref() {
            assert!(
                tax_code.len() == 10 && tax_code.chars().all(|c| c.is_ascii_digit()),
                "tax_code must be normalized 10-digit MST: {tax_code}"
            );
        }
        if let Some(id_card) = customer.id_card.as_deref() {
            assert!(
                id_card.len() == 12 && id_card.chars().all(|c| c.is_ascii_digit()),
                "id_card must be normalized 12-digit CCCD: {id_card}"
            );
        }
    }

    // 3. Newest order 10482, stored as snake_case status, total 515 000, customer Lan Nguyễn.
    app.assert_database_has("orders", json!({ "code": "10482", "status": "new", "total": 515_000 }))
        .await;

    let newest = Order::query()
        .with(Order::customer)
        .order_by(Order::placed_at.desc())
        .first()
        .await?
        .expect("orders table should not be empty");
    assert_eq!(newest.code, "10482");
    assert_eq!(newest.status, OrderStatus::New);
    assert_eq!(newest.total, 515_000);
    assert_eq!(
        newest.customer.as_ref().map(|customer| customer.name.as_str()),
        Some("Lan Nguyễn")
    );

    // 4. New orders within last 48h, every status present, at least 10 guest orders.
    let orders = Order::all().await?;
    assert_eq!(orders.len(), 300);

    let now = laravel::now();
    let now_ts = now.timestamp();
    let cutoff_ts = now.minus(48.hours()).timestamp();

    let mut status_counts = [0usize; 5];
    let mut guest_count = 0usize;
    for order in &orders {
        if order.customer_id.is_none() {
            guest_count += 1;
        }
        match order.status {
            OrderStatus::New => {
                assert!(
                    (cutoff_ts..=now_ts).contains(&order.placed_at),
                    "new order {} placed_at {} outside last 48 hours",
                    order.code,
                    order.placed_at
                );
                status_counts[0] += 1;
            }
            OrderStatus::Ship => status_counts[1] += 1,
            OrderStatus::Paid => status_counts[2] += 1,
            OrderStatus::Cancel => status_counts[3] += 1,
            OrderStatus::Refund => status_counts[4] += 1,
        }
    }
    for (idx, count) in status_counts.iter().enumerate() {
        assert!(*count >= 1, "expected at least one order for status index {idx}");
    }
    assert!(
        guest_count >= 10,
        "expected at least 10 guest orders, got {guest_count}"
    );

    // 5. At least one order placed in the previous calendar month.
    let (prev_year, prev_month) = if now.month() == 1 {
        (now.year() - 1, 12)
    } else {
        (now.year(), now.month() - 1)
    };
    let has_prev_month = orders.iter().any(|order| {
        let placed = order.placed_at.to_zoned_datetime(TimeZone::UTC);
        placed.year() == prev_year && placed.month() == prev_month
    });
    assert!(
        has_prev_month,
        "expected at least one order in previous month {prev_year}-{prev_month:02}"
    );

    Ok(())
}

async fn seed_and_collect_orders() -> laravel::Result<Vec<(String, i64, OrderStatus)>> {
    let app = app::testing::create();
    app.seed(seeders::database).await;
    app.scope(async || {
        let orders = Order::query().order_by(Order::code).get().await?;
        Ok(orders
            .into_iter()
            .map(|order| (order.code, order.total, order.status))
            .collect())
    })
    .await
}

// 6. Determinism: seeding two fresh databases produces the same (code, total, status) list.
#[laravel::test]
async fn database_seeder_is_deterministic_across_fresh_databases() -> laravel::Result<()> {
    let first = seed_and_collect_orders().await?;
    let second = seed_and_collect_orders().await?;

    assert_eq!(first.len(), 300);
    assert_eq!(first, second);

    Ok(())
}

#[laravel::test]
async fn order_factory_supports_paid_and_guest_states(app: Application) -> laravel::Result<()> {
    let default_order = Order::factory().create().await?;
    assert!(default_order.customer_id.is_some());
    assert_eq!(default_order.status, OrderStatus::New);
    assert!((1..=5).contains(&default_order.items_count));
    assert_eq!(default_order.total % 1_000, 0);

    let paid_order = Order::factory().paid().create().await?;
    assert_eq!(paid_order.status, OrderStatus::Paid);
    app.assert_database_has("orders", json!({ "id": paid_order.id, "status": "paid" }))
        .await;

    let customers_before = Customer::query().count().await?;
    let guest_order = Order::factory().guest().create().await?;
    assert!(guest_order.customer_id.is_none());
    let customers_after = Customer::query().count().await?;
    assert_eq!(
        customers_after, customers_before,
        "guest order factory must not create a customer"
    );

    Ok(())
}
