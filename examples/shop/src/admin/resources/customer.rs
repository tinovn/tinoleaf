//! Resource Tinoleaf cho `Customer`, sinh bởi `make:tinoleaf-resource --generate` rồi sửa tay: nhãn tiếng
//! Việt, hạng khách thành nhãn màu và ô chọn.
//!
//! Không đưa vào bảng, form và input (thêm tay nếu chắc chắn):
//! - `id`: app tự đặt
//! - `created_at`: app tự đặt
//! - `updated_at`: app tự đặt

use laravel::db::Builder;
use laravel::model::{Column, create, update};
use laravel::validation::Sometimes;
use tinoleaf::prelude::*;

use super::{OrderResource, customer_order_form};
use crate::models::{Customer, Order, User};
use crate::policies::CustomerPolicy;

pub struct CustomerResource;

/// Hạng khách: giá trị lưu, nhãn, màu.
const TIERS: [(&str, &str, Color); 3] = [
    ("vip", "Thân thiết", Color::Success),
    ("new", "Mới", Color::Info),
    ("regular", "Thường", Color::Neutral),
];

fn tier_choices() -> impl Iterator<Item = (&'static str, &'static str)> {
    TIERS.iter().map(|(value, label, _)| (*value, *label))
}

fn upgrade_vip_action() -> Action<Customer, User> {
    Action::make("upgrade-vip", "Nâng hạng Thân thiết")
        .icon(Icon::Crown)
        .color(Color::Success)
        .confirm("Nâng hạng khách hàng?", "Khách sẽ chuyển sang hạng Thân thiết.")
        .can_run(|user, customer: &Customer| CustomerPolicy::update(user, customer) && customer.tier != "vip")
        .handle(|_ctx, mut customer: Customer| async move {
            update!(customer {
                tier: "vip".to_owned()
            })
            .await?;
            Ok(ActionOutcome::success("Đã nâng hạng Thân thiết."))
        })
}

impl Resource for CustomerResource {
    type Model = Customer;
    type User = User;
    type CreateInput = CustomerCreateInput;
    type UpdateInput = CustomerUpdateInput;

    const SLUG: &'static str = "customers";
    const ICON: Icon = Icon::Users;

    fn label() -> &'static str {
        "khách hàng"
    }

    fn plural_label() -> &'static str {
        "Khách hàng"
    }

    // docs:start customer-table
    fn table(table: Table<Customer>) -> Table<Customer> {
        let tier = TIERS.iter().fold(
            BadgeColumn::make(Customer::tier).label("Hạng"),
            |column, (value, label, color)| column.option(*value, *label, *color),
        );
        table
            .column(
                TextColumn::make(Customer::name)
                    .label("Khách")
                    .description(Customer::email)
                    .searchable()
                    .sortable(),
            )
            .column(
                TextColumn::make(Customer::phone)
                    .label("Điện thoại")
                    .mono()
                    .mask_vn_phone(),
            )
            .column(
                TextColumn::make(Customer::id_card)
                    .label("Số căn cước")
                    .mono()
                    .mask_vn_id(),
            )
            .column(tier)
            .filter(
                SelectFilter::make(Customer::tier)
                    .label("Hạng")
                    .options(tier_choices())
                    .chips(),
            )
            .default_sort(Customer::name, SortDirection::Asc)
            .quick_view()
            .action(ViewAction)
            .action(EditAction)
            .action(DeleteAction)
            .bulk_action(BulkDeleteAction)
            .export_csv(
                CsvExport::make()
                    .filename("khach-hang.csv")
                    .can_export(CustomerPolicy::view_any)
                    .can_export_unmasked(|u: &User| u.is_admin),
            )
    }
    // docs:end

    fn form(form: Form<Customer>) -> Form<Customer> {
        form.field(TextInput::make(Customer::name).label("Tên").required())
            .field(TextInput::make(Customer::email).label("Email").email().required())
            .field(TextInput::make(Customer::phone).label("Điện thoại").vn_phone())
            .field(
                TextInput::make(Customer::tax_code)
                    .label("Mã số thuế")
                    .mono()
                    .vn_tax_code(),
            )
            .field(
                TextInput::make(Customer::id_card)
                    .label("Số căn cước")
                    .mono()
                    .vn_id_card(),
            )
            .field(
                Radio::make(Customer::tier)
                    .label("Hạng khách hàng")
                    .options_with_description([
                        ("regular", "Thường", "Tích điểm cơ bản 1%"),
                        ("vip", "Thân thiết", "Ưu đãi sinh nhật và miễn phí giao gần"),
                        ("new", "Mới", "Khách vừa đăng ký trong 30 ngày"),
                    ])
                    .cards()
                    .required(),
            )
    }

    fn infolist(infolist: Infolist<Customer>) -> Infolist<Customer> {
        let tier = TIERS.iter().fold(
            BadgeEntry::make(Customer::tier).label("Hạng"),
            |entry, (value, label, color)| entry.option(*value, *label, *color),
        );
        infolist
            .columns(2)
            .section(
                InfolistSection::make("Hồ sơ khách hàng")
                    .columns(2)
                    .entry(TextEntry::make(Customer::name).label("Tên"))
                    .entry(TextEntry::make(Customer::email).label("Email").copyable())
                    .entry(
                        TextEntry::make(Customer::phone)
                            .label("Điện thoại")
                            .mono()
                            .placeholder("Chưa có"),
                    )
                    .entry(
                        TextEntry::make(Customer::tax_code)
                            .label("Mã số thuế")
                            .mono()
                            .placeholder("Chưa có"),
                    )
                    .entry(tier),
            )
            .section(
                InfolistSection::make("Thời gian")
                    .aside()
                    .entry(DateEntry::make(Customer::created_at).label("Ngày tạo")),
            )
    }

    fn globally_searchable_columns() -> &'static [Column<Customer, String>] {
        &[Customer::name, Customer::email]
    }

    fn global_search_subtitle(record: &Customer) -> Option<String> {
        Some(record.email.clone())
    }

    fn query(_user: &User) -> Builder<Customer> {
        // Mọi khách, cho ai qua được CustomerPolicy.
        Customer::query()
    }

    fn can_view_any(user: &User) -> bool {
        CustomerPolicy::view_any(user)
    }

    fn can_view(user: &User, record: &Customer) -> bool {
        CustomerPolicy::view(user, record)
    }

    fn can_create(user: &User) -> bool {
        CustomerPolicy::create(user)
    }

    fn can_update(user: &User, record: &Customer) -> bool {
        CustomerPolicy::update(user, record)
    }

    fn can_delete(user: &User, record: &Customer) -> bool {
        CustomerPolicy::delete(user, record)
    }

    async fn create(input: CustomerCreateInput) -> laravel::Result<Customer> {
        create!(Customer { ..input }).await
    }

    async fn update(mut record: Customer, input: CustomerUpdateInput) -> laravel::Result<Customer> {
        update!(record { ..input }).await?;
        Ok(record)
    }

    async fn delete(record: Customer) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }

    fn header_actions() -> Vec<ResourceAction<Customer, User>> {
        vec![upgrade_vip_action().into()]
    }

    // docs:start customer-orders-view-only
    /// Đơn của khách chỉ hiện ở trang xem; vẫn tạo đơn cho khách được ngay trên trang xem.
    fn relations() -> Vec<RelationManager<Customer, User>> {
        vec![
            RelationManager::has_many::<OrderResource>("orders", Order::customer_id)
                .title("Đơn hàng của khách")
                .hidden_on_edit()
                .allow_on_view()
                .form(customer_order_form)
                .into(),
        ]
    }
    // docs:end
}

/// Trường khi tạo: chỉ những trường này được ghi.
#[laravel::input(fills = Customer)]
#[validate(authenticated)]
pub struct CustomerCreateInput {
    #[validate(required, max_length(255))]
    pub name: String,
    #[validate(required, max_length(255), email, unique(Customer::email))]
    pub email: String,
    #[validate(max_length(255))]
    pub phone: Option<String>,
    #[validate(max_length(255))]
    pub tax_code: Option<String>,
    #[validate(max_length(255))]
    pub id_card: Option<String>,
    #[validate(required, one_of("vip", "new", "regular"))]
    pub tier: String,
}

/// Trường khi sửa: trường không gửi lên thì giữ nguyên.
#[laravel::input(fills = Customer)]
#[validate(authenticated)]
pub struct CustomerUpdateInput {
    #[validate(required, max_length(255))]
    pub name: Sometimes<String>,
    #[validate(required, max_length(255), email, unique(Customer::email, ignore = route("key")))]
    pub email: Sometimes<String>,
    #[validate(max_length(255))]
    pub phone: Sometimes<Option<String>>,
    #[validate(max_length(255))]
    pub tax_code: Sometimes<Option<String>>,
    #[validate(max_length(255))]
    pub id_card: Sometimes<Option<String>>,
    #[validate(required, one_of("vip", "new", "regular"))]
    pub tier: Sometimes<String>,
}
