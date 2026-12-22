use std::sync::OnceLock;

use laravel::container::{Container, Registrar};
use laravel::foundation::{ApplicationBuilder, ServiceProvider};
use laravel::{Application, inertia, model};
use tinoleaf::{Panel, TinoleafServiceProvider};
use tinoleaf_react::React;

use crate::config::admin::Admin;
use crate::http::middleware::{HandleInertiaRequests, example_middleware};
use crate::models::User;
use crate::routes;

laravel::db::migrations!(fn migrations = "database/migrations");

/// Registers Tinoleaf's two panels with optional `ADMIN_PATH`, `WAREHOUSE_PATH`, `ASSET_PREFIX`, `DEMO_LOGINS` and
/// `WAREHOUSE_DEMO_LOGINS` overrides from config/env, keeping `crate::admin::panel` (extracted verbatim by `site/`)
/// unchanged.
struct ShopAdminProvider(OnceLock<TinoleafServiceProvider<React>>);

impl ShopAdminProvider {
    fn new() -> Self {
        Self(OnceLock::new())
    }
}

impl ServiceProvider for ShopAdminProvider {
    fn register(&self, app: &mut Registrar) {
        let admin = app.config().section::<Admin>().clone();
        let warehouse = admin.clone();
        let provider = TinoleafServiceProvider::<React>::new()
            .panel(move || {
                let panel = configured(
                    crate::admin::panel(),
                    admin.path.as_deref(),
                    admin.asset_prefix.as_deref(),
                    admin.demo_logins.as_deref(),
                );
                with_password_reset(with_profile(panel, &admin), &admin)
            })
            .panel(move || {
                let panel = configured(
                    crate::warehouse::panel(),
                    warehouse.warehouse_path.as_deref(),
                    warehouse.asset_prefix.as_deref(),
                    warehouse.warehouse_demo_logins.as_deref(),
                );
                with_profile(panel, &warehouse)
            });
        provider.register(app);
        let _ = self.0.set(provider);
    }

    async fn boot(&self, app: &Container) -> laravel::Result<()> {
        if let Some(provider) = self.0.get() {
            provider.boot(app).await?;
        }
        Ok(())
    }
}

/// The profile page, except on a public demo (see [`crate::admin::profile`]).
fn with_profile(panel: Panel<User>, admin: &Admin) -> Panel<User> {
    match admin.public_demo() {
        true => panel,
        false => panel.profile(crate::admin::profile()),
    }
}

/// "Forgot password?" on the admin panel, except on a public demo (see [`crate::admin::password_reset`]).
fn with_password_reset(panel: Panel<User>, admin: &Admin) -> Panel<User> {
    match admin.public_demo() {
        true => panel,
        false => panel.password_reset(crate::admin::password_reset()),
    }
}

/// A panel with the path, asset prefix and demo accounts set in config, when they are set.
fn configured(
    mut panel: Panel<User>,
    path: Option<&str>,
    prefix: Option<&str>,
    demo_logins: Option<&str>,
) -> Panel<User> {
    if let Some(path) = path.filter(|s| !s.is_empty()) {
        panel = panel.path(path);
    }
    if let Some(prefix) = prefix.filter(|s| !s.is_empty()) {
        panel = panel.asset_prefix(prefix);
    }
    for entry in demo_logins.unwrap_or_default().split(';') {
        if let [label, email, password] = entry.splitn(3, '|').collect::<Vec<_>>()[..] {
            panel = panel.demo_login(label.trim(), email.trim(), password);
        }
    }
    panel
}

fn configure_base() -> ApplicationBuilder {
    Application::configure()
        .with_migrations(migrations())
        .with_schema(laravel::db::schema!("database/schema"))
        .with_auth(|auth, _| {
            auth.session::<model::Users<User>>();
        })
        .with_routing(|routing, _| {
            routing
                .web(routes::web::routes)
                .api(routes::api::routes)
                .channels(routes::channels::routes)
                .health("/up");
        })
        .with_middleware(|middleware, _| {
            middleware.trust_proxies(["127.0.0.1"]);
            middleware.web(|web| {
                web.append(inertia::middleware(HandleInertiaRequests))
                    .append(example_middleware);
            });
        })
}

pub fn configure() -> ApplicationBuilder {
    configure_base().with_providers(|providers| {
        providers.add(ShopAdminProvider::new());
    })
}

pub fn create() -> Application {
    configure().create()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn configure_default() -> ApplicationBuilder {
        configure_base()
            // docs:start provider-registration
            .with_providers(|providers| {
                providers.add(TinoleafServiceProvider::<React>::new().panel(crate::admin::panel));
            })
        // docs:end
    }

    #[test]
    fn default_provider_registration_builds() {
        let _ = configure_default()
            .for_testing(env!("CARGO_MANIFEST_DIR"))
            .with_envs([
                ("APP_ENV", "testing"),
                ("CACHE_STORE", "memory"),
                ("SESSION_DRIVER", "memory"),
                ("OTEL_SDK_DISABLED", "true"),
            ])
            .create();
    }
}
