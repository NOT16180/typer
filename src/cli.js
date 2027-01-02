#!/usr/bin/env node
// @ts-check

import {
  LETTER_CORRECT,
  LETTER_INCORRECT,
  MODE_CHILL,
  MODE_TRAINING,
  TyperEngine,
  sanitizeDuration,
} from './engine.js';

/**
 * @param {number} seconds
 * @returns {string}
 */
function formatTime(seconds) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * @param {TyperEngine} engine
 * @returns {string}
 */
function renderCli(engine) {
  const out = ['\x1b[?25l\x1b[2J\x1b[H'];

  const trainingLabel =
    engine.mode === MODE_TRAINING ? '\x1b[4mtraining\x1b[0m' : '\x1b[2mtraining\x1b[0m';
  const chillLabel =
    engine.mode === MODE_CHILL ? '\x1b[4mchill\x1b[0m' : '\x1b[2mchill\x1b[0m';

  out.push(
    `\x1b[1mtyper\x1b[0m  ${trainingLabel}  ${chillLabel}    \x1b[2mTab: mode  |  Esc: restart  |  Ctrl-C: quit\x1b[0m\r\n\r\n`,
  );

  if (engine.finished) {
    let bestSuffix = '\x1b[0m';
    if (engine.isNewBest) {
      bestSuffix = '  \x1b[0;31mnew best\x1b[0m';
    } else if (engine.currentBestWpm > 0) {
      bestSuffix = `  ·  best ${engine.currentBestWpm} wpm\x1b[0m`;
    }

    out.push(`  \x1b[2m${engine.sessionDuration} seconds${bestSuffix}\r\n\r\n`);
    out.push(
      `  \x1b[1m${engine.wpm}\x1b[0m words/min   \x1b[1m${engine.accuracy}%\x1b[0m accuracy   \x1b[1m${engine.mistakes}\x1b[0m mistakes\r\n\r\n`,
    );
    out.push('  \x1b[2mPress Enter or Esc to restart, Ctrl-C to quit.\x1b[0m\r\n');
    return out.join('');
  }

  const rem = engine.remainingWords;
  const wordLabel = `${rem} ${rem === 1 ? 'word' : 'words'}`;
  const timeLabel =
    engine.mode === MODE_TRAINING ? `\x1b[0m${formatTime(engine.secondsLeft)}` : 'no timer\x1b[0m';
  out.push(`  \x1b[2m${wordLabel}    ${timeLabel}\r\n\r\n  `);

  let col = 0;
  for (let i = 0; i < engine.deck.length; i++) {
    const ch = engine.deck[i];
    if (ch === ' ' && col >= 50) {
      out.push('\r\n  ');
      col = 0;
      continue;
    }
    const st = engine.letterStates[i];
    if (i === engine.cursor) {
      out.push(`\x1b[41;97m${ch}\x1b[0m`);
    } else if (st === LETTER_CORRECT) {
      out.push(ch);
    } else if (st === LETTER_INCORRECT) {
      out.push(`\x1b[31;4m${ch === ' ' ? '_' : ch}\x1b[0m`);
    } else {
      out.push(`\x1b[2m${ch}\x1b[0m`);
    }
    col += 1;
  }

  out.push('\r\n\r\n  \x1b[2m[esc] restart\x1b[0m\r\n');
  return out.join('');
}

function main() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    process.stderr.write('typer: run in an interactive terminal, or serve index.html in a browser\n');
    process.exit(1);
  }

  const requestedDuration = process.argv[2] ? sanitizeDuration(Number(process.argv[2])) : 60;
  const engine = new TyperEngine({ duration: requestedDuration });

  process.stdin.setRawMode(true);
  process.stdin.resume();

  const draw = () => {
    process.stdout.write(renderCli(engine));
  };

  const ticker = setInterval(() => {
    if (engine.mode === MODE_TRAINING && engine.started && !engine.finished) {
      engine.tick(Math.floor(performance.now()));
      draw();
    }
  }, 200);

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    clearInterval(ticker);
    if (process.stdin.isTTY) process.stdin.setRawMode(false);
    process.stdin.pause();
    process.stdout.write('\x1b[?25h\x1b[0m\r\n');
  };

  process.on('exit', cleanup);
  process.on('SIGINT', () => {
    cleanup();
    process.exit(0);
  });

  process.stdin.on('data', (buf) => {
    const now = Math.floor(performance.now());
    const str = buf.toString('utf8');

    // Ignore ANSI escape sequences (arrows, etc.), treat bare ESC as restart.
    if (str === '\x1b') {
      engine.reset();
      draw();
      return;
    }
    if (str.startsWith('\x1b[')) return;

    for (const ch of str) {
      const code = ch.charCodeAt(0);
      if (code === 3 || code === 4) {
        cleanup();
        process.exit(0);
      }
      if (ch === '\t') {
        engine.setMode(engine.mode === MODE_TRAINING ? MODE_CHILL : MODE_TRAINING);
        continue;
      }
      if (engine.finished) {
        if (ch === '\r' || ch === '\n') engine.reset();
        continue;
      }
      if (code === 127 || code === 8) {
        engine.backspace(now);
        continue;
      }
      if (code >= 32 && code <= 126) {
        engine.typeChar(ch, now);
      }
    }
    draw();
  });

  draw();
}

main();
