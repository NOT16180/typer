# typer

Minimal typing practice app powered by **Blood** (WebAssembly in the browser + native terminal mode).

## Architecture

- `src/engine.blood` — Core engine in pure Blood (462-word pool, Fisher-Yates shuffle, training/chill modes, countdown timer, backspace, WPM & accuracy, unit tests).
- `src/wasm.blood` — Zero-allocation `@export` C-ABI boundary compiled to `typer.wasm` (`wasm32-unknown-unknown`).
- `src/cli.blood` — Native interactive terminal mode (`blood run`) sharing the same Blood engine.
- `index.html`, `style.css`, `app.js` — Minimal browser shell loading `./typer.wasm`.

## Commands

```sh
# Type-check, lint, and run unit tests
blood check
blood lint
blood test

# Rebuild typer.wasm for the web app
blood build typer --target wasm32-unknown-unknown --emit cdylib --opt z -o typer.wasm

# Run the terminal version directly
blood run

# Preview the web app locally (WASM requires HTTP, not file://)
python3 -m http.server 8000
```
