# typer

Minimal typing practice app in **zero-dependency Vanilla JavaScript (ES Modules)** — runs natively in the browser with no build step, plus a terminal mode sharing the same engine.

## Architecture

- `src/engine.js` — Pure, DOM-free typing engine (462-word pool, Fisher-Yates shuffle, training/chill modes, countdown timer, backspace, WPM & accuracy, per-duration personal bests, shareable score).
- `src/engine.test.js` — Unit tests using Node's built-in `node:test`.
- `src/cli.js` — Interactive terminal mode (`node src/cli.js [15|30|60|120]`) sharing `src/engine.js`.
- `index.html`, `style.css`, `app.js` — Minimal browser shell importing `./src/engine.js` directly.

## Commands

```sh
# Run unit tests
node --test

# Run the terminal version
node src/cli.js

# Preview the web app locally
python3 -m http.server 8000
```
