// Canonical public repository URL and install commands shared across Home and Docs.

export const GITHUB_REPO_URL = "https://github.com/tinovn/tinoleaf";
export const INSTALL = `cargo add --git ${GITHUB_REPO_URL} --tag v0.2.13 tinoleaf tinoleaf-react`;
export const GO_INSTALL = "go get github.com/tinovn/tinoleaf/go@go/v0.2.13";
export const PHP_INSTALL = "composer require tinovn/tinoleaf";

/** Number of documentation pages per edition (in both Vietnamese and English). */
export const DOC_PAGES_PER_EDITION = 95;
