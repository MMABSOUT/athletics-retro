// ATHLETICS '84 — Main game loop, attract mode, and screen controller.

import {
  CANVAS_W,
  CANVAS_H,
  EVENTS,
  calcEventPoints,
  calcMedal,
  formatResult,
  getEventById,
} from './constants.js';
import {
  loadRecords,
  saveEventRecord,
  saveDecathlonScore,
  isNewWorldRecord,
  clearRecords,
  createRunState,
} from './state.js';
import { audio } from './audio.js';
import { createInput } from './input.js';
import {
  drawStadiumSky,
  drawGrandstand,
  drawTrackSurface,
  drawRunner,
  drawPixelText,
  drawHurdle,
} from './sprites.js';
import { createDash100 } from './events/dash100.js';
import { createLongJump } from './events/longjump.js';
import { createHurdles110 } from './events/hurdles110.js';
import { createJavelin } from './events/javelin.js';
import {
  getHudElements,
  showScreen,
  updateMuteButton,
  updateScoreboardHud,
  renderEventCards,
  renderResultOverlay,
  renderPodiumOverlay,
  renderRecordsOverlay,
} from './hud.js';

const EVENT_FACTORIES = {
  dash100: createDash100,
  longjump: createLongJump,
  hurdles110: createHurdles110,
  javelin: createJavelin,
};

const ACTION_LABELS = {
  dash100: 'START',
  longjump: 'HOLD / JUMP',
  hurdles110: 'HURDLE JUMP',
  javelin: 'HOLD / THROW',
};

const ATTRACT_RUNNERS = [
  { lane: 0, jersey: '#2a9d8f', shorts: '#1d3557', skin: '#c68642', hair: '#1f140d', headband: '#f7f3e3', speed: 122, phase: 0.4 },
  { lane: 1, jersey: '#e9c46a', shorts: '#264653', skin: '#8d5524', hair: '#140f0a', headband: '#e63946', speed: 130, phase: 1.7 },
  { lane: 2, jersey: '#c84b31', shorts: '#1d3557', skin: '#e0ac69', hair: '#2b1d14', headband: '#ffd166', speed: 138, phase: 2.9 },
  { lane: 3, jersey: '#457b9d', shorts: '#1a2024', skin: '#f1c27d', hair: '#5a3825', headband: '#38f999', speed: 126, phase: 4.1 },
];

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
canvas.width = CANVAS_W;
canvas.height = CANVAS_H;
ctx.imageSmoothingEnabled = false;

const els = getHudElements();
const input = createInput();

let activeScreen = 'title';
let prevScreenForRecords = 'title';
let runState = createRunState();
let currentEvent = null;
let currentEventId = null;
let resultShownForAttemptKey = null;
let attemptHistory = [];
let attemptStatuses = [];
let resultShownAt = 0;

let attractTime = 0;
let attractCamX = 0;
let lastFrameTime = 0;

// ---------- Event Helpers ----------

function getEventRecordText(eventId) {
  const records = loadRecords();
  const pb = records.best[eventId];
  const ev = getEventById(eventId);
  if (pb !== null && pb !== undefined) {
    return { label: 'PB', value: formatResult(eventId, pb, false) };
  }
  return { label: 'WR', value: ev ? formatResult(eventId, ev.worldRecord, false) : '--' };
}

function goHome() {
  audio.unlock();
  audio.playUiClick();
  activeScreen = 'title';
  currentEvent = null;
  currentEventId = null;
  resultShownForAttemptKey = null;
  attemptHistory = [];
  attemptStatuses = [];
  input.reset();
  showScreen(els, 'title');
  updateScoreboardHud(els, {
    modeTag: 'ARCADE',
    eventName: "STADIUM '84",
    primaryLabel: 'EVENTS',
    primaryValue: '04',
    secondaryLabel: 'RECORD',
    secondaryValue: '9.58s',
    wind: null,
    speedRatio: 0,
    showAttempts: false,
    prompt: '',
    actionLabel: 'ACTION / JUMP',
  });
}

function openEventsScreen() {
  audio.unlock();
  audio.playUiClick();
  activeScreen = 'events';
  currentEvent = null;
  currentEventId = null;
  input.reset();

  const records = loadRecords();
  renderEventCards(els, EVENTS, records, formatResult, (eventId) => {
    startSingleEvent(eventId);
  });
  showScreen(els, 'events');
  updateScoreboardHud(els, {
    modeTag: 'QUICK',
    eventName: 'PICK EVENT',
    primaryLabel: 'BEST',
    primaryValue: '--',
    secondaryLabel: 'WR',
    secondaryValue: '--',
    wind: null,
    speedRatio: 0,
    showAttempts: false,
    prompt: '',
    actionLabel: 'ACTION / JUMP',
  });
}

function openRecordsScreen(fromScreen = 'title') {
  audio.unlock();
  audio.playUiClick();
  prevScreenForRecords = fromScreen;
  activeScreen = 'records';
  input.reset();

  const records = loadRecords();
  renderRecordsOverlay(els, EVENTS, records, formatResult);
  showScreen(els, 'records');
  updateScoreboardHud(els, {
    modeTag: 'ARCHIVE',
    eventName: 'RECORDS',
    primaryLabel: 'TOP PTS',
    primaryValue: records.leaderboard[0] ? String(records.leaderboard[0].total) : '--',
    secondaryLabel: 'ENTRIES',
    secondaryValue: String(records.leaderboard.length),
    wind: null,
    speedRatio: 0,
    showAttempts: false,
    prompt: '',
    actionLabel: 'ACTION / JUMP',
  });
}

function startDecathlon() {
  audio.unlock();
  audio.playUiClick();
  runState = createRunState();
  runState.mode = 'decathlon';
  runState.eventIndex = 0;
  launchEvent(EVENTS[0].id);
}

function startSingleEvent(eventId) {
  audio.unlock();
  audio.playUiClick();
  runState = createRunState();
  runState.mode = 'single';
  runState.eventIndex = Math.max(0, EVENTS.findIndex((e) => e.id === eventId));
  launchEvent(eventId);
}

function launchEvent(eventId) {
  const factory = EVENT_FACTORIES[eventId];
  if (!factory) return;

  currentEventId = eventId;
  resultShownForAttemptKey = null;
  attemptHistory = [];
  attemptStatuses = [];
  input.reset();

  currentEvent = factory({
    audio,
    input,
    onEventComplete: (res) => {
      handleEventResult(res);
    },
  });
  currentEvent.reset();
  activeScreen = 'playing';
  showScreen(els, 'playing');

  const evMeta = getEventById(eventId);
  const rec = getEventRecordText(eventId);
  const modeTag = runState.mode === 'decathlon'
    ? `EV ${runState.eventIndex + 1}/${EVENTS.length}`
    : 'SINGLE';

  updateScoreboardHud(els, {
    modeTag,
    eventName: evMeta ? evMeta.shortName : eventId.toUpperCase(),
    primaryLabel: 'READY',
    primaryValue: '--',
    secondaryLabel: rec.label,
    secondaryValue: rec.value,
    wind: null,
    speedRatio: 0,
    attempt: 1,
    maxAttempts: eventId === 'longjump' || eventId === 'javelin' ? 3 : 1,
    attemptStatuses,
    showAttempts: true,
    prompt: '',
    actionLabel: ACTION_LABELS[eventId] || 'ACTION / JUMP',
  });
}

function handleEventResult(result) {
  if (!result || !currentEventId) return;

  const attemptNum = result.attempt || 1;
  const key = `${currentEventId}:${attemptNum}:${result.finished ? 'F' : 'A'}`;
  if (resultShownForAttemptKey === key) return;
  resultShownForAttemptKey = key;

  const eventMeta = getEventById(currentEventId);
  if (!eventMeta) return;

  // Derive per-attempt outcome (field events override result.value/fouled with bestSoFar when finished).
  const hasLastAttemptMeta =
    result.details &&
    typeof result.details === 'object' &&
    typeof result.details.lastAttemptFouled === 'boolean';
  const attemptFouled = hasLastAttemptMeta
    ? result.details.lastAttemptFouled
    : Boolean(result.fouled);
  const attemptValue = hasLastAttemptMeta && 'lastAttemptValue' in result.details
    ? result.details.lastAttemptValue
    : result.value;

  // Record this attempt chip (avoid duplicates on callback + poll).
  const idx = Math.max(0, attemptNum - 1);
  attemptHistory[idx] = { value: attemptValue, fouled: attemptFouled };
  attemptStatuses[idx] = attemptFouled ? 'foul' : 'done';

  const finalValue = result.finished && result.bestSoFar !== undefined && result.bestSoFar !== null
    ? result.bestSoFar
    : result.value;
  const finalFouled = result.finished && result.bestSoFar !== undefined && result.bestSoFar !== null
    ? false
    : Boolean(result.fouled);

  const points = calcEventPoints(currentEventId, finalValue, finalFouled);

  // Evaluate records against the current attempt so a fouled final attempt won't re-trigger WR banner.
  let newWR = false;
  let newPB = false;
  if (!attemptFouled && attemptValue !== null && attemptValue !== undefined) {
    newWR = isNewWorldRecord(currentEventId, attemptValue, false);
    newPB = saveEventRecord(currentEventId, attemptValue, false);
  }
  if (result.finished && !finalFouled && finalValue !== null && finalValue !== undefined) {
    if (saveEventRecord(currentEventId, finalValue, false)) newPB = true;
  }

  if (result.finished) {
    runState.results[currentEventId] = {
      value: finalValue,
      fouled: finalFouled,
      points,
    };
    runState.totalPoints = EVENTS.reduce(
      (sum, ev) => sum + (runState.results[ev.id]?.points || 0),
      0,
    );
  }

  const hasNextEvent = runState.mode === 'decathlon' && runState.eventIndex < EVENTS.length - 1;

  renderResultOverlay(els, {
    eventMeta,
    result,
    points,
    isNewWR: newWR,
    isNewPB: newPB,
    formatResultFn: formatResult,
    mode: runState.mode,
    hasNextEvent,
    attemptHistory: attemptHistory.filter(Boolean),
  });

  // Update scoreboard bar to reflect the completed mark cleanly.
  const rec = getEventRecordText(currentEventId);
  updateScoreboardHud(els, {
    modeTag: runState.mode === 'decathlon' ? `EV ${runState.eventIndex + 1}/${EVENTS.length}` : 'RESULT',
    eventName: eventMeta.shortName,
    primaryLabel: finalFouled ? 'CALL' : 'MARK',
    primaryValue: formatResult(currentEventId, finalValue, finalFouled),
    primaryDanger: finalFouled,
    secondaryLabel: rec.label,
    secondaryValue: rec.value,
    wind: currentEvent?.getHudState?.().wind ?? null,
    speedRatio: 0,
    attempt: attemptNum,
    maxAttempts: result.maxAttempts || 1,
    attemptStatuses,
    showAttempts: true,
    prompt: '',
    actionLabel: result.finished ? (hasNextEvent ? 'NEXT EVENT' : 'CONTINUE') : 'NEXT ATTEMPT',
  });

  activeScreen = 'result';
  resultShownAt = performance.now();
  showScreen(els, 'result');
}

function advanceFromResult() {
  audio.unlock();
  audio.playUiClick();

  if (currentEvent && !currentEvent.getResult()?.finished) {
    const started = currentEvent.nextAttemptOrFinish();
    if (started) {
      resultShownForAttemptKey = null;
      input.reset();
      activeScreen = 'playing';
      showScreen(els, 'playing');
      return;
    }
  }

  if (runState.mode === 'decathlon') {
    if (runState.eventIndex < EVENTS.length - 1) {
      runState.eventIndex += 1;
      launchEvent(EVENTS[runState.eventIndex].id);
    } else {
      openPodium();
    }
  } else if (currentEventId) {
    launchEvent(currentEventId);
  }
}

function openPodium() {
  const total = EVENTS.reduce((sum, ev) => sum + (runState.results[ev.id]?.points || 0), 0);
  const medal = calcMedal(total);
  runState.totalPoints = total;

  activeScreen = 'podium';
  showScreen(els, 'podium');
  renderPodiumOverlay(els, {
    events: EVENTS,
    runState,
    total,
    medal,
    formatResultFn: formatResult,
  });
  updateScoreboardHud(els, {
    modeTag: 'FINAL',
    eventName: medal.name,
    primaryLabel: 'TOTAL',
    primaryValue: String(total),
    secondaryLabel: 'EVENTS',
    secondaryValue: '4/4',
    wind: null,
    speedRatio: 1,
    showAttempts: false,
    prompt: '',
    actionLabel: 'ACTION / JUMP',
  });
  audio.playFinish();
}

// ---------- Attract Mode Renderer ----------

function renderAttractMode(dt) {
  attractTime += dt;
  const scrollSpeed = 105;
  attractCamX += scrollSpeed * dt;

  ctx.imageSmoothingEnabled = false;
  drawStadiumSky(ctx, attractCamX, attractTime);
  drawGrandstand(ctx, attractCamX, attractTime, 0.45, 204);
  drawTrackSurface(ctx, attractCamX, {
    topY: 204,
    laneCount: 4,
    laneH: 28,
    meterScale: 22,
    startX: 120,
    finishMeter: 100,
    showMarkers: true,
    worldRecordMeter: null,
  });

  // Render repeating decorative hurdles far down lane 0 & 1 occasionally for classic vibe.
  const hurdleSpacing = 220;
  const firstHurdle = Math.floor(attractCamX / hurdleSpacing) * hurdleSpacing + 140;
  for (let hx = firstHurdle; hx < attractCamX + CANVAS_W + 120; hx += hurdleSpacing) {
    const sx = Math.round(hx - attractCamX);
    drawHurdle(ctx, sx, 224, false, 0);
  }

  // Loop 4 colorful athletes racing continuously across the sunlit track.
  const cycleW = CANVAS_W + 240;
  ATTRACT_RUNNERS.forEach((r) => {
    const relX = ((attractTime * r.speed + r.phase * 110) % cycleW) - 110;
    const drawX = Math.round(relX);
    const drawY = Math.round(230 + r.lane * 28);
    const isHurdleJump = r.lane === 0 && ((attractTime * 1.4 + r.phase) % 2.4) > 2.0;

    drawRunner(ctx, drawX, drawY, {
      frame: attractTime * 12 + r.phase,
      pose: isHurdleJump ? 'hurdle' : 'run',
      jersey: r.jersey,
      shorts: r.shorts,
      skin: r.skin,
      hair: r.hair,
      headband: r.headband,
      scale: 2.5,
      facing: 1,
    });
  });

  // Subtle corner stadium clock text during attract screens without center clutter.
  if (activeScreen === 'title') {
    drawPixelText(ctx, 'STADIUM LIVE', 10, 10, '#f7f3e3', 8, 'left', true);
    drawPixelText(ctx, 'WR 9.58s', CANVAS_W - 10, 10, '#ffd166', 8, 'right', true);
  }
}

// ---------- Main Animation Loop ----------

function tick(now) {
  const dt = lastFrameTime ? Math.min(0.05, Math.max(0, (now - lastFrameTime) / 1000)) : 0.016;
  lastFrameTime = now;

  input.update(dt);

  if (activeScreen === 'playing' && currentEvent) {
    currentEvent.update(dt);
    currentEvent.render(ctx);

    if (activeScreen === 'playing') {
      const hud = currentEvent.getHudState();
      const evMeta = getEventById(currentEventId);
      const rec = getEventRecordText(currentEventId);
      const modeTag = runState.mode === 'decathlon'
        ? `EV ${runState.eventIndex + 1}/${EVENTS.length}`
        : 'SINGLE';

      const secondaryLabel = hud.secondaryLabel || rec.label;
      const secondaryValue = hud.secondaryValue !== undefined && hud.secondaryValue !== ''
        ? hud.secondaryValue
        : rec.value;

      updateScoreboardHud(els, {
        modeTag,
        eventName: evMeta ? evMeta.shortName : (currentEventId || '').toUpperCase(),
        primaryLabel: hud.primaryLabel || 'MARK',
        primaryValue: hud.primaryValue || '--',
        primaryDanger: hud.phase === 'foul' || hud.phase === 'false_start',
        secondaryLabel,
        secondaryValue,
        wind: hud.wind ?? null,
        speedRatio: hud.speedRatio ?? 0,
        attempt: hud.attempt || 1,
        maxAttempts: hud.maxAttempts || 1,
        attemptStatuses,
        showAttempts: true,
        prompt: hud.prompt || '',
        actionLabel: ACTION_LABELS[currentEventId] || 'ACTION / JUMP',
      });

      const result = currentEvent.getResult();
      if (result) {
        handleEventResult(result);
      }
    }
  } else {
    renderAttractMode(dt);
  }

  requestAnimationFrame(tick);
}

// ---------- Event Listeners & Button Wiring ----------

function wireButtonVisualSync() {
  const map = {
    ArrowLeft: els.btnCtrlLeft,
    KeyA: els.btnCtrlLeft,
    KeyZ: els.btnCtrlLeft,
    ArrowRight: els.btnCtrlRight,
    KeyD: els.btnCtrlRight,
    KeyX: els.btnCtrlRight,
    Space: els.btnCtrlAction,
    ArrowUp: els.btnCtrlAction,
    KeyW: els.btnCtrlAction,
  };

  window.addEventListener('keydown', (e) => {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const btn = map[e.code];
    if (btn) btn.classList.add('is-pressed');

    // Quick keyboard advance/retry on result overlay (with release guard).
    if (activeScreen === 'result' && !e.repeat && (e.code === 'Enter' || e.code === 'Space')) {
      if (performance.now() - resultShownAt > 350) {
        e.preventDefault();
        advanceFromResult();
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    const btn = map[e.code];
    if (btn) btn.classList.remove('is-pressed');
  });

  window.addEventListener('blur', () => {
    [els.btnCtrlLeft, els.btnCtrlRight, els.btnCtrlAction].forEach((b) => {
      if (b) b.classList.remove('is-pressed');
    });
  });
}

function init() {
  input.attach();

  if (els.btnCtrlLeft) input.bindTouchButton(els.btnCtrlLeft, 'left');
  if (els.btnCtrlRight) input.bindTouchButton(els.btnCtrlRight, 'right');
  if (els.btnCtrlAction) input.bindTouchButton(els.btnCtrlAction, 'action');
  els.btnCtrlAction?.addEventListener('pointerdown', () => {
    if (activeScreen === 'result') advanceFromResult();
  });

  wireButtonVisualSync();

  // Scoreboard controls
  els.btnMute?.addEventListener('click', () => {
    audio.unlock();
    const muted = audio.toggleMute();
    updateMuteButton(els, muted);
  });

  els.btnHome?.addEventListener('click', () => {
    goHome();
  });

  // Title controls
  els.btnStartDecathlon?.addEventListener('click', startDecathlon);
  els.btnOpenEvents?.addEventListener('click', openEventsScreen);
  els.btnOpenRecords?.addEventListener('click', () => openRecordsScreen('title'));

  // Events screen
  els.btnEventsBack?.addEventListener('click', goHome);

  // Result screen
  els.btnResultNextAttempt?.addEventListener('click', advanceFromResult);
  els.btnResultNextEvent?.addEventListener('click', advanceFromResult);
  els.btnResultRetry?.addEventListener('click', () => {
    if (currentEventId) {
      audio.unlock();
      audio.playUiClick();
      launchEvent(currentEventId);
    }
  });
  els.btnResultEvents?.addEventListener('click', openEventsScreen);
  els.btnResultMenu?.addEventListener('click', goHome);

  // Podium screen
  els.inputInitials?.addEventListener('input', () => {
    els.inputInitials.value = els.inputInitials.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
  });

  els.podiumSaveForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    audio.unlock();
    const name = (els.inputInitials?.value || 'AAA').toUpperCase().slice(0, 3) || 'AAA';
    const saved = saveDecathlonScore(name, runState.results);
    audio.playRecord();

    if (els.btnSaveScore) {
      els.btnSaveScore.disabled = true;
      els.btnSaveScore.textContent = 'SAVED';
    }
    if (els.podiumSaveStatus) {
      els.podiumSaveStatus.textContent = saved.rank
        ? `SAVED AS #${saved.rank} — ${saved.total} PTS (${saved.medal.name})`
        : `SCORE RECORDED — ${saved.total} PTS`;
      els.podiumSaveStatus.classList.remove('hidden');
    }
  });

  els.btnPodiumPlayAgain?.addEventListener('click', startDecathlon);
  els.btnPodiumRecords?.addEventListener('click', () => openRecordsScreen('podium'));
  els.btnPodiumMenu?.addEventListener('click', goHome);

  // Records screen
  els.btnRecordsBack?.addEventListener('click', () => {
    audio.unlock();
    audio.playUiClick();
    if (prevScreenForRecords === 'podium') {
      activeScreen = 'podium';
      showScreen(els, 'podium');
    } else {
      goHome();
    }
  });

  els.btnClearRecords?.addEventListener('click', () => {
    audio.unlock();
    audio.playUiClick();
    const cleared = clearRecords();
    renderRecordsOverlay(els, EVENTS, cleared, formatResult);
    updateScoreboardHud(els, {
      modeTag: 'ARCHIVE',
      eventName: 'RECORDS',
      primaryLabel: 'TOP PTS',
      primaryValue: '--',
      secondaryLabel: 'ENTRIES',
      secondaryValue: '0',
      wind: null,
      speedRatio: 0,
      showAttempts: false,
      prompt: '',
      actionLabel: 'ACTION / JUMP',
    });
  });

  // Unlock Web Audio on first pointer/key interaction.
  window.addEventListener('pointerdown', () => audio.unlock(), { once: true });
  window.addEventListener('keydown', () => audio.unlock(), { once: true });

  updateMuteButton(els, audio.muted);
  goHome();
  requestAnimationFrame(tick);
}

init();
