# Typer Weekly Roadmap

Direction: ultra-minimalist monochrome typing app (`#ffffff` / `#212121`, Inconsolata, red cursor `#cf2e2e` / `#ff6b6b`), zero ads, zero trackers, zero bloat. All core logic stays in Blood (`typer.wasm` + CLI).

Rule: ship **1 focused, high-impact improvement per week**, fully verified (`blood check`, `blood lint`, `blood test`, WASM build + E2E check) before pushing to `main`.

## Backlog

- [ ] **Shareable score + personal best**: store local best WPM per duration in `localStorage`, show a subtle `new best` indicator on the result screen, and add a clean 1-click `copy result` button (minimal plain text, e.g. `typer · 78 wpm · 98% · 60s`).
- [ ] **Open Graph & SEO polish**: add canonical URL, Open Graph + Twitter card meta tags, and a matching crisp 1200×630 monochrome `og-typer.png`/`jpg` card (same `#212121` Inconsolata art direction) so shared links look sharp.
- [ ] **Live subtle WPM / session summary**: add an optional `live wpm` toggle in settings (off by default to keep the calm vibe) and track per-second WPM samples in Blood for a minimal monochrome SVG sparkline on the result panel.
- [ ] **Language & word-set selector (EN / FR / punctuation)**: add a compact word-set option in settings (`english`, `french`, `punctuation`) compiled directly into Blood so non-English and advanced typists stay engaged.
- [ ] **Offline PWA support**: add `manifest.webmanifest` + lightweight network-first service worker (`sw.js`) so Typer installs cleanly and works offline.
- [ ] **Typing feel & keyboard polish**: smooth cursor transition (respecting `prefers-reduced-motion`), `Tab + Enter` quick restart shortcut, subtle unfocus hint, and mobile touch/IME ergonomics audit.
- [ ] **Session history & consistency**: compact local-only last-10 runs summary (average WPM + best) accessible without cluttering the typing screen.

## Completed

- [x] Rewrite core typing engine in Blood (`src/engine.blood`, `src/wasm.blood`, `src/cli.blood`) compiled to 11 KB `typer.wasm`, with red block cursor.
