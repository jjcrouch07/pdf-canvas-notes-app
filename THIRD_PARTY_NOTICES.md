# Third-party notices

PDF Notes is MIT licensed (see `LICENSE`). It bundles or depends on the open-source components below. Each keeps its
own license; full texts ship inside the packages and, for PDF.js assets, in `public/pdfjs/`.

## Runtime dependencies (npm)

| Component | License |
|---|---|
| React, React DOM | MIT |
| TipTap (`@tiptap/*`) and ProseMirror (`@tiptap/pm`) | MIT |
| PDF.js (`pdfjs-dist`) | Apache-2.0 |
| Tauri JS API and plugins (`@tauri-apps/*`) | MIT OR Apache-2.0 |
| lucide-react | ISC |
| Atkinson Hyperlegible (`@fontsource/atkinson-hyperlegible`) | SIL OFL 1.1 |
| JetBrains Mono (`@fontsource/jetbrains-mono`) | SIL OFL 1.1 |
| Other transitive packages (about 50) | MIT, ISC, Apache-2.0 or dual MIT/Apache-2.0 |

## Assets bundled with PDF.js (`public/pdfjs/`)

Character maps, ICC profiles, standard fonts and WebAssembly decoders copied from `pdfjs-dist`. Their license texts are
kept beside them:

- `cmaps/LICENSE`
- `iccs/LICENSE`
- `standard_fonts/LICENSE_FOXIT`, `standard_fonts/LICENSE_LIBERATION`
- `wasm/LICENSE_JBIG2`, `wasm/LICENSE_OPENJPEG`, `wasm/LICENSE_QCMS`, `wasm/LICENSE_QUICKJS` and the matching
  `LICENSE_PDFJS_*` files

## Native shell (Rust)

Tauri 2 and its plugins (`tauri-plugin-fs`, `-dialog`, `-opener`, `-persisted-scope`), `serde` and `serde_json`, all
MIT and/or Apache-2.0. See `src-tauri/Cargo.lock` for the complete list.

## Regenerating

Versions are pinned in `package-lock.json` and `src-tauri/Cargo.lock`. When dependencies change, re-check licenses and
update this file.
