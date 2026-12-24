//! `belongs_to` relationship column sorting and Vietnamese accent-insensitive searching across
//! `_schema`, `_rows`, `_relations/.../_rows`, and `_export`:
//! 1. NFC, NFD, `đ/Đ`, and `LIKE` wildcard escaping (`%`, `_`, `\`).
//! 2. `asc` / `desc` sorting with `NULL` foreign keys always last + primary-key tie-breaker + pagination.
//! 3. Security invariant 1: `!TargetResource::can_view_any(user)` hides `sortable`/`searchable`/`default_sort`
//!    in `_schema` and completely skips the relationship column in `?q=` and `?sort=` (no side-channel).
//! 4. Security invariant 2: `TargetResource::query(user)` and soft-delete filtering apply inside every
//!    search and sort subquery so out-of-scope or trashed related records behave identically to `NULL`.
//! 5. `_export` CSV and `_relations/.../_rows` and self-referential `belongs_to` match `_rows`.

mod common;

use common::{NameInput, User, assert_schema, user};
use laravel::db::{self, Builder, col};
use laravel::model::{Column, create, model, update};
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use serde_json::Value;
use tinoleaf::prelude::*;

#[model]
pub struct RelCustomer {
    pub id: u64,
    pub name: String,
    pub branch: String,
    pub parent_id: Option<u64>,
    pub deleted_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model]
pub struct RelShop {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model]
pub struct RelOrder {
    pub id: u64,
    pub code: String,
    pub shop_id: Option<u64>,
    pub customer_id: Option<u64>,
    pub total: i64,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

fn allow_panel(u: &User) -> bool {
    matches!(u.role.as_str(), "admin" | "branch_a" | "warehouse" | "seller")
}

struct RelCustomerResource;

impl Resource for RelCustomerResource {
    type Model = RelCustomer;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;
    const SLUG: &'static str = "rel-customers";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "khách hàng"
    }
    fn plural_label() -> &'static str {
        "Khách hàng"
    }
    fn soft_delete_column() -> Option<Column<RelCustomer, Option<Timestamp>>> {
        Some(RelCustomer::deleted_at)
    }
    fn table(table: Table<RelCustomer>) -> Table<RelCustomer> {
        table
            .column(TextColumn::make(RelCustomer::name).label("Tên").searchable().sortable())
            .column(
                TextColumn::make(RelCustomer::parent_id)
                    .label("Người giới thiệu")
                    .belongs_to(RelCustomer::name)
                    .sortable()
                    .searchable(),
            )
    }
    fn form(form: Form<RelCustomer>) -> Form<RelCustomer> {
        form.field(TextInput::make(RelCustomer::name).label("Tên").required())
    }
    fn query(u: &User) -> Builder<RelCustomer> {
        match u.role.as_str() {
            "branch_a" => RelCustomer::query().filter(RelCustomer::branch.eq("A")),
            // Once per order: a query that joins may repeat a record.
            "seller" => RelCustomer::query().join(
                db::sub(db::table("rel_orders").select(["customer_id as buyer"]), "bought"),
                col("bought.buyer").eq(col("rel_customers.id")),
            ),
            _ => RelCustomer::query(),
        }
    }
    fn can_view_any(u: &User) -> bool {
        matches!(u.role.as_str(), "admin" | "branch_a" | "seller")
    }
    fn can_view(u: &User, _record: &RelCustomer) -> bool {
        Self::can_view_any(u)
    }
    fn can_create(u: &User) -> bool {
        u.role == "admin"
    }
    fn can_update(u: &User, _record: &RelCustomer) -> bool {
        u.role == "admin"
    }
    fn can_delete(u: &User, _record: &RelCustomer) -> bool {
        u.role == "admin"
    }
    async fn create(input: NameInput) -> laravel::Result<RelCustomer> {
        create!(RelCustomer {
            name: input.name,
            branch: "A",
        })
        .await
    }
    async fn update(record: RelCustomer, _input: NameInput) -> laravel::Result<RelCustomer> {
        Ok(record)
    }
    async fn delete(record: RelCustomer) -> laravel::Result<()> {
        record.delete().await
    }
}

struct RelOrderResource;

impl Resource for RelOrderResource {
    type Model = RelOrder;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;
    const SLUG: &'static str = "rel-orders";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "đơn hàng"
    }
    fn plural_label() -> &'static str {
        "Đơn hàng"
    }
    fn table(table: Table<RelOrder>) -> Table<RelOrder> {
        table
            .column(
                TextColumn::make(RelOrder::code)
                    .label("Mã đơn")
                    .mono()
                    .searchable()
                    .sortable(),
            )
            .column(
                TextColumn::make(RelOrder::customer_id)
                    .label("Khách hàng")
                    .belongs_to(RelCustomer::name)
                    .sortable()
                    .searchable(),
            )
            .column(MoneyColumn::make(RelOrder::total).label("Tổng").sortable())
            .default_sort(RelOrder::customer_id, SortDirection::Asc)
            .export_csv(CsvExport::make().filename("orders.csv").can_export(|_: &User| true))
    }
    fn form(form: Form<RelOrder>) -> Form<RelOrder> {
        form.field(TextInput::make(RelOrder::code).label("Mã đơn").required())
    }
    fn query(_u: &User) -> Builder<RelOrder> {
        RelOrder::query()
    }
    fn can_view_any(u: &User) -> bool {
        allow_panel(u)
    }
    fn can_view(u: &User, _record: &RelOrder) -> bool {
        allow_panel(u)
    }
    fn can_create(u: &User) -> bool {
        u.role == "admin"
    }
    fn can_update(u: &User, _record: &RelOrder) -> bool {
        u.role == "admin"
    }
    fn can_delete(u: &User, _record: &RelOrder) -> bool {
        u.role == "admin"
    }
    async fn create(input: NameInput) -> laravel::Result<RelOrder> {
        create!(RelOrder {
            code: input.name,
            total: 0,
        })
        .await
    }
    async fn update(record: RelOrder, _input: NameInput) -> laravel::Result<RelOrder> {
        Ok(record)
    }
    async fn delete(record: RelOrder) -> laravel::Result<()> {
        record.delete().await
    }
}

struct RelShopResource;

impl Resource for RelShopResource {
    type Model = RelShop;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;
    const SLUG: &'static str = "rel-shops";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "cửa hàng"
    }
    fn plural_label() -> &'static str {
        "Cửa hàng"
    }
    fn table(table: Table<RelShop>) -> Table<RelShop> {
        table
            .column(TextColumn::make(RelShop::name).label("Cửa hàng"))
            .action(ViewAction)
    }
    fn form(form: Form<RelShop>) -> Form<RelShop> {
        form.field(TextInput::make(RelShop::name).label("Cửa hàng").required())
    }
    fn infolist(infolist: Infolist<RelShop>) -> Infolist<RelShop> {
        infolist.entry(TextEntry::make(RelShop::name).label("Cửa hàng"))
    }
    fn relations() -> Vec<RelationManager<RelShop, User>> {
        vec![RelationManager::has_many::<RelOrderResource>("orders", RelOrder::shop_id).into()]
    }
    fn query(_u: &User) -> Builder<RelShop> {
        RelShop::query()
    }
    fn can_view_any(u: &User) -> bool {
        allow_panel(u)
    }
    fn can_view(u: &User, _record: &RelShop) -> bool {
        allow_panel(u)
    }
    fn can_create(u: &User) -> bool {
        u.role == "admin"
    }
    fn can_update(u: &User, _record: &RelShop) -> bool {
        u.role == "admin"
    }
    fn can_delete(u: &User, _record: &RelShop) -> bool {
        u.role == "admin"
    }
    async fn create(input: NameInput) -> laravel::Result<RelShop> {
        create!(RelShop { name: input.name }).await
    }
    async fn update(record: RelShop, _input: NameInput) -> laravel::Result<RelShop> {
        Ok(record)
    }
    async fn delete(record: RelShop) -> laravel::Result<()> {
        record.delete().await
    }
}

fn rel_app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .brand("Tiệm bánh Lá")
            .access(allow_panel)
            .resource::<RelOrderResource>()
            .resource::<RelCustomerResource>()
            .resource::<RelShopResource>()
    });
    common::configure_with(provider).create()
}

fn encode(text: &str) -> String {
    text.bytes()
        .map(|byte| match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => (byte as char).to_string(),
            _ => format!("%{byte:02X}"),
        })
        .collect()
}

async fn make_customer(name: &str, branch: &str, trashed: bool) -> RelCustomer {
    let mut c = create!(RelCustomer {
        name: name,
        branch: branch,
        parent_id: None::<u64>,
    })
    .await
    .expect("customer");
    if trashed {
        update!(c {
            deleted_at: Timestamp::now()
        })
        .await
        .expect("trash customer");
    }
    c
}

async fn make_order(code: &str, customer: Option<&RelCustomer>, shop: Option<&RelShop>, total: i64) -> RelOrder {
    create!(RelOrder {
        code: code,
        shop_id: shop.map(|s| s.id),
        customer_id: customer.map(|c| c.id),
        total: total,
    })
    .await
    .expect("order")
}

async fn get_json(app: &Application, u: &User, url: &str) -> Value {
    let res = app.get(url).header("accept", "application/json").acting_as(u).await;
    res.assert_ok();
    res.json()
}

fn row_codes(body: &Value) -> Vec<String> {
    body["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["code"].as_str().unwrap().to_owned())
        .collect()
}

#[laravel::test(app = rel_app)]
async fn accentless_nfc_nfd_and_wildcard_escaped_search_on_belongs_to_column(app: Application) {
    let admin = user("admin").await;
    let mai = make_customer("Đặng Thị Mai", "A", false).await;
    let nfd_an = make_customer("Nguye\u{0302}\u{0303}n Văn An", "A", false).await;
    let pct = make_customer("Khách VIP 100%", "A", false).await;
    let pct_other = make_customer("Khách VIP 1000", "A", false).await;
    let under = make_customer("Nhóm A_B", "A", false).await;
    let under_other = make_customer("Nhóm AXB", "A", false).await;
    let slash = make_customer("Đường a\\b", "A", false).await;
    let slash_other = make_customer("Đường ab", "A", false).await;

    make_order("DH-MAI", Some(&mai), None, 120_000).await;
    make_order("DH-AN", Some(&nfd_an), None, 150_000).await;
    make_order("DH-PCT", Some(&pct), None, 100_000).await;
    make_order("DH-1000", Some(&pct_other), None, 100_000).await;
    make_order("DH-UND", Some(&under), None, 100_000).await;
    make_order("DH-AXB", Some(&under_other), None, 100_000).await;
    make_order("DH-SL", Some(&slash), None, 100_000).await;
    make_order("DH-AB", Some(&slash_other), None, 100_000).await;
    make_order("DH-GUEST", None, None, 90_000).await;

    for (q, expected) in [
        ("dang thi", vec!["DH-MAI"]),
        ("ĐẶNG THỊ MAI", vec!["DH-MAI"]),
        ("nguyen van an", vec!["DH-AN"]),
        ("100%", vec!["DH-PCT"]),
        ("A_B", vec!["DH-UND"]),
        ("a\\b", vec!["DH-SL"]),
        // Plain searchable column `code` stays in the same OR group, including rows with NULL FK.
        ("dh-guest", vec!["DH-GUEST"]),
    ] {
        let body = get_json(&app, &admin, &format!("/admin/_rows/rel-orders?q={}", encode(q))).await;
        assert_schema("Rows", &body);
        assert_eq!(row_codes(&body), expected, "query `{q}`");
    }
}

#[laravel::test(app = rel_app)]
async fn sorting_belongs_to_keeps_null_foreign_keys_last_and_paginates_without_loss_or_duplication(app: Application) {
    let admin = user("admin").await;
    let an = make_customer("An Bình", "A", false).await;
    let chau = make_customer("Châu Pha", "A", false).await;
    let minh = make_customer("Minh Quân", "A", false).await;

    let o_null_1 = make_order("DH-01", None, None, 10_000).await;
    let o_minh = make_order("DH-02", Some(&minh), None, 20_000).await;
    let o_an_1 = make_order("DH-03", Some(&an), None, 30_000).await;
    let o_chau = make_order("DH-04", Some(&chau), None, 40_000).await;
    let o_an_2 = make_order("DH-05", Some(&an), None, 50_000).await;
    let o_null_2 = make_order("DH-06", None, None, 60_000).await;
    let _ = (o_null_1, o_minh, o_an_1, o_chau, o_an_2, o_null_2);

    // Default sort is `customer_id` ASC -> resolved to `customer.name` ASC with NULLS LAST + id ASC tie-breaker.
    let default_body = get_json(&app, &admin, "/admin/_rows/rel-orders").await;
    assert_schema("Rows", &default_body);
    assert_eq!(default_body["total"], 6);
    assert_eq!(
        row_codes(&default_body),
        ["DH-03", "DH-05", "DH-04", "DH-02", "DH-01", "DH-06"]
    );

    // Explicit `?sort=customer.name&dir=asc` and `?sort=customer_id&dir=asc` produce identical order.
    for param in ["customer.name", "customer_id"] {
        let asc = get_json(&app, &admin, &format!("/admin/_rows/rel-orders?sort={param}&dir=asc")).await;
        assert_eq!(
            row_codes(&asc),
            ["DH-03", "DH-05", "DH-04", "DH-02", "DH-01", "DH-06"],
            "asc via {param}"
        );

        let desc = get_json(&app, &admin, &format!("/admin/_rows/rel-orders?sort={param}&dir=desc")).await;
        assert_eq!(
            row_codes(&desc),
            ["DH-02", "DH-04", "DH-03", "DH-05", "DH-01", "DH-06"],
            "desc via {param} keeps NULL last and id ASC tie-breaker"
        );
    }

    // Add 6 more rows (total 12) and verify page 1 (10) + page 2 (2) cover all 12 without duplicates.
    for idx in 7..=12 {
        let cust = if idx % 2 == 0 { Some(&chau) } else { None };
        make_order(&format!("DH-{idx:02}"), cust, None, 10_000).await;
    }
    let p1 = get_json(
        &app,
        &admin,
        "/admin/_rows/rel-orders?sort=customer.name&dir=asc&per_page=10&page=1",
    )
    .await;
    let p2 = get_json(
        &app,
        &admin,
        "/admin/_rows/rel-orders?sort=customer.name&dir=asc&per_page=10&page=2",
    )
    .await;
    assert_eq!(p1["total"], 12);
    assert_eq!(p2["total"], 12);
    let mut seen = row_codes(&p1);
    let p2_codes = row_codes(&p2);
    assert_eq!(seen.len(), 10);
    assert_eq!(p2_codes.len(), 2);
    seen.extend(p2_codes);
    let unique: std::collections::BTreeSet<_> = seen.iter().collect();
    assert_eq!(unique.len(), 12);
}

#[laravel::test(app = rel_app)]
async fn security_denying_target_view_any_hides_schema_flags_and_blocks_search_and_sort_oracles(app: Application) {
    let warehouse = user("warehouse").await;
    let shop = create!(RelShop {
        name: "Chi nhánh Quận 1"
    })
    .await
    .unwrap();
    let mai = make_customer("Đặng Thị Mai", "A", false).await;
    let an = make_customer("An Bình", "A", false).await;

    let first = make_order("DH-101", Some(&mai), Some(&shop), 100_000).await;
    let second = make_order("DH-102", Some(&an), Some(&shop), 200_000).await;
    let _ = (first, second);

    // 1. `_schema` on list page sets `sortable: false`, `searchable: false` on `customer.name` and clears `default_sort`.
    let page = get_json(&app, &warehouse, "/admin/_schema?page=rel-orders").await;
    assert_schema("Page", &page);
    let cust_col = page["table"]["columns"]
        .as_array()
        .unwrap()
        .iter()
        .find(|c| c["name"] == "customer.name")
        .unwrap();
    assert_ne!(cust_col.get("sortable"), Some(&Value::Bool(true)));
    assert_ne!(cust_col.get("searchable"), Some(&Value::Bool(true)));
    assert!(page["table"].get("default_sort").is_none() || page["table"]["default_sort"].is_null());

    // Relation manager table on view page also gates `customer.name`.
    let shop_view = get_json(&app, &warehouse, &format!("/admin/_schema?page=rel-shops/{}", shop.id)).await;
    assert_schema("Page", &shop_view);
    let rel_cust_col = shop_view["relations"][0]["table"]["columns"]
        .as_array()
        .unwrap()
        .iter()
        .find(|c| c["name"] == "customer.name")
        .unwrap();
    assert_ne!(rel_cust_col.get("sortable"), Some(&Value::Bool(true)));
    assert_ne!(rel_cust_col.get("searchable"), Some(&Value::Bool(true)));

    // 2. `?q=Mai` must NOT match hidden customer names (`total == 0`), while `?q=DH-101` matches `code`.
    let probe = get_json(&app, &warehouse, "/admin/_rows/rel-orders?q=Mai").await;
    assert_eq!(probe["total"], 0);
    let by_code = get_json(&app, &warehouse, "/admin/_rows/rel-orders?q=DH-101").await;
    assert_eq!(row_codes(&by_code), ["DH-101"]);

    // 3. `?sort=customer.name` and `?sort=customer_id` do not 403/422 and fall back to key DESC (DH-102, DH-101).
    for query in [
        "",
        "?sort=customer.name&dir=asc",
        "?sort=customer.name&dir=desc",
        "?sort=customer_id&dir=asc",
        "?sort=customer_id&dir=desc",
    ] {
        let sorted = get_json(&app, &warehouse, &format!("/admin/_rows/rel-orders{query}")).await;
        assert_eq!(row_codes(&sorted), ["DH-102", "DH-101"], "warehouse sort `{query}`");
        assert_eq!(sorted["data"][0]["customer.name"], Value::Null);
    }
}

#[laravel::test(app = rel_app)]
async fn security_out_of_scope_and_trashed_related_records_never_match_search_and_sort_as_null(app: Application) {
    let branch_a = user("branch_a").await;
    let hidden_b = make_customer("Bùi Chi Nhánh B", "B", false).await;
    let trashed_a = make_customer("Vũ Đã Xoá", "A", true).await;
    let an_a = make_customer("An Chi Nhánh A", "A", false).await;
    let yen_a = make_customer("Yến Chi Nhánh A", "A", false).await;

    make_order("DH-B", Some(&hidden_b), None, 100_000).await;
    make_order("DH-TRASH", Some(&trashed_a), None, 100_000).await;
    make_order("DH-AN", Some(&an_a), None, 100_000).await;
    make_order("DH-YEN", Some(&yen_a), None, 100_000).await;
    make_order("DH-NULL", None, None, 100_000).await;

    // Out-of-scope ("Bùi...") and trashed ("Vũ...") never match `?q=`.
    assert_eq!(
        get_json(&app, &branch_a, "/admin/_rows/rel-orders?q=Bui").await["total"],
        0
    );
    assert_eq!(
        get_json(&app, &branch_a, "/admin/_rows/rel-orders?q=Vu").await["total"],
        0
    );
    assert_eq!(
        row_codes(&get_json(&app, &branch_a, "/admin/_rows/rel-orders?q=chi%20nhanh%20a").await),
        ["DH-AN", "DH-YEN"]
    );

    // Neither "Bùi..." (between An and Yến) nor "Vũ..." sorts among visible names: all 3 sort last by id ASC.
    let asc = get_json(&app, &branch_a, "/admin/_rows/rel-orders?sort=customer.name&dir=asc").await;
    assert_eq!(row_codes(&asc), ["DH-AN", "DH-YEN", "DH-B", "DH-TRASH", "DH-NULL"]);
    assert_eq!(asc["data"][2]["customer.name"], Value::Null);
    assert_eq!(asc["data"][3]["customer.name"], Value::Null);

    let desc = get_json(&app, &branch_a, "/admin/_rows/rel-orders?sort=customer.name&dir=desc").await;
    assert_eq!(row_codes(&desc), ["DH-YEN", "DH-AN", "DH-B", "DH-TRASH", "DH-NULL"]);
}

#[laravel::test(app = rel_app)]
async fn sorting_by_a_related_name_lists_each_row_once_even_when_the_related_query_repeats_records(app: Application) {
    let seller = user("seller").await;
    let an = make_customer("An", "A", false).await;
    let yen = make_customer("Yến", "A", false).await;
    make_order("DH-1", Some(&yen), None, 1).await;
    make_order("DH-2", Some(&an), None, 1).await;
    make_order("DH-3", Some(&an), None, 1).await;
    make_order("DH-4", None, None, 1).await;

    for (dir, codes) in [
        ("asc", ["DH-2", "DH-3", "DH-1", "DH-4"]),
        ("desc", ["DH-1", "DH-2", "DH-3", "DH-4"]),
    ] {
        let rows = get_json(
            &app,
            &seller,
            &format!("/admin/_rows/rel-orders?sort=customer.name&dir={dir}"),
        )
        .await;
        assert_eq!(
            (row_codes(&rows), &rows["total"]),
            (codes.map(str::to_owned).to_vec(), &Value::from(4))
        );
    }
}

#[laravel::test(app = rel_app)]
async fn csv_export_relation_manager_rows_and_self_referential_belongs_to_follow_the_same_rules(app: Application) {
    let admin = user("admin").await;
    let shop = create!(RelShop {
        name: "Cửa hàng trung tâm"
    })
    .await
    .unwrap();
    let ng_binh = make_customer("Nguyễn Bình", "A", false).await;
    let mut ng_an = make_customer("Nguyễn An", "A", false).await;
    update!(ng_an {
        parent_id: Some(ng_binh.id)
    })
    .await
    .unwrap();
    let tran = make_customer("Trần Khoa", "A", false).await;

    make_order("DH-201", Some(&ng_binh), Some(&shop), 110_000).await;
    make_order("DH-202", Some(&ng_an), Some(&shop), 220_000).await;
    make_order("DH-203", Some(&tran), Some(&shop), 330_000).await;

    // 1. `_export` CSV matches `_rows` filter and sort order (`DH-202` Nguyễn An, then `DH-201` Nguyễn Bình).
    let rows_body = get_json(
        &app,
        &admin,
        "/admin/_rows/rel-orders?q=nguyen&sort=customer_id&dir=asc",
    )
    .await;
    assert_eq!(row_codes(&rows_body), ["DH-202", "DH-201"]);

    let csv_res = app
        .get("/admin/_export/rel-orders?q=nguyen&sort=customer_id&dir=asc")
        .acting_as(&admin)
        .await;
    csv_res.assert_ok();
    let text = csv_res.text();
    let text = text.strip_prefix('\u{FEFF}').unwrap_or(&text);
    let lines: Vec<&str> = text.lines().filter(|l| !l.is_empty()).collect();
    assert_eq!(lines[0], "Mã đơn,Khách hàng,Tổng");
    assert_eq!(lines.len(), 3);
    assert!(lines[1].starts_with("DH-202,Nguyễn An,"));
    assert!(lines[2].starts_with("DH-201,Nguyễn Bình,"));

    // 2. `_relations/rel-shops/{id}/orders/_rows` searches and sorts by `belongs_to` column.
    let rel_rows = get_json(
        &app,
        &admin,
        &format!(
            "/admin/_relations/rel-shops/{}/orders/_rows?q=nguyen&sort=customer.name&dir=desc",
            shop.id
        ),
    )
    .await;
    assert_schema("Rows", &rel_rows);
    assert_eq!(row_codes(&rel_rows), ["DH-201", "DH-202"]);

    // 3. Self-referential `belongs_to` (`rel_customers.parent_id -> rel_customers.id`) searches and sorts cleanly.
    let self_search = get_json(&app, &admin, "/admin/_rows/rel-customers?q=binh").await;
    let names: Vec<&str> = self_search["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["name"].as_str().unwrap())
        .collect();
    assert_eq!(names.len(), 2);
    assert!(names.contains(&"Nguyễn Bình"));
    assert!(names.contains(&"Nguyễn An"));

    let self_sort = get_json(&app, &admin, "/admin/_rows/rel-customers?sort=parent.name&dir=asc").await;
    assert_eq!(self_sort["data"][0]["name"], "Nguyễn An");
    assert_eq!(self_sort["data"][0]["parent.name"], "Nguyễn Bình");
}
