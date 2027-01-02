// @ts-check

import {
  LETTER_CORRECT,
  LETTER_INCORRECT,
  MODE_CHILL,
  MODE_TRAINING,
  TRAINING_DURATIONS,
  TyperEngine,
  sanitizeBestWpm,
} from './src/engine.js';

const root = document.documentElement;
const themeColorMeta = /** @type {HTMLMetaElement | null} */ (document.querySelector('meta[name="theme-color"]'));
const wordsNode = /** @type {HTMLElement} */ (document.querySelector('#words'));
const box = /** @type {HTMLElement} */ (document.querySelector('#typing-box'));
const capture = /** @type {HTMLTextAreaElement} */ (document.querySelector('#keyboard-capture'));
const practiceHead = /** @type {HTMLElement} */ (document.querySelector('#practice-head'));
const practiceFoot = /** @type {HTMLElement} */ (document.querySelector('#practice-foot'));
const timerNode = /** @type {HTMLElement} */ (document.querySelector('#timer'));
const chillLabel = /** @type {HTMLElement} */ (document.querySelector('#chill-label'));
const wordCountNode = /** @type {HTMLElement} */ (document.querySelector('#word-count'));
const resultPanel = /** @type {HTMLElement} */ (document.querySelector('#result-panel'));
const resultEyebrow = /** @type {HTMLElement} */ (document.querySelector('#result-eyebrow'));
const resultBest = /** @type {HTMLElement} */ (document.querySelector('#result-best'));
const statWpm = /** @type {HTMLElement} */ (document.querySelector('#stat-wpm'));
const statAccuracy = /** @type {HTMLElement} */ (document.querySelector('#stat-accuracy'));
const statErrors = /** @type {HTMLElement} */ (document.querySelector('#stat-errors'));
const restartButton = /** @type {HTMLButtonElement} */ (document.querySelector('#restart-button'));
const copyResultButton = /** @type {HTMLButtonElement} */ (document.querySelector('#copy-result-button'));
const footRestartButton = /** @type {HTMLButtonElement} */ (document.querySelector('#foot-restart'));
const modeButtons = /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('.mode-button'));
const themeButton = /** @type {HTMLButtonElement} */ (document.querySelector('.theme-button'));
const themeLabel = /** @type {HTMLElement} */ (document.querySelector('.theme-label'));
const settingsButton = /** @type {HTMLButtonElement} */ (document.querySelector('#settings-button'));
const settingsPanel = /** @type {HTMLElement} */ (document.querySelector('#settings-panel'));
const settingWordCount = /** @type {HTMLInputElement} */ (document.querySelector('#setting-word-count'));
const settingTimer = /** @type {HTMLInputElement} */ (document.querySelector('#setting-timer'));
const settingMistakes = /** @type {HTMLInputElement} */ (document.querySelector('#setting-mistakes'));
const settingDuration = /** @type {HTMLSelectElement} */ (document.querySelector('#setting-duration'));
const coffeeLink = /** @type {HTMLAnchorElement} */ (document.querySelector('#coffee-link'));

const SETTINGS_KEY = 'typer-display-settings';
const BEST_WPM_KEY = 'typer-best-wpm';
const THEME_KEY = 'typer-theme';
const COFFEE_URL = 'https://ko-fi.com/not1618033';

/**
 * @template T
 * @param {string} key
 * @param {T} fallback
 * @returns {T}
 */
function readStorageJson(key, fallback) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || 'null');
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

/**
 * @param {string} key
 * @param {unknown} value
 */
function writeStorageJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Continue working for this session if storage is unavailable.
  }
}

const savedSettings = readStorageJson(SETTINGS_KEY, /** @type {Record<string, unknown>} */ ({}));
const displayOptions = {
  wordCount: typeof savedSettings.wordCount === 'boolean' ? savedSettings.wordCount : true,
  timer: typeof savedSettings.timer === 'boolean' ? savedSettings.timer : true,
  mistakes: typeof savedSettings.mistakes === 'boolean' ? savedSettings.mistakes : true,
  duration: TRAINING_DURATIONS.includes(Number(savedSettings.duration))
    ? Number(savedSettings.duration)
    : 60,
};

const savedBests = readStorageJson(BEST_WPM_KEY, /** @type {Record<string, unknown>} */ ({}));
/** @type {Record<number, number>} */
const bestWpms = { 15: 0, 30: 0, 60: 0, 120: 0 };
for (const d of TRAINING_DURATIONS) {
  bestWpms[d] = sanitizeBestWpm(savedBests[d]);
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

/**
 * @param {'light' | 'dark'} theme
 * @param {boolean} [persist]
 */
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

/**
 * @param {number} seconds
 * @returns {string}
 */
function formatTime(seconds) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

if (COFFEE_URL) {
  coffeeLink.href = COFFEE_URL;
  coffeeLink.hidden = false;
}

const engine = new TyperEngine({
  ...displayOptions,
  bestWpms,
});

let renderedDeckRev = 0;
/** @type {HTMLSpanElement[]} */
let letterNodes = [];
/** @type {HTMLSpanElement[]} */
let wordNodes = [];
let activeWordIndex = -1;
let wasFinished = false;
/** @type {number | null} */
let ticker = null;
/** @type {number | null} */
let copyFeedbackTimer = null;
let isComposing = false;

function nowMs() {
  return Math.floor(performance.now());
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

function ensureTicker() {
  if (engine.mode === MODE_TRAINING && engine.started && !engine.finished) {
    if (ticker === null) {
      ticker = window.setInterval(() => {
        engine.tick(nowMs());
        render();
      }, 200);
    }
  } else {
    stopTicker();
  }
}

function buildDeckDom() {
  letterNodes = [];
  wordNodes = [];
  activeWordIndex = -1;

  const fragment = document.createDocumentFragment();
  const words = engine.words;

  for (let w = 0; w < words.length; w++) {
    const wordSpan = document.createElement('span');
    wordSpan.className = 'word';

    for (const ch of words[w].text) {
      const char = document.createElement('span');
      char.className = 'letter';
      char.textContent = ch;
      wordSpan.append(char);
      letterNodes.push(char);
    }

    wordNodes.push(wordSpan);
    fragment.append(wordSpan);

    if (w < words.length - 1) {
      const gap = document.createElement('span');
      gap.className = 'letter space';
      gap.textContent = ' ';
      fragment.append(gap);
      letterNodes.push(gap);
    }
  }

  wordsNode.replaceChildren(fragment);
  renderedDeckRev = engine.deckRev;
}

function resetCopyLabel() {
  if (copyFeedbackTimer !== null) {
    window.clearTimeout(copyFeedbackTimer);
    copyFeedbackTimer = null;
  }
  copyResultButton.textContent = 'copy result';
}

function render(refocusOnReset = false) {
  ensureTicker();

  const isTraining = engine.mode === MODE_TRAINING;
  modeButtons.forEach((item) => {
    const active = (item.dataset.mode === 'training') === isTraining;
    item.classList.toggle('is-active', active);
    item.setAttribute('aria-pressed', String(active));
  });
  chillLabel.hidden = isTraining;

  settingWordCount.checked = engine.options.wordCount;
  settingTimer.checked = engine.options.timer;
  settingMistakes.checked = engine.options.mistakes;
  settingDuration.value = String(engine.options.duration);
  wordCountNode.hidden = !engine.options.wordCount;
  timerNode.hidden = !isTraining || !engine.options.timer;
  root.dataset.highlightMistakes = String(engine.options.mistakes);

  if (isTraining) {
    timerNode.textContent = formatTime(engine.secondsLeft);
  }
  const rem = engine.remainingWords;
  wordCountNode.textContent = `${rem} ${rem === 1 ? 'word' : 'words'}`;

  if (engine.finished) {
    if (!wasFinished) {
      capture.disabled = true;
      capture.value = '';
      capture.blur();
      practiceHead.hidden = true;
      box.hidden = true;
      practiceFoot.hidden = true;
      resultPanel.hidden = false;
      statWpm.textContent = String(engine.wpm);
      statAccuracy.textContent = `${engine.accuracy}%`;
      statErrors.textContent = String(engine.mistakes);
      resultEyebrow.textContent = `${engine.sessionDuration} seconds`;

      const best = engine.currentBestWpm;
      if (engine.isNewBest) {
        bestWpms[engine.sessionDuration] = best;
        writeStorageJson(BEST_WPM_KEY, bestWpms);
        resultBest.textContent = 'new best';
        resultBest.classList.add('is-new');
        resultBest.hidden = false;
      } else if (best > 0) {
        resultBest.textContent = `best ${best} wpm`;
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

  if (wasFinished || !resultPanel.hidden) {
    resultPanel.hidden = true;
    practiceHead.hidden = false;
    box.hidden = false;
    practiceFoot.hidden = false;
    capture.disabled = false;
    capture.value = '';
    wasFinished = false;
  }

  if (engine.deckRev !== renderedDeckRev) {
    buildDeckDom();
  }

  const states = engine.letterStates;
  const cursor = engine.cursor;
  for (let i = 0; i < letterNodes.length; i++) {
    const node = letterNodes[i];
    const st = states[i];
    node.classList.toggle('correct', st === LETTER_CORRECT);
    node.classList.toggle('incorrect', st === LETTER_INCORRECT);
    node.classList.toggle('current', i === cursor);
  }

  if (engine.activeWord !== activeWordIndex) {
    if (activeWordIndex >= 0 && wordNodes[activeWordIndex]) {
      wordNodes[activeWordIndex].classList.remove('current-word');
    }
    if (engine.activeWord >= 0 && wordNodes[engine.activeWord]) {
      wordNodes[engine.activeWord].classList.add('current-word');
    }
    activeWordIndex = engine.activeWord;
  }

  if (refocusOnReset) {
    focusCapture();
  }
}

function saveDisplayOptions() {
  writeStorageJson(SETTINGS_KEY, displayOptions);
  engine.setOptions(displayOptions);
  render();
}

function resetSession() {
  stopTicker();
  resetCopyLabel();
  isComposing = false;
  capture.value = '';
  engine.reset();
  render(true);
}

/**
 * @param {string} text
 */
function typeCharacters(text) {
  if (capture.disabled) return;
  const ts = nowMs();
  for (const ch of text) {
    if (ch === '\n' || ch === '\r') continue;
    engine.typeChar(ch, ts);
  }
  render();
}

function handleBackspace() {
  if (capture.disabled) return;
  engine.backspace(nowMs());
  render();
}

modeButtons.forEach((button) => {
  button.addEventListener('click', () => {
    const nextMode = button.dataset.mode === 'chill' ? MODE_CHILL : MODE_TRAINING;
    if (!engine.setMode(nextMode)) {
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
  const target = /** @type {HTMLInputElement | HTMLSelectElement} */ (event.target);
  const option = target.id.replace('setting-', '');
  if (option === 'word-count') displayOptions.wordCount = /** @type {HTMLInputElement} */ (target).checked;
  if (option === 'timer') displayOptions.timer = /** @type {HTMLInputElement} */ (target).checked;
  if (option === 'mistakes') displayOptions.mistakes = /** @type {HTMLInputElement} */ (target).checked;
  if (option === 'duration') displayOptions.duration = Number(target.value);
  saveDisplayOptions();
});

settingsPanel.addEventListener('focusout', (event) => {
  const next = /** @type {Node | null} */ (event.relatedTarget);
  if (next && !settingsPanel.contains(next) && next !== settingsButton) {
    closeSettings(false);
  }
});

document.addEventListener('pointerdown', (event) => {
  const target = /** @type {Element | null} */ (event.target);
  if (target && !settingsPanel.hidden && !settingsPanel.contains(target) && !settingsButton.contains(target)) {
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
capture.addEventListener('compositionstart', () => {
  isComposing = true;
});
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

async function copyResultText() {
  const text = engine.formatShareText();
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
copyResultButton.addEventListener('click', () => {
  void copyResultText();
});
footRestartButton.addEventListener('click', resetSession);

applyTheme(getInitialTheme(), false);
render(true);
