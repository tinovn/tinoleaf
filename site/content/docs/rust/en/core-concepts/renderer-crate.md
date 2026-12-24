---
title: Renderer crate
navTitle: Renderer crate
description: Learn how the tinoleaf::Renderer trait decouples the core Rust crate from tinoleaf-react and embeds browser assets into your binary.
order: 22
---

In the Rust edition, Tinoleaf splits server logic and browser assets into two workspace crates: `tinoleaf` (builders, HTTP handlers, search, and CLI commands) and `tinoleaf-react` (the prebuilt React 19 and Tailwind CSS v4 bundle). They connect through the `tinoleaf::Renderer` trait.

## The `Renderer` trait {#renderer-trait}

`crates/tinoleaf/src/renderer.rs` defines the contract between the server crate and any embedded browser bundle:

```rust check="Renderer,SCHEMA_VERSION,ID,assets"
pub trait Renderer: 'static {
    const ID: &'static str;
    const SCHEMA_VERSION: u32;

    fn assets() -> laravel::embed::Embedded;
}
```

- `ID` names the renderer (`"react"` in `tinoleaf_react::React`).
- `SCHEMA_VERSION` records which JSON schema major version the bundle was compiled for (`1` in `0.4.5`, covering additive schema `v1.0`–`v1.25`).
- `assets()` returns a `laravel::embed::Embedded` archive containing `tinoleaf.js`, `tinoleaf.css`, self-hosted `.woff2` fonts, and `BUILD.txt`.

## Compile-time schema version guard {#compile-time-guard}

Both `tinoleaf-react` and `TinoleafServiceProvider::<R>::default()` assert in a `const` block that `R::SCHEMA_VERSION == tinoleaf::SCHEMA_VERSION`:

```rust file="src/app.rs" check="TinoleafServiceProvider,React,panel"
TinoleafServiceProvider::<tinoleaf_react::React>::new()
    .panel(crate::admin::panel)
```

If an application updates `tinoleaf` without updating `tinoleaf-react` to a matching schema version, `cargo build` fails immediately rather than serving incompatible JSON to the browser at runtime.

## How vendor assets are served {#vendor-assets}

During `ServiceProvider::register`, `TinoleafServiceProvider` mounts `R::assets()` under the `"tinoleaf"` namespace via `app.routing().assets("tinoleaf", R::assets())`.

1. The framework serves embedded files from memory at `/vendor/tinoleaf/<file>?id=<content-hash>` with immutable content-hash query parameters.
2. The HTML shell (`GET {path}` and `GET {path}/{*rest}`) emits `<link rel="stylesheet">` and `<script type="module">` tags pointing to those hashed URLs—with no inline scripts and no inline styles—under a `'self'`-only Content Security Policy.
3. When a panel runs behind a reverse proxy under a subpath (such as `/rust/admin`), `.asset_prefix("/rust")` prepends `/rust` to the asset URLs in the HTML shell while the application continues serving `/vendor/tinoleaf/` internally.

## Your own bundle {#own-bundle}

To draw [your own React components](/docs/rust/0.x/panels/custom-pages#app-blocks), build a bundle that holds both the renderer and your code (since `0.4`). `examples/shop/panel` in the repository is a working one.

Install the renderer from the same tag as the crates. With pnpm, one folder of a Git repository can be a dependency:

```json file="panel/package.json"
{
  "type": "module",
  "scripts": { "build": "vite build" },
  "dependencies": {
    "@tinoleaf/renderer": "github:tinovn/tinoleaf#v0.4.5&path:/renderer",
    "react": "19.3.1",
    "react-dom": "19.3.1"
  },
  "devDependencies": { "vite": "8.3.7" }
}
```

The Vite preset writes the files the server expects (`tinoleaf.js`, `tinoleaf.css`, `chunks/`, `fonts/`) to `panel/dist`:

```txt file="panel/vite.config.ts"
import { tinoleafVite } from '@tinoleaf/renderer/vite';
import { defineConfig } from 'vite';

export default defineConfig(tinoleafVite({ entry: 'src/main.tsx' }));
```

The entry file mounts the panel with your parts. It must import the styles itself:

```txt file="panel/src/main.tsx"
import { mount } from '@tinoleaf/renderer';
import '@tinoleaf/renderer/styles.css';
import { lazy } from 'react';

mount({
    blocks: { 'support.inbox': lazy(() => import('./inbox')) },
});
```

| Option of `mount` | What it does |
| --- | --- |
| `blocks` | Your components by name, for `app` blocks on custom pages and `app` entries on records. |
| `topbarEnd` | Drawn in the top bar before the account button, while signed in. |
| `overlays` | Stays on screen across pages, such as a floating chat. |
| `search` | `{ placeholder, load }`: the top bar search box shows on every page and lists what `load` returns after the menu matches. |
| `onSignedIn(me)`, `onSignedOut()` | Run when a session starts or ends. `onSignedIn` also runs when the page opens on a live session. |

Components of the design system come from `@tinoleaf/renderer/tino-ui`. Then embed `dist` with a renderer of your own and pass it to the provider:

```rust file="src/panel_bundle.rs" check="Renderer,SCHEMA_VERSION,ID,assets,React"
pub struct PanelBundle;

impl Renderer for PanelBundle {
    const ID: &'static str = "shop";
    const SCHEMA_VERSION: u32 = tinoleaf_react::React::SCHEMA_VERSION;

    fn assets() -> laravel::embed::Embedded {
        laravel::embed!("panel/dist")
    }
}
```

Use `TinoleafServiceProvider::<PanelBundle>::new()` in `src/app.rs`, and build the bundle before `cargo build`: the files are embedded at compile time.

> [!NOTE]
> In the Go edition, Go's module system embeds `go/dist` directly inside `github.com/tinovn/tinoleaf/go` via `//go:embed dist` and verifies `BUILD.txt` against `tinoleaf.SchemaVersion` at startup.

:::cards
- production | Production | Configure single-binary builds, `asset_prefix`, and reverse-proxy routing.
- panels/boot-checks | Boot checks | Review compile-time and startup checks in `TinoleafServiceProvider`.
:::
