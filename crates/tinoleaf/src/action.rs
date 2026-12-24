//! Built-in actions (`ViewAction`, `EditAction`, `DeleteAction`, `RestoreAction`, `ForceDeleteAction`,
//! `BulkDeleteAction`, `BulkRestoreAction`, `BulkForceDeleteAction`) and typed custom actions
//! (`Action`, `HeaderAction`, `BulkCustomAction`) placed on table rows, page headers, or bulk selections.

mod builders;
mod lenient_input;

use std::any::{Any, TypeId};
use std::collections::HashSet;
use std::fmt;
use std::sync::Arc;

use laravel::http::Request;
use laravel::validation::{InvalidInput, ValidatesRequest, ValidationError};
use serde::de::DeserializeOwned;

pub use builders::{Action, BulkCustomAction, HeaderAction};

use crate::field::FieldSpec;
use crate::link_url::{LinkScope, checked_scoped_url};
use crate::resource::BoxFuture;
use crate::schema::{
    ActionResult, BulkAction, CustomAction, Locale, Notification, NotificationStatus, RecordInput, RowAction,
};

/// Opens the read-only view page of the row; shown when the user may view it.
#[derive(Clone, Copy, Debug)]
pub struct ViewAction;

/// Opens the edit page of the row; shown when the user may update it.
#[derive(Clone, Copy, Debug)]
pub struct EditAction;

/// Deletes the row after a confirmation; shown when the user may delete it.
#[derive(Clone, Copy, Debug)]
pub struct DeleteAction;

/// Restores a soft-deleted row from the trash; shown on trashed rows when `can_restore` allows it.
#[derive(Clone, Copy, Debug)]
pub struct RestoreAction;

/// Permanently deletes a soft-deleted row after typing its name; shown on trashed rows when `can_force_delete` allows it.
#[derive(Clone, Copy, Debug)]
pub struct ForceDeleteAction;

/// Deletes the selected rows after a confirmation; the server checks `delete` for each one.
#[derive(Clone, Copy, Debug)]
pub struct BulkDeleteAction;

/// Restores the selected soft-deleted rows; the server checks `can_restore` for each one.
#[derive(Clone, Copy, Debug)]
pub struct BulkRestoreAction;

/// Permanently deletes the selected rows after confirmation; the server checks `can_force_delete` for each one.
#[derive(Clone, Copy, Debug)]
pub struct BulkForceDeleteAction;

impl From<ViewAction> for RowAction {
    fn from(_: ViewAction) -> Self {
        RowAction::View
    }
}

impl From<EditAction> for RowAction {
    fn from(_: EditAction) -> Self {
        RowAction::Edit
    }
}

impl From<DeleteAction> for RowAction {
    fn from(_: DeleteAction) -> Self {
        RowAction::Delete
    }
}

impl From<RestoreAction> for RowAction {
    fn from(_: RestoreAction) -> Self {
        RowAction::Restore
    }
}

impl From<ForceDeleteAction> for RowAction {
    fn from(_: ForceDeleteAction) -> Self {
        RowAction::ForceDelete
    }
}

impl From<BulkDeleteAction> for BulkAction {
    fn from(_: BulkDeleteAction) -> Self {
        BulkAction::BulkDelete
    }
}

impl From<BulkRestoreAction> for BulkAction {
    fn from(_: BulkRestoreAction) -> Self {
        BulkAction::BulkRestore
    }
}

impl From<BulkForceDeleteAction> for BulkAction {
    fn from(_: BulkForceDeleteAction) -> Self {
        BulkAction::BulkForceDelete
    }
}

/// Marker type for custom actions without a typed dialog form input struct.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct NoInput;

/// Marker type for custom actions whose dialog form validates into `In`.
#[derive(Clone, Copy, Debug)]
pub struct TypedInput<In>(std::marker::PhantomData<fn() -> In>);

/// Context passed to a custom action handler: the signed-in user, panel locale/timezone, and optional reason.
#[derive(Clone, Debug)]
pub struct ActionContext<U> {
    pub user: Arc<U>,
    pub locale: Locale,
    pub timezone: String,
    pub reason: Option<String>,
}

/// Outcome returned by a custom action handler: a toast notification, an optional in-panel redirect page id,
/// and optional unsaved form values for single-record resource actions.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ActionOutcome {
    pub status: NotificationStatus,
    pub title: String,
    pub body: Option<String>,
    pub redirect: Option<String>,
    pub fill_form: serde_json::Map<String, serde_json::Value>,
}

impl ActionOutcome {
    pub fn success(title: impl Into<String>) -> Self {
        Self::new(NotificationStatus::Success, title)
    }

    pub fn warning(title: impl Into<String>) -> Self {
        Self::new(NotificationStatus::Warning, title)
    }

    pub fn danger(title: impl Into<String>) -> Self {
        Self::new(NotificationStatus::Danger, title)
    }

    pub fn info(title: impl Into<String>) -> Self {
        Self::new(NotificationStatus::Info, title)
    }

    fn new(status: NotificationStatus, title: impl Into<String>) -> Self {
        Self {
            status,
            title: title.into(),
            body: None,
            redirect: None,
            fill_form: serde_json::Map::new(),
        }
    }

    #[must_use]
    pub fn body(mut self, body: impl Into<String>) -> Self {
        self.body = Some(body.into());
        self
    }

    /// Page id inside the panel to open after the action succeeds, such as `"orders"`.
    #[must_use]
    pub fn redirect(mut self, page_id: impl Into<String>) -> Self {
        self.redirect = Some(page_id.into());
        self
    }

    /// Unsaved field values applied to the edit form when a single-record resource action succeeds.
    ///
    /// Keys not present in the resource's form are dropped by the server; bulk and list header actions
    /// ignore `fill_form` completely.
    #[must_use]
    pub fn fill_form(mut self, values: serde_json::Map<String, serde_json::Value>) -> Self {
        self.fill_form = values;
        self
    }

    pub fn into_result(self) -> ActionResult {
        ActionResult {
            notification: Notification {
                status: self.status,
                title: self.title,
                body: self.body,
            },
            redirect: self.redirect,
            fill_form: self.fill_form,
        }
    }
}

impl From<ActionOutcome> for ActionResult {
    fn from(outcome: ActionOutcome) -> Self {
        outcome.into_result()
    }
}

/// Opaque validated dialog input returned by `validate_input` and consumed by `run` / `run_batch`.
pub(crate) struct ValidatedActionInput(Box<dyn Any + Send>);

impl ValidatedActionInput {
    pub(crate) fn none() -> Self {
        Self(Box::new(NoInput))
    }

    pub(crate) fn typed<In: Send + 'static>(value: In) -> Self {
        Self(Box::new(value))
    }

    pub(crate) fn downcast<In: 'static>(self) -> laravel::Result<In> {
        self.0
            .downcast::<In>()
            .map(|boxed| *boxed)
            .map_err(|_| laravel::abort_with(500, "Mismatched custom action input type."))
    }
}

/// Where a custom action is attached on a resource, used by `Panel::check` for conflict reporting.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum ActionSlot {
    Row,
    PageHeader,
    ListHeader,
    Bulk,
}

impl ActionSlot {
    pub(crate) fn label(self) -> &'static str {
        match self {
            Self::Row => "row action",
            Self::PageHeader => "page header action",
            Self::ListHeader => "list header action",
            Self::Bulk => "bulk action",
        }
    }
}

/// Metadata inspected at boot by `Panel::check`.
#[derive(Clone, Debug)]
pub(crate) struct ActionCheckInfo {
    pub(crate) slot: ActionSlot,
    pub(crate) schema: CustomAction,
    pub(crate) fields: Vec<FieldSpec>,
    pub(crate) has_can_run: bool,
    pub(crate) has_handle: bool,
    pub(crate) has_url: bool,
    pub(crate) user_type: (TypeId, &'static str),
}

/// Erased single-record custom action (row action or view/edit page header action).
#[allow(dead_code)] // Hooks invoked by the HTTP action dispatcher, row capability projection, and options endpoint.
pub(crate) trait ErasedRecordAction<M, U>: Send + Sync {
    fn name(&self) -> &str;
    fn schema(&self) -> &CustomAction;
    fn fields(&self) -> &[FieldSpec];
    fn has_can_run(&self) -> bool;
    fn has_handle(&self) -> bool;
    fn is_link(&self) -> bool;
    fn resolve_url(&self, record: &M) -> Option<String>;
    fn can_run(&self, user: &U, record: &M) -> bool;
    fn validate_input<'a>(
        &'a self,
        request: Option<&'a Request>,
        data: Option<&'a RecordInput>,
    ) -> BoxFuture<'a, laravel::Result<ValidatedActionInput>>;
    fn run(
        &self,
        ctx: ActionContext<U>,
        record: M,
        input: ValidatedActionInput,
    ) -> BoxFuture<'static, laravel::Result<ActionOutcome>>;
}

/// The address of link action `action` for `record`: a path of this site, or with `.external_url()` an `https://` one.
/// Others are dropped and logged once per action in `warned`.
pub(crate) fn checked_action_url<'a, M, U>(
    action: &'a dyn ErasedRecordAction<M, U>,
    record: &M,
    warned: &mut HashSet<&'a str>,
) -> Option<String> {
    let scope = match action.schema().external {
        true => LinkScope::External { http: false },
        false => LinkScope::SameSite,
    };
    checked_scoped_url(action.resolve_url(record), scope, "action", action.name(), warned)
}

/// Erased bulk custom action running on a selected batch of records.
#[allow(dead_code)] // Hooks invoked by the HTTP action dispatcher and options endpoint.
pub(crate) trait ErasedBulkAction<M, U>: Send + Sync {
    fn name(&self) -> &str;
    fn schema(&self) -> &CustomAction;
    fn fields(&self) -> &[FieldSpec];
    fn has_can_run(&self) -> bool;
    fn has_handle(&self) -> bool;
    fn can_run(&self, user: &U, record: &M) -> bool;
    fn validate_input<'a>(
        &'a self,
        request: Option<&'a Request>,
        data: Option<&'a RecordInput>,
    ) -> BoxFuture<'a, laravel::Result<ValidatedActionInput>>;
    fn run_batch(
        &self,
        ctx: ActionContext<U>,
        records: Vec<M>,
        input: ValidatedActionInput,
    ) -> BoxFuture<'static, laravel::Result<ActionOutcome>>;
}

/// Erased list-page header custom action (not tied to a single record).
#[allow(dead_code)] // Hooks invoked by the HTTP action dispatcher and options endpoint.
pub(crate) trait ErasedHeaderAction<U>: Send + Sync {
    fn name(&self) -> &str;
    fn schema(&self) -> &CustomAction;
    fn fields(&self) -> &[FieldSpec];
    fn has_can_run(&self) -> bool;
    fn has_handle(&self) -> bool;
    fn can_run(&self, user: &U) -> bool;
    fn validate_input<'a>(
        &'a self,
        request: Option<&'a Request>,
        data: Option<&'a RecordInput>,
    ) -> BoxFuture<'a, laravel::Result<ValidatedActionInput>>;
    fn run(
        &self,
        ctx: ActionContext<U>,
        input: ValidatedActionInput,
    ) -> BoxFuture<'static, laravel::Result<ActionOutcome>>;
}

/// Type-erased custom action stored inside `Table<M>` so `Table<M>` stays generic only over `M`
/// (preserving 0.1.0 `Resource::table` signatures). `Panel::check` verifies `user_type` matches `R::User`.
#[derive(Clone)]
pub(crate) struct ErasedTableAction {
    pub(crate) schema: CustomAction,
    pub(crate) fields: Vec<FieldSpec>,
    pub(crate) has_can_run: bool,
    pub(crate) has_handle: bool,
    pub(crate) has_url: bool,
    pub(crate) user_type: (TypeId, &'static str),
    inner: Arc<dyn Any + Send + Sync>,
}

impl fmt::Debug for ErasedTableAction {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ErasedTableAction")
            .field("name", &self.schema.name)
            .field("has_can_run", &self.has_can_run)
            .field("has_handle", &self.has_handle)
            .field("has_url", &self.has_url)
            .field("user_type", &self.user_type.1)
            .finish()
    }
}

impl ErasedTableAction {
    pub(crate) fn from_record<M: 'static, U: 'static>(action: Arc<dyn ErasedRecordAction<M, U>>) -> Self {
        Self {
            schema: action.schema().clone(),
            fields: action.fields().to_vec(),
            has_can_run: action.has_can_run(),
            has_handle: action.has_handle(),
            has_url: action.is_link(),
            user_type: (TypeId::of::<U>(), std::any::type_name::<U>()),
            inner: Arc::new(action),
        }
    }

    pub(crate) fn from_bulk<M: 'static, U: 'static>(action: Arc<dyn ErasedBulkAction<M, U>>) -> Self {
        Self {
            schema: action.schema().clone(),
            fields: action.fields().to_vec(),
            has_can_run: action.has_can_run(),
            has_handle: action.has_handle(),
            has_url: false,
            user_type: (TypeId::of::<U>(), std::any::type_name::<U>()),
            inner: Arc::new(action),
        }
    }

    pub(crate) fn from_header<U: 'static>(action: Arc<dyn ErasedHeaderAction<U>>) -> Self {
        Self {
            schema: action.schema().clone(),
            fields: action.fields().to_vec(),
            has_can_run: action.has_can_run(),
            has_handle: action.has_handle(),
            has_url: action.schema().link,
            user_type: (TypeId::of::<U>(), std::any::type_name::<U>()),
            inner: Arc::new(action),
        }
    }

    pub(crate) fn check_info(&self, slot: ActionSlot) -> ActionCheckInfo {
        ActionCheckInfo {
            slot,
            schema: self.schema.clone(),
            fields: self.fields.clone(),
            has_can_run: self.has_can_run,
            has_handle: self.has_handle,
            has_url: self.has_url,
            user_type: self.user_type,
        }
    }

    #[allow(dead_code)] // Used by the HTTP action dispatcher and row capability builder.
    pub(crate) fn as_record<M: 'static, U: 'static>(&self) -> Option<&Arc<dyn ErasedRecordAction<M, U>>> {
        self.inner.downcast_ref::<Arc<dyn ErasedRecordAction<M, U>>>()
    }

    #[allow(dead_code)] // Used by the HTTP action dispatcher.
    pub(crate) fn as_bulk<M: 'static, U: 'static>(&self) -> Option<&Arc<dyn ErasedBulkAction<M, U>>> {
        self.inner.downcast_ref::<Arc<dyn ErasedBulkAction<M, U>>>()
    }

    pub(crate) fn as_header<U: 'static>(&self) -> Option<&Arc<dyn ErasedHeaderAction<U>>> {
        self.inner.downcast_ref::<Arc<dyn ErasedHeaderAction<U>>>()
    }
}

/// A single-record custom action returned by [`Resource::header_actions`](crate::Resource::header_actions)
/// for the edit and view page headers.
pub struct ResourceAction<M, U>(pub(crate) Arc<dyn ErasedRecordAction<M, U>>);

impl<M, U> Clone for ResourceAction<M, U> {
    fn clone(&self) -> Self {
        Self(self.0.clone())
    }
}

impl<M, U> fmt::Debug for ResourceAction<M, U> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ResourceAction").field("name", &self.0.name()).finish()
    }
}

impl<M: 'static, U: 'static> ResourceAction<M, U> {
    pub fn name(&self) -> &str {
        self.0.name()
    }

    pub fn schema(&self) -> &CustomAction {
        self.0.schema()
    }

    pub(crate) fn check_info(&self) -> ActionCheckInfo {
        ActionCheckInfo {
            slot: ActionSlot::PageHeader,
            schema: self.0.schema().clone(),
            fields: self.0.fields().to_vec(),
            has_can_run: self.0.has_can_run(),
            has_handle: self.0.has_handle(),
            has_url: self.0.is_link(),
            user_type: (TypeId::of::<U>(), std::any::type_name::<U>()),
        }
    }
}

/// A row action accepted by [`Table::action`](crate::Table::action): `ViewAction`, `EditAction`,
/// `DeleteAction`, `RestoreAction`, `ForceDeleteAction`, or a custom [`Action`].
pub struct TableRowAction<M> {
    pub(crate) kind: TableRowActionKind,
    model: std::marker::PhantomData<fn() -> M>,
}

pub(crate) enum TableRowActionKind {
    Builtin(RowAction),
    Custom(ErasedTableAction),
}

impl<M> TableRowAction<M> {
    pub(crate) fn builtin(action: RowAction) -> Self {
        Self {
            kind: TableRowActionKind::Builtin(action),
            model: std::marker::PhantomData,
        }
    }

    pub(crate) fn custom(action: ErasedTableAction) -> Self {
        Self {
            kind: TableRowActionKind::Custom(action),
            model: std::marker::PhantomData,
        }
    }
}

impl<M> From<ViewAction> for TableRowAction<M> {
    fn from(_: ViewAction) -> Self {
        Self::builtin(RowAction::View)
    }
}

impl<M> From<EditAction> for TableRowAction<M> {
    fn from(_: EditAction) -> Self {
        Self::builtin(RowAction::Edit)
    }
}

impl<M> From<DeleteAction> for TableRowAction<M> {
    fn from(_: DeleteAction) -> Self {
        Self::builtin(RowAction::Delete)
    }
}

impl<M> From<RestoreAction> for TableRowAction<M> {
    fn from(_: RestoreAction) -> Self {
        Self::builtin(RowAction::Restore)
    }
}

impl<M> From<ForceDeleteAction> for TableRowAction<M> {
    fn from(_: ForceDeleteAction) -> Self {
        Self::builtin(RowAction::ForceDelete)
    }
}

impl<M> From<RowAction> for TableRowAction<M> {
    fn from(action: RowAction) -> Self {
        Self::builtin(action)
    }
}

impl<M: 'static, U: 'static> From<ResourceAction<M, U>> for TableRowAction<M> {
    fn from(action: ResourceAction<M, U>) -> Self {
        Self::custom(ErasedTableAction::from_record(action.0))
    }
}

/// A bulk action accepted by [`Table::bulk_action`](crate::Table::bulk_action): `BulkDeleteAction`,
/// `BulkRestoreAction`, `BulkForceDeleteAction`, or [`BulkCustomAction`].
pub struct TableBulkAction<M> {
    pub(crate) kind: TableBulkActionKind,
    model: std::marker::PhantomData<fn() -> M>,
}

pub(crate) enum TableBulkActionKind {
    Builtin(BulkAction),
    Custom(ErasedTableAction),
}

impl<M> TableBulkAction<M> {
    pub(crate) fn builtin(action: BulkAction) -> Self {
        Self {
            kind: TableBulkActionKind::Builtin(action),
            model: std::marker::PhantomData,
        }
    }

    pub(crate) fn custom(action: ErasedTableAction) -> Self {
        Self {
            kind: TableBulkActionKind::Custom(action),
            model: std::marker::PhantomData,
        }
    }
}

impl<M> From<BulkDeleteAction> for TableBulkAction<M> {
    fn from(_: BulkDeleteAction) -> Self {
        Self::builtin(BulkAction::BulkDelete)
    }
}

impl<M> From<BulkRestoreAction> for TableBulkAction<M> {
    fn from(_: BulkRestoreAction) -> Self {
        Self::builtin(BulkAction::BulkRestore)
    }
}

impl<M> From<BulkForceDeleteAction> for TableBulkAction<M> {
    fn from(_: BulkForceDeleteAction) -> Self {
        Self::builtin(BulkAction::BulkForceDelete)
    }
}

impl<M> From<BulkAction> for TableBulkAction<M> {
    fn from(action: BulkAction) -> Self {
        Self::builtin(action)
    }
}

/// A list-page header action accepted by [`Table::header_action`](crate::Table::header_action): [`HeaderAction`].
pub struct TableHeaderAction {
    pub(crate) action: ErasedTableAction,
}

impl TableHeaderAction {
    pub(crate) fn new(action: ErasedTableAction) -> Self {
        Self { action }
    }
}

/// Validates and decodes a custom action's `data` map into `In` using its `ValidatesRequest` rules.
pub(crate) async fn validate_typed_input<In>(
    request: Option<&Request>,
    data: Option<&RecordInput>,
) -> laravel::Result<ValidatedActionInput>
where
    In: DeserializeOwned + ValidatesRequest + Send + 'static,
{
    if let Some(request) = request
        && !In::authorize(request).await?
    {
        return Err(laravel::abort_with(403, "This action is unauthorized."));
    }
    let map = data.cloned().unwrap_or_default();
    let declared = In::declared_rules();
    declared.validate(&map).await?;
    // A choice field sends its key as text: read numbers and booleans from text, as a form does.
    let decoded = In::deserialize(lenient_input::LenientValue(serde_json::Value::Object(map.clone())))
        .map_err(|err| ValidationError::Invalid(InvalidInput::new().with("data", err.to_string())))?;
    if let Some(request) = request {
        let rules = decoded.rules(request, declared).await?;
        rules.validate(&map).await?;
    }
    Ok(ValidatedActionInput::typed(decoded))
}

/// Custom action resolved by name on a resource `R` for HTTP dispatch.
#[allow(dead_code)] // Used by the HTTP action dispatcher.
pub(crate) enum ResolvedAction<M, U> {
    Record(Arc<dyn ErasedRecordAction<M, U>>),
    Bulk(Arc<dyn ErasedBulkAction<M, U>>),
    Header(Arc<dyn ErasedHeaderAction<U>>),
}

/// Finds any custom action declared on `R` (row, edit/view header, bulk, or list header) by slug.
#[allow(dead_code)] // Used by the HTTP action dispatcher.
pub(crate) fn resolve_resource_action<R: crate::resource::Resource>(
    name: &str,
) -> Option<ResolvedAction<R::Model, R::User>> {
    let table = R::table(crate::table::Table::new()).into_spec();
    if let Some(action) = table.find_row_action::<R::Model, R::User>(name) {
        return Some(ResolvedAction::Record(action));
    }
    if let Some(action) = R::header_actions().into_iter().find(|a| a.name() == name) {
        return Some(ResolvedAction::Record(action.0));
    }
    if let Some(action) = table.find_bulk_action::<R::Model, R::User>(name) {
        return Some(ResolvedAction::Bulk(action));
    }
    if let Some(action) = table.find_header_action::<R::User>(name) {
        return Some(ResolvedAction::Header(action));
    }
    None
}

/// Returns the dialog field specs of a custom action on `R`, for `_options/{resource}/{field}?action=` and validation labels.
pub(crate) fn resource_action_fields<R: crate::resource::Resource>(name: &str) -> Option<Vec<FieldSpec>> {
    match resolve_resource_action::<R>(name)? {
        ResolvedAction::Record(action) => Some(action.fields().to_vec()),
        ResolvedAction::Bulk(action) => Some(action.fields().to_vec()),
        ResolvedAction::Header(action) => Some(action.fields().to_vec()),
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use serde_json::{Map, Value, json};

    use super::*;
    use crate::field::{Textarea, Toggle};
    use crate::schema::{ActionConfirmKind, Color, Icon};

    #[derive(Clone, Debug)]
    struct TestOrder {
        code: String,
        status: String,
    }

    #[derive(Clone, Debug)]
    struct TestUser {
        is_admin: bool,
    }

    #[laravel::input]
    #[validate(anyone)]
    struct CancelInput {
        #[validate(required, min_length(10), max_length(500))]
        reason: String,
        #[serde(default)]
        restock: bool,
    }

    #[tokio::test]
    async fn record_action_without_input_checks_can_run_and_runs_handler() {
        let action: ResourceAction<TestOrder, TestUser> = Action::make("confirm-order", "Xác nhận & giao")
            .icon(Icon::Check)
            .color(Color::Success)
            .confirm("Xác nhận đơn hàng?", "Đơn sẽ chuyển sang trạng thái Đang giao.")
            .can_run(|user: &TestUser, order: &TestOrder| user.is_admin && order.status == "new")
            .handle(|_ctx, order: TestOrder| async move {
                Ok(ActionOutcome::success(format!("Đã xác nhận #{}", order.code)))
            })
            .into();

        let admin = TestUser { is_admin: true };
        let guest = TestUser { is_admin: false };
        let new_order = TestOrder {
            code: "10482".into(),
            status: "new".into(),
        };
        let ship_order = TestOrder {
            code: "10483".into(),
            status: "ship".into(),
        };

        assert!(action.0.has_can_run());
        assert!(action.0.has_handle());
        assert!(action.0.can_run(&admin, &new_order));
        assert!(!action.0.can_run(&guest, &new_order));
        assert!(!action.0.can_run(&admin, &ship_order));

        let input = action.0.validate_input(None, None).await.expect("no-input validates");
        let ctx = ActionContext {
            user: Arc::new(admin),
            locale: Locale::Vi,
            timezone: "Asia/Ho_Chi_Minh".into(),
            reason: None,
        };
        let outcome = action.0.run(ctx, new_order, input).await.expect("handler succeeds");
        assert_eq!(outcome.status, NotificationStatus::Success);
        assert_eq!(outcome.title, "Đã xác nhận #10482");
    }

    #[tokio::test]
    async fn record_action_with_input_validates_and_passes_typed_input() {
        let action: ResourceAction<TestOrder, TestUser> = Action::with_input::<CancelInput>("cancel-order", "Huỷ đơn")
            .icon(Icon::Warning)
            .color(Color::Danger)
            .confirm_reason("Huỷ đơn", "Ghi rõ lý do", 10)
            .field(
                Textarea::make_untyped("reason")
                    .label("Lý do huỷ")
                    .required()
                    .max_length(500),
            )
            .field(Toggle::make_untyped("restock").label("Hoàn tồn kho").default(true))
            .can_run(|user: &TestUser, order: &TestOrder| user.is_admin && order.status != "cancel")
            .handle(|_ctx, order: TestOrder, input: CancelInput| async move {
                Ok(ActionOutcome::warning(format!("Đã huỷ #{}", order.code))
                    .body(format!("{}:{}", input.reason, input.restock))
                    .redirect("orders"))
            })
            .into();

        assert_eq!(action.schema().fields.len(), 2);
        assert_eq!(
            action.schema().confirm.as_ref().map(|c| (c.kind, c.min_reason)),
            Some((ActionConfirmKind::Reason, Some(10)))
        );

        let short: Map<String, Value> = serde_json::from_value(json!({ "reason": "ngắn" })).unwrap();
        assert!(action.0.validate_input(None, Some(&short)).await.is_err());

        let valid: Map<String, Value> =
            serde_json::from_value(json!({ "reason": "Khách yêu cầu huỷ trước khi giao", "restock": true })).unwrap();
        let validated = action
            .0
            .validate_input(None, Some(&valid))
            .await
            .expect("valid input passes");
        let ctx = ActionContext {
            user: Arc::new(TestUser { is_admin: true }),
            locale: Locale::Vi,
            timezone: "Asia/Ho_Chi_Minh".into(),
            reason: None,
        };
        let order = TestOrder {
            code: "10482".into(),
            status: "new".into(),
        };
        let outcome = action.0.run(ctx, order, validated).await.expect("handler runs");
        assert_eq!(outcome.status, NotificationStatus::Warning);
        assert_eq!(outcome.redirect.as_deref(), Some("orders"));
        assert_eq!(outcome.body.as_deref(), Some("Khách yêu cầu huỷ trước khi giao:true"));
    }

    #[tokio::test]
    async fn header_and_bulk_actions_run_through_erased_table_action() {
        let header: TableHeaderAction = HeaderAction::make("recalculate-stock", "Đồng bộ tồn kho")
            .icon(Icon::Bolt)
            .color(Color::Info)
            .can_run(|user: &TestUser| user.is_admin)
            .handle(|ctx: ActionContext<TestUser>| async move {
                let _ = ctx.user.is_admin;
                Ok(ActionOutcome::info("Đã đồng bộ tồn kho"))
            })
            .into();

        let erased_header = header.action.as_header::<TestUser>().expect("downcasts header");
        assert!(erased_header.can_run(&TestUser { is_admin: true }));
        let h_input = erased_header.validate_input(None, None).await.unwrap();
        let h_out = erased_header
            .run(
                ActionContext {
                    user: Arc::new(TestUser { is_admin: true }),
                    locale: Locale::Vi,
                    timezone: "Asia/Ho_Chi_Minh".into(),
                    reason: None,
                },
                h_input,
            )
            .await
            .unwrap();
        assert_eq!(h_out.title, "Đã đồng bộ tồn kho");

        let bulk: TableBulkAction<TestOrder> = BulkCustomAction::make("mark-paid", "Đánh dấu đã thanh toán")
            .can_run(|user: &TestUser, order: &TestOrder| user.is_admin && order.status == "ship")
            .handle_batch(|_ctx, orders: Vec<TestOrder>| async move {
                Ok(ActionOutcome::success(format!("Đã cập nhật {}", orders.len())))
            })
            .into();
        let TableBulkActionKind::Custom(erased) = bulk.kind else {
            panic!("expected custom bulk action");
        };
        let erased_bulk = erased.as_bulk::<TestOrder, TestUser>().expect("downcasts bulk");
        let orders = vec![
            TestOrder {
                code: "1".into(),
                status: "ship".into(),
            },
            TestOrder {
                code: "2".into(),
                status: "ship".into(),
            },
        ];
        assert!(erased_bulk.can_run(&TestUser { is_admin: true }, &orders[0]));
        let b_input = erased_bulk.validate_input(None, None).await.unwrap();
        let b_out = erased_bulk
            .run_batch(
                ActionContext {
                    user: Arc::new(TestUser { is_admin: true }),
                    locale: Locale::Vi,
                    timezone: "Asia/Ho_Chi_Minh".into(),
                    reason: None,
                },
                orders,
                b_input,
            )
            .await
            .unwrap();
        assert_eq!(b_out.title, "Đã cập nhật 2");
    }
}
