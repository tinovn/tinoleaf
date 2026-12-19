//! Điểm cuối chọn "Cửa hàng làm việc" của Shop theo hợp đồng `context_picker` (schema v1.13):
//! - `GET /shop/working-store` → `200 ContextChoices`
//! - `PUT /shop/working-store` thân `{ "value": string | null }` → `204`, hoặc `422 { message }` khi sai giá trị.

use laravel::auth::Auth;
use laravel::http::{Json, Request, StatusCode};
use serde_json::{Map, Value};
use tinoleaf::{ContextChoices, ContextOption};

use crate::models::User;
use crate::policies::AdminPolicy;

const SESSION_KEY: &str = "shop.working_store";
const ALL_LABEL: &str = "Tất cả cửa hàng";
const STORES: [(&str, &str, &str); 3] = [
    ("quan-1", "Cửa hàng Quận 1", "Chi nhánh chính"),
    ("quan-3", "Cửa hàng Quận 3", "Bán mang đi"),
    ("thu-duc", "Cửa hàng Thủ Đức", "Bếp trung tâm"),
];

fn store_options() -> Vec<ContextOption> {
    STORES
        .iter()
        .map(|&(value, label, note)| ContextOption::new(value, label).note(note))
        .collect()
}

fn is_valid_store(value: &str) -> bool {
    STORES.iter().any(|&(id, _, _)| id == value)
}

async fn ensure_admin(auth: &Auth<User>) -> laravel::Result<User> {
    let user = auth
        .user()
        .await?
        .ok_or_else(|| laravel::abort_with(StatusCode::UNAUTHORIZED, "Unauthenticated."))?;
    if !AdminPolicy::view_panel(&user) || !AdminPolicy::login_guard(&user) {
        return Err(laravel::abort_with(
            StatusCode::FORBIDDEN,
            "This action is unauthorized.",
        ));
    }
    Ok(user)
}

fn invalid_store() -> laravel::Error {
    laravel::abort_with(StatusCode::UNPROCESSABLE_ENTITY, "Cửa hàng làm việc không hợp lệ.")
}

pub async fn show(auth: Auth<User>, request: Request) -> laravel::Result<Json<ContextChoices>> {
    let _user = ensure_admin(&auth).await?;
    let session = request.session()?;
    let selected = session.get::<String>(SESSION_KEY).filter(|val| is_valid_store(val));
    Ok(Json(ContextChoices {
        value: selected,
        all_label: Some(ALL_LABEL.to_owned()),
        options: store_options(),
    }))
}

pub async fn update(auth: Auth<User>, request: Request) -> laravel::Result<StatusCode> {
    let _user = ensure_admin(&auth).await?;
    let raw: Map<String, Value> = request.json().map_err(|_| invalid_store())?;
    if raw.len() != 1 {
        return Err(invalid_store());
    }
    let session = request.session()?;
    match raw.get("value") {
        Some(Value::Null) => {
            session.forget(SESSION_KEY);
            Ok(StatusCode::NO_CONTENT)
        }
        Some(Value::String(id)) if is_valid_store(id) => {
            session.put(SESSION_KEY, id.clone());
            Ok(StatusCode::NO_CONTENT)
        }
        _ => Err(invalid_store()),
    }
}
