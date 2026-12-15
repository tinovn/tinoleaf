//! Resource Tinoleaf cho `Promotion`, sinh bởi `make:tinoleaf-resource`.
//!
//! Không đưa vào bảng, form và input (thêm tay nếu chắc chắn):
//! - `id`: app tự đặt
//! - `deleted_at`: app tự đặt
//! - `created_at`: app tự đặt
//! - `updated_at`: app tự đặt

use laravel::db::Builder;
use laravel::model::{Column, create, update};
use laravel::time::Timestamp;
use laravel::time::civil::Date;
use laravel::validation::Sometimes;
use tinoleaf::prelude::*;

use crate::models::{Promotion, User};
use crate::policies::PromotionPolicy;

pub struct PromotionResource;

impl Resource for PromotionResource {
    type Model = Promotion;
    type User = User;
    type CreateInput = PromotionCreateInput;
    type UpdateInput = PromotionUpdateInput;

    const SLUG: &'static str = "promotions";
    const ICON: Icon = Icon::Doc;

    // Nhãn người dùng thấy: đổi sang tiếng Việt, ví dụ "sản phẩm" và "Sản phẩm".
    fn label() -> &'static str {
        "promotion"
    }

    fn plural_label() -> &'static str {
        "Promotions"
    }

    fn table(table: Table<Promotion>) -> Table<Promotion> {
        table
            .column(TextColumn::make(Promotion::name).searchable().sortable())
            .column(MoneyColumn::make(Promotion::discount_amount).sortable())
            .column(DateColumn::make(Promotion::starts_on).sortable())
            .column(DateColumn::make(Promotion::ends_on).sortable())
            .action(EditAction)
            .action(DeleteAction)
            .action(RestoreAction)
            .action(ForceDeleteAction)
            .bulk_action(BulkDeleteAction)
            .bulk_action(BulkRestoreAction)
            .bulk_action(BulkForceDeleteAction)
    }

    fn form(form: Form<Promotion>) -> Form<Promotion> {
        form.field(TextInput::make(Promotion::name).required())
            .field(MoneyInput::make(Promotion::discount_amount).required())
            .field(DatePicker::make(Promotion::starts_on).required())
            .field(DatePicker::make(Promotion::ends_on))
            .field(Textarea::make(Promotion::notes))
    }

    fn query(_user: &User) -> Builder<Promotion> {
        // Mọi bản ghi, cho ai qua được policy. Lọc theo người dùng nếu cần, ví dụ:
        // .filter(Promotion::user_id.eq(user.id))
        Promotion::query()
    }

    fn can_view_any(user: &User) -> bool {
        PromotionPolicy::view_any(user)
    }

    fn can_view(user: &User, record: &Promotion) -> bool {
        PromotionPolicy::view(user, record)
    }

    fn can_create(user: &User) -> bool {
        PromotionPolicy::create(user)
    }

    fn can_update(user: &User, record: &Promotion) -> bool {
        PromotionPolicy::update(user, record)
    }

    fn can_delete(user: &User, record: &Promotion) -> bool {
        PromotionPolicy::delete(user, record)
    }

    fn soft_delete_column() -> Option<Column<Promotion, Option<Timestamp>>> {
        Some(Promotion::deleted_at)
    }

    fn can_restore(user: &User, record: &Promotion) -> bool {
        PromotionPolicy::restore(user, record)
    }

    fn can_force_delete(user: &User, record: &Promotion) -> bool {
        PromotionPolicy::force_delete(user, record)
    }

    async fn create(input: PromotionCreateInput) -> laravel::Result<Promotion> {
        create!(Promotion { ..input }).await
    }

    async fn update(mut record: Promotion, input: PromotionUpdateInput) -> laravel::Result<Promotion> {
        update!(record { ..input }).await?;
        Ok(record)
    }

    async fn delete(record: Promotion) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

/// Trường khi tạo: chỉ những trường này được ghi.
#[laravel::input(fills = Promotion)]
#[validate(authenticated)]
pub struct PromotionCreateInput {
    #[validate(required, max_length(255))]
    pub name: String,
    #[validate(required, min_value(0))]
    pub discount_amount: i64,
    #[validate(required)]
    pub starts_on: Date,
    pub ends_on: Option<Date>,
    #[validate(max_length(10_000))]
    pub notes: Option<String>,
}

/// Trường khi sửa: trường không gửi lên thì giữ nguyên.
#[laravel::input(fills = Promotion)]
#[validate(authenticated)]
pub struct PromotionUpdateInput {
    #[validate(required, max_length(255))]
    pub name: Sometimes<String>,
    #[validate(required, min_value(0))]
    pub discount_amount: Sometimes<i64>,
    #[validate(required)]
    pub starts_on: Sometimes<Date>,
    pub ends_on: Sometimes<Option<Date>>,
    #[validate(max_length(10_000))]
    pub notes: Sometimes<Option<String>>,
}
