//! React renderer of Tinoleaf, embedded in the application binary.
//!
//! `dist/` holds the browser bundle, built from `renderer/` of this repository by `pnpm build:embed`;
//! `dist/BUILD.txt` says which build it is. CI rebuilds it and fails when the committed files differ.

use laravel::embed::Embedded;
use tinoleaf::Renderer;

/// The React renderer: `TinoleafServiceProvider::<React>`.
pub struct React;

impl Renderer for React {
    const ID: &'static str = "react";
    const SCHEMA_VERSION: u32 = 1;

    fn assets() -> Embedded {
        laravel::embed!("dist")
    }
}

const _: () = assert!(
    <React as Renderer>::SCHEMA_VERSION == tinoleaf::SCHEMA_VERSION,
    "tinoleaf-react was built for another schema version than tinoleaf: update both crates together"
);
