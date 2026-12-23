//! `_uploads` and `_files`: a file is read from its bytes, staged for the user who sent it, saved on a
//! record only from that user's staging or the record's own paths, and sent back only to users who may
//! view the record, with headers that keep it from running.

mod common;

use common::{TestRenderer, User, user};
use laravel::db::{Builder, Json};
use laravel::http::client::Attachment;
use laravel::model::{create, model};
use laravel::testing::TestResponse;
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use laravel::validation::Sometimes;
use serde_json::{Value, json};
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

#[model]
pub struct Album {
    pub id: u64,
    pub title: String,
    pub cover: Option<String>,
    pub scans: Json<Vec<String>>,
    pub owner_id: u64,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[laravel::input(fills = Album)]
#[validate(authenticated)]
pub struct NewAlbum {
    #[validate(required)]
    pub title: String,
    pub cover: Option<String>,
    #[fill(skip)]
    #[serde(default)]
    pub scans: Vec<String>,
    #[validate(required)]
    pub owner_id: u64,
}

#[laravel::input(fills = Album)]
#[validate(authenticated)]
pub struct EditAlbum {
    pub title: Sometimes<String>,
    pub cover: Sometimes<Option<String>>,
    #[fill(skip)]
    pub scans: Sometimes<Vec<String>>,
}

struct AlbumResource;

impl Resource for AlbumResource {
    type Model = Album;
    type User = User;
    type CreateInput = NewAlbum;
    type UpdateInput = EditAlbum;
    const SLUG: &'static str = "albums";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "album"
    }
    fn plural_label() -> &'static str {
        "Album"
    }
    fn table(table: Table<Album>) -> Table<Album> {
        table
            .column(TextColumn::make(Album::title).label("Tên"))
            .column(ImageColumn::make(Album::cover).label("Bìa"))
    }
    fn form(form: Form<Album>) -> Form<Album> {
        form.field(TextInput::make(Album::title).label("Tên").required())
            .field(FileUpload::make(Album::cover).label("Bìa").image().max_kb(64))
            .field(
                FileUpload::make(Album::scans)
                    .label("Bản quét")
                    .multiple()
                    .max_files(2)
                    .accepted_types(["application/pdf", "image/png"])
                    .directory("albums/scans"),
            )
    }
    /// Each user sees only their own albums.
    fn query(user: &User) -> Builder<Album> {
        Album::query().filter(Album::owner_id.eq(user.id))
    }
    fn can_view_any(user: &User) -> bool {
        user.role != "viewer"
    }
    fn can_view(_user: &User, _record: &Album) -> bool {
        true
    }
    fn can_create(user: &User) -> bool {
        user.role == "admin"
    }
    fn can_update(user: &User, record: &Album) -> bool {
        record.owner_id == user.id
    }
    fn can_delete(_user: &User, _record: &Album) -> bool {
        true
    }
    async fn create(input: NewAlbum) -> laravel::Result<Album> {
        let scans = Json(input.scans.clone());
        create!(Album { scans: scans, ..input }).await
    }
    async fn update(mut record: Album, input: EditAlbum) -> laravel::Result<Album> {
        if let Some(scans) = input.scans.present().cloned() {
            laravel::model::update!(record { scans: Json(scans) }).await?;
        }
        laravel::model::update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: Album) -> laravel::Result<()> {
        record.delete().await
    }
}

fn panel() -> Panel<User> {
    Panel::make("admin")
        .access(common::can_use_panel)
        .resource::<AlbumResource>()
}

fn app() -> Application {
    common::configure_with(TinoleafServiceProvider::<TestRenderer>::new().panel(panel)).create()
}

/// A PNG header of `width` × `height`: enough for the type and size checks.
fn png(width: u32, height: u32) -> Vec<u8> {
    let mut bytes = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR".to_vec();
    bytes.extend_from_slice(&width.to_be_bytes());
    bytes.extend_from_slice(&height.to_be_bytes());
    bytes.extend_from_slice(&[8, 6, 0, 0, 0, 0, 0, 0, 0]);
    bytes
}

const PDF: &[u8] = b"%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n";

async fn stage(app: &Application, user: &User, path: &str, bytes: Vec<u8>, name: &str) -> TestResponse {
    app.post(path)
        .header("accept", "application/json")
        .attach("file", Attachment::from_data(bytes, name))
        .acting_as(user)
        .await
}

async fn staged(app: &Application, user: &User, field: &str, bytes: Vec<u8>) -> String {
    let response = stage(app, user, &format!("/admin/_uploads/albums/{field}"), bytes, "a.png").await;
    response.assert_ok();
    response.json()["value"].as_str().unwrap().to_owned()
}

async fn get(app: &Application, user: &User, path: &str) -> TestResponse {
    app.get(path).header("accept", "application/json").acting_as(user).await
}

async fn send(app: &Application, user: &User, method: &str, path: &str, body: Value) -> TestResponse {
    let request = match method {
        "POST" => app.post(path),
        _ => app.patch(path),
    };
    request
        .header("accept", "application/json")
        .json(body)
        .acting_as(user)
        .await
}

fn header(response: &TestResponse, name: &str) -> String {
    response.header(name).unwrap_or_default().to_owned()
}

#[laravel::test(app = app)]
async fn an_image_goes_through_staging_to_the_record_and_back(app: Application) {
    let disk = laravel::storage::manager().fake("local").unwrap();
    let owner = user("admin").await;
    let response = stage(
        &app,
        &owner,
        "/admin/_uploads/albums/cover",
        png(640, 480),
        "bìa \"mới\".png",
    )
    .await;
    response.assert_ok();
    common::assert_schema("FileItem", &response.json());
    let value = response.json()["value"].as_str().unwrap().to_owned();
    let id = value.strip_prefix("upload:").unwrap().to_owned();
    assert_eq!(id.len(), 32);
    assert_eq!(response.json()["url"], format!("/admin/_uploads/{id}"));
    assert_eq!(response.json()["mime"], "image/png");

    let preview = get(&app, &owner, &format!("/admin/_uploads/{id}")).await;
    preview.assert_ok();
    assert_eq!(header(&preview, "content-type"), "image/png");
    assert_eq!(header(&preview, "x-content-type-options"), "nosniff");
    assert!(header(&preview, "content-security-policy").contains("sandbox"));
    assert!(header(&preview, "content-disposition").starts_with("inline"));

    let saved = send(
        &app,
        &owner,
        "POST",
        "/admin/_records/albums",
        json!({"title": "Tết", "cover": value, "owner_id": owner.id}),
    )
    .await;
    saved.assert_status(201);
    let key = saved.json()["key"].as_str().unwrap().to_owned();
    let record = get(&app, &owner, &format!("/admin/_records/albums/{key}")).await;
    common::assert_schema("Record", &record.json());
    let path = record.json()["data"]["cover"].as_str().unwrap().to_owned();
    assert!(
        path.starts_with("tinoleaf/albums/cover/") && path.ends_with(".png"),
        "{path}"
    );
    let url = format!("/admin/_files/albums/{key}/cover");
    assert_eq!(record.json()["files"]["cover"][0]["url"], url);
    assert_eq!(record.json()["files"]["cover"][0]["value"], path);

    let file = get(&app, &owner, &url).await;
    file.assert_ok();
    assert_eq!(file.text(), String::from_utf8_lossy(&png(640, 480)));
    assert!(header(&file, "content-disposition").starts_with("inline"));
    assert!(header(&file, "content-security-policy").contains("sandbox"));
    disk.assert_exists(&path).await;
    // The staged copy and its note are gone, so the id cannot be used twice.
    disk.assert_missing(&format!("tinoleaf-staging/{id}")).await;
    get(&app, &owner, &format!("/admin/_uploads/{id}"))
        .await
        .assert_status(404);

    let rows = get(&app, &owner, "/admin/_rows/albums").await;
    assert_eq!(rows.json()["data"][0]["media"]["cover"], url);
    assert_eq!(rows.json()["data"][0]["cover"], path);
}

#[laravel::test(app = app)]
async fn scripts_and_disguises_are_refused(app: Application) {
    let _disk = laravel::storage::manager().fake("local").unwrap();
    let owner = user("admin").await;
    let cover = "/admin/_uploads/albums/cover";
    let svg = b"<svg xmlns=\"http://www.w3.org/2000/svg\"><script>alert(1)</script></svg>".to_vec();
    stage(&app, &owner, cover, svg.clone(), "avatar.png")
        .await
        .assert_status(415);
    stage(&app, &owner, "/admin/_uploads/albums/scans", svg, "scan.pdf")
        .await
        .assert_status(415);
    let html = b"<!DOCTYPE html><html><body><script>alert(1)</script></body></html>".to_vec();
    stage(&app, &owner, cover, html, "a.png").await.assert_status(415);
    stage(&app, &owner, cover, PDF.to_vec(), "a.png")
        .await
        .assert_status(415);
    let large = [png(10, 10), vec![0; 70 * 1024]].concat();
    stage(&app, &owner, cover, large, "a.png").await.assert_status(413);
    let response = stage(&app, &owner, cover, png(9000, 10), "a.png").await;
    response.assert_status(422);
    assert!(response.json()["errors"]["file"].is_array());
    let missing = app
        .post(cover)
        .header("accept", "application/json")
        .attach("other", Attachment::from_data(png(1, 1), "a.png"))
        .acting_as(&owner)
        .await;
    missing.assert_status(422);
    stage(&app, &owner, "/admin/_uploads/albums/title", png(1, 1), "a.png")
        .await
        .assert_status(404);
    stage(&app, &owner, "/admin/_uploads/nope/cover", png(1, 1), "a.png")
        .await
        .assert_status(404);
}

#[laravel::test(app = app)]
async fn a_record_takes_only_its_users_staging_or_its_own_paths(app: Application) {
    let _disk = laravel::storage::manager().fake("local").unwrap();
    let owner = user("admin").await;
    let other = user("admin").await;
    let theirs = staged(&app, &other, "cover", png(1, 1)).await;
    let scan = staged(&app, &owner, "scans", png(1, 1)).await;
    let mine = staged(&app, &owner, "cover", png(2, 2)).await;
    let elsewhere = send(
        &app,
        &other,
        "POST",
        "/admin/_records/albums",
        json!({"title": "B", "cover": theirs, "owner_id": other.id}),
    )
    .await;
    elsewhere.assert_status(201);
    let their_key = elsewhere.json()["key"].as_str().unwrap().to_owned();
    let their_path = get(&app, &other, &format!("/admin/_records/albums/{their_key}"))
        .await
        .json()["data"]["cover"]
        .as_str()
        .unwrap()
        .to_owned();

    for cover in [
        json!(theirs),
        json!(scan),
        json!("upload:00000000000000000000000000000000"),
        json!("../../.env"),
        json!(their_path),
        json!([mine.clone()]),
        json!(12),
    ] {
        let response = send(
            &app,
            &owner,
            "POST",
            "/admin/_records/albums",
            json!({"title": "A", "cover": cover.clone(), "owner_id": owner.id}),
        )
        .await;
        response.assert_status(422);
        assert!(response.json()["errors"]["cover"].is_array(), "{cover}");
    }
    let too_many = json!([
        scan.clone(),
        staged(&app, &owner, "scans", png(1, 1)).await,
        staged(&app, &owner, "scans", png(1, 1)).await
    ]);
    send(
        &app,
        &owner,
        "POST",
        "/admin/_records/albums",
        json!({"title": "A", "scans": too_many, "owner_id": owner.id}),
    )
    .await
    .assert_status(422);
    assert_eq!(Album::query().count().await.unwrap(), 1);

    // The rejected uploads are still the owner's to use.
    let saved = send(
        &app,
        &owner,
        "POST",
        "/admin/_records/albums",
        json!({"title": "A", "cover": mine, "owner_id": owner.id}),
    )
    .await;
    saved.assert_status(201);
    let key = saved.json()["key"].as_str().unwrap().to_owned();
    let path = get(&app, &owner, &format!("/admin/_records/albums/{key}")).await.json()["data"]["cover"]
        .as_str()
        .unwrap()
        .to_owned();
    // Keeping the record's own path is fine; another record's path is not.
    send(
        &app,
        &owner,
        "PATCH",
        &format!("/admin/_records/albums/{key}"),
        json!({"title": "A2", "cover": path}),
    )
    .await
    .assert_ok();
    send(
        &app,
        &owner,
        "PATCH",
        &format!("/admin/_records/albums/{key}"),
        json!({"cover": their_path}),
    )
    .await
    .assert_status(422);
}

#[laravel::test(app = app)]
async fn files_follow_the_record_policy(app: Application) {
    let _disk = laravel::storage::manager().fake("local").unwrap();
    let owner = user("admin").await;
    let other = user("admin").await;
    let viewer = user("viewer").await;
    let cover = staged(&app, &owner, "cover", png(1, 1)).await;
    let id = cover.strip_prefix("upload:").unwrap().to_owned();
    get(&app, &other, &format!("/admin/_uploads/{id}"))
        .await
        .assert_status(404);
    let key = send(
        &app,
        &owner,
        "POST",
        "/admin/_records/albums",
        json!({"title": "A", "cover": cover, "owner_id": owner.id}),
    )
    .await
    .json()["key"]
        .as_str()
        .unwrap()
        .to_owned();
    let url = format!("/admin/_files/albums/{key}/cover");
    get(&app, &owner, &url).await.assert_ok();
    get(&app, &other, &url).await.assert_status(404);
    get(&app, &viewer, &url).await.assert_status(403);
    get(&app, &owner, &format!("{url}?index=1")).await.assert_status(404);
    get(&app, &owner, &format!("/admin/_files/albums/{key}/title"))
        .await
        .assert_status(404);
    app.get(&url)
        .header("accept", "application/json")
        .await
        .assert_status(401);

    // A path the app or an import wrote is never sent, even on the record.
    laravel::storage::disk("local")
        .unwrap()
        .put("tinoleaf/x.png", png(1, 1))
        .await
        .unwrap();
    let stem = "A".repeat(40);
    for odd in [
        "tinoleaf/albums/cover/../../../.env".to_owned(),
        format!("tinoleaf/albums/cover/{stem}.png/../../x.png"),
    ] {
        let album = create!(Album {
            title: "Lạ".to_owned(),
            cover: Some(odd.clone()),
            scans: Json(Vec::new()),
            owner_id: owner.id,
        })
        .await
        .unwrap();
        get(&app, &owner, &format!("/admin/_files/albums/{}/cover", album.id))
            .await
            .assert_status(404);
    }

    // Uploading needs create, or update of the named record.
    stage(&app, &viewer, "/admin/_uploads/albums/cover", png(1, 1), "a.png")
        .await
        .assert_status(403);
    let staff = user("staff").await;
    stage(&app, &staff, "/admin/_uploads/albums/cover", png(1, 1), "a.png")
        .await
        .assert_status(403);
    stage(
        &app,
        &other,
        &format!("/admin/_uploads/albums/cover?record={key}"),
        png(1, 1),
        "a.png",
    )
    .await
    .assert_status(404);
    stage(
        &app,
        &owner,
        &format!("/admin/_uploads/albums/cover?record={key}"),
        png(1, 1),
        "a.png",
    )
    .await
    .assert_ok();
}

#[laravel::test(app = app)]
async fn documents_download_and_old_files_go(app: Application) {
    let disk = laravel::storage::manager().fake("local").unwrap();
    let owner = user("admin").await;
    let pdf = app
        .post("/admin/_uploads/albums/scans")
        .header("accept", "application/json")
        .attach("file", Attachment::from_data(PDF.to_vec(), "hoá đơn.pdf"))
        .acting_as(&owner)
        .await;
    pdf.assert_ok();
    let pdf = pdf.json()["value"].as_str().unwrap().to_owned();
    let image = staged(&app, &owner, "scans", png(3, 3)).await;
    let cover = staged(&app, &owner, "cover", png(1, 1)).await;
    let saved = send(
        &app,
        &owner,
        "POST",
        "/admin/_records/albums",
        json!({"title": "A", "cover": cover, "scans": [pdf, image], "owner_id": owner.id}),
    )
    .await;
    saved.assert_status(201);
    let key = saved.json()["key"].as_str().unwrap().to_owned();
    let record = get(&app, &owner, &format!("/admin/_records/albums/{key}")).await.json();
    let scans: Vec<String> = serde_json::from_value(record["data"]["scans"].clone()).unwrap();
    assert!(
        scans[0].starts_with("albums/scans/") && scans[0].ends_with(".pdf"),
        "{scans:?}"
    );
    assert_eq!(
        record["files"]["scans"][1]["url"],
        format!("/admin/_files/albums/{key}/scans?index=1")
    );

    let download = get(&app, &owner, &format!("/admin/_files/albums/{key}/scans")).await;
    download.assert_ok();
    assert_eq!(header(&download, "content-type"), "application/pdf");
    assert!(header(&download, "content-disposition").starts_with("attachment"));
    assert_eq!(header(&download, "x-content-type-options"), "nosniff");
    let shown = get(&app, &owner, &format!("/admin/_files/albums/{key}/scans?index=1")).await;
    assert!(header(&shown, "content-disposition").starts_with("inline"));
    get(&app, &owner, &format!("/admin/_files/albums/{key}/scans?index=2"))
        .await
        .assert_status(404);

    // Dropping a scan and replacing the cover removes those files once the record is saved.
    let old_cover = record["data"]["cover"].as_str().unwrap().to_owned();
    let new_cover = staged(&app, &owner, "cover", png(4, 4)).await;
    send(
        &app,
        &owner,
        "PATCH",
        &format!("/admin/_records/albums/{key}"),
        json!({"cover": new_cover, "scans": [scans[1].clone()]}),
    )
    .await
    .assert_ok();
    disk.assert_missing(&old_cover).await;
    disk.assert_missing(&scans[0]).await;
    disk.assert_exists(&scans[1]).await;

    // Deleting the record for good removes its files.
    let kept = get(&app, &owner, &format!("/admin/_records/albums/{key}")).await.json();
    let cover_now = kept["data"]["cover"].as_str().unwrap().to_owned();
    app.delete(format!("/admin/_records/albums/{key}"))
        .header("accept", "application/json")
        .acting_as(&owner)
        .await
        .assert_status(204);
    disk.assert_missing(&cover_now).await;
    disk.assert_missing(&scans[1]).await;
}

#[laravel::test(app = app)]
async fn staged_files_no_record_took_are_pruned(app: Application) {
    let disk = laravel::storage::manager().fake("local").unwrap();
    let owner = user("admin").await;
    let fresh = staged(&app, &owner, "cover", png(1, 1)).await;
    let fresh = fresh.strip_prefix("upload:").unwrap().to_owned();
    let old = "B".repeat(32);
    let at = Timestamp::now().as_second() - 7 * 3600;
    disk.put(&format!("tinoleaf-staging/{old}"), png(1, 1)).await.unwrap();
    disk.put(
        &format!("tinoleaf-staging/{old}.json"),
        serde_json::to_vec(&json!({ "at": at })).unwrap(),
    )
    .await
    .unwrap();

    app.command("tinoleaf:prune-uploads --hours=1")
        .await
        .assert_exit_code(1)
        .assert_error_output_contains("--hours");
    app.command("tinoleaf:prune-uploads").await.assert_successful();
    disk.assert_missing(&format!("tinoleaf-staging/{old}")).await;
    disk.assert_missing(&format!("tinoleaf-staging/{old}.json")).await;
    disk.assert_exists(&format!("tinoleaf-staging/{fresh}")).await;
    disk.assert_exists(&format!("tinoleaf-staging/{fresh}.json")).await;
}

fn app_with_content_sources() -> Application {
    let provider = TinoleafServiceProvider::<TestRenderer>::new()
        .panel(|| panel().content_sources(ContentSources::new().connect("wss://chat.example.com").frame("blob:")));
    common::configure_with(provider).create()
}

#[laravel::test(app = app_with_content_sources)]
async fn content_sources_reach_pages_and_errors_but_not_files(app: Application) {
    let _disk = laravel::storage::manager().fake("local").unwrap();
    let owner = user("admin").await;
    let value = staged(&app, &owner, "cover", png(64, 64)).await;
    let id = value.strip_prefix("upload:").unwrap();

    let shell = app.get("/admin").await;
    shell.assert_ok();
    let missing = get(&app, &owner, "/admin/_nothing").await;
    missing.assert_status(404);
    let signed_out = app.get("/admin/_me").header("accept", "application/json").await;
    signed_out.assert_status(401);
    let wrong_method = app.put("/admin/_me").acting_as(&owner).await;
    wrong_method.assert_status(405);
    for response in [&shell, &missing, &signed_out, &wrong_method] {
        let policy = header(response, "content-security-policy");
        assert!(
            policy.contains("connect-src 'self' wss://chat.example.com;"),
            "{policy}"
        );
        assert!(policy.contains("frame-src 'self' blob:"), "{policy}");
        for kept in ["script-src 'self';", "style-src 'self';", "frame-ancestors 'none';"] {
            assert!(policy.contains(kept), "{policy}");
        }
    }

    let file = get(&app, &owner, &format!("/admin/_uploads/{id}")).await;
    file.assert_ok();
    let policy = header(&file, "content-security-policy");
    assert!(
        policy.contains("sandbox") && !policy.contains("chat.example.com"),
        "{policy}"
    );
}

#[test]
fn panel_check_refuses_content_sources_with_bad_syntax() {
    for bad in ["", "self", "https:; script-src *", "'unsafe-inline'"] {
        let error = panel()
            .content_sources(ContentSources::new().connect(bad))
            .check()
            .expect_err(bad)
            .to_string();
        assert!(error.contains("content_sources: "), "{error}");
    }
}
