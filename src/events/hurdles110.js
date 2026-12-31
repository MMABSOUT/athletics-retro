import {
  CANVAS_W,
  CANVAS_H,
  formatResult,
  getEventById,
} from '../constants.js';
import {
  drawStadiumSky,
  drawGrandstand,
  drawTrackSurface,
  drawRunner,
  drawHurdle,
  createParticleBurst,
  updateParticles,
  drawParticles,
  drawPixelText,
  drawPowerMeter,
  drawFlashOverlay,
} from '../sprites.js';

const EVENT_ID = 'hurdles110';
const RACE_DIST = 110;
const TRACK_TOP_Y = 204;
const LANE_COUNT = 4;
const LANE_H = 28;
const START_X = 120;
const METER_SCALE = 20; // 110m = 2200px; 9.14m hurdle spacing = ~183px
const FINISH_X = START_X + RACE_DIST * METER_SCALE;
const MAX_FALSE_STARTS = 2; // 3rd false start = DQ
const PLAYER_LANE = 2;
const WORLD_RECORD = 12.8;
const FINISH_ROLLOUT = 0.85;

// Authentic Olympic 110m hurdles spacing: 13.72m to first, 9.14m between 10 hurdles
const HURDLE_METERS = Array.from({ length: 10 }, (_, i) => 13.72 + i * 9.14);

// Jump arc tuned so 1 clean leap spans ~6.0-7.2m (2-3 crisp strides between hurdles)
const JUMP_VY = -268;
const JUMP_GRAVITY = 780;
const JUMP_BUFFER_WINDOW = 0.14;
const CLEAR_HEIGHT_MIN = 16; // px above ground to clear cleanly
const PERFECT_HEIGHT_MIN = 29; // px for apex bonus

const RIVAL_PRESETS = [
  {
    lane: 1,
    name: 'C. REYES',
    code: 'CUB',
    jersey: '#2563eb',
    shorts: '#1e293b',
    skin: '#8d5524',
    hair: '#171717',
    headband: '#f7f3e3',
    targetTime: 13.38,
    clipChance: 0.11,
  },
  {
    lane: 3,
    name: 'T. WEBER',
    code: 'GER',
    jersey: '#d97706',
    shorts: '#1c1917',
    skin: '#e2b58e',
    hair: '#4a311e',
    headband: '#f7f3e3',
    targetTime: 14.22,
    clipChance: 0.2,
  },
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

function laneFootY(lane) {
  return TRACK_TOP_Y + 6 + lane * LANE_H + 22;
}

function meterToWorldX(m) {
  return START_X + m * METER_SCALE;
}

function randomWind() {
  return Math.round((-1.2 + Math.random() * 3.1) * 10) / 10;
}

export function createHurdles110(deps = {}) {
  const { audio, input, onEventComplete } = deps;
  const eventMeta = getEventById(EVENT_ID) || {
    worldRecord: WORLD_RECORD,
    qualify: 15.2,
    name: '110M HURDLES',
  };

  let phase = 'ready'; // ready | countdown | active | result | foul | false_start
  let time = 0;
  let raceTime = 0;
  let wind = 0.2;
  let camX = 0;
  let shakeTimer = 0;
  let shakeMag = 0;
  let flashAlpha = 0;

  let falseStarts = 0;
  let countdownStage = 0;
  let stageTimer = 0;
  let gunDelay = 0.9;
  let gunFired = false;
  let gunElapsed = 0;
  let falseStartTimer = 0;

  let tapeBroken = false;
  let tapeBreakTime = 0;
  let finishWinner = null;
  let finishing = false;
  let rolloutTimer = 0;
  let completedNotified = false;
  let result = null;

  let clearCombo = 0;
  let cleanClears = 0;
  let hitCount = 0;
  let jumpBufferTimer = 0;
  let sameSideStreak = 0;

  let runners = [];
  let hurdles = []; // per-lane hurdle states
  let particles = [];
  let callouts = [];
  let speedLines = [];
  let dustTick = 0;
  let stepTick = 0;

  function play(name, ...args) {
    try {
      audio?.[name]?.(...args);
    } catch {
      // No-op if audio unavailable
    }
  }

  function addCallout(text, x, y, color = '#ffd166', life = 1.0, size = 10, screenSpace = false) {
    callouts.push({ text, x, y, color, life, maxLife: life, size, vy: -26, screenSpace });
  }

  function triggerShake(mag, dur) {
    shakeMag = Math.max(shakeMag, mag);
    shakeTimer = Math.max(shakeTimer, dur);
  }

  function buildHurdles() {
    const list = [];
    for (const lane of [1, 2, 3]) {
      for (let i = 0; i < HURDLE_METERS.length; i++) {
        list.push({
          lane,
          index: i,
          m: HURDLE_METERS[i],
          knocked: false,
          knockAngle: 0,
          knockVel: 0,
          resolved: false,
        });
      }
    }
    return list;
  }

  function getHurdle(lane, index) {
    return hurdles.find((h) => h.lane === lane && h.index === index);
  }

  function buildRunners() {
    const list = [];
    for (const r of RIVAL_PRESETS) {
      const variance = (Math.random() - 0.5) * 0.45;
      list.push({
        isPlayer: false,
        lane: r.lane,
        name: r.name,
        code: r.code,
        jersey: r.jersey,
        shorts: r.shorts,
        skin: r.skin,
        hair: r.hair,
        headband: r.headband,
        m: 0,
        v: 0,
        maxV: 9.75,
        jumpY: 0,
        jumpVy: 0,
        airborne: false,
        stumbleTimer: 0,
        frame: 0,
        pose: 'idle',
        finishTime: null,
        reactionDelay: 0.16 + Math.random() * 0.08,
        targetTime: clamp(r.targetTime + variance, 12.95, 15.1),
        clipChance: r.clipChance,
        nextHurdleIdx: 0,
        willClipNext: false,
      });
    }

    list.push({
      isPlayer: true,
      lane: PLAYER_LANE,
      name: 'YOU',
      code: 'USA',
      jersey: '#e63946',
      shorts: '#1d3557',
      skin: '#d49a6a',
      hair: '#2b1d14',
      headband: '#ffd166',
      m: 0,
      v: 0,
      maxV: 9.55 + wind * 0.05,
      jumpY: 0,
      jumpVy: 0,
      airborne: false,
      stumbleTimer: 0,
      frame: 0,
      pose: 'idle',
      finishTime: null,
      nextHurdleIdx: 0,
    });

    list.sort((a, b) => a.lane - b.lane);
    return list;
  }

  function getPlayer() {
    return runners.find((r) => r.isPlayer);
  }

  function getPlayerPlace() {
    const player = getPlayer();
    if (!player) return 1;
    let place = 1;
    for (const r of runners) {
      if (r.isPlayer) continue;
      if (player.finishTime !== null && r.finishTime !== null) {
        if (r.finishTime < player.finishTime) place++;
      } else if (r.finishTime !== null && player.finishTime === null) {
        place++;
      } else if (r.m > player.m + 0.01) {
        place++;
      }
    }
    return place;
  }

  function ordinal(n) {
    if (n === 1) return '1ST';
    if (n === 2) return '2ND';
    if (n === 3) return '3RD';
    return `${n}TH`;
  }

  function prepareHeat(keepFalseStarts = false) {
    if (!keepFalseStarts) {
      falseStarts = 0;
      wind = randomWind();
    }
    phase = 'ready';
    raceTime = 0;
    camX = 0;
    shakeTimer = 0;
    shakeMag = 0;
    flashAlpha = 0;
    countdownStage = 0;
    stageTimer = 0;
    gunDelay = 0.72 + Math.random() * 0.9;
    gunFired = false;
    gunElapsed = 0;
    falseStartTimer = 0;
    tapeBroken = false;
    tapeBreakTime = 0;
    finishWinner = null;
    finishing = false;
    rolloutTimer = 0;
    completedNotified = false;
    result = null;
    clearCombo = 0;
    cleanClears = 0;
    hitCount = 0;
    jumpBufferTimer = 0;
    sameSideStreak = 0;
    dustTick = 0;
    stepTick = 0;
    particles = [];
    callouts = [];
    speedLines = [];
    hurdles = buildHurdles();
    runners = buildRunners();
    input?.reset?.();
  }

  function reset() {
    time = 0;
    prepareHeat(false);
  }

  function startCountdown() {
    play('unlock');
    phase = 'countdown';
    countdownStage = 0;
    stageTimer = 0;
    gunDelay = 0.72 + Math.random() * 0.95;
    gunFired = false;
    gunElapsed = 0;
    input?.reset?.();
    for (const r of runners) r.pose = 'idle';
    addCallout('ON YOUR MARKS', CANVAS_W / 2, 108, '#f7f3e3', 1.0, 14, true);
    play('playBeep', false);
  }

  function triggerFalseStart() {
    falseStarts += 1;
    play('playFoul');
    triggerShake(5, 0.35);
    flashAlpha = 0.45;
    const p = getPlayer();
    if (p) {
      p.pose = 'stumble';
      createParticleBurst(particles, meterToWorldX(p.m), laneFootY(p.lane), 12, '#e63946', 85, 45);
    }

    if (falseStarts > MAX_FALSE_STARTS) {
      phase = 'foul';
      addCallout('DISQUALIFIED!', CANVAS_W / 2, 104, '#ff595e', 2.0, 16, true);
      result = {
        eventId: EVENT_ID,
        value: null,
        fouled: true,
        details: 'DQ - 3 FALSE STARTS',
        attempt: 1,
        maxAttempts: 1,
        finished: true,
        bestSoFar: null,
      };
      if (!completedNotified) {
        completedNotified = true;
        onEventComplete?.(result);
      }
    } else {
      phase = 'false_start';
      falseStartTimer = 0.4;
      addCallout(`FALSE START! (${falseStarts}/${MAX_FALSE_STARTS})`, CANVAS_W / 2, 104, '#ff595e', 1.6, 14, true);
    }
  }

  function fireGun() {
    gunFired = true;
    gunElapsed = 0;
    phase = 'active';
    raceTime = 0;
    flashAlpha = 0.52;
    triggerShake(3.5, 0.2);
    play('playPistol');
    play('playCrowdCheer');

    createParticleBurst(particles, START_X - 18, TRACK_TOP_Y - 10, 18, '#f7f3e3', 70, 55);
    createParticleBurst(particles, START_X - 18, TRACK_TOP_Y - 10, 8, '#ffd166', 110, 35);
    addCallout('GO!', CANVAS_W / 2, 108, '#38f999', 0.85, 20, true);

    for (const r of runners) {
      r.pose = 'run';
      if (r.isPlayer) r.v = 1.6;
    }
  }

  function startJump(r) {
    r.airborne = true;
    r.jumpVy = JUMP_VY;
    if (r.isPlayer) {
      play('playJump');
      createParticleBurst(particles, meterToWorldX(r.m) - 4, laneFootY(r.lane), 6, '#e9c46a', 55, 30);
    }
  }

  function knockHurdle(h, runner) {
    h.knocked = true;
    h.resolved = true;
    h.knockVel = 6.2;
    runner.stumbleTimer = runner.isPlayer ? 0.4 : 0.34;
    runner.v *= runner.isPlayer ? 0.56 : 0.68;
    const hx = meterToWorldX(h.m);
    const hy = laneFootY(h.lane) - 18;
    createParticleBurst(particles, hx, hy, 12, '#f7f3e3', 100, 65);
    createParticleBurst(particles, hx, hy, 8, '#ffd166', 115, 55);
    if (runner.isPlayer) {
      hitCount += 1;
      clearCombo = 0;
      play('playHurdleHit');
      triggerShake(4.5, 0.25);
      addCallout('STUMBLE!', hx, hy - 26, '#ff595e', 0.95, 11);
    }
  }

  function updateRunnerVertical(r, dt) {
    if (!r.airborne) return;
    r.jumpY -= r.jumpVy * dt; // jumpVy negative goes upward -> jumpY increases
    r.jumpVy += JUMP_GRAVITY * dt;
    if (r.jumpY <= 0) {
      r.jumpY = 0;
      r.jumpVy = 0;
      r.airborne = false;
      if (r.isPlayer && r.stumbleTimer <= 0) {
        createParticleBurst(particles, meterToWorldX(r.m), laneFootY(r.lane), 4, '#c89b7b', 42, 22);
        play('playStep', 0.78);
      }
    }
  }

  function updateCpuRunner(r, dt) {
    updateRunnerVertical(r, dt);
    if (r.stumbleTimer > 0) {
      r.stumbleTimer = Math.max(0, r.stumbleTimer - dt);
    }

    if (r.finishTime !== null) {
      r.v = Math.max(0, r.v - 8.2 * dt);
      r.m += r.v * dt;
      r.frame += r.v * dt * 1.3;
      if (r.v < 0.8 && !r.airborne) r.pose = 'cheer';
      return;
    }

    if (raceTime < r.reactionDelay) {
      r.pose = 'set';
      return;
    }

    const avgSpeed = RACE_DIST / r.targetTime;
    const tRun = raceTime - r.reactionDelay;
    const accel = 1 - Math.exp(-tRun / 0.28);
    const targetV = avgSpeed * 1.03 * accel * (r.stumbleTimer > 0 ? 0.65 : 1);
    r.v += (targetV - r.v) * Math.min(1, dt * (r.stumbleTimer > 0 ? 3.5 : 5.5));

    const prevM = r.m;
    r.m += r.v * dt;
    r.frame += r.v * dt * 1.65;

    if (r.stumbleTimer > 0) r.pose = 'stumble';
    else if (r.airborne) r.pose = 'hurdle';
    else r.pose = 'run';

    // CPU hurdle jumping logic
    if (r.nextHurdleIdx < HURDLE_METERS.length) {
      const h = getHurdle(r.lane, r.nextHurdleIdx);
      if (h && !h.resolved) {
        const dist = h.m - r.m;
        if (!r.airborne && dist <= 2.95 && dist > 0.8) {
          r.willClipNext = Math.random() < r.clipChance;
          if (!r.willClipNext) {
            startJump(r);
          } else {
            // Late/low hop clips it for drama
            r.airborne = true;
            r.jumpVy = JUMP_VY * 0.52;
          }
        }
        if (r.m >= h.m - 0.15) {
          if (r.jumpY >= CLEAR_HEIGHT_MIN - 2) {
            h.resolved = true;
          } else {
            knockHurdle(h, r);
          }
          r.nextHurdleIdx += 1;
        }
      }
    }

    if (prevM < RACE_DIST && r.m >= RACE_DIST) {
      const frac = (RACE_DIST - prevM) / Math.max(0.0001, r.m - prevM);
      r.finishTime = raceTime - dt * (1 - frac);
      if (!tapeBroken) {
        tapeBroken = true;
        tapeBreakTime = 0;
        finishWinner = r;
        flashAlpha = 0.48;
        createParticleBurst(particles, FINISH_X, laneFootY(r.lane) - 18, 16, '#f7f3e3', 105, 50);
      }
    }
  }

  function updatePlayerRunner(p, dt) {
    if (finishing) {
      updateRunnerVertical(p, dt);
      p.v = Math.max(0, p.v - 7.6 * dt);
      p.m += p.v * dt;
      p.frame += p.v * dt * 1.4;
      if (p.airborne) p.pose = 'hurdle';
      else if (p.v < 2.0) p.pose = getPlayerPlace() === 1 ? 'cheer' : 'idle';
      else p.pose = 'run';
      return;
    }

    const tap = input?.consumeAlternatingTap?.() || { tapped: false, alternate: false };
    const jumpPressed = input?.consumeActionPressed?.() || false;

    if (jumpPressed) {
      jumpBufferTimer = JUMP_BUFFER_WINDOW;
    } else if (jumpBufferTimer > 0) {
      jumpBufferTimer = Math.max(0, jumpBufferTimer - dt);
    }

    if (p.stumbleTimer > 0) {
      p.stumbleTimer = Math.max(0, p.stumbleTimer - dt);
    }

    // Consume buffered jump when grounded and not stunned
    if (jumpBufferTimer > 0 && !p.airborne && p.stumbleTimer <= 0.14) {
      startJump(p);
      jumpBufferTimer = 0;
    }

    const maxV = p.maxV;
    if (tap.tapped) {
      if (p.stumbleTimer <= 0.18) {
        const airScale = p.airborne ? 0.55 : 1.0; // slight control while airborne
        if (tap.alternate) {
          sameSideStreak = 0;
          const headroom = Math.max(0.18, 1 - 0.52 * (p.v / maxV));
          p.v += 1.48 * headroom * airScale * (input?.sprintMultiplier || 1);
          if (!p.airborne) {
            createParticleBurst(particles, meterToWorldX(p.m) - 8, laneFootY(p.lane), 3, '#e9c46a', 44, 24);
          }
        } else {
          sameSideStreak += 1;
          const headroom = Math.max(0.12, 1 - 0.68 * (p.v / maxV));
          p.v += 0.42 * headroom * airScale * (input?.sprintMultiplier || 1);
          if (sameSideStreak === 3 && !p.airborne) {
            addCallout('ALTERNATE!', meterToWorldX(p.m), laneFootY(p.lane) - 48, '#ffb703', 0.75, 9);
          }
        }
      }
    }

    // Track drag (moderate air drag so clearing hurdles feels rhythmic without overspeeding WR)
    const dragFactor = p.airborne ? 0.34 : p.stumbleTimer > 0 ? 1.15 : 0.62;
    const drag = dragFactor * p.v + (p.airborne ? 0.024 : 0.044) * p.v * p.v;
    p.v = clamp(p.v - drag * dt, 0, maxV + 0.15);

    updateRunnerVertical(p, dt);

    const prevM = p.m;
    p.m += p.v * dt;
    p.frame += p.v * dt * 1.72;

    if (p.stumbleTimer > 0) p.pose = 'stumble';
    else if (p.airborne) p.pose = 'hurdle';
    else p.pose = 'run';

    // Check hurdle clear / clip
    if (p.nextHurdleIdx < HURDLE_METERS.length) {
      const h = getHurdle(p.lane, rIndexSafe(p.nextHurdleIdx));
      if (h && !h.resolved) {
        const dist = h.m - p.m;
        if (dist <= 0.22 && dist >= -0.55) {
          if (p.jumpY >= CLEAR_HEIGHT_MIN) {
            h.resolved = true;
            p.nextHurdleIdx += 1;
            clearCombo += 1;
            cleanClears += 1;
            const isPerfect = p.jumpY >= PERFECT_HEIGHT_MIN;
            p.v = clamp(p.v + (isPerfect ? 0.34 : 0.22), 0, maxV + 0.2);
            play('playHurdleClear');

            const hx = meterToWorldX(h.m);
            const hy = laneFootY(p.lane) - 24;
            createParticleBurst(particles, hx, hy, isPerfect ? 10 : 6, '#38f999', 80, 50);

            const msg = isPerfect
              ? clearCombo >= 3
                ? `PERFECT! x${clearCombo}`
                : 'PERFECT!'
              : clearCombo >= 5
              ? `ON FIRE! x${clearCombo}`
              : clearCombo >= 2
              ? `CLEAN! x${clearCombo}`
              : 'CLEAN!';
            addCallout(msg, hx, hy - 22, isPerfect ? '#ffd166' : '#38f999', 0.9, isPerfect ? 11 : 10);
          } else if (dist <= 0.04) {
            knockHurdle(h, p);
            p.nextHurdleIdx += 1;
          }
        }
      }
    }

    // Footsteps & dust when grounded
    if (!p.airborne && p.v > 2.0) {
      stepTick += p.v * dt;
      if (stepTick >= 2.1) {
        stepTick = 0;
        play('playStep', 0.9 + (p.v / maxV) * 0.32);
      }
      dustTick += dt;
      if (dustTick >= 0.1) {
        dustTick = 0;
        createParticleBurst(particles, meterToWorldX(p.m) - 8, laneFootY(p.lane), 1, '#c89b7b', 25, 16);
      }
    }

    // Speed lines near top speed
    if (p.v > maxV * 0.78 && Math.random() < (p.v / maxV - 0.7) * 1.4) {
      speedLines.push({
        x: CANVAS_W + 10,
        y: 165 + Math.random() * 145,
        len: 26 + Math.random() * 42,
        speed: 450 + Math.random() * 240,
        alpha: 0.25 + Math.random() * 0.32,
      });
    }

    if (prevM < RACE_DIST && p.m >= RACE_DIST) {
      const frac = (RACE_DIST - prevM) / Math.max(0.0001, p.m - prevM);
      p.finishTime = raceTime - dt * (1 - frac);
      finishing = true;
      rolloutTimer = 0;
      flashAlpha = 0.72;
      triggerShake(3.5, 0.26);

      if (!tapeBroken) {
        tapeBroken = true;
        tapeBreakTime = 0;
        finishWinner = p;
      }

      createParticleBurst(particles, FINISH_X, laneFootY(p.lane) - 16, 26, '#ffd166', 140, 75);
      createParticleBurst(particles, FINISH_X, laneFootY(p.lane) - 16, 16, '#38f999', 110, 60);

      const finalTime = round2(p.finishTime);
      const place = getPlayerPlace();
      if (finalTime <= eventMeta.worldRecord) {
        play('playRecord');
        addCallout('WORLD RECORD!', CANVAS_W / 2, 92, '#ffd166', 2.0, 16, true);
      } else {
        play('playFinish');
        addCallout(`${ordinal(place)} PLACE!`, CANVAS_W / 2, 96, place === 1 ? '#ffd166' : '#38f999', 1.6, 15, true);
      }
      play('playCrowdCheer');
      addCallout(`${finalTime.toFixed(2)}s`, CANVAS_W / 2, 122, '#f7f3e3', 1.8, 18, true);
    }
  }

  function rIndexSafe(idx) {
    return clamp(idx, 0, HURDLE_METERS.length - 1);
  }

  function finalizeResult() {
    const p = getPlayer();
    const finalTime = round2(p?.finishTime ?? raceTime);
    const place = getPlayerPlace();
    const windStr = `${wind >= 0 ? '+' : ''}${wind.toFixed(1)} m/s`;
    const wrTag = finalTime <= eventMeta.worldRecord ? ' · NEW WR!' : '';
    const cleanTag = cleanClears === 10 ? ' · PERFECT 10/10!' : ` · ${cleanClears}/10 CLEAN`;

    phase = 'result';
    result = {
      eventId: EVENT_ID,
      value: finalTime,
      fouled: false,
      details: `${ordinal(place)} PLACE${cleanTag} · W ${windStr}${wrTag}`,
      attempt: 1,
      maxAttempts: 1,
      finished: true,
      bestSoFar: finalTime,
    };

    if (!completedNotified) {
      completedNotified = true;
      onEventComplete?.(result);
    }
  }

  function update(dt) {
    const safeDt = clamp(dt || 0, 0, 0.05);
    time += safeDt;

    if (flashAlpha > 0) flashAlpha = Math.max(0, flashAlpha - safeDt * 1.9);
    if (shakeTimer > 0) {
      shakeTimer = Math.max(0, shakeTimer - safeDt);
      if (shakeTimer === 0) shakeMag = 0;
    }

    updateParticles(particles, safeDt, 270);
    if (tapeBroken) tapeBreakTime += safeDt;

    // Animate tipping knocked hurdles
    for (const h of hurdles) {
      if (h.knocked && h.knockAngle < 1.38) {
        h.knockAngle = Math.min(1.38, h.knockAngle + h.knockVel * safeDt);
        h.knockVel = Math.max(2.0, h.knockVel - 4.5 * safeDt);
      }
    }

    for (let i = callouts.length - 1; i >= 0; i--) {
      const c = callouts[i];
      c.life -= safeDt;
      c.y += c.vy * safeDt;
      c.vy *= 0.94;
      if (c.life <= 0) callouts.splice(i, 1);
    }

    for (let i = speedLines.length - 1; i >= 0; i--) {
      const l = speedLines[i];
      l.x -= l.speed * safeDt;
      if (l.x + l.len < 0) speedLines.splice(i, 1);
    }

    const player = getPlayer();

    if (phase === 'ready') {
      const pressed = input?.consumeActionPressed?.();
      const tap = input?.consumeAlternatingTap?.();
      if (pressed || tap?.tapped) {
        startCountdown();
      }
      return;
    }

    if (phase === 'false_start') {
      falseStartTimer = Math.max(0, falseStartTimer - safeDt);
      const pressed = input?.consumeActionPressed?.();
      const tap = input?.consumeAlternatingTap?.();
      if (falseStartTimer <= 0 && (pressed || tap?.tapped)) {
        prepareHeat(true);
        startCountdown();
      }
      return;
    }

    if (phase === 'countdown') {
      stageTimer += safeDt;
      const tap = input?.consumeAlternatingTap?.();
      const pressed = input?.consumeActionPressed?.();

      if (countdownStage === 1 && stageTimer > 0.25 && (tap?.tapped || pressed)) {
        triggerFalseStart();
        return;
      }

      if (countdownStage === 0 && stageTimer >= 0.85) {
        countdownStage = 1;
        stageTimer = 0;
        play('playBeep', true);
        addCallout('SET!', CANVAS_W / 2, 108, '#ffd166', 0.9, 18, true);
        for (const r of runners) r.pose = 'set';
      } else if (countdownStage === 1 && stageTimer >= gunDelay) {
        countdownStage = 2;
        fireGun();
      }
      return;
    }

    if (phase === 'active') {
      raceTime += safeDt;
      gunElapsed += safeDt;

      for (const r of runners) {
        if (r.isPlayer) updatePlayerRunner(r, safeDt);
        else updateCpuRunner(r, safeDt);
      }

      // Camera keeps player at x=165 so player sees 2-3 upcoming hurdles clearly!
      const targetCam = player
        ? clamp(meterToWorldX(player.m) - 165, 0, FINISH_X - CANVAS_W + 170)
        : 0;
      camX += (targetCam - camX) * Math.min(1, safeDt * 7.5);

      if (finishing) {
        rolloutTimer += safeDt;
        if (rolloutTimer >= FINISH_ROLLOUT) {
          finalizeResult();
        }
      }
      return;
    }

    if (phase === 'result' || phase === 'foul') {
      for (const r of runners) {
        updateRunnerVertical(r, safeDt);
        if (r.v > 0.2) {
          r.v = Math.max(0, r.v - 8 * safeDt);
          r.m += r.v * safeDt;
          r.frame += r.v * safeDt * 1.2;
        } else if (phase === 'result') {
          r.pose = r === finishWinner || (r.isPlayer && getPlayerPlace() === 1) ? 'cheer' : 'idle';
        }
      }
    }
  }

  function drawStartingBlocks(ctx, cameraX) {
    for (const r of runners) {
      const bx = Math.round(START_X - cameraX - 18);
      if (bx < -40 || bx > CANVAS_W + 40) continue;
      const by = laneFootY(r.lane) - 2;
      ctx.fillStyle = '#334155';
      ctx.fillRect(bx - 12, by - 2, 22, 3);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(bx - 8, by - 8, 5, 7);
      ctx.fillRect(bx + 1, by - 6, 5, 5);
      ctx.fillStyle = '#e63946';
      ctx.fillRect(bx - 7, by - 7, 3, 2);
      ctx.fillRect(bx + 2, by - 5, 3, 2);
    }
  }

  function drawStarterOfficial(ctx, cameraX) {
    const sx = Math.round(START_X - cameraX - 24);
    if (sx < -40 || sx > CANVAS_W + 40) return;
    const sy = TRACK_TOP_Y - 2;
    ctx.fillStyle = '#1d3557';
    ctx.fillRect(sx - 9, sy - 6, 18, 6);
    ctx.fillStyle = '#f7f3e3';
    ctx.fillRect(sx - 8, sy - 5, 16, 2);
    ctx.fillStyle = '#f7f3e3';
    ctx.fillRect(sx - 4, sy - 20, 8, 12);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(sx - 3, sy - 10, 3, 4);
    ctx.fillRect(sx + 1, sy - 10, 3, 4);
    ctx.fillStyle = '#d49a6a';
    ctx.fillRect(sx - 3, sy - 26, 6, 6);
    ctx.fillStyle = '#c84b31';
    ctx.fillRect(sx - 4, sy - 28, 8, 3);
    const raised = countdownStage >= 1 || gunFired;
    ctx.fillStyle = '#f7f3e3';
    if (raised) {
      ctx.fillRect(sx + 4, sy - 26, 3, 9);
      ctx.fillStyle = '#111';
      ctx.fillRect(sx + 5, sy - 29, 5, 3);
      if (gunFired && gunElapsed < 0.14) {
        ctx.fillStyle = '#ffd166';
        ctx.fillRect(sx + 9, sy - 31, 6, 6);
        ctx.fillStyle = '#fff';
        ctx.fillRect(sx + 10, sy - 30, 3, 3);
      }
    } else {
      ctx.fillRect(sx + 4, sy - 18, 5, 3);
    }
  }

  function drawFinishGantry(ctx, cameraX) {
    const fx = Math.round(FINISH_X - cameraX);
    if (fx < -80 || fx > CANVAS_W + 80) return;

    ctx.fillStyle = '#f7f3e3';
    ctx.fillRect(fx - 2, TRACK_TOP_Y - 62, 4, 62);
    ctx.fillStyle = '#1d3557';
    ctx.fillRect(fx - 2, TRACK_TOP_Y - 56, 4, 6);
    ctx.fillRect(fx - 2, TRACK_TOP_Y - 40, 4, 6);

    ctx.fillStyle = '#121619';
    ctx.fillRect(fx - 30, TRACK_TOP_Y - 76, 60, 16);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(fx - 29, TRACK_TOP_Y - 75, 58, 1);
    ctx.fillRect(fx - 29, TRACK_TOP_Y - 62, 58, 1);
    drawPixelText(ctx, 'FINISH', fx, TRACK_TOP_Y - 72, '#ffd166', 9, 'center', true);

    const tapeTopY = TRACK_TOP_Y + 8;
    const tapeBotY = TRACK_TOP_Y + 6 + LANE_COUNT * LANE_H - 6;
    if (!tapeBroken) {
      ctx.fillStyle = '#f7f3e3';
      ctx.fillRect(fx - 1, tapeTopY, 3, tapeBotY - tapeTopY);
      for (let y = tapeTopY; y < tapeBotY; y += 8) {
        ctx.fillStyle = '#e63946';
        ctx.fillRect(fx - 1, y, 3, 4);
      }
    } else {
      const sway = Math.sin(tapeBreakTime * 12) * 8 + Math.min(34, tapeBreakTime * 55);
      const midY = laneFootY(finishWinner?.lane ?? PLAYER_LANE) - 18;
      ctx.fillStyle = '#f7f3e3';
      ctx.fillRect(fx + Math.round(sway * 0.45), tapeTopY, 4, Math.max(8, midY - tapeTopY - 8));
      ctx.fillRect(fx + Math.round(sway * 0.35), midY + 8, 4, Math.max(8, tapeBotY - midY - 8));
      ctx.fillStyle = '#e63946';
      ctx.fillRect(fx + Math.round(sway * 0.5), tapeTopY + 12, 4, 6);
      ctx.fillRect(fx + Math.round(sway * 0.4), midY + 18, 4, 6);
    }
  }

  function drawJumpCue(ctx, cameraX) {
    if (phase !== 'active' || finishing) return;
    const p = getPlayer();
    if (!p || p.nextHurdleIdx >= HURDLE_METERS.length) return;
    const nextH = getHurdle(p.lane, p.nextHurdleIdx);
    if (!nextH || nextH.resolved) return;

    const dist = nextH.m - p.m;
    const hx = Math.round(meterToWorldX(nextH.m) - cameraX);
    const hy = laneFootY(p.lane);

    // Subtle takeoff chevron on player's lane track surface
    if (dist > 0.3 && dist < 5.5) {
      const takeoffX = Math.round(meterToWorldX(nextH.m - 2.3) - cameraX);
      const pulse = Math.floor(time * 10) % 2 === 0;
      if (takeoffX > -20 && takeoffX < CANVAS_W + 20) {
        ctx.fillStyle = pulse ? '#ffd166' : '#38f999';
        ctx.fillRect(takeoffX - 6, hy - 1, 12, 2);
      }
      if (dist <= 3.9 && !p.airborne) {
        drawPixelText(ctx, 'JUMP!', hx - 12, hy - 42, pulse ? '#ffd166' : '#38f999', 8, 'center', true);
      }
    }
  }

  function drawInfieldScoreStrip(ctx) {
    const stripY = TRACK_TOP_Y + 6 + LANE_COUNT * LANE_H + 2; // 324
    const stripH = CANVAS_H - stripY;

    ctx.fillStyle = '#14191e';
    ctx.fillRect(0, stripY, CANVAS_W, stripH);
    ctx.fillStyle = '#2d3740';
    ctx.fillRect(0, stripY, CANVAS_W, 2);
    ctx.fillStyle = '#c84b31';
    ctx.fillRect(0, stripY + 2, CANVAS_W, 2);

    const player = getPlayer();
    const prog = clamp((player?.m ?? 0) / RACE_DIST, 0, 1);

    // Mini track radar showing all 10 hurdles!
    const barX = 16;
    const barY = stripY + 9;
    const barW = 356;
    const barH = 16;
    ctx.fillStyle = '#0c1013';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.strokeRect(barX + 0.5, barY + 0.5, barW - 1, barH - 1);

    // 10 hurdle pips along player's row
    for (let i = 0; i < HURDLE_METERS.length; i++) {
      const h = getHurdle(PLAYER_LANE, i);
      const tx = barX + Math.round((HURDLE_METERS[i] / RACE_DIST) * barW);
      ctx.fillStyle = h?.knocked ? '#ff595e' : h?.resolved ? '#38f999' : '#94a3b8';
      ctx.fillRect(tx, barY + 2, 2, barH - 4);
    }

    // Runner pips
    for (const r of runners) {
      const frac = clamp(r.m / RACE_DIST, 0, 1);
      const rx = barX + Math.round(frac * (barW - 6));
      const ry = barY + 2 + (r.lane - 1) * 4;
      ctx.fillStyle = r.isPlayer ? '#ffd166' : r.jersey;
      ctx.fillRect(rx, ry, r.isPlayer ? 6 : 4, r.isPlayer ? 3 : 2);
    }

    drawPixelText(ctx, `CLEAN ${cleanClears}/10`, barX, barY + barH + 2, '#38f999', 7, 'left', false);
    if (clearCombo >= 2) {
      drawPixelText(ctx, `COMBO x${clearCombo}`, barX + barW / 2, barY + barH + 2, '#ffd166', 7, 'center', false);
    }
    drawPixelText(ctx, '110M', barX + barW, barY + barH + 2, '#ffd166', 7, 'right', false);

    // Power meter
    const speedRatio = clamp((player?.v ?? 0) / (player?.maxV ?? 10), 0, 1);
    drawPowerMeter(ctx, 392, stripY + 11, 128, 14, speedRatio, 'SPEED');

    const place = getPlayerPlace();
    drawPixelText(
      ctx,
      ordinal(place),
      544,
      stripY + 8,
      place === 1 ? '#ffd166' : '#38f999',
      11,
      'left',
      true
    );
    drawPixelText(
      ctx,
      `${Math.min(RACE_DIST, player?.m ?? 0).toFixed(0)}M`,
      624,
      stripY + 9,
      '#f7f3e3',
      10,
      'right',
      true
    );
    const windStr = `W ${wind >= 0 ? '+' : ''}${wind.toFixed(1)}`;
    drawPixelText(
      ctx,
      `${windStr}  ${Math.round(prog * 100)}%`,
      624,
      stripY + 24,
      hitCount > 0 ? '#ffb703' : '#94a3b8',
      7,
      'right',
      false
    );
  }

  function drawDiegeticPrompts(ctx) {
    const blink = Math.floor(time * 4) % 2 === 0;
    if (phase === 'ready') {
      ctx.fillStyle = 'rgba(18, 22, 25, 0.78)';
      ctx.fillRect(CANVAS_W / 2 - 156, 70, 312, 58);
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2;
      ctx.strokeRect(CANVAS_W / 2 - 155, 71, 310, 56);

      drawPixelText(ctx, '110M HURDLES', CANVAS_W / 2, 80, '#ffd166', 14, 'center', true);
      if (blink) {
        drawPixelText(ctx, 'PRESS SPACE TO TAKE MARKS', CANVAS_W / 2, 105, '#38f999', 9, 'center', true);
      }
      drawPixelText(ctx, 'A/D: SPRINT  ·  SPACE / UP: JUMP', CANVAS_W / 2, 136, '#f7f3e3', 8, 'center', true);
    } else if (phase === 'false_start') {
      if (blink) {
        drawPixelText(ctx, 'PRESS SPACE TO RE-SET', CANVAS_W / 2, 134, '#f7f3e3', 10, 'center', true);
      }
    }
  }

  function render(ctx) {
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    const shakeX = shakeTimer > 0 ? Math.round((Math.random() - 0.5) * 2 * shakeMag) : 0;
    const shakeY = shakeTimer > 0 ? Math.round((Math.random() - 0.5) * 2 * shakeMag) : 0;

    ctx.save();
    ctx.translate(shakeX, shakeY);

    const player = getPlayer();
    const prog = clamp((player?.m ?? 0) / RACE_DIST, 0, 1);
    const excitement =
      phase === 'result' ? 1.0 : phase === 'active' ? 0.5 + prog * 0.5 : countdownStage >= 1 ? 0.34 : 0.16;

    drawStadiumSky(ctx, camX, time, { sunX: 480 });
    drawGrandstand(ctx, camX, time, excitement, TRACK_TOP_Y);

    drawTrackSurface(ctx, camX, {
      topY: TRACK_TOP_Y,
      laneCount: LANE_COUNT,
      laneH: LANE_H,
      meterScale: METER_SCALE,
      startX: START_X,
      finishMeter: RACE_DIST,
      showMarkers: true,
      worldRecordMeter: null,
    });

    drawStartingBlocks(ctx, camX);
    drawStarterOfficial(ctx, camX);

    // Subtle lane code labels at start
    for (const r of runners) {
      const labelX = Math.round(START_X - camX - 42);
      if (labelX > -60 && labelX < CANVAS_W) {
        drawPixelText(
          ctx,
          r.isPlayer ? 'YOU' : r.code,
          labelX,
          laneFootY(r.lane) - 10,
          r.isPlayer ? '#ffd166' : '#f7f3e3',
          7,
          'right',
          true
        );
      }
    }

    drawJumpCue(ctx, camX);

    // Render lane by lane so hurdles behind runners stay cleanly occluded!
    for (let lane = 1; lane <= 3; lane++) {
      const laneHurdles = hurdles.filter((h) => h.lane === lane);
      const runner = runners.find((r) => r.lane === lane);

      // Draw hurdles behind runner
      for (const h of laneHurdles) {
        const hx = Math.round(meterToWorldX(h.m) - camX);
        if (hx < -50 || hx > CANVAS_W + 50) continue;
        drawHurdle(ctx, hx, laneFootY(lane), h.knocked, h.knockAngle);
      }

      if (runner) {
        const rx = Math.round(meterToWorldX(runner.m) - camX);
        const footY = laneFootY(lane);
        if (rx > -48 && rx < CANVAS_W + 48) {
          // Ground shadow when jumping high over hurdles
          if (runner.jumpY > 2) {
            ctx.save();
            ctx.globalAlpha = clamp(0.45 - runner.jumpY / 110, 0.14, 0.42);
            ctx.fillStyle = '#121619';
            const sw = Math.max(10, 22 - Math.round(runner.jumpY * 0.18));
            ctx.fillRect(rx - Math.round(sw / 2), footY - 2, sw, 4);
            ctx.restore();
          }

          drawRunner(ctx, rx, Math.round(footY - runner.jumpY), {
            frame: runner.frame,
            pose: runner.pose,
            jersey: runner.jersey,
            shorts: runner.shorts,
            skin: runner.skin,
            hair: runner.hair,
            headband: runner.headband,
            scale: 2.5,
            facing: 1,
          });

          if (runner.isPlayer) {
            const bounce = Math.round(Math.sin(time * 7) * 1.5);
            const markerY = Math.round(footY - runner.jumpY) - 48 + bounce;
            ctx.fillStyle = '#ffd166';
            ctx.fillRect(rx - 3, markerY, 6, 2);
            ctx.fillRect(rx - 2, markerY + 2, 4, 2);
            ctx.fillRect(rx - 1, markerY + 4, 2, 2);
          }
        }
      }
    }

    drawFinishGantry(ctx, camX);
    drawParticles(ctx, particles, camX);

    if (speedLines.length > 0) {
      ctx.save();
      for (const l of speedLines) {
        ctx.globalAlpha = l.alpha;
        ctx.fillStyle = '#f7f3e3';
        ctx.fillRect(Math.round(l.x), Math.round(l.y), Math.round(l.len), 2);
      }
      ctx.restore();
    }

    for (const c of callouts) {
      const alpha = clamp(c.life / (c.maxLife * 0.45), 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      const drawX = c.screenSpace ? Math.round(c.x) : Math.round(c.x - camX);
      drawPixelText(ctx, c.text, drawX, Math.round(c.y), c.color, c.size, 'center', true);
      ctx.restore();
    }

    drawDiegeticPrompts(ctx);
    drawInfieldScoreStrip(ctx);

    if (flashAlpha > 0) {
      drawFlashOverlay(ctx, flashAlpha);
    }

    ctx.restore();
  }

  function getHudState() {
    const p = getPlayer();
    const speedRatio = clamp((p?.v ?? 0) / (p?.maxV ?? 10), 0, 1);
    const prog = clamp((p?.m ?? 0) / RACE_DIST, 0, 1);

    let primaryLabel = 'TIME';
    let primaryValue = '0.00s';
    let secondaryLabel = 'CLEAN';
    let secondaryValue = `${cleanClears}/10`;
    let prompt = 'PRESS SPACE TO START';

    if (phase === 'ready') {
      secondaryLabel = 'WR';
      secondaryValue = formatResult(EVENT_ID, eventMeta.worldRecord);
      prompt = 'SPACE: TAKE MARKS · A/D + SPACE';
    } else if (phase === 'countdown') {
      primaryValue = countdownStage === 0 ? 'MARKS' : 'SET';
      secondaryLabel = 'WARN';
      secondaryValue = `${falseStarts}/${MAX_FALSE_STARTS}`;
      prompt = countdownStage === 0 ? 'GET READY...' : 'HOLD STILL! WAIT FOR GUN';
    } else if (phase === 'false_start') {
      primaryLabel = 'FAULT';
      primaryValue = 'FALSE!';
      secondaryLabel = 'WARN';
      secondaryValue = `${falseStarts}/${MAX_FALSE_STARTS}`;
      prompt = 'PRESS SPACE TO RE-SET';
    } else if (phase === 'foul') {
      primaryLabel = 'STATUS';
      primaryValue = 'DQ';
      secondaryLabel = 'FAULTS';
      secondaryValue = '3/3';
      prompt = 'DISQUALIFIED — FALSE STARTS';
    } else if (phase === 'active') {
      primaryValue = p?.finishTime ? formatResult(EVENT_ID, p.finishTime) : `${raceTime.toFixed(2)}s`;
      prompt = finishing ? 'FINISH!' : 'A/D SPRINT · SPACE JUMP HURDLES!';
    } else if (phase === 'result') {
      primaryValue = formatResult(EVENT_ID, p?.finishTime ?? raceTime);
      prompt = result?.details || 'RACE COMPLETE';
    }

    return {
      phase,
      primaryLabel,
      primaryValue,
      secondaryLabel,
      secondaryValue,
      prompt,
      speedRatio,
      wind,
      progress: prog,
      attempt: 1,
      maxAttempts: 1,
    };
  }

  function getResult() {
    return result;
  }

  function nextAttemptOrFinish() {
    if (phase === 'false_start') {
      prepareHeat(true);
      startCountdown();
      return true;
    }
    return false;
  }

  reset();

  return {
    id: EVENT_ID,
    reset,
    update,
    render,
    getHudState,
    getResult,
    nextAttemptOrFinish,
  };
}
