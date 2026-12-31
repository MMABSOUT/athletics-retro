// Core constants, event definitions, retro 1984 Olympic palette, and scoring helpers.

export const CANVAS_W = 640;
export const CANVAS_H = 360;
export const GROUND_Y = 278;

export const PALETTE = {
  // Sky & atmosphere (warm 1984 summer stadium afternoon)
  skyTop: '#1d4e89',
  skyMid: '#4f90c6',
  skyHorizon: '#f4c078',
  sun: '#ffe89e',
  skyCloud: '#fff6e0',

  // Stadium crowd & architecture
  crowdDark: '#1b2029',
  crowdColors: [
    '#e63946',
    '#f4a261',
    '#ffd166',
    '#2a9d8f',
    '#457b9d',
    '#f7f3e3',
    '#e07a5f',
    '#8ecae6',
  ],

  // Tartan track
  track: '#c84b31',
  trackDark: '#9e3621',
  trackLight: '#da6448',
  laneLine: '#f7f3e3',

  // Infield turf
  grass: '#3b8c47',
  grassLight: '#4ea854',
  grassStripe: '#337a3e',

  // Long jump sand pit
  sand: '#e9c46a',
  sandDark: '#c9a24b',
  sandLight: '#f6df9d',

  // Medals
  gold: '#ffd166',
  silver: '#d5dde5',
  bronze: '#d4844a',

  // Scoreboard & UI accents
  scoreboard: '#151c20',
  scoreboardGreen: '#38f999',
  scoreboardAmber: '#ffb703',
  scoreboardRed: '#ff4d4d',
  cream: '#f7f3e3',
  ink: '#111417',
};

export const EVENTS = [
  {
    id: 'dash100',
    name: '100M DASH',
    shortName: '100M',
    unit: 's',
    lowerIsBetter: true,
    worldRecord: 9.58,
    qualify: 11.4,
    icon: '⚡',
    color: '#e63946',
    desc: 'Alternate A/D or ◄/► to sprint. SPACE starts!',
  },
  {
    id: 'longjump',
    name: 'LONG JUMP',
    shortName: 'JUMP',
    unit: 'm',
    lowerIsBetter: false,
    worldRecord: 8.95,
    qualify: 7.2,
    icon: '⇪',
    color: '#2a9d8f',
    desc: 'Sprint, then hold & release SPACE for angle!',
  },
  {
    id: 'hurdles110',
    name: '110M HURDLES',
    shortName: 'HURDLE',
    unit: 's',
    lowerIsBetter: true,
    worldRecord: 12.8,
    qualify: 15.2,
    icon: '╬',
    color: '#f4a261',
    desc: 'Sprint A/D or ◄/►, press SPACE to clear hurdles!',
  },
  {
    id: 'javelin',
    name: 'JAVELIN THROW',
    shortName: 'JAVELIN',
    unit: 'm',
    lowerIsBetter: false,
    worldRecord: 98.48,
    qualify: 70.0,
    icon: '↗',
    color: '#457b9d',
    desc: 'Run up, hold & release SPACE before the foul arc!',
  },
];

export function getEventById(id) {
  return EVENTS.find((ev) => ev.id === id) || null;
}

/**
 * Fair arcade decathlon scoring curve:
 * - fouled or invalid => 0
 * - qualifying mark   => 700
 * - world record      => ~1120
 * - clamped integer   => 0..1200
 */
export function calcEventPoints(eventId, value, fouled = false) {
  if (fouled || value === null || value === undefined || !Number.isFinite(value)) {
    return 0;
  }
  const ev = getEventById(eventId);
  if (!ev) return 0;

  let t;
  if (ev.lowerIsBetter) {
    if (value <= 0) return 0;
    t = (ev.qualify - value) / (ev.qualify - ev.worldRecord);
  } else {
    if (value <= 0) return 0;
    t = (value - ev.qualify) / (ev.worldRecord - ev.qualify);
  }

  const pts = t >= 0 ? 700 + t * 420 : 700 + t * 450;
  return Math.max(0, Math.min(1200, Math.round(pts)));
}

export function calcMedal(totalPoints) {
  const pts = Number.isFinite(totalPoints) ? totalPoints : 0;
  if (pts >= 3200) {
    return { name: 'GOLD', color: PALETTE.gold };
  }
  if (pts >= 2600) {
    return { name: 'SILVER', color: PALETTE.silver };
  }
  if (pts >= 2000) {
    return { name: 'BRONZE', color: PALETTE.bronze };
  }
  return { name: 'FINALIST', color: PALETTE.cream };
}

export function formatResult(eventId, value, fouled = false) {
  if (fouled) return 'FOUL';
  if (value === null || value === undefined || !Number.isFinite(value)) return '--';
  const ev = getEventById(eventId);
  const unit = ev ? ev.unit : '';
  return `${value.toFixed(2)}${unit}`;
}
