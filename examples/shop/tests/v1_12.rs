//! Shop integration tests covering Tinoleaf 0.2.7 / schema v1.12 menu cluster (`cai-dat`):
//! 1. Admin panel navigation places `Cài đặt` (`cai-dat`, `Icon::Gear`) in its own untitled group
//!    after `Hàng hoá` (which keeps only visible `Sản phẩm`, with `TagResource` still hidden).
//! 2. `Page.cluster` on `categories` (list, create, edit) and `staff` (list) matches the v1.12
//!    fixtures `page.shop-categories-list-in-cluster.json` and `page.shop-cluster-root.json`, and
//!    prunes the `Cửa hàng` section for non-owner admins.
//! 3. `GET /admin/_schema?page=cai-dat` returns `kind = "cluster"`, `GET /admin/cai-dat` returns
//!    the `200` HTML SPA shell, and non-cluster resources omit `Page.cluster`.

mod support;

use app::models::User;
use laravel::model::create;
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use support::{assert_schema, category, shopper};

fn read_fixture(name: &str) -> Value {
    let path = format!("{}/../../schema/v1/fixtures/{name}", env!("CARGO_MANIFEST_DIR"));
    serde_json::from_str(&std::fs::read_to_string(path).expect("fixture file")).expect("fixture JSON")
}

/// Drops dynamic order badge counts from `navigation` so Shop output can be compared directly
/// against the static schema fixtures.
fn strip_order_badge(mut nav: Value) -> Value {
    if let Some(groups) = nav.as_array_mut() {
        for group in groups {
            if let Some(items) = group.get_mut("items").and_then(Value::as_array_mut) {
                for item in items {
                    if matches!(item.get("page").and_then(Value::as_str), Some("orders" | "shift-ops"))
                        && let Some(obj) = item.as_object_mut()
                    {
                        obj.remove("badge");
                    }
                }
            }
        }
    }
    nav
}

fn expected_shop_nav(fixture_nav: &Value) -> Value {
    let mut nav = strip_order_badge(fixture_nav.clone());
    if let Some(groups) = nav.as_array_mut() {
        for group in groups {
            if group.get("label").and_then(Value::as_str) == Some("Bán hàng")
                && let Some(items) = group.get_mut("items").and_then(Value::as_array_mut)
            {
                items.push(json!({
                    "label": "Vận hành ca",
                    "page": "shift-ops",
                    "icon": "activity",
                }));
                items.push(json!({ "label": "Sổ ca", "page": "so-ca", "icon": "doc" }));
            }
        }
    }
    nav
}

async fn owner() -> User {
    create!(User::factory() { is_admin: true, role: "owner" })
        .await
        .unwrap()
}

async fn manager() -> User {
    create!(User::factory() { is_admin: true, role: "manager" })
        .await
        .unwrap()
}

#[laravel::test]
async fn shop_admin_cluster_matches_v112_fixtures_and_respects_roles(app: Application) -> laravel::Result<()> {
    let boss = owner().await;
    let mgr = manager().await;
    let customer = shopper().await;
    let cakes = category("Bánh kem", "banh-kem").await;

    let categories_fixture = read_fixture("page.shop-categories-list-in-cluster.json");
    let root_fixture = read_fixture("page.shop-cluster-root.json");

    // 1. Owner on `/admin/_schema?page=categories` matches `page.shop-categories-list-in-cluster.json`.
    let cat_list = app.get("/admin/_schema?page=categories").acting_as(&boss).await;
    cat_list.assert_ok();
    assert_schema("Page", &cat_list);
    let cat_body = cat_list.json();
    assert_eq!(
        strip_order_badge(cat_body["navigation"].clone()),
        expected_shop_nav(&categories_fixture["navigation"])
    );
    assert_eq!(cat_body["page"], categories_fixture["page"]);
    assert_eq!(cat_body["table"], categories_fixture["table"]);
    assert_eq!(cat_body["cluster"], categories_fixture["cluster"]);

    // 2. Owner on `/admin/_schema?page=cai-dat` matches `page.shop-cluster-root.json`.
    let cluster_root = app.get("/admin/_schema?page=cai-dat").acting_as(&boss).await;
    cluster_root.assert_ok();
    assert_schema("Page", &cluster_root);
    let root_body = cluster_root.json();
    assert_eq!(
        strip_order_badge(root_body["navigation"].clone()),
        expected_shop_nav(&root_fixture["navigation"])
    );
    assert_eq!(root_body["page"], root_fixture["page"]);
    assert_eq!(root_body["cluster"], root_fixture["cluster"]);
    assert!(root_body.get("table").is_none());
    assert!(root_body.get("form").is_none());

    // 3. `Page.cluster` also appears on `categories/create`, `categories/{id}/edit`, and `staff`.
    for page_id in [
        "categories/create".to_owned(),
        format!("categories/{}/edit", cakes.id),
        "staff".to_owned(),
    ] {
        let res = app.get(format!("/admin/_schema?page={page_id}")).acting_as(&boss).await;
        res.assert_ok();
        assert_schema("Page", &res);
        assert_eq!(
            res.json()["cluster"],
            categories_fixture["cluster"],
            "expected cluster on {page_id}"
        );
    }

    // 4. Manager sees only `Hàng hoá` -> `Danh mục` inside `Cài đặt` (no `Cửa hàng` / `Nhân viên`).
    let mgr_root = app.get("/admin/_schema?page=cai-dat").acting_as(&mgr).await;
    mgr_root.assert_ok();
    assert_schema("Page", &mgr_root);
    assert_eq!(
        mgr_root.json()["cluster"],
        json!({
            "slug": "cai-dat",
            "label": "Cài đặt",
            "icon": "gear",
            "sections": [
                {
                    "label": "Hàng hoá",
                    "items": [
                        { "label": "Danh mục", "page": "categories", "icon": "tag" }
                    ]
                }
            ]
        })
    );

    // 5. Resources outside the cluster (`products`, `tags`) omit `Page.cluster`.
    for page_id in ["products", "tags"] {
        let res = app.get(format!("/admin/_schema?page={page_id}")).acting_as(&boss).await;
        res.assert_ok();
        assert_schema("Page", &res);
        assert!(
            res.json().get("cluster").is_none(),
            "non-cluster page {page_id} must omit cluster"
        );
    }

    // 6. Access control on cluster root and HTML shell at `/admin/cai-dat`.
    app.get("/admin/_schema?page=cai-dat").await.assert_status(401);
    app.get("/admin/_schema?page=cai-dat")
        .acting_as(&customer)
        .await
        .assert_status(403);
    let shell = app.get("/admin/cai-dat").await;
    shell.assert_ok();
    assert!(shell.text().contains("data-boot=\""));

    Ok(())
}
