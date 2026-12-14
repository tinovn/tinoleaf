//! Reads a model file (`src/models/product.rs`) with `syn`: the `#[model]` struct's fields, their
//! kinds, and its `#[belongs_to]` relationships. Nothing is compiled or run.

use syn::{Attribute, Fields, GenericArgument, Item, PathArguments, Type};

/// One `#[model]` struct.
#[derive(Debug, PartialEq)]
pub(crate) struct ModelInfo {
    pub(crate) name: String,
    pub(crate) fields: Vec<FieldInfo>,
    pub(crate) relations: Vec<RelationInfo>,
}

/// A database column of the model.
#[derive(Debug, PartialEq)]
pub(crate) struct FieldInfo {
    pub(crate) name: String,
    /// The type's name without `Option`: `String`, `u64`, `Timestamp`, `OrderStatus`.
    pub(crate) ty: String,
    /// `Option<T>`: the column may be empty.
    pub(crate) optional: bool,
    /// `#[default]`: the database fills it when left out.
    pub(crate) has_default: bool,
    pub(crate) serde_skip: bool,
    /// `#[key]`: the primary key, when it is not `id`.
    pub(crate) key: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum FieldKind {
    Text,
    Bool,
    Integer,
    Float,
    DateTime,
    Date,
    /// Any other type (`PasswordHash`, `OrderStatus`, `usize`): Tinoleaf has no input for it yet.
    Other,
}

/// `#[belongs_to] pub category: BelongsTo<Category>` with its foreign key (`category_id`).
#[derive(Debug, PartialEq)]
pub(crate) struct RelationInfo {
    pub(crate) foreign_key: String,
    pub(crate) model: String,
    /// `owner_key = "email"`: the related model's column the foreign key holds, when it is not its key.
    pub(crate) owner_key: Option<String>,
}

/// The `#[model]` struct of `source`; `name` picks one when the file has several.
pub(crate) fn parse(source: &str, name: Option<&str>) -> Result<ModelInfo, String> {
    let file = syn::parse_file(source).map_err(|error| format!("not valid Rust: {error}"))?;
    let models: Vec<_> = file
        .items
        .iter()
        .filter_map(|item| match item {
            Item::Struct(item) if has_attr(&item.attrs, "model") => Some(item),
            _ => None,
        })
        .collect();
    let model = match name {
        Some(name) => models.into_iter().find(|item| item.ident == name),
        None if models.len() == 1 => models.into_iter().next(),
        None => None,
    }
    .ok_or_else(|| "no `#[model]` struct with that name".to_owned())?;
    let Fields::Named(named) = &model.fields else {
        return Err("the model has no named fields".to_owned());
    };

    let mut fields = Vec::new();
    let mut relations = Vec::new();
    for field in &named.named {
        let name = field.ident.as_ref().expect("named field").to_string();
        if has_attr(&field.attrs, "belongs_to") {
            if let Some(model) = generic_argument(&field.ty, "BelongsTo") {
                let (model, _) = unwrap_option(model);
                relations.push(RelationInfo {
                    foreign_key: belongs_to_option(&field.attrs, "foreign_key").unwrap_or_else(|| format!("{name}_id")),
                    model: type_name(model),
                    owner_key: belongs_to_option(&field.attrs, "owner_key"),
                });
            }
            continue;
        }
        if field.attrs.iter().any(is_relationship) {
            continue;
        }
        let (ty, optional) = unwrap_option(&field.ty);
        fields.push(FieldInfo {
            name,
            ty: type_name(ty),
            optional,
            has_default: has_attr(&field.attrs, "default"),
            serde_skip: field.attrs.iter().any(is_serde_skip),
            key: has_attr(&field.attrs, "key"),
        });
    }
    Ok(ModelInfo {
        name: model.ident.to_string(),
        fields,
        relations,
    })
}

fn has_attr(attrs: &[Attribute], name: &str) -> bool {
    attrs
        .iter()
        .any(|attr| attr.path().segments.last().is_some_and(|segment| segment.ident == name))
}

/// `#[has_many]`, `#[has_one]`, `#[belongs_to_many]` and the like: fields that are not columns.
fn is_relationship(attr: &Attribute) -> bool {
    attr.path().segments.last().is_some_and(|segment| {
        let name = segment.ident.to_string();
        name.starts_with("has_") || name.starts_with("belongs_to") || name.starts_with("morph")
    })
}

fn is_serde_skip(attr: &Attribute) -> bool {
    if !attr.path().is_ident("serde") {
        return false;
    }
    let mut skip = false;
    let read = attr.parse_nested_meta(|meta| {
        if meta.path.is_ident("skip") || meta.path.is_ident("skip_serializing") {
            skip = true;
        } else if meta.input.peek(syn::Token![=]) {
            meta.value()?.parse::<syn::Expr>()?;
        } else if meta.input.peek(syn::token::Paren) {
            meta.parse_nested_meta(|nested| {
                if nested.input.peek(syn::Token![=]) {
                    nested.value()?.parse::<syn::Expr>()?;
                }
                Ok(())
            })?;
        }
        Ok(())
    });
    // An attribute it cannot read counts as a skip: the field stays out rather than in.
    skip || read.is_err()
}

/// `option = "value"` of `#[belongs_to(..)]`, such as `foreign_key = "author_email"`.
fn belongs_to_option(attrs: &[Attribute], option: &str) -> Option<String> {
    let attr = attrs
        .iter()
        .find(|attr| attr.path().segments.last().is_some_and(|s| s.ident == "belongs_to"))?;
    let mut found = None;
    let _ = attr.parse_nested_meta(|meta| {
        let value: syn::LitStr = meta.value()?.parse()?;
        if meta.path.is_ident(option) {
            found = Some(value.value());
        }
        Ok(())
    });
    found
}

/// `T` of `Option<T>`, and whether it was optional.
fn unwrap_option(ty: &Type) -> (&Type, bool) {
    match generic_argument(ty, "Option") {
        Some(inner) => (inner, true),
        None => (ty, false),
    }
}

/// `T` of `wrapper<T>`.
fn generic_argument<'a>(ty: &'a Type, wrapper: &str) -> Option<&'a Type> {
    let Type::Path(path) = ty else { return None };
    let segment = path.path.segments.last()?;
    if segment.ident != wrapper {
        return None;
    }
    let PathArguments::AngleBracketed(arguments) = &segment.arguments else {
        return None;
    };
    arguments.args.iter().find_map(|argument| match argument {
        GenericArgument::Type(ty) => Some(ty),
        _ => None,
    })
}

/// The last segment's name: `crate::models::Category` → `Category`.
fn type_name(ty: &Type) -> String {
    match ty {
        Type::Path(path) => path
            .path
            .segments
            .last()
            .map(|s| s.ident.to_string())
            .unwrap_or_default(),
        _ => String::new(),
    }
}

impl ModelInfo {
    /// The primary key: the `#[key]` field, else `id`.
    pub(crate) fn key(&self) -> Option<&str> {
        self.fields
            .iter()
            .find(|field| field.key)
            .or_else(|| self.fields.iter().find(|field| field.name == "id"))
            .map(|field| field.name.as_str())
    }
}

impl FieldInfo {
    pub(crate) fn kind(&self) -> FieldKind {
        match self.ty.as_str() {
            "String" => FieldKind::Text,
            "bool" => FieldKind::Bool,
            "i8" | "i16" | "i32" | "i64" | "u8" | "u16" | "u32" | "u64" => FieldKind::Integer,
            "f32" | "f64" => FieldKind::Float,
            "Timestamp" => FieldKind::DateTime,
            "Date" => FieldKind::Date,
            _ => FieldKind::Other,
        }
    }
}

#[cfg(test)]
mod tests;
