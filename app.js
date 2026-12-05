const WORDS = `about above across act after again against age ago air all almost alone along already also always among amount an and animal answer any area arm around art as ask at away back bad bank base be beach bear beat become bed before begin behind believe best better between big bird black blood blue body book both box boy bring build but buy by call calm came can care carry case cat cause change check child city class clean clear close cold come common complete cook cool could country course cover cut dark day decide deep develop did differ do dog done door down draw dream drink drive during each earth easy eat education effect effort end enough enter even ever every example eye face fact fall family far fast father fear feel few field find fire first fish five follow food foot for form found four free friend from full game gave get girl give glass go good great green ground group grow guess guy hair half hand happen happy hard has have he head hear heart heat help her here high him his history hold home hope horse hot hour house how hundred i idea if important in include into is it job join just keep kind king know land language large last late learn leave left less let life light like line list little live long look love low machine made main make man many map mark may me mean measure meet member mind minute miss moment money month moon more morning most mother mountain move much music must my name near need never new next night no north not note number object of off often oil old on once one only open or order other our out over own page paper part pass past people perfect person picture place plan play point power problem program public put question quick quite rain reach read ready real record red remember report rest return right room round run said same saw say school sea second see seem send sense sentence serve set seven several she ship short should show side simple since six small so some something sometimes soon sound south space speak special spend spring stand start state still story street strong student study such summer sure system table take talk tell ten than that the their them then there these they thing think this those thought three through time to together too took town travel tree true try turn two under understand until up upon us use usually value vary very view voice wait walk want warm was watch water way we well went were west what when where which while white who whole why will wind with within without work world would write year yes yet you young`.split(/\s+/);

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
const statWpm = document.querySelector('#stat-wpm');
const statAccuracy = document.querySelector('#stat-accuracy');
const statErrors = document.querySelector('#stat-errors');
const restartButton = document.querySelector('#restart-button');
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
const WORDS_PER_ROUND = 20;
const SETTINGS_KEY = 'typer-display-settings';
const THEME_KEY = 'typer-theme';

let mode = 'training';
let deck = [];
let deckText = '';
let letterNodes = [];
let wordNodes = [];
let wordRanges = [];
let activeWordIndex = -1;
let cursor = 0;
let typed = [];
let secondsLeft = 60;
let ticker = null;
let startedAt = null;
let deadlineAt = null;
let sessionDuration = 60;
let isComposing = false;
let stats = { correct: 0, mistakes: 0, typed: 0 };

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

// The Ko-fi link stays subtle in the footer.
const COFFEE_URL = 'https://ko-fi.com/not1618033';
if (COFFEE_URL) {
  coffeeLink.href = COFFEE_URL;
  coffeeLink.hidden = false;
}

function makeDeck() {
  const shuffled = [...WORDS];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, WORDS_PER_ROUND);
}

function countCompletedWords() {
  let completed = 0;
  for (const range of wordRanges) {
    if (cursor >= range.end) completed++;
    else break;
  }
  return completed;
}

function updateWordCount() {
  const remaining = Math.max(0, WORDS_PER_ROUND - countCompletedWords());
  wordCountNode.textContent = `${remaining} ${remaining === 1 ? 'word' : 'words'}`;
}

function findWordIndexAt(pos) {
  for (let i = 0; i < wordRanges.length; i++) {
    if (pos >= wordRanges[i].start && pos < wordRanges[i].end) return i;
  }
  return -1;
}

function updateActiveWord() {
  const nextIndex = findWordIndexAt(cursor);
  if (nextIndex === activeWordIndex) return;
  if (activeWordIndex >= 0 && wordNodes[activeWordIndex]) {
    wordNodes[activeWordIndex].classList.remove('current-word');
  }
  if (nextIndex >= 0 && wordNodes[nextIndex]) {
    wordNodes[nextIndex].classList.add('current-word');
  }
  activeWordIndex = nextIndex;
}

function buildDeckDom() {
  deckText = deck.join(' ');
  letterNodes = [];
  wordNodes = [];
  wordRanges = [];
  activeWordIndex = -1;

  const fragment = document.createDocumentFragment();
  let offset = 0;

  for (let w = 0; w < deck.length; w++) {
    const word = deck[w];
    const wordSpan = document.createElement('span');
    wordSpan.className = 'word';
    const start = offset;

    for (let i = 0; i < word.length; i++) {
      const char = document.createElement('span');
      char.className = 'letter';
      char.textContent = word[i];
      wordSpan.append(char);
      letterNodes.push(char);
      offset++;
    }

    wordRanges.push({ start, end: offset });
    wordNodes.push(wordSpan);
    fragment.append(wordSpan);

    if (w < deck.length - 1) {
      const gap = document.createElement('span');
      gap.className = 'letter space';
      gap.textContent = ' ';
      fragment.append(gap);
      letterNodes.push(gap);
      offset++;
    }
  }

  wordsNode.replaceChildren(fragment);
  if (letterNodes[0]) letterNodes[0].classList.add('current');
  updateActiveWord();
  updateWordCount();
}

function formatTime(seconds) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function updateTimer() {
  if (mode === 'training') timerNode.textContent = formatTime(secondsLeft);
}

function applyDisplayOptions() {
  settingWordCount.checked = displayOptions.wordCount;
  settingTimer.checked = displayOptions.timer;
  settingMistakes.checked = displayOptions.mistakes;
  settingDuration.value = String(displayOptions.duration);
  wordCountNode.hidden = !displayOptions.wordCount;
  timerNode.hidden = mode !== 'training' || !displayOptions.timer;
  root.dataset.highlightMistakes = String(displayOptions.mistakes);
}

function saveDisplayOptions() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(displayOptions));
  } catch {
    // Display options still work for this session without local storage.
  }
  applyDisplayOptions();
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

function startTimer() {
  if (ticker || mode !== 'training') return;
  startedAt = performance.now();
  deadlineAt = startedAt + sessionDuration * 1000;
  ticker = window.setInterval(() => {
    const remainingMs = deadlineAt - performance.now();
    secondsLeft = Math.max(0, Math.ceil(remainingMs / 1000));
    updateTimer();
    if (remainingMs <= 0) finishSession();
  }, 200);
}

function resetSession() {
  window.clearInterval(ticker);
  ticker = null;
  deck = makeDeck();
  cursor = 0;
  typed = [];
  isComposing = false;
  sessionDuration = displayOptions.duration;
  secondsLeft = sessionDuration;
  startedAt = null;
  deadlineAt = null;
  stats = { correct: 0, mistakes: 0, typed: 0 };
  resultPanel.hidden = true;
  practiceHead.hidden = false;
  box.hidden = false;
  practiceFoot.hidden = false;
  capture.disabled = false;
  capture.value = '';
  updateTimer();
  buildDeckDom();
  focusCapture();
}

function finishSession() {
  window.clearInterval(ticker);
  ticker = null;
  if (mode === 'training') {
    secondsLeft = 0;
    updateTimer();
  }
  capture.disabled = true;
  capture.value = '';
  capture.blur();
  practiceHead.hidden = true;
  box.hidden = true;
  practiceFoot.hidden = true;
  resultPanel.hidden = false;

  const elapsed = Math.max(1, Math.min(sessionDuration, (performance.now() - (startedAt ?? performance.now())) / 1000));
  const wpm = Math.round((stats.correct / 5) / (elapsed / 60));
  const accuracy = stats.typed ? Math.round((stats.correct / stats.typed) * 100) : 100;
  statWpm.textContent = String(wpm);
  statAccuracy.textContent = `${accuracy}%`;
  statErrors.textContent = String(stats.mistakes);
  resultEyebrow.textContent = `${sessionDuration} seconds`;
  restartButton.focus({ preventScroll: true });
}

function typeCharacter(character) {
  if (capture.disabled) return;
  if (mode === 'training' && ticker && performance.now() >= deadlineAt) {
    finishSession();
    return;
  }
  if (cursor >= deckText.length) return;
  if (mode === 'training' && !ticker) startTimer();

  const expected = deckText[cursor];
  const currentNode = letterNodes[cursor];
  typed[cursor] = character;
  stats.typed++;

  if (character === expected) {
    stats.correct++;
    currentNode.classList.add('correct');
  } else {
    stats.mistakes++;
    currentNode.classList.add('incorrect');
  }
  currentNode.classList.remove('current');
  cursor++;

  if (cursor >= deckText.length) {
    deck = makeDeck();
    cursor = 0;
    typed = [];
    buildDeckDom();
  } else {
    letterNodes[cursor].classList.add('current');
    updateActiveWord();
    updateWordCount();
  }
}

function handleBackspace() {
  if (capture.disabled) return;
  if (mode === 'training' && ticker && performance.now() >= deadlineAt) {
    finishSession();
    return;
  }
  if (cursor <= 0) return;

  if (letterNodes[cursor]) letterNodes[cursor].classList.remove('current');
  cursor--;
  const expected = deckText[cursor];
  if (typed[cursor] === expected) stats.correct--;
  else stats.mistakes--;
  stats.typed--;
  delete typed[cursor];

  const node = letterNodes[cursor];
  node.classList.remove('correct', 'incorrect');
  node.classList.add('current');
  updateActiveWord();
  updateWordCount();
}

modeButtons.forEach((button) => {
  button.addEventListener('click', () => {
    if (button.dataset.mode === mode) {
      focusCapture();
      return;
    }
    mode = button.dataset.mode;
    modeButtons.forEach((item) => {
      const active = item === button;
      item.classList.toggle('is-active', active);
      item.setAttribute('aria-pressed', String(active));
    });
    chillLabel.hidden = mode === 'training';
    applyDisplayOptions();
    resetSession();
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
  if (option === 'duration') {
    displayOptions.duration = Number(event.target.value);
    if (!ticker && resultPanel.hidden && mode === 'training') {
      secondsLeft = displayOptions.duration;
      sessionDuration = displayOptions.duration;
      updateTimer();
    }
  }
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
  for (const ch of value) {
    if (ch !== '\n' && ch !== '\r') typeCharacter(ch);
  }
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
  for (const ch of value) {
    if (ch !== '\n' && ch !== '\r') typeCharacter(ch);
  }
});

restartButton.addEventListener('click', resetSession);
footRestartButton.addEventListener('click', resetSession);

applyTheme(getInitialTheme(), false);
applyDisplayOptions();
resetSession();
