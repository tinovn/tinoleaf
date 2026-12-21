//! Who may ask for the choices of a field whose options come from the server (`POST _options`), and which
//! field a path names. The checks are those of `GET _options` (`options::relation`): the form (`create`, or
//! `update` of `record`) or the custom action (`view_any`, then `can_run`, on `record` for a single-record
//! action).

use laravel::model::Model;

use super::records::find;
use super::support::{forbidden, not_found, parse_key};
use crate::action::{ResolvedAction, resolve_resource_action};
use crate::field::FieldSpec;
use crate::form::Form;
use crate::resource::Resource;

/// A field the user may ask the choices of.
pub(crate) struct OptionsField {
    pub(crate) field: FieldSpec,
    /// The record named by the request, once the user may update it (a form) or run the action on it.
    pub(crate) record: Option<String>,
}

/// The field at `path` (a field name, or names through repeaters without indexes: `items.condition_source`)
/// of `R`'s form, or of custom action `action`'s dialog, once the user may use that form or dialog.
pub(crate) async fn options_field<R: Resource>(
    user: &R::User,
    path: &str,
    record: Option<&str>,
    action: Option<&str>,
) -> laravel::Result<OptionsField> {
    let (fields, record) = match action {
        Some(action) => action_fields::<R>(user, record, action).await?,
        None => form_fields::<R>(user, record).await?,
    };
    let field = at_path(fields, path).ok_or_else(not_found)?;
    Ok(OptionsField { field, record })
}

async fn form_fields<R: Resource>(
    user: &R::User,
    record: Option<&str>,
) -> laravel::Result<(Vec<FieldSpec>, Option<String>)> {
    let fields = R::form(Form::new()).into_spec().fields;
    match record {
        Some(raw) => {
            let model = find::<R>(user, raw).await?;
            if !R::can_update(user, &model) {
                return Err(forbidden());
            }
            Ok((fields, Some(raw.to_owned())))
        }
        None if R::can_create(user) => Ok((fields, None)),
        None => Err(forbidden()),
    }
}

async fn action_fields<R: Resource>(
    user: &R::User,
    record: Option<&str>,
    action: &str,
) -> laravel::Result<(Vec<FieldSpec>, Option<String>)> {
    let action = resolve_resource_action::<R>(action).ok_or_else(not_found)?;
    if !R::can_view_any(user) {
        return Err(forbidden());
    }
    match action {
        ResolvedAction::Record(action) => {
            // Custom actions take only records outside the trash, as `_action` does.
            let raw = record.ok_or_else(not_found)?;
            let key = parse_key::<<R::Model as Model>::Key>(raw).ok_or_else(not_found)?;
            let model = super::trash::live::<R>(user).find(key).await?.ok_or_else(not_found)?;
            if !action.can_run(user, &model) {
                return Err(forbidden());
            }
            Ok((action.fields().to_vec(), Some(raw.to_owned())))
        }
        ResolvedAction::Bulk(action) => Ok((action.fields().to_vec(), None)),
        ResolvedAction::Header(action) => {
            if !action.can_run(user) {
                return Err(forbidden());
            }
            Ok((action.fields().to_vec(), None))
        }
    }
}

/// The field `path` names among `fields`, going into repeaters segment by segment.
pub(crate) fn at_path(fields: Vec<FieldSpec>, path: &str) -> Option<FieldSpec> {
    let mut segments = path.split('.');
    let first = segments.next()?;
    let mut field = fields.into_iter().find(|field| field.schema.name == first)?;
    for name in segments {
        field = field
            .repeater_fields
            .into_iter()
            .find(|child| child.schema.name == name)?;
    }
    Some(field)
}
