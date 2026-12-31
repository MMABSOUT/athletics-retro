// Pure DOM helper module for the ATHLETICS '84 vintage scoreboard HUD & overlays.
// Uses only textContent and createElement (never innerHTML) for safe rendering.

function makeEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined && text !== null) el.textContent = String(text);
  return el;
}

function clearNode(node) {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

export function getHudElements() {
  const speedBar = document.getElementById('hud-speed-bar');
  const attemptPips = document.getElementById('hud-attempt-pips');

  return {
    // Scoreboard HUD
    modeTag: document.getElementById('hud-mode-tag'),
    eventName: document.getElementById('hud-event-name'),
    attemptsGroup: document.getElementById('hud-attempts'),
    attemptPips: attemptPips ? Array.from(attemptPips.querySelectorAll('.pip')) : [],
    primaryLabel: document.getElementById('hud-primary-label'),
    primaryValue: document.getElementById('hud-primary-value'),
    secondaryLabel: document.getElementById('hud-secondary-label'),
    secondaryValue: document.getElementById('hud-secondary-value'),
    windWell: document.getElementById('hud-wind-well'),
    windValue: document.getElementById('hud-wind-value'),
    speedBar,
    speedSegments: speedBar ? Array.from(speedBar.querySelectorAll('.speed-seg')) : [],
    prompt: document.getElementById('hud-prompt'),
    btnMute: document.getElementById('btn-mute'),
    btnMuteLabel: document.getElementById('btn-mute-label'),
    btnHome: document.getElementById('btn-home'),

    // Screens
    screens: {
      title: document.getElementById('screen-title'),
      events: document.getElementById('screen-events'),
      result: document.getElementById('screen-result'),
      podium: document.getElementById('screen-podium'),
      records: document.getElementById('screen-records'),
    },

    // Title buttons
    btnStartDecathlon: document.getElementById('btn-start-decathlon'),
    btnOpenEvents: document.getElementById('btn-open-events'),
    btnOpenRecords: document.getElementById('btn-open-records'),

    // Events screen
    eventsGrid: document.getElementById('events-grid'),
    btnEventsBack: document.getElementById('btn-events-back'),

    // Result screen
    resultEventName: document.getElementById('result-event-name'),
    resultAttemptTag: document.getElementById('result-attempt-tag'),
    resultBanner: document.getElementById('result-record-banner'),
    resultMarkLabel: document.getElementById('result-mark-label'),
    resultMarkValue: document.getElementById('result-mark-value'),
    resultPointsValue: document.getElementById('result-points-value'),
    resultCompareValue: document.getElementById('result-compare-value'),
    resultDetails: document.getElementById('result-details'),
    resultAttemptsStrip: document.getElementById('result-attempts-strip'),
    btnResultNextAttempt: document.getElementById('btn-result-next-attempt'),
    btnResultNextEvent: document.getElementById('btn-result-next-event'),
    btnResultRetry: document.getElementById('btn-result-retry'),
    btnResultEvents: document.getElementById('btn-result-events'),
    btnResultMenu: document.getElementById('btn-result-menu'),

    // Podium screen
    podiumMedalDisc: document.getElementById('podium-medal-disc'),
    podiumMedalTitle: document.getElementById('podium-medal-title'),
    podiumTotalScore: document.getElementById('podium-total-score'),
    podiumTbody: document.getElementById('podium-tbody'),
    podiumSaveForm: document.getElementById('podium-save-form'),
    inputInitials: document.getElementById('input-initials'),
    btnSaveScore: document.getElementById('btn-save-score'),
    podiumSaveStatus: document.getElementById('podium-save-status'),
    btnPodiumPlayAgain: document.getElementById('btn-podium-play-again'),
    btnPodiumRecords: document.getElementById('btn-podium-records'),
    btnPodiumMenu: document.getElementById('btn-podium-menu'),

    // Records screen
    recordsPbTbody: document.getElementById('records-pb-tbody'),
    recordsLbTbody: document.getElementById('records-lb-tbody'),
    btnRecordsBack: document.getElementById('btn-records-back'),
    btnClearRecords: document.getElementById('btn-clear-records'),

    // Tactile deck buttons
    btnCtrlLeft: document.getElementById('btn-ctrl-left'),
    btnCtrlRight: document.getElementById('btn-ctrl-right'),
    btnCtrlAction: document.getElementById('btn-ctrl-action'),
    btnCtrlActionLabel: document.getElementById('btn-ctrl-action-label'),
  };
}

export function showScreen(els, screenName) {
  Object.entries(els.screens).forEach(([key, node]) => {
    if (!node) return;
    node.classList.toggle('hidden', key !== screenName);
  });
  if (els.prompt && screenName !== 'playing') {
    els.prompt.classList.add('hidden');
  }
}

export function updateMuteButton(els, muted) {
  if (!els.btnMute) return;
  els.btnMute.classList.toggle('is-muted', Boolean(muted));
  els.btnMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
  if (els.btnMuteLabel) {
    els.btnMuteLabel.textContent = muted ? 'OFF' : 'SFX';
  }
}

function formatWind(wind) {
  if (wind === null || wind === undefined || Number.isNaN(Number(wind))) return '--';
  const n = Number(wind);
  const sign = n >= 0 ? '+' : '';
  return `${sign}${n.toFixed(1)}`;
}

export function updateScoreboardHud(els, state) {
  if (!els || !state) return;

  if (els.modeTag) els.modeTag.textContent = state.modeTag || 'ARCADE';
  if (els.eventName) els.eventName.textContent = state.eventName || "STADIUM '84";

  if (els.primaryLabel) els.primaryLabel.textContent = state.primaryLabel || 'MARK';
  if (els.primaryValue) {
    els.primaryValue.textContent = state.primaryValue ?? '--';
    els.primaryValue.classList.toggle('led-red', Boolean(state.primaryDanger));
    els.primaryValue.classList.toggle('led-green', !state.primaryDanger);
  }

  if (els.secondaryLabel) els.secondaryLabel.textContent = state.secondaryLabel || 'RECORD';
  if (els.secondaryValue) els.secondaryValue.textContent = state.secondaryValue ?? '--';

  if (els.windValue) {
    els.windValue.textContent = formatWind(state.wind);
  }

  const maxAttempts = Math.max(1, Math.min(3, state.maxAttempts || 1));
  const currentAttempt = Math.max(1, Math.min(maxAttempts, state.attempt || 1));
  const attemptStatuses = state.attemptStatuses || [];

  if (els.attemptsGroup) {
    els.attemptsGroup.style.visibility = state.showAttempts === false ? 'hidden' : 'visible';
  }

  els.attemptPips.forEach((pip, idx) => {
    pip.classList.remove('is-active', 'is-done', 'is-foul');
    if (idx >= maxAttempts) {
      pip.style.visibility = 'hidden';
      return;
    }
    pip.style.visibility = 'visible';
    const st = attemptStatuses[idx];
    if (st === 'foul') {
      pip.classList.add('is-foul');
    } else if (st === 'done') {
      pip.classList.add('is-done');
    } else if (idx === currentAttempt - 1) {
      pip.classList.add('is-active');
    }
  });

  const ratio = Math.max(0, Math.min(1, Number(state.speedRatio) || 0));
  const totalSegs = els.speedSegments.length;
  const litCount = Math.round(ratio * totalSegs);
  if (els.speedBar) {
    els.speedBar.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
  }
  els.speedSegments.forEach((seg, idx) => {
    seg.classList.remove('on-low', 'on-mid', 'on-high');
    if (idx < litCount) {
      if (idx < 3) seg.classList.add('on-low');
      else if (idx < 6) seg.classList.add('on-mid');
      else seg.classList.add('on-high');
    }
  });

  if (els.prompt) {
    if (state.prompt) {
      els.prompt.textContent = state.prompt;
      els.prompt.classList.remove('hidden');
    } else {
      els.prompt.classList.add('hidden');
    }
  }

  if (els.btnCtrlActionLabel && state.actionLabel) {
    els.btnCtrlActionLabel.textContent = state.actionLabel;
  }
}

export function renderEventCards(els, events, records, formatResultFn, onSelect) {
  if (!els.eventsGrid) return;
  clearNode(els.eventsGrid);

  const controlsMap = {
    dash100: 'A/D sprint · SPACE start',
    longjump: 'A/D run · Hold SPACE jump',
    hurdles110: 'A/D sprint · SPACE hurdle',
    javelin: 'A/D run · Hold SPACE throw',
  };

  events.forEach((ev) => {
    const card = makeEl('button', 'event-card');
    card.type = 'button';
    if (ev.color) {
      card.style.borderLeftColor = ev.color;
    }

    const top = makeEl('div', 'event-card-top');
    top.appendChild(makeEl('span', 'event-card-title', ev.name));
    top.appendChild(makeEl('span', 'event-card-icon', ev.icon || ev.shortName));
    card.appendChild(top);

    const descText = controlsMap[ev.id] || ev.desc || '';
    card.appendChild(makeEl('span', 'event-card-desc', descText));

    const stats = makeEl('div', 'event-card-stats');
    const pbVal = records?.best?.[ev.id] ?? null;
    const pbLabel = pbVal !== null ? `PB ${formatResultFn(ev.id, pbVal, false)}` : 'PB --';
    const wrLabel = `WR ${formatResultFn(ev.id, ev.worldRecord, false)}`;
    stats.appendChild(makeEl('span', 'event-card-pb', pbLabel));
    stats.appendChild(makeEl('span', 'event-card-wr', wrLabel));
    card.appendChild(stats);

    card.addEventListener('click', () => onSelect(ev.id));
    els.eventsGrid.appendChild(card);
  });
}

function formatResultDetails(details) {
  if (!details) return '';
  if (typeof details === 'string') return details;
  if (typeof details !== 'object') return String(details);

  const parts = [];
  if (details.lastAttemptFouled) {
    parts.push('FOUL');
  }
  if (typeof details.angle === 'number' && Number.isFinite(details.angle)) {
    parts.push(`ANGLE ${Math.round(details.angle)}°`);
  }
  if (typeof details.speedKmh === 'number' && Number.isFinite(details.speedKmh)) {
    parts.push(`SPD ${details.speedKmh.toFixed(1)} km/h`);
  }
  if (typeof details.wind === 'number' && Number.isFinite(details.wind)) {
    const sign = details.wind >= 0 ? '+' : '';
    parts.push(`WIND ${sign}${details.wind.toFixed(1)} m/s`);
  }
  if (typeof details.takeoffOffset === 'number' && Number.isFinite(details.takeoffOffset)) {
    const sign = details.takeoffOffset >= 0 ? '+' : '';
    parts.push(`BOARD ${sign}${details.takeoffOffset.toFixed(2)}m`);
  } else if (typeof details.releaseOffset === 'number' && Number.isFinite(details.releaseOffset)) {
    const sign = details.releaseOffset >= 0 ? '+' : '';
    parts.push(`ARC ${sign}${details.releaseOffset.toFixed(2)}m`);
  }
  return parts.join(' · ');
}

export function renderResultOverlay(els, data) {
  const {
    eventMeta,
    result,
    points,
    isNewWR,
    isNewPB,
    formatResultFn,
    mode,
    hasNextEvent,
    attemptHistory,
  } = data;

  const isFouled = Boolean(result.fouled);
  const finished = Boolean(result.finished);
  const maxAttempts = result.maxAttempts || 1;
  const attempt = result.attempt || 1;

  if (els.resultEventName) {
    els.resultEventName.textContent = eventMeta ? eventMeta.name : 'EVENT';
  }
  if (els.resultAttemptTag) {
    if (maxAttempts > 1) {
      els.resultAttemptTag.textContent = finished
        ? `FINAL (${maxAttempts}/${maxAttempts})`
        : `ATTEMPT ${attempt}/${maxAttempts}`;
    } else {
      els.resultAttemptTag.textContent = 'OFFICIAL';
    }
  }

  if (els.resultBanner) {
    els.resultBanner.classList.remove('hidden', 'is-pb', 'is-foul');
    if (isNewWR && !isFouled) {
      els.resultBanner.textContent = 'NEW WORLD RECORD!';
    } else if (isNewPB && !isFouled) {
      els.resultBanner.textContent = 'NEW PERSONAL BEST!';
      els.resultBanner.classList.add('is-pb');
    } else if (isFouled && !finished) {
      els.resultBanner.textContent = 'FOUL ATTEMPT!';
      els.resultBanner.classList.add('is-foul');
    } else if (isFouled && finished) {
      els.resultBanner.textContent = 'NO LEGAL MARK';
      els.resultBanner.classList.add('is-foul');
    } else {
      els.resultBanner.classList.add('hidden');
    }
  }

  if (els.resultMarkLabel) {
    if (finished && maxAttempts > 1) {
      els.resultMarkLabel.textContent = 'BEST OFFICIAL MARK';
    } else {
      els.resultMarkLabel.textContent = isFouled ? 'CALL' : 'OFFICIAL MARK';
    }
  }

  const displayValue = finished && result.bestSoFar !== undefined && result.bestSoFar !== null
    ? result.bestSoFar
    : result.value;
  const displayFouled = finished && result.bestSoFar !== undefined && result.bestSoFar !== null
    ? false
    : isFouled;

  if (els.resultMarkValue) {
    els.resultMarkValue.textContent = formatResultFn(eventMeta.id, displayValue, displayFouled);
    els.resultMarkValue.classList.toggle('is-foul', displayFouled);
  }

  if (els.resultPointsValue) {
    els.resultPointsValue.textContent = finished ? `+${points} PTS` : (isFouled ? '0 PTS' : `${points} PTS PACE`);
  }

  if (els.resultCompareValue) {
    els.resultCompareValue.textContent = `WR ${formatResultFn(eventMeta.id, eventMeta.worldRecord, false)}`;
  }

  if (els.resultDetails) {
    els.resultDetails.textContent = formatResultDetails(result.details);
  }

  if (els.resultAttemptsStrip) {
    clearNode(els.resultAttemptsStrip);
    if (maxAttempts > 1 && Array.isArray(attemptHistory) && attemptHistory.length > 0) {
      els.resultAttemptsStrip.classList.remove('hidden');
      const bestMark = result.bestSoFar;
      attemptHistory.forEach((item, idx) => {
        const text = `#${idx + 1} ${formatResultFn(eventMeta.id, item.value, item.fouled)}`;
        const chip = makeEl('span', 'attempt-chip', text);
        if (item.fouled) chip.classList.add('is-foul');
        else if (bestMark !== null && bestMark !== undefined && item.value === bestMark) {
          chip.classList.add('is-best');
        }
        els.resultAttemptsStrip.appendChild(chip);
      });
    } else {
      els.resultAttemptsStrip.classList.add('hidden');
    }
  }

  const showNextAttempt = !finished;
  const showNextEvent = finished && mode === 'decathlon';
  const showRetry = finished && mode !== 'decathlon';
  const showEvents = finished && mode !== 'decathlon';

  if (els.btnResultNextAttempt) els.btnResultNextAttempt.classList.toggle('hidden', !showNextAttempt);
  if (els.btnResultNextEvent) {
    els.btnResultNextEvent.classList.toggle('hidden', !showNextEvent);
    els.btnResultNextEvent.textContent = hasNextEvent ? 'NEXT EVENT' : 'SEE PODIUM';
  }
  if (els.btnResultRetry) els.btnResultRetry.classList.toggle('hidden', !showRetry);
  if (els.btnResultEvents) els.btnResultEvents.classList.toggle('hidden', !showEvents);
}

export function renderPodiumOverlay(els, data) {
  const { events, runState, total, medal, formatResultFn } = data;

  if (els.podiumMedalDisc) {
    els.podiumMedalDisc.style.background = medal.color || '#ffd166';
  }
  if (els.podiumMedalTitle) {
    const suffix = medal.name === 'FINALIST' ? 'FINISH' : 'MEDAL';
    els.podiumMedalTitle.textContent = `${medal.name} ${suffix}`;
    els.podiumMedalTitle.style.color = medal.color || '#ffd166';
  }
  if (els.podiumTotalScore) {
    els.podiumTotalScore.textContent = String(total);
  }

  if (els.podiumTbody) {
    clearNode(els.podiumTbody);
    events.forEach((ev) => {
      const res = runState.results?.[ev.id] || { value: null, fouled: true, points: 0 };
      const tr = makeEl('tr');
      tr.appendChild(makeEl('td', '', ev.shortName || ev.name));
      const markCell = makeEl(
        'td',
        res.fouled || res.value === null ? 'mark-red' : 'mark-green',
        formatResultFn(ev.id, res.value, res.fouled),
      );
      tr.appendChild(markCell);
      tr.appendChild(makeEl('td', 'num mark-amber', String(res.points || 0)));
      els.podiumTbody.appendChild(tr);
    });
  }

  if (els.btnSaveScore) {
    els.btnSaveScore.disabled = false;
    els.btnSaveScore.textContent = 'SAVE SCORE';
  }
  if (els.podiumSaveStatus) {
    els.podiumSaveStatus.textContent = '';
    els.podiumSaveStatus.classList.add('hidden');
  }
}

export function renderRecordsOverlay(els, events, records, formatResultFn) {
  if (els.recordsPbTbody) {
    clearNode(els.recordsPbTbody);
    events.forEach((ev) => {
      const tr = makeEl('tr');
      tr.appendChild(makeEl('td', '', ev.shortName || ev.name));
      const pb = records?.best?.[ev.id] ?? null;
      const pbCell = makeEl(
        'td',
        pb !== null ? 'mark-green' : '',
        pb !== null ? formatResultFn(ev.id, pb, false) : '--',
      );
      tr.appendChild(pbCell);
      tr.appendChild(makeEl('td', 'num mark-amber', formatResultFn(ev.id, ev.worldRecord, false)));
      els.recordsPbTbody.appendChild(tr);
    });
  }

  if (els.recordsLbTbody) {
    clearNode(els.recordsLbTbody);
    const list = Array.isArray(records?.leaderboard) ? records.leaderboard.slice(0, 10) : [];
    if (list.length === 0) {
      const tr = makeEl('tr');
      const td = makeEl('td', '', 'NO SCORES YET');
      td.colSpan = 4;
      tr.appendChild(td);
      els.recordsLbTbody.appendChild(tr);
      return;
    }

    list.forEach((entry, idx) => {
      const tr = makeEl('tr');
      tr.appendChild(makeEl('td', '', String(idx + 1)));
      tr.appendChild(makeEl('td', '', (entry.name || 'AAA').toUpperCase().slice(0, 3)));
      tr.appendChild(makeEl('td', 'num mark-green', String(entry.total ?? entry.score ?? 0)));
      const medalLabel = typeof entry.medal === 'object' ? entry.medal?.name : entry.medal;
      tr.appendChild(makeEl('td', 'mark-amber', medalLabel || '--'));
      els.recordsLbTbody.appendChild(tr);
    });
  }
}
