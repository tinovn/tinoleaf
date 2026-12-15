use std::sync::OnceLock;

use laravel::container::{Container, Registrar};
use laravel::foundation::{ApplicationBuilder, ServiceProvider};
use laravel::{Application, inertia, model};
use tinoleaf::TinoleafServiceProvider;
use tinoleaf_react::React;

use crate::config::admin::Admin;
use crate::http::middleware::{HandleInertiaRequests, example_middleware};
use crate::models::User;
use crate::routes;

laravel::db::migrations!(fn migrations = "database/migrations");

/// Registers Tinoleaf with optional `ADMIN_PATH`, `ASSET_PREFIX` and `DEMO_LOGINS` overrides from config/env,
/// keeping `crate::admin::panel` (extracted verbatim by `site/`) unchanged.
struct ShopAdminProvider(OnceLock<TinoleafServiceProvider<React>>);

impl ShopAdminProvider {
    fn new() -> Self {
        Self(OnceLock::new())
    }
}

impl ServiceProvider for ShopAdminProvider {
    fn register(&self, app: &mut Registrar) {
        let admin = app.config().section::<Admin>().clone();
        let provider = TinoleafServiceProvider::<React>::new().panel(move || {
            let mut panel = crate::admin::panel();
            if let Some(path) = admin.path.as_deref().filter(|s| !s.is_empty()) {
                panel = panel.path(path);
            }
            if let Some(prefix) = admin.asset_prefix.as_deref().filter(|s| !s.is_empty()) {
                panel = panel.asset_prefix(prefix);
            }
            for entry in admin.demo_logins.as_deref().unwrap_or_default().split(';') {
                if let [label, email, password] = entry.splitn(3, '|').collect::<Vec<_>>()[..] {
                    panel = panel.demo_login(label.trim(), email.trim(), password);
                }
            }
            panel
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
