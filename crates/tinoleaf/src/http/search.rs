//! `_search`: panel-wide search (`schema/v1/http-contract.md` §4, §5). Only resources that declare
//! `globally_searchable_columns` and that the user may list take part; each is searched through
//! `R::query(user)` without the trash, at most [`PER_RESOURCE`] records each and [`MAX_HITS`] in all.
//! Every `href` leads to a page the user may open: the view page, else the edit page, else the list
//! filtered by the same words.

use laravel::auth::{Auth, Authenticatable};
use laravel::http::{Json, Request};
use laravel::model::Model;
use laravel::rate_limit::{self, Limit};
use laravel::time::ToSpan;
use laravel::validation::invalid;
use std::sync::Arc;

use super::record_title::record_titles;
use super::support::{current_user, fields_and_key};
use super::trash;
use crate::i18n::Text;
use crate::panel::Panel;
use crate::resource::Resource;
use crate::schema::{GlobalSearchHit, GlobalSearchResponse};
use crate::search::{self, MAX_QUERY_CHARS, qualified};

/// Records taken from one resource.
const PER_RESOURCE: u64 = 5;
/// Hits in one response, the schema's `maxItems`.
pub(crate) const MAX_HITS: usize = 20;

#[laravel::query]
pub(crate) struct SearchQuery {
    #[default]
    pub q: String,
}

/// Searches of one user: typing sends one request per pause, so 60 a minute is generous for a person.
fn limit() -> Limit {
    Limit::per(60, 1.minutes())
}

pub(crate) async fn show<U: Authenticatable>(
    auth: Auth<U>,
    panel: Arc<Panel<U>>,
    request: Request,
) -> laravel::Result<Json<GlobalSearchResponse>> {
    let user = current_user(&auth).await?;
    let id = super::auth::auth_id_text(&user)?;
    rate_limit::attempt(&format!("tinoleaf:{}:search:{id}", panel.id), limit()).await??;
    let query: SearchQuery = request.query().await?;
    let q = query.q.trim();
    if q.chars().count() > MAX_QUERY_CHARS {
        invalid!(q => Text::SearchTooLong.get(panel.locale));
    }
    let mut hits = Vec::new();
    if q.is_empty() {
        return Ok(Json(GlobalSearchResponse { hits }));
    }
    for resource in panel.resources() {
        if hits.len() >= MAX_HITS {
            break;
        }
        if resource.globally_searchable_columns().is_empty() || !resource.can_view_any(&user) {
            continue;
        }
        hits.extend(resource.global_search(&panel, &user, q).await?);
    }
    hits.truncate(MAX_HITS);
    Ok(Json(GlobalSearchResponse { hits }))
}

/// The records of `R` matching `q` on its globally searchable columns, as hits.
pub(crate) async fn hits<R: Resource>(
    panel: &Panel<R::User>,
    user: &R::User,
    q: &str,
) -> laravel::Result<Vec<GlobalSearchHit>> {
    let path = panel.path.as_str();
    let columns: Vec<&'static str> = R::globally_searchable_columns()
        .iter()
        .map(|column| column.name())
        .collect();
    let Some(condition) = search::condition::<R::Model>(&columns, q)? else {
        return Ok(Vec::new());
    };
    let table = <R::Model as Model>::META.table;
    let models = trash::live::<R>(user)
        .filter(condition)
        .order_by(laravel::db::col(qualified(table, columns[0])).asc())
        .limit(PER_RESOURCE)
        .get()
        .await?;
    let table_spec = R::table(crate::table::Table::new()).into_spec();
    let masked_columns: Vec<(&'static str, crate::vn_rules::MaskMode)> = table_spec
        .columns
        .iter()
        .filter(|col| col.relation.is_none())
        .filter_map(|col| Some((col.source, col.mask?)))
        .collect();
    let has_view_page = !R::infolist(crate::infolist::Infolist::new()).into_spec().is_empty();
    let titles = record_titles::<R>(panel, user, &models).await?;
    models
        .iter()
        .zip(titles)
        .map(|(model, mut hit_title)| {
            let (fields, key) = fields_and_key(model, <R::Model as Model>::META.key.name())?;
            let viewable = R::can_view(user, model);
            let segment = encode_query(&key);
            let href = if viewable && has_view_page {
                format!("{path}/{}/{segment}", R::SLUG)
            } else if viewable && R::can_update(user, model) {
                format!("{path}/{}/{segment}/edit", R::SLUG)
            } else {
                format!("{path}/{}?q={}", R::SLUG, encode_query(q))
            };
            let mut hit_subtitle = R::global_search_subtitle(model).filter(|subtitle| !subtitle.is_empty());
            for (source, mode) in &masked_columns {
                if let Some(serde_json::Value::String(raw)) = fields.get(*source)
                    && !raw.is_empty()
                {
                    let masked = mode.apply(raw);
                    if hit_title.contains(raw.as_str()) {
                        hit_title = hit_title.replace(raw.as_str(), &masked);
                    }
                    if let Some(sub) = &mut hit_subtitle
                        && sub.contains(raw.as_str())
                    {
                        *sub = sub.replace(raw.as_str(), &masked);
                    }
                }
            }
            Ok(GlobalSearchHit {
                resource: R::SLUG.to_owned(),
                resource_label: R::plural_label().to_owned(),
                icon: Some(R::ICON),
                key,
                title: hit_title,
                subtitle: hit_subtitle,
                href,
            })
        })
        .collect()
}

/// `text` as a query string value or a path segment: unreserved characters kept, every other byte
/// percent-encoded.
fn encode_query(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for byte in text.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'.' | b'_' | b'~') {
            out.push(char::from(byte));
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::encode_query;

    #[test]
    fn a_query_is_percent_encoded() {
        assert_eq!(encode_query("bánh kem&x=1"), "b%C3%A1nh%20kem%26x%3D1");
    }
}
