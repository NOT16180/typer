const root = document.documentElement;
const themeColorMeta = document.querySelector('meta[name="theme-color"]');
const wordsNode = document.querySelector('#words');
const box = document.querySelector('#typing-box');
const capture = document.querySelector('#keyboard-capture');
const practiceHead = document.querySelector('#practice-head');
const practiceFoot = document.querySelector('#practice-foot');
const timerNode = document.querySelector('#timer');
const chillLabel = document.querySelector('#chill-label');
const wordCountNode = document.querySelector('#word-count');
const resultPanel = document.querySelector('#result-panel');
const resultEyebrow = document.querySelector('#result-eyebrow');
const resultBest = document.querySelector('#result-best');
const statWpm = document.querySelector('#stat-wpm');
const statAccuracy = document.querySelector('#stat-accuracy');
const statErrors = document.querySelector('#stat-errors');
const restartButton = document.querySelector('#restart-button');
const copyResultButton = document.querySelector('#copy-result-button');
const footRestartButton = document.querySelector('#foot-restart');
const modeButtons = document.querySelectorAll('.mode-button');
const themeButton = document.querySelector('.theme-button');
const themeLabel = document.querySelector('.theme-label');
const settingsButton = document.querySelector('#settings-button');
const settingsPanel = document.querySelector('#settings-panel');
const settingWordCount = document.querySelector('#setting-word-count');
const settingTimer = document.querySelector('#setting-timer');
const settingMistakes = document.querySelector('#setting-mistakes');
const settingDuration = document.querySelector('#setting-duration');
const coffeeLink = document.querySelector('#coffee-link');

const TRAINING_DURATIONS = [15, 30, 60, 120];
const SETTINGS_KEY = 'typer-display-settings';
const BEST_WPM_KEY = 'typer-best-wpm';
const THEME_KEY = 'typer-theme';
const COFFEE_URL = 'https://ko-fi.com/not1618033';

const MODE_TRAINING = 0;
const MODE_CHILL = 1;
const LETTER_CORRECT = 1;
const LETTER_INCORRECT = 2;
const SUMMARY_LEN = 19;
const MAX_DECK_BYTES = 256;
const MAX_SHARE_BYTES = 128;
const WORD_RANGE_U16S = 40;

const decoder = new TextDecoder();

const displayOptions = { wordCount: true, timer: true, mistakes: true, duration: 60 };
try {
  const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
  if (raw && typeof raw === 'object') {
    if (typeof raw.wordCount === 'boolean') displayOptions.wordCount = raw.wordCount;
    if (typeof raw.timer === 'boolean') displayOptions.timer = raw.timer;
    if (typeof raw.mistakes === 'boolean') displayOptions.mistakes = raw.mistakes;
    const parsedDuration = Number(raw.duration);
    if (TRAINING_DURATIONS.includes(parsedDuration)) displayOptions.duration = parsedDuration;
  }
} catch {
  // Use defaults when local storage is unavailable or malformed.
}

const bestWpms = { 15: 0, 30: 0, 60: 0, 120: 0 };
try {
  const raw = JSON.parse(localStorage.getItem(BEST_WPM_KEY) || '{}');
  if (raw && typeof raw === 'object') {
    for (const d of TRAINING_DURATIONS) {
      const val = Number(raw[d]);
      if (Number.isInteger(val) && val > 0 && val <= 500) {
        bestWpms[d] = val;
      }
    }
  }
} catch {
  // Start with empty local records when local storage is unavailable.
}

function saveBestWpms() {
  try {
    localStorage.setItem(BEST_WPM_KEY, JSON.stringify(bestWpms));
  } catch {
    // Personal best still applies for this session without local storage.
  }
}

function getInitialTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Fall back to system preference when local storage is unavailable.
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme(theme, persist = false) {
  const dark = theme === 'dark';
  root.dataset.theme = dark ? 'dark' : 'light';
  themeLabel.textContent = dark ? 'dark' : 'light';
  themeButton.setAttribute('aria-label', `Switch to ${dark ? 'light' : 'dark'} theme`);
  if (themeColorMeta) themeColorMeta.content = dark ? '#212121' : '#ffffff';
  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light');
    } catch {
      // Theme still applies for this session without local storage.
    }
  }
}

if (COFFEE_URL) {
  coffeeLink.href = COFFEE_URL;
  coffeeLink.hidden = false;
}

function randomSeedBigInt() {
  if (globalThis.crypto?.getRandomValues) {
    const buf = new BigUint64Array(1);
    globalThis.crypto.getRandomValues(buf);
    if (buf[0] !== 0n) return buf[0];
  }
  return BigInt(Date.now()) ^ 0x9e3779b97f4a7c15n;
}

function nowMs() {
  return BigInt(Math.floor(performance.now()));
}

function formatTime(seconds) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

async function loadBloodWasm() {
  const response = await fetch('./typer.wasm');
  if (!response.ok) throw new Error(`Could not load typer.wasm (${response.status})`);
  let result;
  if (typeof WebAssembly.instantiateStreaming === 'function') {
    try {
      result = await WebAssembly.instantiateStreaming(response.clone());
    } catch {
      result = await WebAssembly.instantiate(await response.arrayBuffer());
    }
  } else {
    result = await WebAssembly.instantiate(await response.arrayBuffer());
  }
  const exports = result.instance.exports;
  if (typeof exports.__wasm_call_ctors === 'function') {
    exports.__wasm_call_ctors();
  }
  return exports;
}

let wasm = null;
let statePtr = 0;
let deckPtr = 0;
let statesPtr = 0;
let rangesPtr = 0;
let summaryPtr = 0;
let sharePtr = 0;

let renderedDeckRev = 0;
let letterNodes = [];
let wordNodes = [];
let activeWordIndex = -1;
let wasFinished = false;
let ticker = null;
let copyFeedbackTimer = null;
let isComposing = false;

function readSummary() {
  wasm.typer_write_summary(statePtr, summaryPtr, SUMMARY_LEN);
  const s = new Uint32Array(wasm.memory.buffer, summaryPtr, SUMMARY_LEN);
  return {
    mode: s[0],
    started: s[1] !== 0,
    finished: s[2] !== 0,
    secondsLeft: s[3],
    sessionDuration: s[4],
    deckRev: s[5],
    deckLen: s[6],
    cursor: s[7],
    activeWord: s[8] === 0xffffffff ? -1 : s[8],
    remainingWords: s[9],
    wpm: s[10],
    accuracy: s[11],
    mistakes: s[12],
    optWordCount: s[13] !== 0,
    optTimer: s[14] !== 0,
    optMistakes: s[15] !== 0,
    durationSec: s[16],
    bestWpm: s[17],
    isNewBest: s[18] !== 0,
  };
}

function focusCapture() {
  if (!capture.disabled) {
    capture.focus({ preventScroll: true });
  }
}

function closeSettings(refocus = false) {
  if (settingsPanel.hidden) return;
  settingsPanel.hidden = true;
  settingsButton.setAttribute('aria-expanded', 'false');
  if (refocus) focusCapture();
}

function stopTicker() {
  if (ticker !== null) {
    window.clearInterval(ticker);
    ticker = null;
  }
}

function ensureTicker(summary) {
  if (summary.mode === MODE_TRAINING && summary.started && !summary.finished) {
    if (ticker === null) {
      ticker = window.setInterval(() => {
        if (!wasm) return;
        wasm.typer_tick(statePtr, nowMs());
        render();
      }, 200);
    }
  } else {
    stopTicker();
  }
}

function buildDeckDom(summary) {
  const deckLen = wasm.typer_copy_deck(statePtr, deckPtr, MAX_DECK_BYTES) >>> 0;
  const deckText = decoder.decode(new Uint8Array(wasm.memory.buffer, deckPtr, deckLen));
  const rangesLen = wasm.typer_copy_word_ranges(statePtr, rangesPtr, WORD_RANGE_U16S) >>> 0;
  const ranges = new Uint16Array(wasm.memory.buffer, rangesPtr, rangesLen);

  letterNodes = [];
  wordNodes = [];
  activeWordIndex = -1;

  const fragment = document.createDocumentFragment();
  const wordCount = rangesLen / 2;

  for (let w = 0; w < wordCount; w++) {
    const start = ranges[w * 2];
    const end = ranges[w * 2 + 1];
    const wordSpan = document.createElement('span');
    wordSpan.className = 'word';

    for (let i = start; i < end; i++) {
      const char = document.createElement('span');
      char.className = 'letter';
      char.textContent = deckText[i];
      wordSpan.append(char);
      letterNodes.push(char);
    }

    wordNodes.push(wordSpan);
    fragment.append(wordSpan);

    if (w < wordCount - 1) {
      const gap = document.createElement('span');
      gap.className = 'letter space';
      gap.textContent = ' ';
      fragment.append(gap);
      letterNodes.push(gap);
    }
  }

  wordsNode.replaceChildren(fragment);
  renderedDeckRev = summary.deckRev;
}

function render(refocusOnReset = false) {
  if (!wasm) return;
  const summary = readSummary();
  ensureTicker(summary);

  // Sync mode buttons & labels
  const isTraining = summary.mode === MODE_TRAINING;
  modeButtons.forEach((item) => {
    const active = (item.dataset.mode === 'training') === isTraining;
    item.classList.toggle('is-active', active);
    item.setAttribute('aria-pressed', String(active));
  });
  chillLabel.hidden = isTraining;

  // Sync display options
  settingWordCount.checked = summary.optWordCount;
  settingTimer.checked = summary.optTimer;
  settingMistakes.checked = summary.optMistakes;
  settingDuration.value = String(summary.durationSec);
  wordCountNode.hidden = !summary.optWordCount;
  timerNode.hidden = !isTraining || !summary.optTimer;
  root.dataset.highlightMistakes = String(summary.optMistakes);

  if (isTraining) {
    timerNode.textContent = formatTime(summary.secondsLeft);
  }
  wordCountNode.textContent = `${summary.remainingWords} ${summary.remainingWords === 1 ? 'word' : 'words'}`;

  if (summary.finished) {
    if (!wasFinished) {
      capture.disabled = true;
      capture.value = '';
      capture.blur();
      practiceHead.hidden = true;
      box.hidden = true;
      practiceFoot.hidden = true;
      resultPanel.hidden = false;
      statWpm.textContent = String(summary.wpm);
      statAccuracy.textContent = `${summary.accuracy}%`;
      statErrors.textContent = String(summary.mistakes);
      resultEyebrow.textContent = `${summary.sessionDuration} seconds`;

      if (summary.isNewBest) {
        bestWpms[summary.sessionDuration] = summary.bestWpm;
        saveBestWpms();
        resultBest.textContent = 'new best';
        resultBest.classList.add('is-new');
        resultBest.hidden = false;
      } else if (summary.bestWpm > 0) {
        resultBest.textContent = `best ${summary.bestWpm} wpm`;
        resultBest.classList.remove('is-new');
        resultBest.hidden = false;
      } else {
        resultBest.hidden = true;
        resultBest.classList.remove('is-new');
      }

      resetCopyLabel();
      restartButton.focus({ preventScroll: true });
      wasFinished = true;
    }
    return;
  }

  if (wasFinished || resultPanel.hidden === false) {
    resultPanel.hidden = true;
    practiceHead.hidden = false;
    box.hidden = false;
    practiceFoot.hidden = false;
    capture.disabled = false;
    capture.value = '';
    wasFinished = false;
  }

  if (summary.deckRev !== renderedDeckRev) {
    buildDeckDom(summary);
  }

  // Sync letter classes from Blood WASM state
  const statesLen = wasm.typer_copy_letter_states(statePtr, statesPtr, MAX_DECK_BYTES) >>> 0;
  const states = new Uint8Array(wasm.memory.buffer, statesPtr, statesLen);
  for (let i = 0; i < letterNodes.length; i++) {
    const node = letterNodes[i];
    const st = states[i];
    node.classList.toggle('correct', st === LETTER_CORRECT);
    node.classList.toggle('incorrect', st === LETTER_INCORRECT);
    node.classList.toggle('current', i === summary.cursor);
  }

  if (summary.activeWord !== activeWordIndex) {
    if (activeWordIndex >= 0 && wordNodes[activeWordIndex]) {
      wordNodes[activeWordIndex].classList.remove('current-word');
    }
    if (summary.activeWord >= 0 && wordNodes[summary.activeWord]) {
      wordNodes[summary.activeWord].classList.add('current-word');
    }
    activeWordIndex = summary.activeWord;
  }

  if (refocusOnReset) {
    focusCapture();
  }
}

function saveDisplayOptions() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(displayOptions));
  } catch {
    // Display options still work for this session without local storage.
  }
  if (wasm) {
    wasm.typer_set_options(
      statePtr,
      displayOptions.wordCount ? 1 : 0,
      displayOptions.timer ? 1 : 0,
      displayOptions.mistakes ? 1 : 0,
      displayOptions.duration,
    );
    render();
  }
}

function resetSession() {
  if (!wasm) return;
  stopTicker();
  resetCopyLabel();
  isComposing = false;
  capture.value = '';
  wasm.typer_reset(statePtr);
  render(true);
}

function typeCharacters(text) {
  if (!wasm || capture.disabled) return;
  const ts = nowMs();
  for (const ch of text) {
    if (ch === '\n' || ch === '\r') continue;
    const code = ch.charCodeAt(0);
    wasm.typer_type_char(statePtr, code <= 127 ? code : 0xff, ts);
  }
  render();
}

function handleBackspace() {
  if (!wasm || capture.disabled) return;
  wasm.typer_backspace(statePtr, nowMs());
  render();
}

modeButtons.forEach((button) => {
  button.addEventListener('click', () => {
    if (!wasm) return;
    const nextMode = button.dataset.mode === 'chill' ? MODE_CHILL : MODE_TRAINING;
    const changed = wasm.typer_set_mode(statePtr, nextMode) !== 0;
    if (!changed) {
      focusCapture();
      return;
    }
    stopTicker();
    isComposing = false;
    capture.value = '';
    render(true);
  });
});

themeButton.addEventListener('click', (event) => {
  const nextTheme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(nextTheme, true);
  if (event.detail > 0) focusCapture();
});

settingsButton.addEventListener('click', () => {
  const opening = settingsPanel.hidden;
  settingsPanel.hidden = !opening;
  settingsButton.setAttribute('aria-expanded', String(opening));
  if (!opening) focusCapture();
});

settingsPanel.addEventListener('change', (event) => {
  const option = event.target.id.replace('setting-', '');
  if (option === 'word-count') displayOptions.wordCount = event.target.checked;
  if (option === 'timer') displayOptions.timer = event.target.checked;
  if (option === 'mistakes') displayOptions.mistakes = event.target.checked;
  if (option === 'duration') displayOptions.duration = Number(event.target.value);
  saveDisplayOptions();
});

settingsPanel.addEventListener('focusout', (event) => {
  const next = event.relatedTarget;
  if (next && !settingsPanel.contains(next) && next !== settingsButton) {
    closeSettings(false);
  }
});

document.addEventListener('pointerdown', (event) => {
  const target = event.target;
  if (!settingsPanel.hidden && !settingsPanel.contains(target) && !settingsButton.contains(target)) {
    const clickedInteractive = target.closest('button, a, input, select, label');
    closeSettings(!clickedInteractive);
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  event.preventDefault();
  if (!settingsPanel.hidden) {
    closeSettings(true);
    return;
  }
  resetSession();
});

box.addEventListener('click', () => focusCapture());
capture.addEventListener('focus', () => box.classList.add('is-focused'));
capture.addEventListener('blur', () => box.classList.remove('is-focused'));

capture.addEventListener('paste', (event) => event.preventDefault());
capture.addEventListener('compositionstart', () => { isComposing = true; });
capture.addEventListener('compositionend', () => {
  isComposing = false;
  const value = capture.value;
  capture.value = '';
  typeCharacters(value);
});

capture.addEventListener('keydown', (event) => {
  if (event.key === 'Backspace') {
    event.preventDefault();
    handleBackspace();
    return;
  }
  if (event.key === 'Delete' || event.key === 'Enter') {
    event.preventDefault();
  }
});

capture.addEventListener('beforeinput', (event) => {
  if (event.inputType === 'deleteContentBackward') {
    event.preventDefault();
    handleBackspace();
  }
});

capture.addEventListener('input', () => {
  if (isComposing) return;
  const value = capture.value;
  capture.value = '';
  typeCharacters(value);
});

function resetCopyLabel() {
  if (copyFeedbackTimer !== null) {
    window.clearTimeout(copyFeedbackTimer);
    copyFeedbackTimer = null;
  }
  copyResultButton.textContent = 'copy result';
}

async function copyResultText() {
  if (!wasm) return;
  const len = wasm.typer_format_share_text(statePtr, sharePtr, MAX_SHARE_BYTES) >>> 0;
  const text = decoder.decode(new Uint8Array(wasm.memory.buffer, sharePtr, len));
  if (!text) return;

  let copied = false;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      // Fall back to execCommand below when Clipboard API is unavailable.
    }
  }
  if (!copied) {
    const temp = document.createElement('textarea');
    temp.value = text;
    temp.setAttribute('readonly', '');
    temp.style.position = 'fixed';
    temp.style.opacity = '0';
    document.body.append(temp);
    temp.select();
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
    temp.remove();
  }

  resetCopyLabel();
  copyResultButton.textContent = copied ? 'copied' : 'copy failed';
  copyFeedbackTimer = window.setTimeout(() => {
    copyFeedbackTimer = null;
    copyResultButton.textContent = 'copy result';
  }, 1600);
}

restartButton.addEventListener('click', resetSession);
copyResultButton.addEventListener('click', () => { void copyResultText(); });
footRestartButton.addEventListener('click', resetSession);

applyTheme(getInitialTheme(), false);

loadBloodWasm()
  .then((exports) => {
    wasm = exports;
    const stateSize = wasm.typer_state_size() >>> 0;
    statePtr = wasm.blood_alloc(stateSize, 16) >>> 0;
    deckPtr = wasm.blood_alloc(MAX_DECK_BYTES, 16) >>> 0;
    statesPtr = wasm.blood_alloc(MAX_DECK_BYTES, 16) >>> 0;
    rangesPtr = wasm.blood_alloc(WORD_RANGE_U16S * 2, 16) >>> 0;
    summaryPtr = wasm.blood_alloc(SUMMARY_LEN * 4, 16) >>> 0;
    sharePtr = wasm.blood_alloc(MAX_SHARE_BYTES, 16) >>> 0;

    wasm.typer_init(
      statePtr,
      randomSeedBigInt(),
      displayOptions.wordCount ? 1 : 0,
      displayOptions.timer ? 1 : 0,
      displayOptions.mistakes ? 1 : 0,
      displayOptions.duration,
    );
    wasm.typer_set_best_wpms(
      statePtr,
      bestWpms[15],
      bestWpms[30],
      bestWpms[60],
      bestWpms[120],
    );
    render(true);
  })
  .catch((error) => {
    console.error('Failed to initialize Blood WASM:', error);
    wordsNode.textContent = 'Could not load typer.wasm. Serve this folder over HTTP.';
  });
