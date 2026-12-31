// Persistent records, leaderboard, and run state management.

import { EVENTS, calcEventPoints, calcMedal, getEventById } from './constants.js';

const STORAGE_KEY = 'athletics84_records_v1';
const MAX_LEADERBOARD = 10;

let memoryFallback = null;

function createEmptyRecords() {
  return {
    best: {
      dash100: null,
      longjump: null,
      hurdles110: null,
      javelin: null,
    },
    leaderboard: [],
  };
}

function isBetterMark(event, nextValue, currentValue) {
  if (!event || !Number.isFinite(nextValue)) return false;
  if (currentValue === null || currentValue === undefined || !Number.isFinite(currentValue)) {
    return true;
  }
  return event.lowerIsBetter ? nextValue < currentValue : nextValue > currentValue;
}

function persistRecords(data) {
  memoryFallback = data;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    }
  } catch {
    // Ignore storage quota or privacy errors gracefully.
  }
}

export function loadRecords() {
  const base = createEmptyRecords();
  try {
    let raw = null;
    if (typeof window !== 'undefined' && window.localStorage) {
      raw = window.localStorage.getItem(STORAGE_KEY);
    }
    const parsed = raw ? JSON.parse(raw) : memoryFallback;
    if (parsed && typeof parsed === 'object') {
      if (parsed.best && typeof parsed.best === 'object') {
        for (const ev of EVENTS) {
          const val = parsed.best[ev.id];
          base.best[ev.id] = typeof val === 'number' && Number.isFinite(val) ? val : null;
        }
      }
      if (Array.isArray(parsed.leaderboard)) {
        base.leaderboard = parsed.leaderboard
          .filter((row) => row && typeof row.total === 'number' && Number.isFinite(row.total))
          .slice(0, MAX_LEADERBOARD)
          .map((row) => ({
            name: String(row.name || 'AAA').toUpperCase().slice(0, 3) || 'AAA',
            total: Math.round(row.total),
            medal: row.medal || calcMedal(row.total).name,
            results: row.results && typeof row.results === 'object' ? { ...row.results } : {},
            date: row.date || null,
          }));
      }
    }
  } catch {
    if (memoryFallback) {
      return {
        best: { ...base.best, ...memoryFallback.best },
        leaderboard: memoryFallback.leaderboard.map((r) => ({ ...r })),
      };
    }
  }
  return base;
}

export function isNewWorldRecord(eventId, value, fouled = false) {
  if (fouled || value === null || value === undefined || !Number.isFinite(value)) {
    return false;
  }
  const ev = getEventById(eventId);
  if (!ev) return false;
  return ev.lowerIsBetter ? value < ev.worldRecord : value > ev.worldRecord;
}

export function saveEventRecord(eventId, value, fouled = false) {
  if (fouled || value === null || value === undefined || !Number.isFinite(value)) {
    return false;
  }
  const ev = getEventById(eventId);
  if (!ev) return false;

  const records = loadRecords();
  const prev = records.best[eventId];
  if (isBetterMark(ev, value, prev)) {
    records.best[eventId] = Number(value.toFixed(2));
    persistRecords(records);
    return true;
  }
  return false;
}

export function saveDecathlonScore(name, eventResults = {}) {
  const cleanName =
    String(name || 'AAA')
      .toUpperCase()
      .replace(/[^A-Z0-9 ]/g, '')
      .trim()
      .slice(0, 3) || 'AAA';

  let total = 0;
  const compactResults = {};
  for (const ev of EVENTS) {
    const res = eventResults[ev.id];
    if (res && typeof res === 'object') {
      const fouled = Boolean(res.fouled);
      const val = typeof res.value === 'number' && Number.isFinite(res.value) ? Number(res.value.toFixed(2)) : null;
      const pts =
        typeof res.points === 'number' && Number.isFinite(res.points)
          ? Math.round(res.points)
          : calcEventPoints(ev.id, val, fouled);
      total += pts;
      compactResults[ev.id] = { value: val, fouled, points: pts };
    } else if (typeof res === 'number' && Number.isFinite(res)) {
      const val = Number(res.toFixed(2));
      const pts = calcEventPoints(ev.id, val, false);
      total += pts;
      compactResults[ev.id] = { value: val, fouled: false, points: pts };
    } else {
      compactResults[ev.id] = { value: null, fouled: false, points: 0 };
    }
  }

  const medal = calcMedal(total);
  const entry = {
    name: cleanName,
    total: Math.round(total),
    medal: medal.name,
    results: compactResults,
    date: new Date().toISOString().slice(0, 10),
  };

  const records = loadRecords();
  records.leaderboard.push(entry);
  records.leaderboard.sort((a, b) => b.total - a.total);
  const idx = records.leaderboard.indexOf(entry);
  records.leaderboard = records.leaderboard.slice(0, MAX_LEADERBOARD);
  persistRecords(records);

  const rank = idx >= 0 && idx < MAX_LEADERBOARD ? idx + 1 : null;
  return { total: entry.total, medal, rank, entry };
}

export function clearRecords() {
  const empty = createEmptyRecords();
  persistRecords(empty);
  return empty;
}

export function createRunState() {
  return {
    mode: 'single',
    playerName: 'AAA',
    eventIndex: 0,
    results: {},
    totalPoints: 0,
  };
}
