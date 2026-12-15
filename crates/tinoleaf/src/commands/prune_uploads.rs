//! `tinoleaf:prune-uploads [--hours=6] [--disk=local]`: removes the files of `FileUpload` fields that
//! were staged and never saved on a record. Schedule it daily, once for each disk the fields use.

use std::time::UNIX_EPOCH;

use laravel::console::{Console, command};
use laravel::storage::Disk;
use laravel::stream::TryStreamExt;
use laravel::time::Timestamp;
use serde_json::Value;

use super::Lang;
use crate::http::uploads::STAGING;

/// Remove staged uploads that no record took.
#[command("tinoleaf:prune-uploads")]
pub async fn prune_uploads(
    /// Hours after which a staged file goes; at least 2, the time a form may still use it.
    #[arg(long, default_value_t = 6)]
    hours: u32,
    /// The disk of the file fields.
    #[arg(long, default_value = "local")]
    disk: String,
    /// Language of the messages.
    #[arg(long, value_enum, default_value_t = Lang::Vi)]
    lang: Lang,
    console: &mut Console,
) -> laravel::Result<u8> {
    if hours < 2 {
        console.error(lang.pick(
            "--hours phải từ 2 trở lên: một tệp tạm còn dùng được trong 2 giờ.",
            "--hours must be 2 or more: a staged file can still be used for 2 hours.",
        ));
        return Ok(1);
    }
    let store = laravel::storage::disk(&disk)?;
    let cutoff = Timestamp::now().as_second() - i64::from(hours) * 3600;
    let mut removed = 0;
    if store.directory_exists(STAGING).await? {
        let paths: Vec<String> = store.files(STAGING).try_collect().await?;
        let mut ids: Vec<&str> = paths
            .iter()
            .map(|path| path.strip_suffix(".json").unwrap_or(path))
            .collect();
        ids.sort_unstable();
        ids.dedup();
        for id in ids {
            let note = format!("{id}.json");
            if staged_at(&store, id, &note).await? < cutoff {
                for path in [id, note.as_str()] {
                    if store.exists(path).await? {
                        store.delete(path).await?;
                    }
                }
                removed += 1;
            }
        }
    }
    console.info(match lang {
        Lang::Vi => format!("Đã xoá {removed} tệp tạm cũ hơn {hours} giờ trên đĩa {disk}."),
        Lang::En => format!("Removed {removed} staged files older than {hours} hours from the {disk} disk."),
    });
    Ok(0)
}

/// When a file was staged: its note's time, else the time the file or its note was last written.
async fn staged_at(store: &Disk, id: &str, note: &str) -> laravel::Result<i64> {
    if let Ok(value) = store.json::<Value>(note).await
        && let Some(at) = value["at"].as_i64()
    {
        return Ok(at);
    }
    let path = if store.exists(id).await? { id } else { note };
    let modified = store.last_modified(path).await?;
    Ok(modified
        .and_then(|at| at.duration_since(UNIX_EPOCH).ok())
        .and_then(|age| i64::try_from(age.as_secs()).ok())
        .unwrap_or(0))
}
