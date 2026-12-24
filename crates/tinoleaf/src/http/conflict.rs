//! Optimistic concurrency tokens (`v1:<32-hex>`) and transaction helpers (`schema/v1` 1.19).
//!
//! Signs canonical record state (model attributes without in-memory relation slots + sorted
//! `belongs_to_many` join-table keys) with a domain-separated `HMAC-SHA256` key derived from `APP_KEY`,
//! and verifies incoming tokens in constant time.

use std::any::TypeId;
use std::collections::{HashMap, VecDeque};
use std::fmt;
use std::sync::{Arc, Mutex, OnceLock};

use data_encoding::HEXLOWER;
use hmac::{Hmac, KeyInit, Mac};
use laravel::http::{IntoResponse, Json, Response, StatusCode};
use laravel::model::Model;
use laravel::validation::{InvalidInput, ValidationError};
use serde::Serialize;
use serde_json::{Map, Value};
use sha2::Sha256;
use subtle::ConstantTimeEq;

use super::conflict_error;
use super::support::{fields_and_key, text};
use crate::field::{FieldSpec, format_json_for_read};
use crate::form::Form;
use crate::i18n::Text;
use crate::join::JoinTable;
use crate::resource::Resource;
use crate::schema::{FieldKind, Locale, RecordConflictError};

pub(crate) use conflict_error::{build_action_conflict_error, build_cell_conflict_error, build_form_conflict_error};

const DOMAIN_LABEL: &[u8] = b"tinoleaf:record-version:v1";
const SNAPSHOT_CAPACITY: usize = 512;

static FALLBACK_SECRET: OnceLock<[u8; 32]> = OnceLock::new();
static SNAPSHOT_CACHE: OnceLock<Mutex<VecDeque<VersionSnapshot>>> = OnceLock::new();

struct VersionSnapshot {
    lookup_key: String,
    field_digests: HashMap<String, [u8; 8]>,
}

/// Sentinel error used inside a DB transaction so `connection.transaction` rolls back and releases row locks
/// before the HTTP layer answers `409 Conflict` with the serialized [`RecordConflictError`].
#[derive(Debug)]
pub(crate) struct ConflictAbort(pub(crate) RecordConflictError);

impl fmt::Display for ConflictAbort {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0.message)
    }
}

impl std::error::Error for ConflictAbort {}

pub(crate) fn abort_conflict(conflict: RecordConflictError) -> laravel::Error {
    laravel::Error::new(StatusCode::CONFLICT, ConflictAbort(conflict))
}

/// Converts `Ok(body)` into `200 Json(body)` and `Err(ConflictAbort)` into `409 Json(RecordConflictError)`.
pub(crate) fn into_json_response<T: Serialize>(result: laravel::Result<T>) -> laravel::Result<Response> {
    match result {
        Ok(body) => Ok(Json(body).into_response()),
        Err(err) => {
            if let Some(abort) = err.downcast_ref::<ConflictAbort>() {
                Ok((StatusCode::CONFLICT, Json(abort.0.clone())).into_response())
            } else {
                Err(err)
            }
        }
    }
}

/// Checks whether `token` matches `^v1:[0-9a-f]{32}$` (35 ASCII bytes).
pub(crate) fn is_valid_record_version(token: &str) -> bool {
    let bytes = token.as_bytes();
    bytes.len() == 35
        && bytes.starts_with(b"v1:")
        && bytes[3..]
            .iter()
            .all(|b| b.is_ascii_digit() || matches!(b, b'a'..=b'f'))
}

/// Compares `expected` and `current` in constant time once both are 35-byte `RecordVersion` tokens.
pub(crate) fn versions_match(expected: &str, current: &str) -> bool {
    is_valid_record_version(expected)
        && is_valid_record_version(current)
        && bool::from(expected.as_bytes().ct_eq(current.as_bytes()))
}

/// Extracts and validates `key_name` (`"_expected_version"` or `"expected_version"`) from `raw`.
/// Omitting the key returns `Ok(None)` for soft API compatibility; a non-string or malformed value
/// returns `422` at `key_name`. Must only be called AFTER authorization (`404` / `403`).
pub(crate) fn extract_expected_version(
    locale: Locale,
    raw: &mut Map<String, Value>,
    key_name: &'static str,
) -> laravel::Result<Option<String>> {
    let Some(val) = raw.remove(key_name) else {
        return Ok(None);
    };
    if let Value::String(token) = val
        && is_valid_record_version(&token)
    {
        return Ok(Some(token));
    }
    Err(ValidationError::Invalid(InvalidInput::new().with(key_name, Text::InvalidExpectedVersion.get(locale))).into())
}

fn derived_signing_key() -> [u8; 32] {
    let app_key = laravel::config().app.key.clone().unwrap_or_default();
    let secret: &[u8] = if app_key.is_empty() {
        FALLBACK_SECRET.get_or_init(|| {
            let mut buf = [0_u8; 32];
            getrandom::fill(&mut buf).expect("tinoleaf: OS CSPRNG failed while generating record-version fallback key");
            buf
        })
    } else {
        app_key.as_bytes()
    };
    let mut kdf = Hmac::<Sha256>::new_from_slice(secret).expect("HMAC accepts any key length");
    kdf.update(DOMAIN_LABEL);
    kdf.finalize().into_bytes().into()
}

/// Computes `v1:<32-hex>` for one record of `R`, loading any `belongs_to_many` join keys on `R::form()`
/// and `R::relations()`.
pub(crate) async fn compute_record_version<R: Resource>(panel_id: &str, model: &R::Model) -> laravel::Result<String> {
    let form = R::form(Form::new()).into_spec();
    let slots = collect_join_slots::<R>(&form.fields);
    let mut by_method: HashMap<TypeId, Vec<String>> = HashMap::with_capacity(slots.len());
    for slot in &slots {
        if let std::collections::hash_map::Entry::Vacant(entry) = by_method.entry(slot.method_id) {
            let mut keys = slot.table.keys(model).await?;
            keys.sort();
            keys.dedup();
            entry.insert(keys);
        }
    }
    sign_model_version::<R>(panel_id, model, &form.fields, &slots, &by_method)
}

/// Batch-computes `record_key -> v1:<32-hex>` for `models`, issuing at most 1 SQL query per distinct
/// `belongs_to_many` relation across the entire slice (0 extra queries when `R` has no M2M relations).
pub(crate) async fn compute_row_versions<R: Resource>(
    panel_id: &str,
    models: &[R::Model],
) -> laravel::Result<HashMap<String, String>> {
    if models.is_empty() {
        return Ok(HashMap::new());
    }
    let form = R::form(Form::new()).into_spec();
    let slots = collect_join_slots::<R>(&form.fields);
    let mut batch_by_method: HashMap<TypeId, HashMap<String, Vec<String>>> = HashMap::with_capacity(slots.len());
    for slot in &slots {
        if batch_by_method.contains_key(&slot.method_id) {
            continue;
        }
        let mut loaded = slot.table.keys_many(models).await?;
        for list in loaded.values_mut() {
            list.sort();
            list.dedup();
        }
        batch_by_method.insert(slot.method_id, loaded);
    }

    let key_col = <R::Model as Model>::META.key.name();
    let mut out = HashMap::with_capacity(models.len());
    for model in models {
        let (_, record_key) = fields_and_key(&model.__without_relations(), key_col)?;
        let mut per_record: HashMap<TypeId, Vec<String>> = HashMap::with_capacity(batch_by_method.len());
        for (&method_id, map) in &batch_by_method {
            per_record.insert(method_id, map.get(&record_key).cloned().unwrap_or_default());
        }
        let version = sign_model_version::<R>(panel_id, model, &form.fields, &slots, &per_record)?;
        out.insert(record_key, version);
    }
    Ok(out)
}

pub(crate) struct JoinSlot<M> {
    pub(crate) slot_key: String,
    pub(crate) field_name: Option<String>,
    pub(crate) method_id: TypeId,
    pub(crate) table: Arc<dyn JoinTable<M>>,
}

pub(crate) fn collect_join_slots<R: Resource>(fields: &[FieldSpec]) -> Vec<JoinSlot<R::Model>> {
    let mut slots = Vec::new();
    for field in fields {
        if let Some(join) = &field.join
            && let Some(table) = join.table::<R::Model>()
        {
            slots.push(JoinSlot {
                slot_key: format!("f:{}", field.schema.name),
                field_name: Some(field.schema.name.clone()),
                method_id: join.method_id(),
                table,
            });
        }
    }
    for rel in R::relations() {
        if let Some((method_id, table)) = rel.records().and_then(|records| records.join_info()) {
            slots.push(JoinSlot {
                slot_key: format!("r:{}", rel.name()),
                field_name: None,
                method_id,
                table,
            });
        }
    }
    slots
}

fn sign_model_version<R: Resource>(
    panel_id: &str,
    model: &R::Model,
    fields: &[FieldSpec],
    slots: &[JoinSlot<R::Model>],
    joins_by_method: &HashMap<TypeId, Vec<String>>,
) -> laravel::Result<String> {
    let clean = model.__without_relations();
    let (model_fields, record_key) = fields_and_key(&clean, <R::Model as Model>::META.key.name())?;

    let mut joins_map = Map::new();
    let mut field_joins: HashMap<&str, &[String]> = HashMap::new();
    for slot in slots {
        let keys = joins_by_method.get(&slot.method_id).map(Vec::as_slice).unwrap_or(&[]);
        joins_map.insert(
            slot.slot_key.clone(),
            Value::Array(keys.iter().cloned().map(Value::String).collect()),
        );
        if let Some(name) = &slot.field_name {
            field_joins.insert(name.as_str(), keys);
        }
    }

    let mut payload = Map::new();
    payload.insert("j".to_owned(), Value::Object(joins_map));
    payload.insert("k".to_owned(), Value::String(record_key.clone()));
    payload.insert("m".to_owned(), Value::Object(model_fields.clone()));
    payload.insert("p".to_owned(), Value::String(panel_id.to_owned()));
    payload.insert("r".to_owned(), Value::String(R::SLUG.to_owned()));

    let derived_key = derived_signing_key();
    let canonical = serde_json::to_vec(&payload)?;
    let mut mac = Hmac::<Sha256>::new_from_slice(&derived_key).expect("32-byte HMAC key");
    mac.update(&canonical);
    let digest = mac.finalize().into_bytes();
    let version = format!("v1:{}", HEXLOWER.encode(&digest[..16]));

    let digests = compute_field_digests(&derived_key, fields, &model_fields, &field_joins);
    record_snapshot(panel_id, R::SLUG, &record_key, &version, digests);
    Ok(version)
}

pub(crate) fn compute_field_digests(
    derived_key: &[u8; 32],
    fields: &[FieldSpec],
    model_fields: &Map<String, Value>,
    field_joins: &HashMap<&str, &[String]>,
) -> HashMap<String, [u8; 8]> {
    let mut out = HashMap::with_capacity(fields.len());
    for field in fields {
        let name = field.schema.name.as_str();
        let val = if let Some(joined) = field_joins.get(name) {
            Value::Array(joined.iter().cloned().map(Value::String).collect())
        } else {
            let mut v = model_fields.get(name).cloned().unwrap_or(Value::Null);
            if matches!(field.schema.kind, FieldKind::Select { .. }) && !v.is_null() {
                v = Value::String(text(&v));
            }
            if let Some(storage) = field.json_storage {
                v = format_json_for_read(storage, v);
            }
            v
        };
        out.insert(name.to_owned(), field_hmac_tag(derived_key, name, &val));
    }
    out
}

pub(crate) fn current_field_digests(
    fields: &[FieldSpec],
    model_fields: &Map<String, Value>,
    field_joins: &HashMap<String, Vec<String>>,
) -> HashMap<String, [u8; 8]> {
    let derived_key = derived_signing_key();
    let borrowed: HashMap<&str, &[String]> = field_joins.iter().map(|(k, v)| (k.as_str(), v.as_slice())).collect();
    compute_field_digests(&derived_key, fields, model_fields, &borrowed)
}

fn field_hmac_tag(derived_key: &[u8; 32], name: &str, value: &Value) -> [u8; 8] {
    let mut mac = Hmac::<Sha256>::new_from_slice(derived_key).expect("32-byte HMAC key");
    mac.update(name.as_bytes());
    mac.update(&[0]);
    if let Ok(bytes) = serde_json::to_vec(value) {
        mac.update(&bytes);
    }
    let full = mac.finalize().into_bytes();
    let mut tag = [0_u8; 8];
    tag.copy_from_slice(&full[..8]);
    tag
}

fn snapshot_key(panel_id: &str, slug: &str, record_key: &str, version: &str) -> String {
    format!("{panel_id}\0{slug}\0{record_key}\0{version}")
}

fn record_snapshot(
    panel_id: &str,
    slug: &str,
    record_key: &str,
    version: &str,
    field_digests: HashMap<String, [u8; 8]>,
) {
    let cache = SNAPSHOT_CACHE.get_or_init(|| Mutex::new(VecDeque::with_capacity(SNAPSHOT_CAPACITY)));
    let Ok(mut guard) = cache.lock() else {
        return;
    };
    let lookup_key = snapshot_key(panel_id, slug, record_key, version);
    if guard.iter().any(|entry| entry.lookup_key == lookup_key) {
        return;
    }
    if guard.len() >= SNAPSHOT_CAPACITY {
        guard.pop_front();
    }
    guard.push_back(VersionSnapshot {
        lookup_key,
        field_digests,
    });
}

pub(crate) fn lookup_snapshot(
    panel_id: &str,
    slug: &str,
    record_key: &str,
    version: &str,
) -> Option<HashMap<String, [u8; 8]>> {
    let cache = SNAPSHOT_CACHE.get()?;
    let guard = cache.lock().ok()?;
    let target = snapshot_key(panel_id, slug, record_key, version);
    guard
        .iter()
        .rfind(|entry| entry.lookup_key == target)
        .map(|entry| entry.field_digests.clone())
}

#[cfg(test)]
mod tests {
    use hmac::{Hmac, KeyInit, Mac};
    use sha2::Sha256;

    use super::{DOMAIN_LABEL, is_valid_record_version, versions_match};

    #[test]
    fn record_version_format_and_constant_time_compare() {
        let valid = "v1:8f3c1e09b2a44d719c6e5a013b8f24d9";
        let other = "v1:8f3c1e09b2a44d719c6e5a013b8f24d8";
        assert!(is_valid_record_version(valid));
        assert!(!is_valid_record_version("v1:8F3C1E09B2A44D719C6E5A013B8F24D9"));
        assert!(!is_valid_record_version("v2:8f3c1e09b2a44d719c6e5a013b8f24d9"));
        assert!(!is_valid_record_version("v1:short"));
        assert!(versions_match(valid, valid));
        assert!(!versions_match(valid, other));
        assert!(!versions_match("v1:short", "v1:short"));
    }

    #[test]
    fn domain_separated_key_differs_from_raw_secret_and_other_domains() {
        let secret = b"base64:test-app-key-at-least-32-characters-long";
        let mut rec_kdf = Hmac::<Sha256>::new_from_slice(secret).unwrap();
        rec_kdf.update(DOMAIN_LABEL);
        let rec_key: [u8; 32] = rec_kdf.finalize().into_bytes().into();

        let mut other_kdf = Hmac::<Sha256>::new_from_slice(secret).unwrap();
        other_kdf.update(b"tinoleaf-session:1");
        let other_key: [u8; 32] = other_kdf.finalize().into_bytes().into();

        assert_ne!(rec_key.as_slice(), secret.as_slice());
        assert_ne!(rec_key, other_key);
    }
}
