const WORDS = `about above across act after again against age ago air all almost alone along already also always among amount an and animal answer any area arm around art as ask at away back bad bank base be beach bear beat become bed before begin behind believe best better between big bird black blood blue body book both box boy bring build but buy by call calm came can care carry case cat cause change check child city class clean clear close cold come common complete cook cool could country course cover cut dark day decide deep develop did differ do dog done door down draw dream drink drive during each earth easy eat education effect effort end enough enter even ever every example eye face fact fall family far fast father fear feel few field find fire first fish five follow food foot for form found four free friend from full game gave get girl give glass go good great green ground group grow guess guy hair half hand happen happy hard has have he head hear heart heat help her here high him his history hold home hope horse hot hour house how hundred I idea if important in include into is it job join just keep kind king know land language large last late learn leave left less let life light like line list little live long look love low machine made main make man many map mark may me mean measure meet member mind minute miss moment money month moon more morning most mother mountain move much music must my name near need never new next night no north not note number object of off often oil old on once one only open or order other our out over own page paper part pass past people perfect person picture place plan play point power problem program public put question quick quite rain reach read ready real record red remember report rest return right room round run said same saw say school sea second see seem send sense sentence serve set seven several she ship short should show side simple since six small so some something sometimes soon sound south space speak special spend spring stand start state still story street strong student study such summer sure system table take talk tell ten than that the their them then there these they thing think this those thought three through time to together too took town travel tree true try turn two under understand until up upon us use usually value vary very view voice wait walk want warm was watch water way we well went were west what when where which while white who whole why will wind with within without work world would write year yes yet you young`.split(/\s+/);

const app = document.querySelector('#app');
const wordsNode = document.querySelector('#words');
const box = document.querySelector('#typing-box');
const capture = document.querySelector('#keyboard-capture');
const timerNode = document.querySelector('#timer');
const wordCountNode = document.querySelector('#word-count');
const resultPanel = document.querySelector('#result-panel');
const themeButton = document.querySelector('.theme-button');
const themeLabel = document.querySelector('.theme-label');
const settingsButton = document.querySelector('#settings-button');
const settingsPanel = document.querySelector('#settings-panel');
const coffeeLink = document.querySelector('#coffee-link');
const TRAINING_DURATIONS = [15, 30, 60, 120];
const WORDS_PER_ROUND = 20;

let mode = 'training';
let deck = [];
let cursor = 0;
let typed = [];
let secondsLeft = 60;
let ticker = null;
let startedAt = null;
let deadlineAt = null;
let sessionDuration = 60;
let stats = { correct: 0, mistakes: 0, typed: 0 };
const displayOptions = { wordCount: true, timer: true, mistakes: true, duration: 60 };

try {
  Object.assign(displayOptions, JSON.parse(localStorage.getItem('typer-display-settings') || '{}'));
} catch {
  // Use defaults when local storage is unavailable or malformed.
}
delete displayOptions.endless;
displayOptions.wordCount = typeof displayOptions.wordCount === 'boolean' ? displayOptions.wordCount : true;
displayOptions.timer = typeof displayOptions.timer === 'boolean' ? displayOptions.timer : true;
displayOptions.mistakes = typeof displayOptions.mistakes === 'boolean' ? displayOptions.mistakes : true;
displayOptions.duration = Number(displayOptions.duration);
if (!TRAINING_DURATIONS.includes(displayOptions.duration)) displayOptions.duration = 60;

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

function renderWords() {
  const text = deck.join(' ');
  wordsNode.replaceChildren();
  let wordIndex = 0;
  let offset = 0;
  for (const word of deck) {
    const wordSpan = document.createElement('span');
    wordSpan.className = `word${cursor >= offset && cursor < offset + word.length ? ' current-word' : ''}`;
    for (let i = 0; i < word.length; i++) {
      const position = offset + i;
      const char = document.createElement('span');
      char.className = 'letter';
      char.textContent = word[i];
      if (position < cursor) {
        char.classList.add(typed[position] === text[position] ? 'correct' : 'incorrect');
      } else if (position === cursor && cursor < text.length) {
        char.classList.add('current');
      }
      wordSpan.append(char);
    }
    wordsNode.append(wordSpan);
    wordIndex++;
    offset += word.length;
    if (wordIndex < deck.length) {
      const gap = document.createElement('span');
      gap.className = 'letter';
      gap.textContent = ' ';
      if (offset < cursor) gap.classList.add(typed[offset] === ' ' ? 'correct' : 'incorrect');
      else if (offset === cursor) gap.classList.add('current');
      wordsNode.append(gap);
      offset++;
    }
  }
  wordCountNode.textContent = `${Math.max(0, WORDS_PER_ROUND - countCompletedWords())} words`;
}

function countCompletedWords() {
  const text = deck.join(' ');
  return text.slice(0, cursor).trim().split(/\s+/).filter(Boolean).length;
}

function formatTime(seconds) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function updateTimer() {
  if (mode === 'training') timerNode.textContent = formatTime(secondsLeft);
}

function applyDisplayOptions() {
  document.querySelector('#setting-word-count').checked = displayOptions.wordCount;
  document.querySelector('#setting-timer').checked = displayOptions.timer;
  document.querySelector('#setting-mistakes').checked = displayOptions.mistakes;
  document.querySelector('#setting-duration').value = String(displayOptions.duration);
  wordCountNode.hidden = !displayOptions.wordCount;
  timerNode.hidden = mode !== 'training' || !displayOptions.timer;
  app.dataset.highlightMistakes = String(displayOptions.mistakes);
}

function saveDisplayOptions() {
  try {
    localStorage.setItem('typer-display-settings', JSON.stringify(displayOptions));
  } catch {
    // Display options still work for this session without local storage.
  }
  applyDisplayOptions();
}

function startTimer() {
  if (ticker || mode !== 'training') return;
  startedAt = Date.now();
  deadlineAt = startedAt + sessionDuration * 1000;
  ticker = window.setInterval(() => {
    secondsLeft = Math.max(0, Math.ceil((deadlineAt - Date.now()) / 1000));
    updateTimer();
    if (Date.now() >= deadlineAt) finishSession();
  }, 250);
}

function resetSession() {
  window.clearInterval(ticker);
  ticker = null;
  deck = makeDeck();
  cursor = 0;
  typed = [];
  sessionDuration = displayOptions.duration;
  secondsLeft = sessionDuration;
  startedAt = null;
  deadlineAt = null;
  stats = { correct: 0, mistakes: 0, typed: 0 };
  resultPanel.hidden = true;
  box.hidden = false;
  document.querySelector('.practice-foot').hidden = false;
  document.querySelector('#stats').hidden = false;
  document.querySelector('#result-eyebrow').textContent = 'session complete';
  capture.disabled = false;
  updateTimer();
  renderWords();
  capture.focus({ preventScroll: true });
}

function finishSession() {
  window.clearInterval(ticker);
  ticker = null;
  capture.disabled = true;
  capture.blur();
  resultPanel.hidden = false;
  box.hidden = true;
  document.querySelector('.practice-foot').hidden = true;
  const elapsed = Math.max(1, Math.min(sessionDuration, (Date.now() - (startedAt ?? Date.now())) / 1000));
  const wpm = Math.round((stats.correct / 5) / (elapsed / 60));
  const accuracy = stats.typed ? Math.round((stats.correct / stats.typed) * 100) : 100;
  document.querySelector('#stat-wpm').textContent = String(wpm);
  document.querySelector('#stat-accuracy').textContent = `${accuracy}%`;
  document.querySelector('#stat-errors').textContent = String(stats.mistakes);
  document.querySelector('#result-eyebrow').textContent = `${sessionDuration} seconds`;
  document.querySelector('#stats').hidden = false;
  document.querySelector('#restart-button').textContent = 'restart';
}

function advanceDeck() {
  if (cursor >= deck.join(' ').length) {
    deck = makeDeck();
    cursor = 0;
    typed = [];
    renderWords();
  } else {
    renderWords();
  }
}

function typeCharacter(character) {
  if (capture.disabled) return;
  if (mode === 'training' && ticker && Date.now() >= deadlineAt) {
    finishSession();
    return;
  }
  const target = deck.join(' ');
  if (cursor >= target.length) return;
  if (mode === 'training' && !ticker) startTimer();
  const expected = target[cursor];
  typed[cursor] = character;
  stats.typed++;
  if (character === expected) stats.correct++;
  else stats.mistakes++;
  cursor++;
  advanceDeck();
}

document.querySelectorAll('.mode-button').forEach((button) => {
  button.addEventListener('click', () => {
    mode = button.dataset.mode;
    document.querySelectorAll('.mode-button').forEach((item) => {
      const active = item === button;
      item.classList.toggle('is-active', active);
      item.setAttribute('aria-pressed', String(active));
    });
    const training = mode === 'training';
    document.querySelector('#chill-label').hidden = training;
    applyDisplayOptions();
    resetSession();
  });
});

themeButton.addEventListener('click', () => {
  const dark = app.dataset.theme !== 'dark';
  app.dataset.theme = dark ? 'dark' : 'light';
  themeLabel.textContent = dark ? 'dark' : 'light';
  themeButton.setAttribute('aria-label', `Switch to ${dark ? 'light' : 'dark'} theme`);
  document.querySelector('meta[name="theme-color"]').content = dark ? '#212121' : '#ffffff';
});

settingsButton.addEventListener('click', () => {
  settingsPanel.hidden = !settingsPanel.hidden;
  settingsButton.setAttribute('aria-expanded', String(!settingsPanel.hidden));
});

settingsPanel.addEventListener('change', (event) => {
  const option = event.target.id.replace('setting-', '');
  if (option === 'word-count') displayOptions.wordCount = event.target.checked;
  if (option === 'timer') displayOptions.timer = event.target.checked;
  if (option === 'mistakes') displayOptions.mistakes = event.target.checked;
  if (option === 'duration') {
    displayOptions.duration = Number(event.target.value);
    if (!ticker && mode === 'training') {
      secondsLeft = displayOptions.duration;
      sessionDuration = displayOptions.duration;
      updateTimer();
    }
  }
  saveDisplayOptions();
});

document.addEventListener('pointerdown', (event) => {
  if (!settingsPanel.contains(event.target) && !settingsButton.contains(event.target)) {
    settingsPanel.hidden = true;
    settingsButton.setAttribute('aria-expanded', 'false');
  }
});

box.addEventListener('click', () => capture.focus({ preventScroll: true }));
box.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') resetSession();
});
capture.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') { event.preventDefault(); resetSession(); return; }
  if (mode === 'training' && ticker && Date.now() >= deadlineAt) {
    finishSession();
    return;
  }
  if (event.key === 'Backspace') {
    event.preventDefault();
    if (cursor > 0) {
      const position = cursor - 1;
      const expected = deck.join(' ')[position];
      if (typed[position] === expected) stats.correct--;
      else stats.mistakes--;
      stats.typed--;
      delete typed[position];
      cursor--;
      renderWords();
    }
    return;
  }
  if (event.key === 'Delete') { event.preventDefault(); return; }
  if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault();
    typeCharacter(event.key === ' ' ? ' ' : event.key);
  }
});
document.querySelector('#restart-button').addEventListener('click', resetSession);

applyDisplayOptions();
resetSession();
