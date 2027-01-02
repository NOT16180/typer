// @ts-check

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  LETTER_CORRECT,
  LETTER_INCORRECT,
  LETTER_PENDING,
  MODE_CHILL,
  MODE_TRAINING,
  RESULT_FINISHED,
  RESULT_NONE,
  RESULT_UPDATED,
  WORDS_PER_ROUND,
  WORD_POOL,
  TyperEngine,
} from './engine.js';

describe('TyperEngine', () => {
  it('has 462 unique lowercase words in pool', () => {
    assert.equal(WORD_POOL.length, 462);
    assert.equal(WORD_POOL[0], 'about');
    assert.equal(WORD_POOL[WORD_POOL.length - 1], 'young');
    assert.equal(new Set(WORD_POOL).size, 462);
  });

  it('deals 20 distinct words and tracks typing, mistakes, backspace, and rollover', () => {
    const engine = new TyperEngine({ seed: 42, duration: 60 });

    assert.equal(engine.words.length, WORDS_PER_ROUND);
    assert.equal(new Set(engine.words.map((w) => w.text)).size, WORDS_PER_ROUND);
    assert.equal(engine.deckRev, 1);
    assert.equal(engine.remainingWords, WORDS_PER_ROUND);
    assert.equal(engine.activeWord, 0);
    assert.equal(engine.started, false);

    const firstChar = engine.deck[0];
    const wrongChar = firstChar === 'a' ? 'z' : 'a';

    // Mistype first character: starts training timer and counts mistake.
    assert.equal(engine.typeChar(wrongChar, 10_000), RESULT_UPDATED);
    assert.equal(engine.started, true);
    assert.equal(engine.mistakes, 1);
    assert.equal(engine.correct, 0);
    assert.equal(engine.typedCount, 1);
    assert.equal(engine.letterStates[0], LETTER_INCORRECT);

    // Backspace restores stats and letter state.
    assert.equal(engine.backspace(10_500), RESULT_UPDATED);
    assert.equal(engine.cursor, 0);
    assert.equal(engine.mistakes, 0);
    assert.equal(engine.typedCount, 0);
    assert.equal(engine.letterStates[0], LETTER_PENDING);

    // Type entire first deck cleanly -> deals deck 2 seamlessly.
    const firstDeck = engine.deck;
    for (let i = 0; i < firstDeck.length; i++) {
      assert.equal(engine.typeChar(firstDeck[i], 11_000 + i * 100), RESULT_UPDATED);
    }
    assert.equal(engine.deckRev, 2);
    assert.equal(engine.cursor, 0);
    assert.equal(engine.correct, firstDeck.length);
    assert.equal(engine.mistakes, 0);
    assert.equal(engine.accuracy, 100);
  });

  it('ticks training timer and finishes cleanly at deadline', () => {
    const engine = new TyperEngine({ seed: 99, duration: 15 });

    assert.equal(engine.typeChar(engine.deck[0], 1_000), RESULT_UPDATED);
    assert.equal(engine.letterStates[0], LETTER_CORRECT);
    assert.equal(engine.tick(6_000), RESULT_UPDATED);
    assert.equal(engine.secondsLeft, 10);

    assert.equal(engine.tick(16_000), RESULT_FINISHED);
    assert.equal(engine.finished, true);
    assert.equal(engine.secondsLeft, 0);
    assert.equal(engine.typeChar('a', 17_000), RESULT_NONE);
    assert.equal(engine.backspace(17_000), RESULT_NONE);
  });

  it('supports chill mode with no timer and updates duration before start', () => {
    const engine = new TyperEngine({ seed: 7, duration: 60 });

    engine.setOptions({ wordCount: false, timer: true, mistakes: false, duration: 30 });
    assert.equal(engine.options.duration, 30);
    assert.equal(engine.secondsLeft, 30);

    assert.equal(engine.setMode(MODE_CHILL), true);
    assert.equal(engine.setMode(MODE_CHILL), false);
    assert.equal(engine.typeChar(engine.deck[0], 5_000), RESULT_UPDATED);
    assert.equal(engine.started, false);
    assert.equal(engine.tick(999_999), RESULT_NONE);
    assert.equal(engine.finished, false);

    assert.equal(engine.setMode(MODE_TRAINING), true);
    assert.equal(engine.secondsLeft, 30);
  });

  it('tracks per-duration personal best and formats shareable score', () => {
    const engine = new TyperEngine({
      seed: 123,
      duration: 15,
      bestWpms: { 15: 20, 30: 0, 60: 75, 120: 0 },
    });

    assert.equal(engine.currentBestWpm, 20);
    assert.equal(engine.isNewBest, false);

    // Type 50 correct chars in 15s => 40 WPM (beats 20 WPM best for 15s)
    for (let i = 0; i < 50; i++) {
      assert.equal(engine.typeChar(engine.deck[engine.cursor], 1_000 + i * 100), RESULT_UPDATED);
    }
    assert.equal(engine.tick(16_000), RESULT_FINISHED);
    assert.equal(engine.wpm, 40);
    assert.equal(engine.isNewBest, true);
    assert.equal(engine.currentBestWpm, 40);
    assert.equal(engine.bestWpms[60], 75);
    assert.equal(engine.formatShareText(), 'typer · 40 wpm · 100% · 15s · new best');

    // Reset preserves bestWpms and clears isNewBest
    engine.reset();
    assert.equal(engine.currentBestWpm, 40);
    assert.equal(engine.isNewBest, false);

    // Slower run (25 correct chars in 15s => 20 WPM) does not beat 40 WPM
    for (let i = 0; i < 25; i++) {
      assert.equal(engine.typeChar(engine.deck[engine.cursor], 20_000 + i * 100), RESULT_UPDATED);
    }
    assert.equal(engine.tick(35_000), RESULT_FINISHED);
    assert.equal(engine.wpm, 20);
    assert.equal(engine.isNewBest, false);
    assert.equal(engine.currentBestWpm, 40);
    assert.equal(engine.formatShareText(), 'typer · 20 wpm · 100% · 15s');
  });

  it('produces reproducible decks for identical seeds', () => {
    const a = new TyperEngine({ seed: 2027 });
    const b = new TyperEngine({ seed: 2027 });
    assert.equal(a.deck, b.deck);
  });
});
