use laravel::Application;
use laravel::foundation::ApplicationBuilder;

/// Create a fresh application for tests, reading `.env.testing` or `.env` with the overrides below.
pub fn create() -> Application {
    configure().create()
}

fn test_database_envs() -> (String, String) {
    match std::env::var("TINOLEAF_TEST_DATABASE_URL")
        .ok()
        .filter(|v| !v.is_empty())
    {
        Some(url) => {
            let connection = std::env::var("TINOLEAF_TEST_DB_CONNECTION")
                .ok()
                .filter(|v| !v.is_empty())
                .unwrap_or_else(|| {
                    if url.starts_with("mysql:") || url.starts_with("mariadb:") {
                        "mysql".to_owned()
                    } else if url.starts_with("postgres:") || url.starts_with("postgresql:") {
                        "pgsql".to_owned()
                    } else {
                        "sqlite".to_owned()
                    }
                });
            (connection, url)
        }
        None => (
            "sqlite".to_owned(),
            "sqlite://storage/app/testing.sqlite?mode=rwc".to_owned(),
        ),
    }
}

pub fn configure() -> ApplicationBuilder {
    let (db_connection, database_url) = test_database_envs();
    crate::configure()
        .for_testing(env!("CARGO_MANIFEST_DIR"))
        .with_envs([
            ("APP_ENV", "testing".to_owned()),
            ("APP_DEBUG", "true".to_owned()),
            ("BCRYPT_ROUNDS", "4".to_owned()),
            ("BROADCAST_CONNECTION", "discard".to_owned()),
            ("CACHE_STORE", "memory".to_owned()),
            ("DB_CONNECTION", db_connection),
            ("DATABASE_URL", database_url),
            ("FEATURE_STORE", "memory".to_owned()),
            ("INERTIA_SSR", "false".to_owned()),
            ("MAIL_MAILER", "log".to_owned()),
            ("OTEL_SDK_DISABLED", "true".to_owned()),
            ("QUEUE_CONNECTION", "sync".to_owned()),
            ("SEARCH_ENGINE", "database".to_owned()),
            ("SESSION_DRIVER", "memory".to_owned()),
            ("SMS_SENDER", "log".to_owned()),
            ("WORKFLOW_STORE", "memory".to_owned()),
        ])
        .refresh_database()
}
