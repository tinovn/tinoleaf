use laravel::embed::Embedded;

/// A browser bundle that draws schema v1, shipped as a crate (such as `tinoleaf-react`).
///
/// Its files are served under `/vendor/tinoleaf/`; the HTML shell loads `tinoleaf.js` and `tinoleaf.css`
/// from them, so both must exist (`schema/v1/http-contract.md`).
pub trait Renderer: 'static {
    /// Short name, such as `react`.
    const ID: &'static str;
    /// Schema version the bundle was built for; must equal [`crate::SCHEMA_VERSION`].
    const SCHEMA_VERSION: u32;

    /// The bundle, embedded with `laravel::embed!`.
    fn assets() -> Embedded;
}
