//! Typed builders for custom actions: `Action`, `HeaderAction`, and `BulkCustomAction`.

use std::future::Future;
use std::marker::PhantomData;
use std::sync::Arc;

use laravel::http::Request;
use laravel::validation::ValidatesRequest;
use serde::de::DeserializeOwned;

use super::{
    ActionContext, ActionOutcome, ErasedBulkAction, ErasedHeaderAction, ErasedRecordAction, ErasedTableAction, NoInput,
    ResourceAction, TableBulkAction, TableHeaderAction, TableRowAction, TypedInput, ValidatedActionInput,
    validate_typed_input,
};
use crate::field::{ActionField, FieldSpec};
use crate::resource::BoxFuture;
use crate::schema::{ActionConfirm, ActionConfirmKind, Color, CustomAction, Icon, RecordInput};

#[derive(Clone, Debug)]
struct ActionBase {
    name: String,
    label: String,
    icon: Option<Icon>,
    color: Option<Color>,
    confirm: Option<ActionConfirm>,
    fields: Vec<FieldSpec>,
    link: bool,
    /// Fixed address of a page-header link.
    url: Option<String>,
    new_tab: bool,
    external: bool,
}

impl ActionBase {
    fn new(name: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            name: name.into(),
            label: label.into(),
            icon: None,
            color: None,
            confirm: None,
            fields: Vec::new(),
            link: false,
            url: None,
            new_tab: false,
            external: false,
        }
    }

    fn set_confirm(&mut self, kind: ActionConfirmKind, title: String, description: String, min_reason: Option<u16>) {
        let existing_confirm_label = self.confirm.as_ref().and_then(|c| c.confirm_label.clone());
        let existing_cancel_label = self.confirm.as_ref().and_then(|c| c.cancel_label.clone());
        self.confirm = Some(ActionConfirm {
            kind,
            title,
            description: (!description.is_empty()).then_some(description),
            confirm_label: existing_confirm_label,
            cancel_label: existing_cancel_label,
            min_reason,
        });
    }

    fn set_confirm_label(&mut self, label: String) {
        let confirm = self.confirm.get_or_insert_with(|| ActionConfirm {
            kind: ActionConfirmKind::Confirm,
            title: self.label.clone(),
            description: None,
            confirm_label: None,
            cancel_label: None,
            min_reason: None,
        });
        confirm.confirm_label = Some(label);
    }

    fn set_cancel_label(&mut self, label: String) {
        let confirm = self.confirm.get_or_insert_with(|| ActionConfirm {
            kind: ActionConfirmKind::Confirm,
            title: self.label.clone(),
            description: None,
            confirm_label: None,
            cancel_label: None,
            min_reason: None,
        });
        confirm.cancel_label = Some(label);
    }

    fn to_schema(&self) -> CustomAction {
        CustomAction {
            name: self.name.clone(),
            label: self.label.clone(),
            icon: self.icon,
            color: self.color,
            confirm: self.confirm.clone(),
            fields: self.fields.iter().map(|f| f.schema.clone()).collect(),
            link: self.link,
            url: self.url.clone(),
            new_tab: self.new_tab,
            external: self.external,
        }
    }
}

macro_rules! action_common_methods {
    ($name:ident < $($params:ident),+ >) => {
        impl<$($params),+> $name<$($params),+> {
            /// Two-tone icon shown on the button or row menu item.
            #[must_use]
            pub fn icon(mut self, icon: Icon) -> Self {
                self.base.icon = Some(icon);
                self
            }

            /// Semantic color (`success`, `warning`, `danger`, `info`, `neutral`).
            #[must_use]
            pub fn color(mut self, color: Color) -> Self {
                self.base.color = Some(color);
                self
            }

            /// Requires a simple confirmation dialog before running.
            #[must_use]
            pub fn confirm(mut self, title: impl Into<String>, description: impl Into<String>) -> Self {
                self.base
                    .set_confirm(ActionConfirmKind::Confirm, title.into(), description.into(), None);
                self
            }

            /// Requires typing the record or action name before confirming.
            #[must_use]
            pub fn confirm_type_name(mut self, title: impl Into<String>, description: impl Into<String>) -> Self {
                self.base
                    .set_confirm(ActionConfirmKind::TypeName, title.into(), description.into(), None);
                self
            }

            /// Requires entering a reason of at least `min_reason` characters (1..=500) before confirming.
            #[must_use]
            pub fn confirm_reason(
                mut self,
                title: impl Into<String>,
                description: impl Into<String>,
                min_reason: u16,
            ) -> Self {
                self.base.set_confirm(
                    ActionConfirmKind::Reason,
                    title.into(),
                    description.into(),
                    Some(min_reason),
                );
                self
            }

            /// Overrides the primary confirmation button label.
            #[must_use]
            pub fn confirm_label(mut self, label: impl Into<String>) -> Self {
                self.base.set_confirm_label(label.into());
                self
            }

            /// Overrides the cancel button label in the dialog.
            #[must_use]
            pub fn cancel_label(mut self, label: impl Into<String>) -> Self {
                self.base.set_cancel_label(label.into());
                self
            }

            /// Sets the complete confirmation dialog specification.
            #[must_use]
            pub fn confirm_config(mut self, confirm: ActionConfirm) -> Self {
                self.base.confirm = Some(confirm);
                self
            }

            /// Adds a field to the action's modal dialog form.
            #[must_use]
            pub fn field(mut self, field: impl Into<ActionField>) -> Self {
                self.base.fields.push(field.into().spec);
                self
            }

            /// The action as schema v1 `CustomAction`.
            pub fn schema(&self) -> CustomAction {
                self.base.to_schema()
            }
        }
    };
}

type RecordCanRun<M, U> = Arc<dyn Fn(&U, &M) -> bool + Send + Sync>;
type RecordUrlFn<M> = Arc<dyn Fn(&M) -> Option<String> + Send + Sync>;
type HeaderCanRun<U> = Arc<dyn Fn(&U) -> bool + Send + Sync>;

type RecordHandlerFn<M, U> = Arc<
    dyn Fn(ActionContext<U>, M, ValidatedActionInput) -> BoxFuture<'static, laravel::Result<ActionOutcome>>
        + Send
        + Sync,
>;
type BulkHandlerFn<M, U> = Arc<
    dyn Fn(ActionContext<U>, Vec<M>, ValidatedActionInput) -> BoxFuture<'static, laravel::Result<ActionOutcome>>
        + Send
        + Sync,
>;
type HeaderHandlerFn<U> = Arc<
    dyn Fn(ActionContext<U>, ValidatedActionInput) -> BoxFuture<'static, laravel::Result<ActionOutcome>> + Send + Sync,
>;

/// Custom action running on one record, placed on table rows (`Table::action`) and/or edit/view page headers
/// (`Resource::header_actions`). `can_run` is required and checked at boot (`Panel::check`).
pub struct Action<M, U, In = NoInput> {
    base: ActionBase,
    can_run: Option<RecordCanRun<M, U>>,
    handler: Option<RecordHandlerFn<M, U>>,
    url: Option<RecordUrlFn<M>>,
    input: PhantomData<fn() -> In>,
}

action_common_methods!(Action<M, U, In>);

impl<M, U, In> Action<M, U, In> {
    /// Policy deciding whether `user` may run this action on `record`. Required: omitting it fails `Panel::check()`.
    #[must_use]
    pub fn can_run<F>(mut self, f: F) -> Self
    where
        F: Fn(&U, &M) -> bool + Send + Sync + 'static,
    {
        self.can_run = Some(Arc::new(f));
        self
    }
}

impl<M, U> Action<M, U, NoInput> {
    /// Declares a single-record action without a typed dialog form input struct.
    pub fn make(name: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            base: ActionBase::new(name, label),
            can_run: None,
            handler: None,
            url: None,
            input: PhantomData,
        }
    }

    /// Declares a single-record action whose dialog form validates into `In`.
    pub fn with_input<In>(name: impl Into<String>, label: impl Into<String>) -> Action<M, U, TypedInput<In>>
    where
        In: DeserializeOwned + ValidatesRequest + Send + 'static,
    {
        Action {
            base: ActionBase::new(name, label),
            can_run: None,
            handler: None,
            url: None,
            input: PhantomData,
        }
    }

    /// Async handler receiving `(ctx, record)`.
    #[must_use]
    pub fn handle<F, Fut>(mut self, f: F) -> Self
    where
        F: Fn(ActionContext<U>, M) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = laravel::Result<ActionOutcome>> + Send + 'static,
    {
        self.handler = Some(Arc::new(move |ctx, record, _input| Box::pin(f(ctx, record))));
        self
    }

    /// Turns this action into a plain `<a href>` link whose URL is computed per record after
    /// `can_run(user, record)` returns `true`. Returning `None` (or an unsafe URL) hides the action
    /// for that record. Cannot be combined with `.handle(..)`, `.field(..)`, or `.confirm*(..)`.
    #[must_use]
    pub fn url<F>(mut self, f: F) -> Self
    where
        F: Fn(&M) -> Option<String> + Send + Sync + 'static,
    {
        self.base.link = true;
        self.url = Some(Arc::new(f));
        self
    }

    /// Opens a link action in a new browser tab (`target="_blank" rel="noopener noreferrer"`).
    /// Requires `.url(..)`; enforced at boot by `Panel::check()`.
    #[must_use]
    pub fn new_tab(mut self) -> Self {
        self.base.new_tab = true;
        self
    }

    /// Lets `.url(..)` open another site, always in a new tab. Only complete `https://` addresses pass, by the rule of
    /// [`TextEntry::external_url`](crate::TextEntry::external_url); any other hides the action for that record and is
    /// logged once per action in a request.
    #[must_use]
    pub fn external_url(mut self) -> Self {
        self.base.external = true;
        self.base.new_tab = true;
        self
    }
}

impl<M, U, In> Action<M, U, TypedInput<In>>
where
    M: Send + 'static,
    U: Send + Sync + 'static,
    In: DeserializeOwned + ValidatesRequest + Send + 'static,
{
    /// Async handler receiving `(ctx, record, validated_input)`.
    #[must_use]
    pub fn handle<F, Fut>(mut self, f: F) -> Self
    where
        F: Fn(ActionContext<U>, M, In) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = laravel::Result<ActionOutcome>> + Send + 'static,
    {
        let handler = Arc::new(f);
        self.handler = Some(Arc::new(move |ctx, record, input| {
            let handler = handler.clone();
            Box::pin(async move {
                let decoded = input.downcast::<In>()?;
                handler(ctx, record, decoded).await
            })
        }));
        self
    }
}

struct CompiledRecordAction<M, U, In> {
    schema: CustomAction,
    fields: Vec<FieldSpec>,
    can_run: Option<RecordCanRun<M, U>>,
    handler: Option<RecordHandlerFn<M, U>>,
    url: Option<RecordUrlFn<M>>,
    input: PhantomData<fn() -> In>,
}

impl<M: Send + Sync + 'static, U: Send + Sync + 'static> ErasedRecordAction<M, U>
    for CompiledRecordAction<M, U, NoInput>
{
    fn name(&self) -> &str {
        &self.schema.name
    }

    fn schema(&self) -> &CustomAction {
        &self.schema
    }

    fn fields(&self) -> &[FieldSpec] {
        &self.fields
    }

    fn has_can_run(&self) -> bool {
        self.can_run.is_some()
    }

    fn has_handle(&self) -> bool {
        self.handler.is_some()
    }

    fn is_link(&self) -> bool {
        self.url.is_some()
    }

    fn resolve_url(&self, record: &M) -> Option<String> {
        self.url.as_ref().and_then(|f| f(record))
    }

    fn can_run(&self, user: &U, record: &M) -> bool {
        self.can_run.as_ref().is_some_and(|f| f(user, record))
    }

    fn validate_input<'a>(
        &'a self,
        _request: Option<&'a Request>,
        _data: Option<&'a RecordInput>,
    ) -> BoxFuture<'a, laravel::Result<ValidatedActionInput>> {
        Box::pin(async { Ok(ValidatedActionInput::none()) })
    }

    fn run(
        &self,
        ctx: ActionContext<U>,
        record: M,
        input: ValidatedActionInput,
    ) -> BoxFuture<'static, laravel::Result<ActionOutcome>> {
        match &self.handler {
            Some(handler) => handler(ctx, record, input),
            None => Box::pin(async { Err(laravel::abort_with(500, "Custom action has no handler.")) }),
        }
    }
}

impl<M, U, In> ErasedRecordAction<M, U> for CompiledRecordAction<M, U, TypedInput<In>>
where
    M: Send + Sync + 'static,
    U: Send + Sync + 'static,
    In: DeserializeOwned + ValidatesRequest + Send + 'static,
{
    fn name(&self) -> &str {
        &self.schema.name
    }

    fn schema(&self) -> &CustomAction {
        &self.schema
    }

    fn fields(&self) -> &[FieldSpec] {
        &self.fields
    }

    fn has_can_run(&self) -> bool {
        self.can_run.is_some()
    }

    fn has_handle(&self) -> bool {
        self.handler.is_some()
    }

    fn is_link(&self) -> bool {
        false
    }

    fn resolve_url(&self, _record: &M) -> Option<String> {
        None
    }

    fn can_run(&self, user: &U, record: &M) -> bool {
        self.can_run.as_ref().is_some_and(|f| f(user, record))
    }

    fn validate_input<'a>(
        &'a self,
        request: Option<&'a Request>,
        data: Option<&'a RecordInput>,
    ) -> BoxFuture<'a, laravel::Result<ValidatedActionInput>> {
        Box::pin(validate_typed_input::<In>(request, data))
    }

    fn run(
        &self,
        ctx: ActionContext<U>,
        record: M,
        input: ValidatedActionInput,
    ) -> BoxFuture<'static, laravel::Result<ActionOutcome>> {
        match &self.handler {
            Some(handler) => handler(ctx, record, input),
            None => Box::pin(async { Err(laravel::abort_with(500, "Custom action has no handler.")) }),
        }
    }
}

impl<M: Send + Sync + 'static, U: Send + Sync + 'static> From<Action<M, U, NoInput>> for ResourceAction<M, U> {
    fn from(action: Action<M, U, NoInput>) -> Self {
        let compiled = CompiledRecordAction::<M, U, NoInput> {
            schema: action.base.to_schema(),
            fields: action.base.fields,
            can_run: action.can_run,
            handler: action.handler,
            url: action.url,
            input: PhantomData,
        };
        Self(Arc::new(compiled))
    }
}

impl<M, U, In> From<Action<M, U, TypedInput<In>>> for ResourceAction<M, U>
where
    M: Send + Sync + 'static,
    U: Send + Sync + 'static,
    In: DeserializeOwned + ValidatesRequest + Send + 'static,
{
    fn from(action: Action<M, U, TypedInput<In>>) -> Self {
        let compiled = CompiledRecordAction::<M, U, TypedInput<In>> {
            schema: action.base.to_schema(),
            fields: action.base.fields,
            can_run: action.can_run,
            handler: action.handler,
            url: None,
            input: PhantomData,
        };
        Self(Arc::new(compiled))
    }
}

impl<M: Send + Sync + 'static, U: Send + Sync + 'static> From<Action<M, U, NoInput>> for TableRowAction<M> {
    fn from(action: Action<M, U, NoInput>) -> Self {
        ResourceAction::from(action).into()
    }
}

impl<M, U, In> From<Action<M, U, TypedInput<In>>> for TableRowAction<M>
where
    M: Send + Sync + 'static,
    U: Send + Sync + 'static,
    In: DeserializeOwned + ValidatesRequest + Send + 'static,
{
    fn from(action: Action<M, U, TypedInput<In>>) -> Self {
        ResourceAction::from(action).into()
    }
}

/// Custom action on a list page header (`Table::header_action`), not bound to a single record.
/// `can_run` is required and checked at boot (`Panel::check`).
pub struct HeaderAction<U, In = NoInput> {
    base: ActionBase,
    can_run: Option<HeaderCanRun<U>>,
    handler: Option<HeaderHandlerFn<U>>,
    input: PhantomData<fn() -> In>,
}

action_common_methods!(HeaderAction<U, In>);

impl<U, In> HeaderAction<U, In> {
    /// Policy deciding whether `user` may see and run this header action. Required: omitting it fails `Panel::check()`.
    #[must_use]
    pub fn can_run<F>(mut self, f: F) -> Self
    where
        F: Fn(&U) -> bool + Send + Sync + 'static,
    {
        self.can_run = Some(Arc::new(f));
        self
    }
}

impl<U> HeaderAction<U, NoInput> {
    /// Declares a list-page header action without a typed dialog form input struct.
    pub fn make(name: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            base: ActionBase::new(name, label),
            can_run: None,
            handler: None,
            input: PhantomData,
        }
    }

    /// Declares a list-page header action whose dialog form validates into `In`.
    pub fn with_input<In>(name: impl Into<String>, label: impl Into<String>) -> HeaderAction<U, TypedInput<In>>
    where
        In: DeserializeOwned + ValidatesRequest + Send + 'static,
    {
        HeaderAction {
            base: ActionBase::new(name, label),
            can_run: None,
            handler: None,
            input: PhantomData,
        }
    }

    /// Turns this action into a link (`schema/v1` 1.23): a path of the app with its query, such as
    /// `/admin/calendar?post=new`, or an `https://` address, which opens in a new tab. The button shows to users for
    /// whom `can_run` is true. Checked when the panel boots. Cannot be combined with `.handle(..)`, `.field(..)`, or
    /// `.confirm*(..)`.
    #[must_use]
    pub fn url(mut self, url: impl Into<String>) -> Self {
        let url = url.into();
        self.base.link = true;
        self.base.new_tab |= !url.starts_with('/');
        self.base.url = Some(url);
        self
    }

    /// Opens a link action in a new browser tab. Requires `.url(..)`.
    #[must_use]
    pub fn new_tab(mut self) -> Self {
        self.base.new_tab = true;
        self
    }

    /// Async handler receiving `ctx`.
    #[must_use]
    pub fn handle<F, Fut>(mut self, f: F) -> Self
    where
        F: Fn(ActionContext<U>) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = laravel::Result<ActionOutcome>> + Send + 'static,
    {
        self.handler = Some(Arc::new(move |ctx, _input| Box::pin(f(ctx))));
        self
    }
}

impl<U, In> HeaderAction<U, TypedInput<In>>
where
    U: Send + Sync + 'static,
    In: DeserializeOwned + ValidatesRequest + Send + 'static,
{
    /// Async handler receiving `(ctx, validated_input)`.
    #[must_use]
    pub fn handle<F, Fut>(mut self, f: F) -> Self
    where
        F: Fn(ActionContext<U>, In) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = laravel::Result<ActionOutcome>> + Send + 'static,
    {
        let handler = Arc::new(f);
        self.handler = Some(Arc::new(move |ctx, input| {
            let handler = handler.clone();
            Box::pin(async move {
                let decoded = input.downcast::<In>()?;
                handler(ctx, decoded).await
            })
        }));
        self
    }
}

struct CompiledHeaderAction<U, In> {
    schema: CustomAction,
    fields: Vec<FieldSpec>,
    can_run: Option<HeaderCanRun<U>>,
    handler: Option<HeaderHandlerFn<U>>,
    input: PhantomData<fn() -> In>,
}

impl<U: Send + Sync + 'static> ErasedHeaderAction<U> for CompiledHeaderAction<U, NoInput> {
    fn name(&self) -> &str {
        &self.schema.name
    }

    fn schema(&self) -> &CustomAction {
        &self.schema
    }

    fn fields(&self) -> &[FieldSpec] {
        &self.fields
    }

    fn has_can_run(&self) -> bool {
        self.can_run.is_some()
    }

    fn has_handle(&self) -> bool {
        self.handler.is_some()
    }

    fn can_run(&self, user: &U) -> bool {
        self.can_run.as_ref().is_some_and(|f| f(user))
    }

    fn validate_input<'a>(
        &'a self,
        _request: Option<&'a Request>,
        _data: Option<&'a RecordInput>,
    ) -> BoxFuture<'a, laravel::Result<ValidatedActionInput>> {
        Box::pin(async { Ok(ValidatedActionInput::none()) })
    }

    fn run(
        &self,
        ctx: ActionContext<U>,
        input: ValidatedActionInput,
    ) -> BoxFuture<'static, laravel::Result<ActionOutcome>> {
        match &self.handler {
            Some(handler) => handler(ctx, input),
            None => Box::pin(async { Err(laravel::abort_with(500, "Custom header action has no handler.")) }),
        }
    }
}

impl<U, In> ErasedHeaderAction<U> for CompiledHeaderAction<U, TypedInput<In>>
where
    U: Send + Sync + 'static,
    In: DeserializeOwned + ValidatesRequest + Send + 'static,
{
    fn name(&self) -> &str {
        &self.schema.name
    }

    fn schema(&self) -> &CustomAction {
        &self.schema
    }

    fn fields(&self) -> &[FieldSpec] {
        &self.fields
    }

    fn has_can_run(&self) -> bool {
        self.can_run.is_some()
    }

    fn has_handle(&self) -> bool {
        self.handler.is_some()
    }

    fn can_run(&self, user: &U) -> bool {
        self.can_run.as_ref().is_some_and(|f| f(user))
    }

    fn validate_input<'a>(
        &'a self,
        request: Option<&'a Request>,
        data: Option<&'a RecordInput>,
    ) -> BoxFuture<'a, laravel::Result<ValidatedActionInput>> {
        Box::pin(validate_typed_input::<In>(request, data))
    }

    fn run(
        &self,
        ctx: ActionContext<U>,
        input: ValidatedActionInput,
    ) -> BoxFuture<'static, laravel::Result<ActionOutcome>> {
        match &self.handler {
            Some(handler) => handler(ctx, input),
            None => Box::pin(async { Err(laravel::abort_with(500, "Custom header action has no handler.")) }),
        }
    }
}

impl<U: Send + Sync + 'static> From<HeaderAction<U, NoInput>> for TableHeaderAction {
    fn from(action: HeaderAction<U, NoInput>) -> Self {
        let compiled: Arc<dyn ErasedHeaderAction<U>> = Arc::new(CompiledHeaderAction::<U, NoInput> {
            schema: action.base.to_schema(),
            fields: action.base.fields,
            can_run: action.can_run,
            handler: action.handler,
            input: PhantomData,
        });
        Self::new(ErasedTableAction::from_header(compiled))
    }
}

impl<U, In> From<HeaderAction<U, TypedInput<In>>> for TableHeaderAction
where
    U: Send + Sync + 'static,
    In: DeserializeOwned + ValidatesRequest + Send + 'static,
{
    fn from(action: HeaderAction<U, TypedInput<In>>) -> Self {
        let compiled: Arc<dyn ErasedHeaderAction<U>> = Arc::new(CompiledHeaderAction::<U, TypedInput<In>> {
            schema: action.base.to_schema(),
            fields: action.base.fields,
            can_run: action.can_run,
            handler: action.handler,
            input: PhantomData,
        });
        Self::new(ErasedTableAction::from_header(compiled))
    }
}

/// Custom bulk action running on the selected rows (`Table::bulk_action`).
/// `can_run` is required and evaluated per record inside the transaction; omitting it fails `Panel::check()`.
pub struct BulkCustomAction<M, U, In = NoInput> {
    base: ActionBase,
    can_run: Option<RecordCanRun<M, U>>,
    handler: Option<BulkHandlerFn<M, U>>,
    input: PhantomData<fn() -> In>,
}

action_common_methods!(BulkCustomAction<M, U, In>);

impl<M, U, In> BulkCustomAction<M, U, In> {
    /// Per-record policy deciding which selected records enter `handle_batch`. Required: omitting it fails `Panel::check()`.
    #[must_use]
    pub fn can_run<F>(mut self, f: F) -> Self
    where
        F: Fn(&U, &M) -> bool + Send + Sync + 'static,
    {
        self.can_run = Some(Arc::new(f));
        self
    }
}

impl<M, U> BulkCustomAction<M, U, NoInput> {
    /// Declares a bulk custom action without a typed dialog form input struct.
    pub fn make(name: impl Into<String>, label: impl Into<String>) -> Self {
        Self {
            base: ActionBase::new(name, label),
            can_run: None,
            handler: None,
            input: PhantomData,
        }
    }

    /// Declares a bulk custom action whose dialog form validates into `In`.
    pub fn with_input<In>(name: impl Into<String>, label: impl Into<String>) -> BulkCustomAction<M, U, TypedInput<In>>
    where
        In: DeserializeOwned + ValidatesRequest + Send + 'static,
    {
        BulkCustomAction {
            base: ActionBase::new(name, label),
            can_run: None,
            handler: None,
            input: PhantomData,
        }
    }

    /// Async batch handler receiving `(ctx, allowed_records)`.
    #[must_use]
    pub fn handle_batch<F, Fut>(mut self, f: F) -> Self
    where
        F: Fn(ActionContext<U>, Vec<M>) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = laravel::Result<ActionOutcome>> + Send + 'static,
    {
        self.handler = Some(Arc::new(move |ctx, records, _input| Box::pin(f(ctx, records))));
        self
    }
}

impl<M, U, In> BulkCustomAction<M, U, TypedInput<In>>
where
    M: Send + 'static,
    U: Send + Sync + 'static,
    In: DeserializeOwned + ValidatesRequest + Send + 'static,
{
    /// Async batch handler receiving `(ctx, allowed_records, validated_input)`.
    #[must_use]
    pub fn handle_batch<F, Fut>(mut self, f: F) -> Self
    where
        F: Fn(ActionContext<U>, Vec<M>, In) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = laravel::Result<ActionOutcome>> + Send + 'static,
    {
        let handler = Arc::new(f);
        self.handler = Some(Arc::new(move |ctx, records, input| {
            let handler = handler.clone();
            Box::pin(async move {
                let decoded = input.downcast::<In>()?;
                handler(ctx, records, decoded).await
            })
        }));
        self
    }
}

struct CompiledBulkAction<M, U, In> {
    schema: CustomAction,
    fields: Vec<FieldSpec>,
    can_run: Option<RecordCanRun<M, U>>,
    handler: Option<BulkHandlerFn<M, U>>,
    input: PhantomData<fn() -> In>,
}

impl<M: Send + Sync + 'static, U: Send + Sync + 'static> ErasedBulkAction<M, U> for CompiledBulkAction<M, U, NoInput> {
    fn name(&self) -> &str {
        &self.schema.name
    }

    fn schema(&self) -> &CustomAction {
        &self.schema
    }

    fn fields(&self) -> &[FieldSpec] {
        &self.fields
    }

    fn has_can_run(&self) -> bool {
        self.can_run.is_some()
    }

    fn has_handle(&self) -> bool {
        self.handler.is_some()
    }

    fn can_run(&self, user: &U, record: &M) -> bool {
        self.can_run.as_ref().is_some_and(|f| f(user, record))
    }

    fn validate_input<'a>(
        &'a self,
        _request: Option<&'a Request>,
        _data: Option<&'a RecordInput>,
    ) -> BoxFuture<'a, laravel::Result<ValidatedActionInput>> {
        Box::pin(async { Ok(ValidatedActionInput::none()) })
    }

    fn run_batch(
        &self,
        ctx: ActionContext<U>,
        records: Vec<M>,
        input: ValidatedActionInput,
    ) -> BoxFuture<'static, laravel::Result<ActionOutcome>> {
        match &self.handler {
            Some(handler) => handler(ctx, records, input),
            None => Box::pin(async { Err(laravel::abort_with(500, "Custom bulk action has no handler.")) }),
        }
    }
}

impl<M, U, In> ErasedBulkAction<M, U> for CompiledBulkAction<M, U, TypedInput<In>>
where
    M: Send + Sync + 'static,
    U: Send + Sync + 'static,
    In: DeserializeOwned + ValidatesRequest + Send + 'static,
{
    fn name(&self) -> &str {
        &self.schema.name
    }

    fn schema(&self) -> &CustomAction {
        &self.schema
    }

    fn fields(&self) -> &[FieldSpec] {
        &self.fields
    }

    fn has_can_run(&self) -> bool {
        self.can_run.is_some()
    }

    fn has_handle(&self) -> bool {
        self.handler.is_some()
    }

    fn can_run(&self, user: &U, record: &M) -> bool {
        self.can_run.as_ref().is_some_and(|f| f(user, record))
    }

    fn validate_input<'a>(
        &'a self,
        request: Option<&'a Request>,
        data: Option<&'a RecordInput>,
    ) -> BoxFuture<'a, laravel::Result<ValidatedActionInput>> {
        Box::pin(validate_typed_input::<In>(request, data))
    }

    fn run_batch(
        &self,
        ctx: ActionContext<U>,
        records: Vec<M>,
        input: ValidatedActionInput,
    ) -> BoxFuture<'static, laravel::Result<ActionOutcome>> {
        match &self.handler {
            Some(handler) => handler(ctx, records, input),
            None => Box::pin(async { Err(laravel::abort_with(500, "Custom bulk action has no handler.")) }),
        }
    }
}

impl<M: Send + Sync + 'static, U: Send + Sync + 'static> From<BulkCustomAction<M, U, NoInput>> for TableBulkAction<M> {
    fn from(action: BulkCustomAction<M, U, NoInput>) -> Self {
        let compiled: Arc<dyn ErasedBulkAction<M, U>> = Arc::new(CompiledBulkAction::<M, U, NoInput> {
            schema: action.base.to_schema(),
            fields: action.base.fields,
            can_run: action.can_run,
            handler: action.handler,
            input: PhantomData,
        });
        Self::custom(ErasedTableAction::from_bulk(compiled))
    }
}

impl<M, U, In> From<BulkCustomAction<M, U, TypedInput<In>>> for TableBulkAction<M>
where
    M: Send + Sync + 'static,
    U: Send + Sync + 'static,
    In: DeserializeOwned + ValidatesRequest + Send + 'static,
{
    fn from(action: BulkCustomAction<M, U, TypedInput<In>>) -> Self {
        let compiled: Arc<dyn ErasedBulkAction<M, U>> = Arc::new(CompiledBulkAction::<M, U, TypedInput<In>> {
            schema: action.base.to_schema(),
            fields: action.base.fields,
            can_run: action.can_run,
            handler: action.handler,
            input: PhantomData,
        });
        Self::custom(ErasedTableAction::from_bulk(compiled))
    }
}
