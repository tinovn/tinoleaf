//! `_uploads` and `_files` (`schema/v1/http-contract.md` §4, §7): files of `FileUpload` fields.
//!
//! A file arrives in two steps. `POST _uploads/{resource}/{field}` checks the user may create (or, with
//! `?record=`, update that record), reads the type from the file's first bytes, and keeps the file in a
//! staging folder of the field's disk under a random 32-character id, next to a note of who sent it for
//! which panel, resource and field. The form then sends `"upload:{id}"`; saving the record copies the file
//! to the field's folder under a new random name and the column gets that path. A value is either such an
//! id, sent by this user for this field in the last two hours, or a path the record already holds:
//! anything else is `422`, so nobody points a record at a file of another record or of the disk.
//!
//! Files are sent back only through the panel: `GET _uploads/{id}` to the user who sent it, and
//! `GET _files/{resource}/{key}/{field}` to a user who may view the record. Raster images are shown
//! inline, every other type is downloaded; each answer has `nosniff` and a sandbox policy.

use std::collections::BTreeMap;

use laravel::auth::{Auth, Authenticatable};
use laravel::http::{Json, Request, StatusCode, UploadedFile};
use laravel::rate_limit::{self, Limit};
use laravel::routing::Params;
use laravel::storage::{self, Disk, FileResponse};
use laravel::time::{Timestamp, ToSpan};
use laravel::validation::{Validate, invalid};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::sync::Arc;

use super::support::{current_user, forbidden, not_found};
use crate::field::{FieldSpec, UploadSpec};
use crate::panel::Panel;
use crate::schema::{FieldKind, FileItem, Locale};
use crate::upload_security::{
    MAX_IMAGE_SIDE, RASTER_IMAGES, extension, image_size, mime_of, refused_type, shown_inline,
};

/// Folder of every disk where files wait for their record.
pub(crate) const STAGING: &str = "tinoleaf-staging";
/// Seconds a staged file may wait.
const STAGED_FOR: i64 = 2 * 60 * 60;
/// Length of a staged file's id.
const ID_LENGTH: usize = 32;

/// Uploads of one user: a form sends one request per file, so 30 in ten minutes is generous.
fn limit() -> Limit {
    Limit::per(30, 10.minutes())
}

/// The note kept next to a staged file.
#[derive(Debug, Serialize, Deserialize)]
struct Staged {
    panel: String,
    user: String,
    resource: String,
    field: String,
    mime: String,
    name: String,
    size: u64,
    at: i64,
}

fn staged_path(id: &str) -> String {
    format!("{STAGING}/{id}")
}

fn note_path(id: &str) -> String {
    format!("{STAGING}/{id}.json")
}

fn valid_id(id: &str) -> bool {
    id.len() == ID_LENGTH && id.chars().all(|c| c.is_ascii_alphanumeric())
}

fn say(locale: Locale, vi: &str, en: &str) -> String {
    match locale {
        Locale::Vi => vi.to_owned(),
        Locale::En => en.to_owned(),
    }
}

/// The `FileUpload` field `name` of a form; `None` for any other field.
pub(crate) fn upload_field<'a>(fields: &'a [FieldSpec], name: &str) -> Option<&'a FieldSpec> {
    fields
        .iter()
        .find(|field| field.schema.name == name && field.upload.is_some())
}

/// The folder of a field's files: the declared one, else `tinoleaf/{resource}/{field}`.
fn directory(upload: &UploadSpec, slug: &str, field: &str) -> String {
    upload
        .directory
        .clone()
        .unwrap_or_else(|| format!("tinoleaf/{slug}/{field}"))
}

/// Whether `path` is a file Tinoleaf kept for this field: in the field's folder, a 40-character random
/// name and the extension of a type it keeps. Only such files are sent or removed, whatever a column
/// holds (an import or the app may write any text there).
fn owned(upload: &UploadSpec, slug: &str, field: &str, path: &str) -> bool {
    let Some(name) = path
        .strip_prefix(directory(upload, slug, field).as_str())
        .and_then(|rest| rest.strip_prefix('/'))
    else {
        return false;
    };
    let Some((stem, ext)) = name.split_once('.') else {
        return false;
    };
    stem.len() == 40
        && stem.chars().all(|c| c.is_ascii_alphanumeric())
        && ext.chars().all(|c| c.is_ascii_alphanumeric())
        && mime_of(name).is_some()
}

fn disk_of(field: &FieldSpec) -> laravel::Result<Disk> {
    let upload = field.upload.as_ref().ok_or_else(not_found)?;
    storage::disk(&upload.disk)
}

/// A path segment with every byte outside `A-Z a-z 0-9 - . _ ~` percent-encoded.
pub(crate) fn segment(raw: &str) -> String {
    raw.bytes()
        .map(|b| {
            if b.is_ascii_alphanumeric() || b"-._~".contains(&b) {
                char::from(b).to_string()
            } else {
                format!("%{b:02X}")
            }
        })
        .collect()
}

/// The paths a record holds in a file column: none, one, or a list.
pub(crate) fn stored_paths(value: Option<&Value>) -> Vec<String> {
    match value {
        Some(Value::String(path)) if !path.is_empty() => vec![path.clone()],
        Some(Value::Array(items)) => items
            .iter()
            .filter_map(|item| item.as_str().filter(|path| !path.is_empty()).map(str::to_owned))
            .collect(),
        _ => Vec::new(),
    }
}

/// The URL of the `index`th file of `field` on a record.
pub(crate) fn file_url(panel_path: &str, slug: &str, key: &str, field: &str, index: usize) -> String {
    let base = format!("{panel_path}/_files/{slug}/{}/{field}", segment(key));
    if index == 0 {
        base
    } else {
        format!("{base}?index={index}")
    }
}

/// Each `FileUpload` field's files on a record, with their URLs.
pub(crate) fn record_files(
    panel_path: &str,
    slug: &str,
    key: &str,
    fields: &[FieldSpec],
    data: &Map<String, Value>,
) -> BTreeMap<String, Vec<FileItem>> {
    let mut files = BTreeMap::new();
    for field in fields.iter().filter(|field| field.upload.is_some()) {
        let name = &field.schema.name;
        let items: Vec<FileItem> = stored_paths(data.get(name))
            .into_iter()
            .enumerate()
            .map(|(index, path)| FileItem {
                url: file_url(panel_path, slug, key, name, index),
                name: path.rsplit('/').next().map(str::to_owned),
                mime: mime_of(&path).map(str::to_owned),
                size: None,
                value: path,
            })
            .collect();
        if !items.is_empty() {
            files.insert(name.clone(), items);
        }
    }
    files
}

#[laravel::query]
pub(crate) struct StageQuery {
    pub record: Option<String>,
}

#[derive(Deserialize, Validate)]
#[validate(anyone)]
pub(crate) struct StageBody {
    file: Option<UploadedFile>,
}

/// `POST _uploads/{resource}/{field}[?record=]`.
pub(crate) async fn stage<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params((slug, name)): Params<(String, String)>,
    request: Request,
) -> laravel::Result<Json<FileItem>> {
    let user = current_user(&auth).await?;
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    let fields = resource.form().fields;
    let field = upload_field(&fields, &name).ok_or_else(not_found)?;
    let query: StageQuery = request.query().await?;
    let allowed = match query.record.as_deref() {
        Some(key) => resource.can_update_key(&user, key).await?,
        None => resource.can_create(&user),
    };
    if !allowed {
        return Err(forbidden());
    }
    let id = super::auth::auth_id_text(&user)?;
    rate_limit::attempt(&format!("tinoleaf:{}:upload:{id}", panel.id), limit()).await??;

    let locale = panel.locale;
    let FieldKind::FileUpload {
        image, max_kb, accept, ..
    } = &field.schema.kind
    else {
        return Err(not_found());
    };
    let body: StageBody = request.validate().await?;
    let Some(file) = body.file else {
        invalid!(file => say(locale, "Chọn một tệp.", "Choose a file."));
    };
    if file.size() > u64::from(*max_kb) * 1024 {
        return Err(laravel::abort_with(
            StatusCode::PAYLOAD_TOO_LARGE,
            say(
                locale,
                &format!("Tệp lớn hơn {max_kb} KB."),
                &format!("The file is larger than {max_kb} KB."),
            ),
        ));
    }
    // The type comes from the file's first bytes only.
    let mime = file.content_type().unwrap_or_default().to_owned();
    let allowed =
        accept.contains(&mime) && refused_type(&mime).is_none() && (!*image || RASTER_IMAGES.contains(&mime.as_str()));
    if !allowed {
        return Err(laravel::abort_with(
            StatusCode::UNSUPPORTED_MEDIA_TYPE,
            say(
                locale,
                "Loại tệp này không được nhận.",
                "This type of file is not accepted.",
            ),
        ));
    }
    if RASTER_IMAGES.contains(&mime.as_str()) {
        let bytes = file.bytes().await?;
        let fits = image_size(&mime, &bytes).is_some_and(|(w, h)| w <= MAX_IMAGE_SIDE && h <= MAX_IMAGE_SIDE);
        if !fits {
            invalid!(file => say(
                locale,
                "Không đọc được ảnh, hoặc ảnh lớn hơn 8192 × 8192 điểm ảnh.",
                "The image cannot be read, or it is larger than 8192 × 8192 pixels.",
            ));
        }
    }

    let disk = disk_of(field)?;
    let staged_id = laravel::str::random(ID_LENGTH);
    let upload = field.upload.as_ref().ok_or_else(not_found)?;
    file.store_as(STAGING, staged_id.clone())
        .disk(upload.disk.clone())
        .await?;
    let note = Staged {
        panel: panel.id.clone(),
        user: id,
        resource: slug,
        field: name,
        mime: mime.clone(),
        name: file
            .client_name()
            .chars()
            .filter(|c| !c.is_control())
            .take(200)
            .collect(),
        size: file.size(),
        at: Timestamp::now().as_second(),
    };
    disk.put(&note_path(&staged_id), serde_json::to_vec(&note)?).await?;
    Ok(Json(FileItem {
        value: format!("upload:{staged_id}"),
        url: format!("{}/_uploads/{staged_id}", panel.path),
        name: Some(note.name),
        mime: Some(mime),
        size: Some(note.size),
    }))
}

/// The note of a staged file the signed-in user sent to this panel less than two hours ago.
async fn staged_note(disk: &Disk, id: &str, panel_id: &str, user_id: &str) -> laravel::Result<Option<Staged>> {
    if !valid_id(id) {
        return Ok(None);
    }
    let Ok(note) = disk.json::<Staged>(&note_path(id)).await else {
        return Ok(None);
    };
    let fresh = Timestamp::now().as_second() - note.at < STAGED_FOR;
    Ok((fresh && note.panel == panel_id && note.user == user_id).then_some(note))
}

/// The disks of every `FileUpload` field of the panel, once each.
fn panel_disks<U: Send + Sync + 'static>(panel: &Panel<U>) -> Vec<String> {
    let mut disks: Vec<String> = panel
        .resources()
        .flat_map(|resource| resource.form().fields)
        .filter_map(|field| field.upload.map(|upload| upload.disk))
        .collect();
    disks.sort();
    disks.dedup();
    disks
}

/// `GET _uploads/{id}`: a staged file, to the user who sent it.
pub(crate) async fn show_staged<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params(id): Params<String>,
) -> laravel::Result<FileResponse> {
    let user = current_user(&auth).await?;
    let user_id = super::auth::auth_id_text(&user)?;
    for name in panel_disks(&panel) {
        let disk = storage::disk(&name)?;
        if let Some(note) = staged_note(&disk, &id, &panel.id, &user_id).await? {
            return serve(&disk, &staged_path(&id), &note.mime, &note.name);
        }
    }
    Err(not_found())
}

#[laravel::query]
pub(crate) struct FileQuery {
    #[default]
    pub index: u32,
}

/// `GET _files/{resource}/{key}/{field}[?index=]`: a file of a record the user may view.
pub(crate) async fn show_file<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    Params((slug, key, name)): Params<(String, String, String)>,
    request: Request,
) -> laravel::Result<FileResponse> {
    let user = current_user(&auth).await?;
    let resource = panel.find_resource(&slug).ok_or_else(not_found)?;
    let fields = resource.form().fields;
    let field = upload_field(&fields, &name).ok_or_else(not_found)?;
    let query: FileQuery = request.query().await?;
    let paths = resource.stored_files(&user, &key, &name).await?;
    let path = paths.get(query.index as usize).ok_or_else(not_found)?;
    let upload = field.upload.as_ref().ok_or_else(not_found)?;
    if !owned(upload, &slug, &name, path) {
        return Err(not_found());
    }
    let mime = mime_of(path).ok_or_else(not_found)?;
    let file_name = path.rsplit('/').next().unwrap_or(path);
    serve(&disk_of(field)?, path, mime, file_name)
}

/// A file with the headers of §7: inline only for raster images, downloaded otherwise.
fn serve(disk: &Disk, path: &str, mime: &str, name: &str) -> laravel::Result<FileResponse> {
    let name: String = name
        .chars()
        .map(|c| {
            if c.is_ascii_graphic() && c != '"' && c != '\\' || c == ' ' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let response = if shown_inline(mime) {
        disk.response(path)?
    } else {
        disk.download(path)?
    };
    Ok(response.content_type(mime).name(name))
}

/// What saving a record does with files: copy staged files to their folder before the write, then
/// remove the staged copies and the files the record no longer holds once the write is kept, or the
/// new copies if it is not.
#[derive(Default)]
pub(crate) struct FileChanges {
    copies: Vec<(Disk, String, String)>,
    removed: Vec<(Disk, String)>,
}

/// Turns the `FileUpload` values of the body into the paths the record will hold: each
/// `"upload:{id}"` the user staged for this field becomes a new path, a path `current` already holds
/// stays, anything else is `422`. The request's input is rewritten, so the app's input type sees paths.
pub(crate) async fn prepare<U: Send + Sync + 'static>(
    panel: &Panel<U>,
    user_id: &str,
    slug: &str,
    fields: &[FieldSpec],
    request: &mut Request,
    current: Option<&Map<String, Value>>,
) -> laravel::Result<FileChanges> {
    let body: Map<String, Value> = request.json()?;
    let locale = panel.locale;
    let refused = say(
        locale,
        "Tệp không hợp lệ hoặc đã quá hạn; hãy tải lên lại.",
        "The file is not valid or has expired; upload it again.",
    );
    let mut changes = FileChanges::default();
    let mut values = Map::new();
    for field in fields {
        let (Some(upload), Some(value)) = (&field.upload, body.get(&field.schema.name)) else {
            continue;
        };
        let FieldKind::FileUpload {
            multiple,
            max_files,
            accept,
            ..
        } = &field.schema.kind
        else {
            continue;
        };
        let name = field.schema.name.clone();
        let items: Vec<&Value> = match (value, multiple) {
            (Value::Null, _) => Vec::new(),
            (Value::Array(items), true) => items.iter().collect(),
            (Value::String(_), false) => vec![value],
            _ => invalid!(name.clone() => refused),
        };
        let most = if *multiple {
            usize::from(max_files.unwrap_or(20))
        } else {
            1
        };
        if items.len() > most {
            invalid!(name.clone() => say(locale, &format!("Tối đa {most} tệp."), &format!("At most {most} files.")));
        }
        let disk = storage::disk(&upload.disk)?;
        let held = stored_paths(current.and_then(|data| data.get(&name)));
        let mut kept = Vec::with_capacity(items.len());
        for item in items {
            let Some(raw) = item.as_str() else {
                invalid!(name.clone() => refused);
            };
            if let Some(id) = raw.strip_prefix("upload:") {
                let Some(note) = staged_note(&disk, id, &panel.id, user_id).await? else {
                    invalid!(name.clone() => refused);
                };
                let ext = extension(&note.mime).filter(|_| accept.contains(&note.mime));
                let (Some(ext), true) = (ext, note.resource == slug && note.field == name) else {
                    invalid!(name.clone() => refused);
                };
                let path = format!("{}/{}.{ext}", directory(upload, slug, &name), laravel::str::random(40));
                changes.copies.push((disk.clone(), id.to_owned(), path.clone()));
                kept.push(path);
            } else if held.iter().any(|path| path == raw) && !kept.iter().any(|path| path == raw) {
                kept.push(raw.to_owned());
            } else {
                invalid!(name.clone() => refused);
            }
        }
        for path in held.into_iter().filter(|path| !kept.contains(path)) {
            if owned(upload, slug, &name, &path) {
                changes.removed.push((disk.clone(), path));
            }
        }
        let value = if *multiple {
            Value::Array(kept.into_iter().map(Value::String).collect())
        } else {
            kept.pop().map_or(Value::Null, Value::String)
        };
        values.insert(name, value);
    }
    if !values.is_empty() {
        request.transform_input(move |input| {
            for (name, value) in &values {
                input.insert(name.clone(), value.clone());
            }
        });
    }
    Ok(changes)
}

impl FileChanges {
    /// Copies the staged files to their folder, before the record is written.
    pub(crate) async fn copy(&self) -> laravel::Result<()> {
        for (disk, id, path) in &self.copies {
            disk.copy(&staged_path(id), path).await?;
        }
        Ok(())
    }

    /// After the write: on success the staged copies and the files the record no longer holds go; on
    /// failure the new copies go. A file that cannot be removed is reported, not fatal.
    pub(crate) async fn finish(self, kept: bool) {
        let mut gone = Vec::new();
        for (disk, id, path) in self.copies {
            if kept {
                gone.push((disk.clone(), staged_path(&id)));
                gone.push((disk, note_path(&id)));
            } else {
                gone.push((disk, path));
            }
        }
        if kept {
            gone.extend(self.removed);
        }
        remove(gone).await;
    }
}

/// Removes the files of the `FileUpload` fields of records deleted for good.
pub(crate) async fn forget(slug: &str, fields: &[FieldSpec], records: &[Map<String, Value>]) {
    let mut gone = Vec::new();
    for field in fields {
        let Some(upload) = &field.upload else { continue };
        let Ok(disk) = storage::disk(&upload.disk) else {
            continue;
        };
        for data in records {
            for path in stored_paths(data.get(&field.schema.name)) {
                if owned(upload, slug, &field.schema.name, &path) {
                    gone.push((disk.clone(), path));
                }
            }
        }
    }
    remove(gone).await;
}

async fn remove(files: Vec<(Disk, String)>) {
    for (disk, path) in files {
        if let Err(error) = disk.delete(&path).await {
            tracing::warn!(%path, %error, "Tinoleaf could not remove a file");
        }
    }
}

/// The first path of a file column, for a table cell: a cell holds one value, not a list.
pub(crate) fn first_path(value: &Value) -> Value {
    stored_paths(Some(value))
        .into_iter()
        .next()
        .map_or(Value::Null, Value::String)
}
