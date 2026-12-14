//! Mistakes the builders turn into `cargo build` errors: a column of another model, a builder on a column
//! of the wrong type, a resource that leaves a permission out.

#[test]
fn mistakes_do_not_compile() {
    trybuild::TestCases::new().compile_fail("tests/compile_fail/*.rs");
}
