use std::any::TypeId;
use std::collections::HashSet;
use std::marker::PhantomData;

use laravel::auth::Authenticatable;
use laravel::config::cache::StoreConfig;
use laravel::container::{Container, Registrar};
use laravel::foundation::ServiceProvider;
use serde::Serialize;

use crate::panel::Panel;
use crate::renderer::Renderer;

/// Adds Tinoleaf to a Laravel for Rust app, with renderer `R`:
///
/// ```ignore
/// providers.add(TinoleafServiceProvider::<tinoleaf_react::React>::new().panel(crate::admin::panel));
/// ```
///
/// Boot stops the app, with a message saying how to fix it, when a panel cannot work
/// ([`Panel::check`]), when two panels use the same user type (one panel per user type in 0.1.0), or
/// when the default cache store keeps nothing (login attempts would never be counted).
/// Two panels on one path are refused earlier, by the router, when the app is created.
pub struct TinoleafServiceProvider<R> {
    panels: Vec<Box<dyn PanelEntry>>,
    renderer: PhantomData<fn() -> R>,
}

impl<R: Renderer> Default for TinoleafServiceProvider<R> {
    fn default() -> Self {
        const {
            assert!(
                R::SCHEMA_VERSION == crate::SCHEMA_VERSION,
                "the renderer draws another schema version"
            )
        };
        Self {
            panels: Vec::new(),
            renderer: PhantomData,
        }
    }
}

impl<R: Renderer> TinoleafServiceProvider<R> {
    /// A provider without panels yet, such as before `tinoleaf:install` wrote one.
    pub fn new() -> Self {
        Self::default()
    }

    /// Adds the panel that `make` builds; it is built once when the app registers its services.
    #[must_use]
    pub fn panel<U: Authenticatable + Serialize>(
        mut self,
        make: impl Fn() -> Panel<U> + Send + Sync + 'static,
    ) -> Self {
        self.panels.push(Box::new(PanelFactory {
            make,
            user: PhantomData,
        }));
        self
    }
}

impl<R: Renderer> ServiceProvider for TinoleafServiceProvider<R> {
    fn register(&self, app: &mut Registrar) {
        // `tinoleaf:install` and `make:tinoleaf-resource`, even before the app has a panel.
        app.discover(env!("CARGO_CRATE_NAME"));
        app.routing().assets("tinoleaf", R::assets());
        for panel in &self.panels {
            panel.register(app);
        }
    }

    async fn boot(&self, _app: &Container) -> laravel::Result<()> {
        check_cache_store()?;
        if let Ok(false) = crate::search::folds_marks(None) {
            tracing::warn!(
                "Tinoleaf: search ignores Vietnamese marks only on SQLite in 0.1.0; on this database `banh` does not find `bánh`."
            );
        }
        let mut users = HashSet::new();
        for entry in &self.panels {
            let (path, user, check) = entry.check();
            check.map_err(|error| laravel::abort_with(500, error.to_string()))?;
            if !users.insert(user) {
                return Err(laravel::abort_with(
                    500,
                    format!(
                        "Tinoleaf: the panel at `{path}` uses the same user type as another panel; 0.1.0 has one panel per user type."
                    ),
                ));
            }
        }
        Ok(())
    }
}

/// Login attempts are counted in the default cache store: `discard` would turn the limit off, and
/// `memory` counts per process.
fn check_cache_store() -> laravel::Result<()> {
    let config = laravel::config();
    let name = &config.cache.default;
    match config.cache.stores.get(name) {
        Some(StoreConfig::Discard) => Err(laravel::abort_with(
            500,
            format!(
                "Tinoleaf: the cache store `{name}` keeps nothing, so failed logins would never be counted; set `CACHE_STORE` to a shared store, such as `database` or `redis`."
            ),
        )),
        Some(StoreConfig::Memory) => {
            tracing::warn!(
                "Tinoleaf: cache store `{name}` only reaches this process, so each process counts failed logins on its own. Set `CACHE_STORE` to a shared store, such as `database`, when the app runs several processes."
            );
            Ok(())
        }
        _ => Ok(()),
    }
}

/// A panel without its user type, so that one provider holds several.
trait PanelEntry: Send + Sync {
    fn register(&self, app: &mut Registrar);
    /// Path, user type and the result of [`Panel::check`].
    fn check(&self) -> (String, TypeId, Result<(), crate::PanelError>);
}

struct PanelFactory<U, F> {
    make: F,
    user: PhantomData<fn() -> U>,
}

impl<U, F> PanelEntry for PanelFactory<U, F>
where
    U: Authenticatable + Serialize,
    F: Fn() -> Panel<U> + Send + Sync + 'static,
{
    fn register(&self, app: &mut Registrar) {
        let panel = (self.make)();
        crate::http::register::<U>(app, panel.path.clone());
        app.instance(panel);
    }

    fn check(&self) -> (String, TypeId, Result<(), crate::PanelError>) {
        let panel = (self.make)();
        (panel.path.clone(), TypeId::of::<U>(), panel.check())
    }
}
