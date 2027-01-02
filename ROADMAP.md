# Typer Roadmap

Direction: ultra-minimalist monochrome typing app (`#ffffff` / `#212121`, Inconsolata, red cursor `#cf2e2e` / `#ff6b6b`), zero ads, zero trackers, zero dependencies, zero build step. Pure ES Modules JavaScript (`src/engine.js` + `app.js` + `src/cli.js`).

## Backlog

- [ ] **Open Graph & SEO polish**: add canonical URL, Open Graph + Twitter card meta tags, and a matching crisp 1200×630 monochrome `og-typer.png`/`jpg` card (same `#212121` Inconsolata art direction) so shared links look sharp.
- [ ] **Live subtle WPM / session summary**: add an optional `live wpm` toggle in settings (off by default to keep the calm vibe) and track per-second WPM samples in `src/engine.js` for a minimal monochrome SVG sparkline on the result panel.
- [ ] **Language & word-set selector (EN / FR / punctuation)**: add a compact word-set option in settings (`english`, `french`, `punctuation`) directly in `src/engine.js` so non-English and advanced typists stay engaged.
- [ ] **Offline PWA support**: add `manifest.webmanifest` + lightweight network-first service worker (`sw.js`) so Typer installs cleanly and works offline.
- [ ] **Typing feel & keyboard polish**: smooth cursor transition (respecting `prefers-reduced-motion`), `Tab + Enter` quick restart shortcut, subtle unfocus hint, and mobile touch/IME ergonomics audit.
- [ ] **Session history & consistency**: compact local-only last-10 runs summary (average WPM + best) accessible without cluttering the typing screen.

## Completed

- [x] **Rewrite in zero-dependency Vanilla JS (ES Modules)**: replaced Blood/WASM with `src/engine.js`, `app.js`, `src/cli.js`, and built-in `node:test` unit tests — zero build step, instant startup, smaller footprint.
- [x] **Shareable score + personal best**: per-duration personal best WPM (`localStorage`-persisted), subtle `new best` / `best X wpm` eyebrow indicator, and 1-click `copy result` button (`typer · 78 wpm · 98% · 60s`).
