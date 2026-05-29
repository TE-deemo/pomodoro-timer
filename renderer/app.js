/* ═══════════════════════════════════════════════
   🍅 番茄钟 — 应用逻辑
   ═══════════════════════════════════════════════ */

// ─── DOM Refs ────────────────────────────────────────────

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const dom = {
  // Timer
  timeDisplay: $('#timeDisplay'),
  modeLabel: $('#modeLabel'),
  ringProgress: $('#ringProgress'),
  ringSvg: $('.timer-ring'),
  btnStart: $('#btnStart'),
  btnReset: $('#btnReset'),
  btnSkip: $('#btnSkip'),
  progressHint: $('#progressHint'),
  modeTabs: $$('.mode-tab'),

  // Sidebar
  currentTaskName: $('#currentTaskName'),
  currentTaskPomos: $('#currentTaskPomos'),
  taskList: $('#taskList'),
  btnAddTask: $('#btnAddTask'),
  statToday: $('#statToday'),
  statTotal: $('#statTotal'),

  // Modals
  modalOverlay: $('#modalOverlay'),
  modalClose: $('#modalClose'),
  taskModalOverlay: $('#taskModalOverlay'),
  taskModalClose: $('#taskModalClose'),
  taskInput: $('#taskInput'),
  btnSaveTask: $('#btnSaveTask'),

  // Settings
  setWork: $('#setWork'),
  setShort: $('#setShort'),
  setLong: $('#setLong'),
  setInterval: $('#setInterval'),
  setSound: $('#setSound'),
  setVolume: $('#setVolume'),
  setAutoStart: $('#setAutoStart'),
  setNotify: $('#setNotify'),

  // Buttons
  btnSettings: $('#btnSettings'),
  btnMinimize: $('#btnMinimize'),
  btnSaveSettings: $('#btnSaveSettings'),
};

// ─── Constants ────────────────────────────────────────────

const CIRCUMFERENCE = 2 * Math.PI * 125; // r=125 in viewBox

const DEFAULT_SETTINGS = {
  workMinutes: 25,
  shortMinutes: 5,
  longMinutes: 15,
  longInterval: 4,
  sound: 'chime',
  volume: 60,
  autoStart: false,
  notify: true,
};

// ─── State ────────────────────────────────────────────────

let settings = { ...DEFAULT_SETTINGS };
let tasks = [];
let activeTaskId = null;
let currentMode = 'work';
let totalSeconds = settings.workMinutes * 60;
let remainingSeconds = totalSeconds;
let completedTomatoesToday = 0;
let totalTomatoes = 0;
let timerId = null;
let sessionRound = 1;
let audioCtx = null;

// ─── Persistence ──────────────────────────────────────────

function saveAll() {
  localStorage.setItem('pomodoro_settings', JSON.stringify(settings));
  localStorage.setItem('pomodoro_tasks', JSON.stringify(tasks));
  localStorage.setItem('pomodoro_activeTaskId', JSON.stringify(activeTaskId));
  localStorage.setItem('pomodoro_today', JSON.stringify({
    count: completedTomatoesToday,
    date: new Date().toDateString(),
    total: totalTomatoes,
  }));
}

function loadAll() {
  try {
    const s = localStorage.getItem('pomodoro_settings');
    if (s) settings = { ...DEFAULT_SETTINGS, ...JSON.parse(s) };

    const t = localStorage.getItem('pomodoro_tasks');
    if (t) tasks = JSON.parse(t);

    const a = localStorage.getItem('pomodoro_activeTaskId');
    if (a) activeTaskId = JSON.parse(a);

    const td = localStorage.getItem('pomodoro_today');
    if (td) {
      const parsed = JSON.parse(td);
      if (parsed.date === new Date().toDateString()) {
        completedTomatoesToday = parsed.count || 0;
      }
      totalTomatoes = parsed.total || 0;
    }
  } catch (_) { /* ignore corrupted data */ }
}

// ─── Helpers ──────────────────────────────────────────────

function formatTime(s) {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function getModeConfig(mode) {
  const map = {
    work: { label: '专注工作', minutes: settings.workMinutes, cssClass: '' },
    shortBreak: { label: '短休息', minutes: settings.shortMinutes, cssClass: 'rest' },
    longBreak: { label: '长休息', minutes: settings.longMinutes, cssClass: 'long-rest' },
  };
  return map[mode];
}

// ─── Display Update ───────────────────────────────────────

function updateTimerDisplay() {
  dom.timeDisplay.textContent = formatTime(remainingSeconds);
  document.title = `${formatTime(remainingSeconds)} — ${getModeConfig(currentMode).label}`;

  const fraction = remainingSeconds / totalSeconds;
  dom.ringProgress.setAttribute('stroke-dashoffset', CIRCUMFERENCE * (1 - fraction));
}

function updateModeUI() {
  const cfg = getModeConfig(currentMode);

  // Ring color
  dom.ringProgress.className = 'ring-progress';
  dom.ringSvg.className = 'timer-ring';
  if (cfg.cssClass) {
    dom.ringProgress.classList.add(cfg.cssClass);
    dom.ringSvg.classList.add(cfg.cssClass);
  }

  // Tabs
  dom.modeTabs.forEach(t => {
    t.classList.remove('active', 'short-break', 'long-break');
    if (t.dataset.mode === currentMode) {
      t.classList.add('active');
      if (cfg.cssClass) t.classList.add(cfg.cssClass);
    }
  });

  dom.modeLabel.textContent = cfg.label;
}

function updateProgressHint() {
  if (currentMode === 'work') {
    const nthInCycle = ((sessionRound - 1) % settings.longInterval) + 1;
    const next = (nthInCycle === settings.longInterval) ? '长休息' : '短休息';
    dom.progressHint.textContent = `第 ${sessionRound} 个番茄 · 完成后${next}`;
  } else {
    dom.progressHint.textContent = '休息中 · 结束后开始工作';
  }
}

function updateTray() {
  if (window.electronAPI) {
    window.electronAPI.updateTray({
      display: formatTime(remainingSeconds),
      modeLabel: getModeConfig(currentMode).label,
      running: !!timerId,
    });
  }
}

// ─── Timer Engine ─────────────────────────────────────────

function startTimer() {
  if (timerId) return;

  timerId = setInterval(() => {
    remainingSeconds--;
    updateTimerDisplay();
    updateTray();

    if (remainingSeconds <= 0) {
      onTimerEnd();
    }
  }, 1000);
}

function pauseTimer() {
  if (timerId) {
    clearInterval(timerId);
    timerId = null;
  }
}

function resetTimer() {
  pauseTimer();
  remainingSeconds = totalSeconds;
  updateTimerDisplay();
  updateTray();
  dom.btnStart.textContent = '开 始';
  dom.btnStart.classList.remove('paused');
}

function skipTimer() {
  pauseTimer();
  remainingSeconds = 0;
  updateTimerDisplay();
  onTimerEnd();
}

function switchMode(mode) {
  pauseTimer();
  currentMode = mode;
  totalSeconds = getModeConfig(mode).minutes * 60;
  remainingSeconds = totalSeconds;
  updateTimerDisplay();
  updateModeUI();
  updateProgressHint();
  updateTray();
  dom.btnStart.textContent = '开 始';
  dom.btnStart.classList.remove('paused');
}

// ─── Toggle Start/Pause ───────────────────────────────────

function toggleStartPause() {
  if (timerId) {
    // Pause
    pauseTimer();
    dom.btnStart.textContent = '继 续';
    dom.btnStart.classList.add('paused');
    updateTray();
  } else {
    // Start/Resume
    dom.btnStart.textContent = '暂 停';
    dom.btnStart.classList.remove('paused');
    startTimer();
    updateTray();
  }
}

// ─── Timer End ────────────────────────────────────────────

function onTimerEnd() {
  pauseTimer();
  remainingSeconds = 0;
  updateTimerDisplay();
  dom.ringProgress.setAttribute('stroke-dashoffset', CIRCUMFERENCE);
  document.title = '⏰ 时间到！';

  playAlarm();
  if (settings.notify) sendNotification();

  if (currentMode === 'work') {
    completedTomatoesToday++;
    totalTomatoes++;
    sessionRound++;

    // Increment active task's pomo count
    if (activeTaskId) {
      const task = tasks.find(t => t.id === activeTaskId);
      if (task) task.pomos = (task.pomos || 0) + 1;
    }

    saveAll();
    updateStats();
    renderTasks();
  }

  // Determine next mode
  const nextMode = currentMode === 'work'
    ? (sessionRound > 1 && (sessionRound - 1) % settings.longInterval === 0 ? 'longBreak' : 'shortBreak')
    : 'work';

  switchMode(nextMode);
  dom.btnStart.textContent = settings.autoStart ? '暂 停' : '开 始';

  if (settings.autoStart) {
    startTimer();
  } else {
    dom.btnStart.classList.remove('paused');
  }

  updateTray();
}

// ─── Audio ────────────────────────────────────────────────

function getAudioContext() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  return audioCtx;
}

function playAlarm() {
  try {
    const ctx = getAudioContext();
    const vol = settings.volume / 100;

    if (settings.sound === 'chime') {
      playChime(ctx, vol);
    } else if (settings.sound === 'bell') {
      playBell(ctx, vol);
    } else if (settings.sound === 'piano') {
      playPiano(ctx, vol);
    }
  } catch (_) { /* audio not supported */ }
}

function playTone(ctx, freq, startTime, duration, vol, type = 'sine') {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(vol * 0.3, startTime);
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startTime);
  osc.stop(startTime + duration);
}

function playChime(ctx, vol) {
  const notes = [880, 660, 880, 660, 880, 660];
  notes.forEach((freq, i) => {
    playTone(ctx, freq, ctx.currentTime + i * 0.25, 0.18, vol);
  });
}

function playBell(ctx, vol) {
  const notes = [523, 659, 784, 1047, 784, 1047];
  notes.forEach((freq, i) => {
    playTone(ctx, freq, ctx.currentTime + i * 0.3, 0.35, vol, 'triangle');
  });
}

function playPiano(ctx, vol) {
  const notes = [523, 587, 659, 698, 784, 880, 988, 1047];
  notes.forEach((freq, i) => {
    playTone(ctx, freq, ctx.currentTime + i * 0.18, 0.25, vol, 'sine');
  });
}

// ─── Notifications ────────────────────────────────────────

function sendNotification() {
  const label = getModeConfig(currentMode).label;
  const title = '🍅 番茄钟';
  const body = currentMode === 'work'
    ? '工作完成！休息一下吧~'
    : '休息结束，继续加油！';

  // Electron notification via IPC
  if (window.electronAPI) {
    window.electronAPI.sendNotification({ title, body });
  }

  // Browser Notification fallback
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification(title, { body });
  }
}

function requestNotificationPermission() {
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission();
  }
}

// ─── Task Management ──────────────────────────────────────

function renderTasks() {
  const list = dom.taskList;
  list.innerHTML = '';

  const activeTasks = tasks.filter(t => !t.done);
  const doneTasks = tasks.filter(t => t.done);

  [...activeTasks, ...doneTasks].forEach(task => {
    const el = document.createElement('div');
    el.className = `task-item${task.id === activeTaskId ? ' active' : ''}${task.done ? ' completed' : ''}`;
    el.innerHTML = `
      <span class="task-item-dot"></span>
      <span class="task-item-name">${escapeHtml(task.name)}</span>
      <span class="task-item-count">${task.pomos || 0} 🍅</span>
      <button class="task-item-del" data-id="${task.id}" title="删除">✕</button>
    `;

    el.addEventListener('click', (e) => {
      if (e.target.classList.contains('task-item-del')) return;
      if (!task.done) {
        activeTaskId = task.id;
        updateCurrentTaskDisplay();
        renderTasks();
        saveAll();
      }
    });

    el.querySelector('.task-item-del').addEventListener('click', (e) => {
      e.stopPropagation();
      tasks = tasks.filter(t => t.id !== task.id);
      if (activeTaskId === task.id) activeTaskId = null;
      updateCurrentTaskDisplay();
      renderTasks();
      saveAll();
    });

    // Double-click to toggle done
    el.addEventListener('dblclick', () => {
      task.done = !task.done;
      if (task.done && activeTaskId === task.id) activeTaskId = null;
      updateCurrentTaskDisplay();
      renderTasks();
      saveAll();
    });

    list.appendChild(el);
  });
}

function updateCurrentTaskDisplay() {
  if (activeTaskId) {
    const task = tasks.find(t => t.id === activeTaskId);
    if (task) {
      dom.currentTaskName.textContent = task.name;
      dom.currentTaskPomos.textContent = `${task.pomos || 0} 🍅`;
      return;
    }
  }
  dom.currentTaskName.textContent = '选择一个任务开始';
  dom.currentTaskPomos.textContent = '';
}

function addTask(name) {
  tasks.push({
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name: name.trim(),
    pomos: 0,
    done: false,
    createdAt: Date.now(),
  });
  saveAll();
  renderTasks();
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ─── Stats ────────────────────────────────────────────────

function updateStats() {
  dom.statToday.textContent = completedTomatoesToday;
  dom.statTotal.textContent = totalTomatoes;
}

// ─── Settings ─────────────────────────────────────────────

function openSettings() {
  dom.setWork.value = settings.workMinutes;
  dom.setWork.nextElementSibling.textContent = settings.workMinutes;
  dom.setShort.value = settings.shortMinutes;
  dom.setShort.nextElementSibling.textContent = settings.shortMinutes;
  dom.setLong.value = settings.longMinutes;
  dom.setLong.nextElementSibling.textContent = settings.longMinutes;
  dom.setInterval.value = settings.longInterval;
  dom.setInterval.nextElementSibling.textContent = settings.longInterval;
  dom.setSound.value = settings.sound;
  dom.setVolume.value = settings.volume;
  dom.setVolume.nextElementSibling.textContent = settings.volume + '%';
  dom.setAutoStart.checked = settings.autoStart;
  dom.setNotify.checked = settings.notify;
  dom.modalOverlay.classList.add('visible');
}

function closeSettings() {
  dom.modalOverlay.classList.remove('visible');
}

function saveSettings() {
  settings.workMinutes = parseInt(dom.setWork.value);
  settings.shortMinutes = parseInt(dom.setShort.value);
  settings.longMinutes = parseInt(dom.setLong.value);
  settings.longInterval = parseInt(dom.setInterval.value);
  settings.sound = dom.setSound.value;
  settings.volume = parseInt(dom.setVolume.value);
  settings.autoStart = dom.setAutoStart.checked;
  settings.notify = dom.setNotify.checked;

  // Update current timer if not running
  if (!timerId) {
    totalSeconds = getModeConfig(currentMode).minutes * 60;
    remainingSeconds = totalSeconds;
    updateTimerDisplay();
  }

  updateProgressHint();
  closeSettings();
  saveAll();
}

// ─── Task Modal ───────────────────────────────────────────

function openTaskModal() {
  dom.taskInput.value = '';
  dom.taskModalOverlay.classList.add('visible');
  setTimeout(() => dom.taskInput.focus(), 150);
}

function closeTaskModal() {
  dom.taskModalOverlay.classList.remove('visible');
}

function saveTask() {
  const name = dom.taskInput.value.trim();
  if (name) {
    addTask(name);
    closeTaskModal();
  }
}

// ─── Event Listeners ──────────────────────────────────────

dom.btnStart.addEventListener('click', toggleStartPause);
dom.btnReset.addEventListener('click', resetTimer);
dom.btnSkip.addEventListener('click', skipTimer);

dom.modeTabs.forEach(tab => {
  tab.addEventListener('click', () => {
    if (tab.dataset.mode !== currentMode) {
      switchMode(tab.dataset.mode);
    }
  });
});

dom.btnAddTask.addEventListener('click', openTaskModal);
dom.btnSaveTask.addEventListener('click', saveTask);
dom.taskModalClose.addEventListener('click', closeTaskModal);
dom.taskModalOverlay.addEventListener('click', (e) => {
  if (e.target === dom.taskModalOverlay) closeTaskModal();
});

dom.btnSettings.addEventListener('click', openSettings);
dom.modalClose.addEventListener('click', closeSettings);
dom.btnSaveSettings.addEventListener('click', saveSettings);
dom.modalOverlay.addEventListener('click', (e) => {
  if (e.target === dom.modalOverlay) closeSettings();
});

// Minimize to tray
dom.btnMinimize.addEventListener('click', () => {
  window.close(); // main.js will intercept and hide instead
});

// Settings range inputs live update
dom.setWork.addEventListener('input', () => { dom.setWork.nextElementSibling.textContent = dom.setWork.value; });
dom.setShort.addEventListener('input', () => { dom.setShort.nextElementSibling.textContent = dom.setShort.value; });
dom.setLong.addEventListener('input', () => { dom.setLong.nextElementSibling.textContent = dom.setLong.value; });
dom.setInterval.addEventListener('input', () => { dom.setInterval.nextElementSibling.textContent = dom.setInterval.value; });
dom.setVolume.addEventListener('input', () => { dom.setVolume.nextElementSibling.textContent = dom.setVolume.value + '%'; });

// ─── Keyboard Shortcuts ───────────────────────────────────

document.addEventListener('keydown', e => {
  // Don't trigger when typing in inputs
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

  if (e.code === 'Space') {
    e.preventDefault();
    toggleStartPause();
  } else if (e.code === 'KeyR') {
    resetTimer();
  } else if (e.code === 'ArrowRight') {
    skipTimer();
  } else if (e.code === 'Digit1') {
    switchMode('work');
  } else if (e.code === 'Digit2') {
    switchMode('shortBreak');
  } else if (e.code === 'Digit3') {
    switchMode('longBreak');
  } else if (e.code === 'Escape') {
    closeSettings();
    closeTaskModal();
  }
});

// ─── IPC: Tray Toggle ─────────────────────────────────────

if (window.electronAPI) {
  window.electronAPI.onTrayToggle(() => {
    toggleStartPause();
  });
}

// ─── Init ─────────────────────────────────────────────────

function init() {
  loadAll();

  // Apply settings
  totalSeconds = getModeConfig(currentMode).minutes * 60;
  remainingSeconds = totalSeconds;

  updateTimerDisplay();
  updateModeUI();
  updateProgressHint();
  updateStats();
  updateCurrentTaskDisplay();
  renderTasks();
  updateTray();

  // Request notification permission on user interaction
  document.addEventListener('click', requestNotificationPermission, { once: true });
}

init();
