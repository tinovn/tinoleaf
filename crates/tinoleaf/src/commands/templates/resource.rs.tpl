//! {{header}}
{{left_out}}
{{uses}}use tinoleaf::prelude::*;

use crate::models::{{models}};
use crate::policies::{{Model}}Policy;

pub struct {{Model}}Resource;

impl Resource for {{Model}}Resource {
    type Model = {{Model}};
    type User = User;
    type CreateInput = {{Model}}CreateInput;
    type UpdateInput = {{Model}}UpdateInput;

    const SLUG: &'static str = "{{slug}}";
    const ICON: Icon = Icon::Doc;

    // {{label_note}}
    fn label() -> &'static str {
        "{{label}}"
    }

    fn plural_label() -> &'static str {
        "{{plural_label}}"
    }

    fn table(table: Table<{{Model}}>) -> Table<{{Model}}> {
        table{{columns}}
            .action(EditAction)
            .action(DeleteAction){{trash_actions}}
            .bulk_action(BulkDeleteAction){{trash_bulk_actions}}
    }

    fn form(form: Form<{{Model}}>) -> Form<{{Model}}> {
        form{{fields}}
    }

    fn query(_user: &User) -> Builder<{{Model}}> {
        // {{query_note}}
        // .filter({{Model}}::user_id.eq(user.id))
        {{Model}}::query()
    }

    fn can_view_any(user: &User) -> bool {
        {{Model}}Policy::view_any(user)
    }

    fn can_view(user: &User, record: &{{Model}}) -> bool {
        {{Model}}Policy::view(user, record)
    }

    fn can_create(user: &User) -> bool {
        {{Model}}Policy::create(user)
    }

    fn can_update(user: &User, record: &{{Model}}) -> bool {
        {{Model}}Policy::update(user, record)
    }

    fn can_delete(user: &User, record: &{{Model}}) -> bool {
        {{Model}}Policy::delete(user, record)
    }
{{soft_deletes}}{{writes}}
    async fn delete(record: {{Model}}) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

/// {{create_doc}}
{{create_attr}}
#[validate(authenticated)]
pub struct {{Model}}CreateInput {{{create_fields}}}

/// {{update_doc}}
{{update_attr}}
#[validate(authenticated)]
pub struct {{Model}}UpdateInput {{{update_fields}}}
