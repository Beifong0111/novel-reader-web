const fileInput = document.getElementById('fileInput');
const paragraphList = document.getElementById('paragraphList');
const fileName = document.getElementById('fileName');
const progressText = document.getElementById('progressText');
const playAllBtn = document.getElementById('playAllBtn');
const pauseBtn = document.getElementById('pauseBtn');
const resumeBtn = document.getElementById('resumeBtn');
const stopBtn = document.getElementById('stopBtn');
const voiceSelect = document.getElementById('voiceSelect');
const rateInput = document.getElementById('rateInput');
const rateValue = document.getElementById('rateValue');
const pitchInput = document.getElementById('pitchInput');
const pitchValue = document.getElementById('pitchValue');

const synth = window.speechSynthesis;
const STORAGE_KEY = 'novel-reader-state-v1';

let voices = [];
let paragraphs = [];
let currentIndex = -1;
let playQueue = [];
let playingWholeBook = false;
let currentUtterance = null;
let currentFileId = '';

function updateRangeLabels() {
  rateValue.textContent = Number(rateInput.value).toFixed(1);
  pitchValue.textContent = Number(pitchInput.value).toFixed(1);
}

function normalizeText(text) {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\u0000/g, '')
    .trim();
}

function splitParagraphs(text) {
  return normalizeText(text)
    .split(/\n\s*\n+/)
    .map(item => item.replace(/\n+/g, ' ').trim())
    .filter(Boolean);
}

function saveState() {
  const state = {
    fileName: fileName.textContent,
    currentIndex,
    rate: rateInput.value,
    pitch: pitchInput.value,
    voiceName: voiceSelect.value,
    paragraphs,
    currentFileId,
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const state = JSON.parse(raw);
    if (Array.isArray(state.paragraphs) && state.paragraphs.length) {
      paragraphs = state.paragraphs;
      currentIndex = Number.isInteger(state.currentIndex) ? state.currentIndex : -1;
      currentFileId = state.currentFileId || '';
      fileName.textContent = state.fileName || '上次阅读内容';
      rateInput.value = state.rate || '1';
      pitchInput.value = state.pitch || '1';
      renderParagraphs();
      updateProgress();
      queueMicrotask(() => {
        if (state.voiceName) voiceSelect.value = state.voiceName;
      });
    }
  } catch (error) {
    console.error('读取本地记录失败', error);
  }
}

function updateProgress() {
  if (!paragraphs.length) {
    progressText.textContent = '暂无内容';
    return;
  }
  if (currentIndex >= 0) {
    progressText.textContent = `当前进度：第 ${currentIndex + 1} / ${paragraphs.length} 段`;
  } else {
    progressText.textContent = `共 ${paragraphs.length} 段`;
  }
}

function renderParagraphs() {
  paragraphList.classList.toggle('empty', paragraphs.length === 0);
  if (!paragraphs.length) {
    paragraphList.innerHTML = '<div class="empty-state"><p>还没有内容，先上传 TXT 文件。</p></div>';
    return;
  }

  paragraphList.innerHTML = '';
  paragraphs.forEach((text, index) => {
    const card = document.createElement('article');
    card.className = 'paragraph-card';
    if (index === currentIndex) card.classList.add('active');
    if (index < currentIndex) card.classList.add('done');

    const side = document.createElement('div');
    side.className = 'card-side';

    const badge = document.createElement('div');
    badge.className = 'index-badge';
    badge.textContent = `第 ${index + 1} 段`;

    const playBtn = document.createElement('button');
    playBtn.className = 'play-btn';
    playBtn.textContent = '▶ 播放本段';
    playBtn.addEventListener('click', () => playSingle(index));

    const jumpBtn = document.createElement('button');
    jumpBtn.className = 'jump-btn';
    jumpBtn.textContent = '定位';
    jumpBtn.addEventListener('click', () => {
      currentIndex = index;
      updateProgress();
      saveState();
      renderParagraphs();
      document.querySelectorAll('.paragraph-card')[index]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    side.append(badge, playBtn, jumpBtn);

    const content = document.createElement('div');
    content.className = 'card-content';
    content.textContent = text;

    card.append(side, content);
    paragraphList.appendChild(card);
  });
}

function getSelectedVoice() {
  return voices.find(v => v.name === voiceSelect.value) || null;
}

function populateVoices() {
  voices = synth.getVoices().slice().sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  const previous = voiceSelect.value;
  voiceSelect.innerHTML = '';

  if (!voices.length) {
    const option = document.createElement('option');
    option.textContent = '当前浏览器没有可用语音';
    option.value = '';
    voiceSelect.appendChild(option);
    return;
  }

  voices.forEach(voice => {
    const option = document.createElement('option');
    option.value = voice.name;
    option.textContent = `${voice.name} (${voice.lang})`;
    voiceSelect.appendChild(option);
  });

  const zhVoice = voices.find(v => /^zh/i.test(v.lang));
  voiceSelect.value = voices.some(v => v.name === previous)
    ? previous
    : (zhVoice?.name || voices[0].name);
}

function speakParagraph(index, continueQueue = false) {
  if (!paragraphs[index]) return;
  synth.cancel();
  currentUtterance = new SpeechSynthesisUtterance(paragraphs[index]);
  currentUtterance.voice = getSelectedVoice();
  currentUtterance.rate = Number(rateInput.value);
  currentUtterance.pitch = Number(pitchInput.value);
  currentUtterance.lang = currentUtterance.voice?.lang || 'zh-CN';

  currentIndex = index;
  updateProgress();
  saveState();
  renderParagraphs();
  document.querySelectorAll('.paragraph-card')[index]?.scrollIntoView({ behavior: 'smooth', block: 'center' });

  currentUtterance.onend = () => {
    currentUtterance = null;
    if (continueQueue && playQueue.length) {
      const next = playQueue.shift();
      speakParagraph(next, true);
      return;
    }
    if (playingWholeBook && !playQueue.length) {
      playingWholeBook = false;
    }
  };

  currentUtterance.onerror = (event) => {
    console.error('朗读失败', event);
    playingWholeBook = false;
  };

  synth.speak(currentUtterance);
}

function playSingle(index) {
  playingWholeBook = false;
  playQueue = [];
  speakParagraph(index, false);
}

function playAll(startIndex = currentIndex >= 0 ? currentIndex : 0) {
  if (!paragraphs.length) return;
  playingWholeBook = true;
  playQueue = [];
  for (let i = startIndex + 1; i < paragraphs.length; i += 1) {
    playQueue.push(i);
  }
  speakParagraph(startIndex, true);
}

function stopPlayback() {
  playingWholeBook = false;
  playQueue = [];
  currentUtterance = null;
  synth.cancel();
}

async function readTxtFile(file) {
  const text = await file.text();
  paragraphs = splitParagraphs(text);
  currentIndex = 0;
  currentFileId = `${file.name}-${file.size}-${file.lastModified}`;
  fileName.textContent = file.name;
  renderParagraphs();
  updateProgress();
  saveState();
}

['dragenter', 'dragover'].forEach(eventName => {
  window.addEventListener(eventName, event => {
    event.preventDefault();
  });
});
window.addEventListener('drop', event => {
  event.preventDefault();
  const [file] = event.dataTransfer?.files || [];
  if (file) readTxtFile(file);
});

fileInput.addEventListener('change', event => {
  const file = event.target.files?.[0];
  if (file) readTxtFile(file);
});

playAllBtn.addEventListener('click', () => playAll());
pauseBtn.addEventListener('click', () => {
  if (synth.speaking) synth.pause();
});
resumeBtn.addEventListener('click', () => {
  if (synth.paused) synth.resume();
  else if (!synth.speaking && currentIndex >= 0) speakParagraph(currentIndex, playingWholeBook);
});
stopBtn.addEventListener('click', stopPlayback);
rateInput.addEventListener('input', () => {
  updateRangeLabels();
  saveState();
});
pitchInput.addEventListener('input', () => {
  updateRangeLabels();
  saveState();
});
voiceSelect.addEventListener('change', saveState);

updateRangeLabels();
populateVoices();
loadState();
if ('onvoiceschanged' in synth) {
  synth.onvoiceschanged = () => {
    populateVoices();
    saveState();
  };
}
window.addEventListener('beforeunload', saveState);