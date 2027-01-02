// @ts-check

export const WORDS_PER_ROUND = 20;
export const TRAINING_DURATIONS = Object.freeze([15, 30, 60, 120]);

export const MODE_TRAINING = 'training';
export const MODE_CHILL = 'chill';

export const LETTER_PENDING = 0;
export const LETTER_CORRECT = 1;
export const LETTER_INCORRECT = 2;

export const RESULT_NONE = 0;
export const RESULT_UPDATED = 1;
export const RESULT_FINISHED = 2;

const WORDS_DATA =
  'about above across act after again against age ago air all almost alone along already also always among amount an and animal answer any area arm around art as ask at away back bad bank base be beach bear beat become bed before begin behind believe best better between big bird black blood blue body book both box boy bring build but buy by call calm came can care carry case cat cause change check child city class clean clear close cold come common complete cook cool could country course cover cut dark day decide deep develop did differ do dog done door down draw dream drink drive during each earth easy eat education effect effort end enough enter even ever every example eye face fact fall family far fast father fear feel few field find fire first fish five follow food foot for form found four free friend from full game gave get girl give glass go good great green ground group grow guess guy hair half hand happen happy hard has have he head hear heart heat help her here high him his history hold home hope horse hot hour house how hundred i idea if important in include into is it job join just keep kind king know land language large last late learn leave left less let life light like line list little live long look love low machine made main make man many map mark may me mean measure meet member mind minute miss moment money month moon more morning most mother mountain move much music must my name near need never new next night no north not note number object of off often oil old on once one only open or order other our out over own page paper part pass past people perfect person picture place plan play point power problem program public put question quick quite rain reach read ready real record red remember report rest return right room round run said same saw say school sea second see seem send sense sentence serve set seven several she ship short should show side simple since six small so some something sometimes soon sound south space speak special spend spring stand start state still story street strong student study such summer sure system table take talk tell ten than that the their them then there these they thing think this those thought three through time to together too took town travel tree true try turn two under understand until up upon us use usually value vary very view voice wait walk want warm was watch water way we well went were west what when where which while white who whole why will wind with within without work world would write year yes yet you young';

export const WORD_POOL = Object.freeze(WORDS_DATA.split(' '));

/**
 * @param {number} duration
 * @returns {number}
 */
export function sanitizeDuration(duration) {
  return TRAINING_DURATIONS.includes(duration) ? duration : 60;
}

/**
 * @param {unknown} value
 * @returns {number}
 */
export function sanitizeBestWpm(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(500, Math.floor(n));
}

/**
 * @returns {number}
 */
function createRandomSeed() {
  if (globalThis.crypto?.getRandomValues) {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    if (buf[0] !== 0) return buf[0];
  }
  return ((Date.now() >>> 0) ^ 0x9e3779b9) >>> 0 || 0x9e3779b9;
}

/**
 * Mulberry32 PRNG returning a float in [0, 1).
 * @param {number} seed
 * @returns {() => number}
 */
function createRng(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class TyperEngine {
  /**
   * @param {{
   *   seed?: number,
   *   wordCount?: boolean,
   *   timer?: boolean,
   *   mistakes?: boolean,
   *   duration?: number,
   *   bestWpms?: Record<number, number>,
   * }} [options]
   */
  constructor(options = {}) {
    this._rand = createRng(options.seed ?? createRandomSeed());

    /** @type {'training' | 'chill'} */
    this.mode = MODE_TRAINING;
    this.options = {
      wordCount: options.wordCount ?? true,
      timer: options.timer ?? true,
      mistakes: options.mistakes ?? true,
      duration: sanitizeDuration(options.duration ?? 60),
    };

    /** @type {Record<number, number>} */
    this.bestWpms = { 15: 0, 30: 0, 60: 0, 120: 0 };
    if (options.bestWpms) {
      this.setBestWpms(options.bestWpms);
    }

    this.sessionDuration = this.options.duration;
    this.secondsLeft = this.sessionDuration;
    this.started = false;
    this.finished = false;
    this.startedMs = 0;
    this.deadlineMs = 0;
    this.finishedMs = 0;
    this.deckRev = 0;
    this.deck = '';
    /** @type {Uint8Array} */
    this.letterStates = new Uint8Array(0);
    /** @type {Array<{ text: string, start: number, end: number }>} */
    this.words = [];
    this.cursor = 0;
    this.activeWord = -1;
    this.correct = 0;
    this.mistakes = 0;
    this.typedCount = 0;
    this.isNewBest = false;

    this.reset();
  }

  /**
   * @param {Record<number | string, unknown>} records
   */
  setBestWpms(records) {
    for (const d of TRAINING_DURATIONS) {
      this.bestWpms[d] = sanitizeBestWpm(records?.[d]);
    }
  }

  get currentBestWpm() {
    return this.bestWpms[this.sessionDuration] ?? 0;
  }

  get remainingWords() {
    let completed = 0;
    for (let i = 0; i < this.words.length; i++) {
      if (this.cursor >= this.words[i].end) {
        completed++;
      } else {
        break;
      }
    }
    return Math.max(0, this.words.length - completed);
  }

  get wpm() {
    if (this.correct === 0) return 0;
    const maxMs = Math.max(1000, this.sessionDuration * 1000);
    const rawMs =
      this.started && this.finishedMs > this.startedMs
        ? this.finishedMs - this.startedMs
        : 1000;
    const clampedMs = Math.min(maxMs, Math.max(1000, rawMs));
    return Math.round((this.correct * 12000) / clampedMs);
  }

  get accuracy() {
    if (this.typedCount === 0) return 100;
    return Math.round((this.correct * 100) / this.typedCount);
  }

  _updateActiveWord() {
    const pos = this.cursor;
    for (let i = 0; i < this.words.length; i++) {
      const w = this.words[i];
      if (pos >= w.start && pos < w.end) {
        this.activeWord = i;
        return;
      }
    }
    this.activeWord = -1;
  }

  _dealDeck() {
    const pool = WORD_POOL.slice();
    const count = Math.min(WORDS_PER_ROUND, pool.length);

    for (let i = 0; i < count; i++) {
      const j = i + Math.floor(this._rand() * (pool.length - i));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }

    const picked = pool.slice(0, count);
    /** @type {Array<{ text: string, start: number, end: number }>} */
    const words = [];
    let offset = 0;
    for (let i = 0; i < picked.length; i++) {
      const text = picked[i];
      const start = offset;
      const end = offset + text.length;
      words.push({ text, start, end });
      offset = end + (i + 1 < picked.length ? 1 : 0);
    }

    this.words = words;
    this.deck = picked.join(' ');
    this.letterStates = new Uint8Array(this.deck.length);
    this.cursor = 0;
    this.deckRev += 1;
    this._updateActiveWord();
  }

  reset() {
    this.sessionDuration = this.options.duration;
    this.secondsLeft = this.sessionDuration;
    this.started = false;
    this.finished = false;
    this.startedMs = 0;
    this.deadlineMs = 0;
    this.finishedMs = 0;
    this.correct = 0;
    this.mistakes = 0;
    this.typedCount = 0;
    this.isNewBest = false;
    this._dealDeck();
  }

  /**
   * @param {string} nextMode
   * @returns {boolean}
   */
  setMode(nextMode) {
    const normalized = nextMode === MODE_CHILL ? MODE_CHILL : MODE_TRAINING;
    if (normalized === this.mode) return false;
    this.mode = normalized;
    this.reset();
    return true;
  }

  /**
   * @param {{ wordCount?: boolean, timer?: boolean, mistakes?: boolean, duration?: number }} next
   */
  setOptions(next) {
    if (typeof next.wordCount === 'boolean') this.options.wordCount = next.wordCount;
    if (typeof next.timer === 'boolean') this.options.timer = next.timer;
    if (typeof next.mistakes === 'boolean') this.options.mistakes = next.mistakes;
    if (next.duration !== undefined) {
      this.options.duration = sanitizeDuration(Number(next.duration));
    }
    if (!this.started && !this.finished && this.mode === MODE_TRAINING) {
      this.sessionDuration = this.options.duration;
      this.secondsLeft = this.options.duration;
    }
  }

  /**
   * @param {number} nowMs
   */
  finish(nowMs) {
    if (this.finished) return;
    this.finished = true;
    this.finishedMs = nowMs;
    if (this.mode === MODE_TRAINING) {
      this.secondsLeft = 0;
      const score = this.wpm;
      const prevBest = this.bestWpms[this.sessionDuration] ?? 0;
      if (score > 0 && score > prevBest) {
        this.bestWpms[this.sessionDuration] = score;
        this.isNewBest = true;
      } else {
        this.isNewBest = false;
      }
    }
  }

  /**
   * @param {number} nowMs
   * @returns {number}
   */
  tick(nowMs) {
    if (this.mode !== MODE_TRAINING || !this.started || this.finished) {
      return RESULT_NONE;
    }
    if (nowMs >= this.deadlineMs) {
      this.finish(nowMs);
      return RESULT_FINISHED;
    }
    this.secondsLeft = Math.ceil((this.deadlineMs - nowMs) / 1000);
    return RESULT_UPDATED;
  }

  /**
   * @param {string} ch
   * @param {number} nowMs
   * @returns {number}
   */
  typeChar(ch, nowMs) {
    if (this.finished || !ch) return RESULT_NONE;
    if (this.mode === MODE_TRAINING && this.started && nowMs >= this.deadlineMs) {
      this.finish(nowMs);
      return RESULT_FINISHED;
    }
    if (this.cursor >= this.deck.length) return RESULT_NONE;

    if (this.mode === MODE_TRAINING && !this.started) {
      this.started = true;
      this.startedMs = nowMs;
      this.deadlineMs = nowMs + this.sessionDuration * 1000;
    }

    const expected = this.deck[this.cursor];
    this.typedCount += 1;
    if (ch === expected) {
      this.correct += 1;
      this.letterStates[this.cursor] = LETTER_CORRECT;
    } else {
      this.mistakes += 1;
      this.letterStates[this.cursor] = LETTER_INCORRECT;
    }
    this.cursor += 1;

    if (this.cursor >= this.deck.length) {
      this._dealDeck();
    } else {
      this._updateActiveWord();
    }
    return RESULT_UPDATED;
  }

  /**
   * @param {number} nowMs
   * @returns {number}
   */
  backspace(nowMs) {
    if (this.finished) return RESULT_NONE;
    if (this.mode === MODE_TRAINING && this.started && nowMs >= this.deadlineMs) {
      this.finish(nowMs);
      return RESULT_FINISHED;
    }
    if (this.cursor === 0) return RESULT_NONE;

    this.cursor -= 1;
    const prevState = this.letterStates[this.cursor];
    if (prevState === LETTER_CORRECT && this.correct > 0) {
      this.correct -= 1;
    } else if (prevState === LETTER_INCORRECT && this.mistakes > 0) {
      this.mistakes -= 1;
    }
    if (this.typedCount > 0) this.typedCount -= 1;
    this.letterStates[this.cursor] = LETTER_PENDING;
    this._updateActiveWord();
    return RESULT_UPDATED;
  }

  /**
   * Format a minimal plain-text shareable score string:
   * e.g. `typer · 78 wpm · 98% · 60s` (or with ` · new best` when beaten).
   * @returns {string}
   */
  formatShareText() {
    const base = `typer · ${this.wpm} wpm · ${this.accuracy}% · ${this.sessionDuration}s`;
    return this.isNewBest ? `${base} · new best` : base;
  }
}
