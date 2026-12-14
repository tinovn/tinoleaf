use tinoleaf::Renderer;
use tinoleaf_react::React;

#[test]
fn bundle_has_the_entry_files() {
    let assets = React::assets();
    for file in ["tinoleaf.js", "tinoleaf.css"] {
        assert!(
            assets.get(file).is_some(),
            "dist/{file} is missing from the embedded bundle"
        );
    }
}
