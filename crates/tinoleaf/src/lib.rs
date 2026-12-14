//! Tinoleaf: admin panels for Laravel for Rust.
//!
//! The server describes each page as schema v1 JSON (`schema/v1/tinoleaf.schema.json`, the same for every
//! server language) and a renderer crate such as `tinoleaf-react` draws it in the browser.

pub mod renderer;
pub mod schema;

pub use renderer::Renderer;
pub use schema::SCHEMA_VERSION;
