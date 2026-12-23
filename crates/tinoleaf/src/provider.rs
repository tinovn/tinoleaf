use std::any::{Any, TypeId};
use std::marker::PhantomData;
use std::sync::Arc;

use laravel::auth::Authenticatable;
use laravel::config::cache::StoreConfig;
use laravel::container::{Container, Registrar};
use laravel::foundation::ServiceProvider;
use serde::Serialize;

use crate::panel::{Panel, Panels};
use crate::renderer::Renderer;
use crate::two_factor::TotpSecretCipher;

/// Adds Tinoleaf to a Laravel for Rust app, with renderer `R`:
///
/// ```ignore
/// providers.add(TinoleafServiceProvider::<tinoleaf_react::React>::new().panel(crate::admin::panel));
/// ```
///
/// Several panels may share one user type, each with its own path and `access(..)`:
///
/// ```ignore
/// TinoleafServiceProvider::<tinoleaf_react::React>::new()
///     .panel(crate::admin::panel)
///     .panel(crate::warehouse::panel)
/// ```
///
/// Boot stops the app, with a message saying how to fix it, when a panel cannot work
/// ([`Panel::check`]), when two panels share an id, when one panel's path is inside another's (such as
/// `/admin` and `/admin/stock`), or when the default cache store keeps nothing (login attempts would never
/// be counted). Two panels on one path are refused earlier, by the router, when the app is created.
pub struct TinoleafServiceProvider<R> {
    panels: Vec<Box<dyn PanelEntry>>,
    totp_cipher: Option<Arc<dyn TotpSecretCipher>>,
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
            totp_cipher: None,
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

    /// Encrypts the TOTP secrets of two-step sign-in with `cipher` instead of `APP_KEY`, for every panel of
    /// the app (one user keeps one secret whichever panel they sign in to): see [`TotpSecretCipher`].
    /// Secrets stored before keep working only if `cipher` can still decrypt them.
    #[must_use]
    pub fn totp_cipher(mut self, cipher: impl TotpSecretCipher) -> Self {
        self.totp_cipher = Some(Arc::new(cipher));
        self
    }
}

impl<R: Renderer> ServiceProvider for TinoleafServiceProvider<R> {
    fn register(&self, app: &mut Registrar) {
        // `tinoleaf:install` and `make:tinoleaf-resource`, even before the app has a panel.
        app.discover(env!("CARGO_CRATE_NAME"));
        app.routing().assets("tinoleaf", R::assets());
        let built: Vec<BuiltPanel> = self
            .panels
            .iter()
            .map(|entry| entry.build(self.totp_cipher.clone()))
            .collect();
        let panels = Arc::new(Panels::new(built.iter().map(|panel| panel.shared.clone()).collect()));
        for panel in built {
            (panel.register)(app, panels.clone());
        }
    }

    async fn boot(&self, _app: &Container) -> laravel::Result<()> {
        check_cache_store()?;
        check_two_factor_owner(&self.panels)?;
        let mut seen: Vec<(String, String)> = Vec::new();
        for entry in &self.panels {
            let (id, path, password_reset, check) = entry.check();
            check.map_err(|error| laravel::abort_with(500, error.to_string()))?;
            if password_reset {
                check_app_key(&id)?;
            }
            for (other_id, other_path) in &seen {
                if *other_id == id {
                    return Err(laravel::abort_with(
                        500,
                        format!("Tinoleaf: two panels use the id `{id}`; give each panel its own id."),
                    ));
                }
                if inside(&path, other_path) || inside(other_path, &path) {
                    return Err(laravel::abort_with(
                        500,
                        format!(
                            "Tinoleaf: the panels at `{other_path}` and `{path}` are nested; put panels side by side, such as `/admin` and `/warehouse`."
                        ),
                    ));
                }
            }
            seen.push((id, path));
        }
        Ok(())
    }
}

/// One session serves every panel of a user type. A code Tinoleaf asks for at one of them would be skipped by
/// signing in at another whose provider does not know of it, so the two do not go together.
fn check_two_factor_owner(panels: &[Box<dyn PanelEntry>]) -> laravel::Result<()> {
    let owners: Vec<TwoFactorOwner> = panels.iter().map(|entry| entry.two_factor_owner()).collect();
    for provider in owners.iter().filter(|owner| owner.sign_in) {
        if let Some(own) = owners
            .iter()
            .find(|owner| owner.two_factor && owner.user == provider.user)
        {
            return Err(laravel::abort_with(
                500,
                format!(
                    "Tinoleaf: the panel `{}` signs in through `sign_in(..)`, which would skip the code that `two_factor(..)` of the panel `{}` asks for; remove `two_factor(..)` from that profile and let the provider ask for the code.",
                    provider.id, own.id
                ),
            ));
        }
    }
    Ok(())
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

/// Reset links are signed with `APP_KEY`: a short one would let anybody forge them. A missing key does not
/// stop the boot, so that `key:generate` can run on a fresh install; the reset endpoints then answer 500.
fn check_app_key(panel: &str) -> laravel::Result<()> {
    let config = laravel::config();
    let length = config.app.key.as_deref().unwrap_or_default().chars().count();
    if length > 0 && length < 32 {
        return Err(laravel::abort_with(
            500,
            format!(
                "Tinoleaf panel `{panel}`: password_reset signs its links with APP_KEY, which is shorter than 32 characters; run `key:generate --force`."
            ),
        ));
    }
    Ok(())
}

/// Whether `path` is `parent` or below it, segment by segment: `/admin/stock` is inside `/admin`,
/// `/administration` is not.
fn inside(path: &str, parent: &str) -> bool {
    path.strip_prefix(parent)
        .is_some_and(|rest| rest.is_empty() || rest.starts_with('/'))
}

/// A panel without its user type, so that one provider holds several.
trait PanelEntry: Send + Sync {
    /// Builds the panel once, with the app's TOTP secret cipher: its routes and the other panels' pickers
    /// share it.
    fn build(&self, totp_cipher: Option<Arc<dyn TotpSecretCipher>>) -> BuiltPanel;
    /// Id, path, whether it offers password reset, and the result of [`Panel::check`].
    fn check(&self) -> (String, String, bool, Result<(), crate::PanelError>);
    /// Who asks for the second step of its sign-in.
    fn two_factor_owner(&self) -> TwoFactorOwner;
}

struct TwoFactorOwner {
    id: String,
    user: TypeId,
    /// The app's own provider ([`Panel::sign_in`]).
    sign_in: bool,
    /// Tinoleaf, for the profiles with `two_factor(..)`.
    two_factor: bool,
}

/// Adds a built panel's routes, given every panel of the app.
type RegisterRoutes = Box<dyn FnOnce(&mut Registrar, Arc<Panels>)>;

struct BuiltPanel {
    shared: Arc<dyn Any + Send + Sync>,
    register: RegisterRoutes,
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
    fn build(&self, totp_cipher: Option<Arc<dyn TotpSecretCipher>>) -> BuiltPanel {
        let mut panel = (self.make)();
        panel.totp_cipher = totp_cipher;
        let panel = Arc::new(panel);
        BuiltPanel {
            shared: panel.clone(),
            register: Box::new(move |app, panels| crate::http::register::<U>(app, panel, panels)),
        }
    }

    fn check(&self) -> (String, String, bool, Result<(), crate::PanelError>) {
        let panel = (self.make)();
        (
            panel.id.clone(),
            panel.path.clone(),
            panel.password_reset.is_some(),
            panel.check(),
        )
    }

    fn two_factor_owner(&self) -> TwoFactorOwner {
        let panel = (self.make)();
        TwoFactorOwner {
            user: TypeId::of::<U>(),
            sign_in: panel.sign_in.is_some(),
            two_factor: panel.profile.is_some_and(|profile| profile.two_factor_issuer.is_some()),
            id: panel.id,
        }
    }
}
