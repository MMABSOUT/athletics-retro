import {
  CANVAS_W,
  CANVAS_H,
  PALETTE,
  formatResult,
  getEventById,
} from '../constants.js';
import {
  drawStadiumSky,
  drawGrandstand,
  drawTrackSurface,
  drawRunner,
  createParticleBurst,
  updateParticles,
  drawParticles,
  drawPixelText,
  drawPowerMeter,
  drawFlashOverlay,
} from '../sprites.js';

const EVENT_ID = 'dash100';
const RACE_DIST = 100;
const TRACK_TOP_Y = 204;
const LANE_COUNT = 4;
const LANE_H = 28;
const START_X = 120;
const METER_SCALE = 22; // 100m = 2200px
const FINISH_X = START_X + RACE_DIST * METER_SCALE;
const MAX_FALSE_STARTS = 2; // 3rd false start = DQ
const PLAYER_LANE = 2;
const WORLD_RECORD = 9.58;
const FINISH_ROLLOUT = 0.85; // brief photo-finish celebration before result panel

const RIVAL_PRESETS = [
  {
    lane: 0,
    name: 'K. SATO',
    code: 'JPN',
    jersey: '#2563eb',
    shorts: '#1e293b',
    skin: '#e0b088',
    hair: '#171717',
    headband: '#f7f3e3',
    // Steady metronome pace (~10.42s)
    targetTime: 10.42,
    startCurve: 0.24,
    lateKick: 0.02,
  },
  {
    lane: 1,
    name: 'D. BROOKS',
    code: 'JAM',
    jersey: '#16a34a',
    shorts: '#14532d',
    skin: '#6e4429',
    hair: '#141414',
    headband: '#ffd166',
    // Explosive starter, slight late fade (~9.84s)
    targetTime: 9.84,
    startCurve: 0.17,
    lateKick: -0.05,
  },
  {
    lane: 3,
    name: 'M. KOVAC',
    code: 'POL',
    jersey: '#d97706',
    shorts: '#1c1917',
    skin: '#d9a47b',
    hair: '#4a311e',
    headband: '#f7f3e3',
    // Slower start, strong closer (~10.14s)
    targetTime: 10.14,
    startCurve: 0.31,
    lateKick: 0.09,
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
  // Official legal-biased Olympic sprint wind (-1.4 to +2.0 m/s)
  return Math.round((-1.4 + Math.random() * 3.4) * 10) / 10;
}

export function createDash100(deps = {}) {
  const { audio, input, onEventComplete } = deps;
  const eventMeta = getEventById(EVENT_ID) || {
    worldRecord: WORLD_RECORD,
    qualify: 11.4,
    name: '100M DASH',
  };

  let phase = 'ready'; // ready | countdown | active | result | foul | false_start
  let time = 0;
  let raceTime = 0;
  let wind = 0.4;
  let camX = 0;
  let shakeTimer = 0;
  let shakeMag = 0;
  let flashAlpha = 0;

  let falseStarts = 0;
  let countdownStage = 0; // 0 = marks, 1 = set, 2 = gun hold
  let stageTimer = 0;
  let gunDelay = 0.9;
  let gunFired = false;
  let gunElapsed = 0;
  let reactionTime = null;
  let falseStartTimer = 0;

  let tapeBroken = false;
  let tapeBreakTime = 0;
  let tapeBreakX = FINISH_X;
  let finishWinner = null;
  let rolloutTimer = 0;
  let finishing = false;
  let completedNotified = false;
  let result = null;
  let sameSideStreak = 0;

  let runners = [];
  let particles = [];
  let callouts = [];
  let speedLines = [];
  let dustTick = 0;
  let stepTick = 0;

  function play(name, ...args) {
    try {
      audio?.[name]?.(...args);
    } catch {
      // Ignore audio errors in headless environments
    }
  }

  function addCallout(text, x, y, color = '#ffd166', life = 1.0, size = 10, screenSpace = false) {
    callouts.push({ text, x, y, color, life, maxLife: life, size, vy: -26, screenSpace });
  }

  function triggerShake(mag, dur) {
    shakeMag = Math.max(shakeMag, mag);
    shakeTimer = Math.max(shakeTimer, dur);
  }

  function buildRunners() {
    const list = [];

    for (const r of RIVAL_PRESETS) {
      const variance = (Math.random() - 0.5) * 0.28;
      const targetTime = clamp(r.targetTime + variance - wind * 0.04, 9.48, 10.95);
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
        maxV: 11.4,
        frame: 0,
        pose: 'idle',
        finishTime: null,
        reactionDelay: 0.14 + Math.random() * 0.08,
        targetTime,
        startCurve: r.startCurve,
        lateKick: r.lateKick,
        wobblePhase: Math.random() * Math.PI * 2,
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
      maxV: 11.35 + wind * 0.07,
      frame: 0,
      pose: 'idle',
      finishTime: null,
      reactionDelay: 0,
      driveEnergy: 0,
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
    gunDelay = 0.72 + Math.random() * 0.95;
    gunFired = false;
    gunElapsed = 0;
    reactionTime = null;
    falseStartTimer = 0;
    tapeBroken = false;
    tapeBreakTime = 0;
    finishWinner = null;
    rolloutTimer = 0;
    finishing = false;
    completedNotified = false;
    result = null;
    sameSideStreak = 0;
    dustTick = 0;
    stepTick = 0;
    particles = [];
    callouts = [];
    speedLines = [];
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
    gunDelay = 0.72 + Math.random() * 1.05;
    gunFired = false;
    gunElapsed = 0;
    reactionTime = null;
    input?.reset?.();
    for (const r of runners) {
      r.pose = 'idle';
    }
    addCallout('ON YOUR MARKS', CANVAS_W / 2, 108, '#f7f3e3', 1.1, 14, true);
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
      createParticleBurst(particles, meterToWorldX(p.m), laneFootY(p.lane), 14, '#e63946', 90, 50);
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
    flashAlpha = 0.55;
    triggerShake(4, 0.22);
    play('playPistol');
    play('playCrowdCheer');

    // Starter gun smoke puff near lane 0 start
    createParticleBurst(particles, START_X - 18, TRACK_TOP_Y - 10, 18, '#f7f3e3', 70, 55);
    createParticleBurst(particles, START_X - 18, TRACK_TOP_Y - 10, 8, '#ffd166', 110, 35);
    addCallout('GO!', CANVAS_W / 2, 108, '#38f999', 0.85, 20, true);

    for (const r of runners) {
      r.pose = 'run';
      if (r.isPlayer) {
        r.v = 1.6;
      }
    }
  }

  function updateCpuRunner(r, dt) {
    if (r.finishTime !== null) {
      r.v = Math.max(0, r.v - 8.5 * dt);
      r.m += r.v * dt;
      r.frame += r.v * dt * 1.4;
      if (r.v < 0.8) r.pose = 'cheer';
      return;
    }

    if (raceTime < r.reactionDelay) {
      r.pose = 'set';
      return;
    }

    r.pose = 'run';
    const progress = clamp(r.m / RACE_DIST, 0, 1);
    const avgSpeed = RACE_DIST / r.targetTime;

    // Smooth acceleration out of blocks plus personality curve
    const tRun = raceTime - r.reactionDelay;
    const accelFactor = 1 - Math.exp(-tRun / r.startCurve);
    const midBoost = 1 + (progress < 0.5 ? 0.03 : r.lateKick * (progress - 0.5) * 1.6);
    const wobble = 1 + Math.sin(time * 3.1 + r.wobblePhase) * 0.014;
    const targetV = avgSpeed * 1.03 * accelFactor * midBoost * wobble;

    r.v += (targetV - r.v) * Math.min(1, dt * 6.5);
    const prevM = r.m;
    r.m += r.v * dt;
    r.frame += r.v * dt * 1.65;

    if (prevM < RACE_DIST && r.m >= RACE_DIST) {
      const frac = (RACE_DIST - prevM) / Math.max(0.0001, r.m - prevM);
      r.finishTime = raceTime - dt * (1 - frac);
      if (!tapeBroken) {
        tapeBroken = true;
        tapeBreakTime = 0;
        tapeBreakX = FINISH_X;
        finishWinner = r;
        flashAlpha = 0.5;
        createParticleBurst(particles, FINISH_X, laneFootY(r.lane) - 18, 16, '#f7f3e3', 110, 50);
        createParticleBurst(particles, FINISH_X, laneFootY(r.lane) - 18, 10, '#e63946', 90, 40);
      }
    }
  }

  function updatePlayerRunner(p, dt) {
    if (finishing) {
      p.v = Math.max(0, p.v - 7.8 * dt);
      p.m += p.v * dt;
      p.frame += p.v * dt * 1.4;
      if (p.v < 2.2) {
        p.pose = getPlayerPlace() === 1 ? 'cheer' : 'idle';
      }
      return;
    }

    const tap = input?.consumeAlternatingTap?.() || { tapped: false, alternate: false, side: null };
    const maxV = p.maxV;

    if (tap.tapped) {
      if (reactionTime === null) {
        reactionTime = Math.max(0.05, raceTime);
        if (reactionTime <= 0.21) {
          p.v += 1.1;
          addCallout(`REACT ${reactionTime.toFixed(2)}s!`, meterToWorldX(p.m) + 12, laneFootY(p.lane) - 46, '#38f999', 0.9, 9);
        }
      }

      if (tap.alternate) {
        sameSideStreak = 0;
        // Snappy Track & Field '84 impulse curve tuned for ~9.4-10.8s fast alternating
        const headroom = Math.max(0.16, 1 - 0.56 * (p.v / maxV));
        p.v += 1.24 * headroom * (input?.sprintMultiplier || 1);
        p.driveEnergy = clamp(p.driveEnergy + 0.34, 0, 1);

        // Foot strike dust puff
        createParticleBurst(
          particles,
          meterToWorldX(p.m) - 8,
          laneFootY(p.lane),
          p.v > maxV * 0.78 ? 4 : 2,
          '#e9c46a',
          48,
          28
        );
      } else {
        sameSideStreak += 1;
        const headroom = Math.max(0.12, 1 - 0.62 * (p.v / maxV));
        p.v += 0.64 * headroom * (input?.sprintMultiplier || 1);
        p.driveEnergy = clamp(p.driveEnergy + 0.08, 0, 1);
        if (sameSideStreak === 3) {
          addCallout('ALTERNATE!', meterToWorldX(p.m), laneFootY(p.lane) - 48, '#ffb703', 0.75, 9);
        }
      }
    }

    // Natural track drag calibrated for fun, responsive Track & Field pacing
    p.driveEnergy = Math.max(0, p.driveEnergy - 0.95 * dt);
    const drag = 0.29 * p.v + 0.025 * p.v * p.v;
    p.v = clamp(p.v - drag * dt, 0, maxV + 0.15);

    const prevM = p.m;
    p.m += p.v * dt;
    p.frame += p.v * dt * 1.72;

    // Rhythmic footsteps & running dust
    if (p.v > 2.0) {
      stepTick += p.v * dt;
      if (stepTick >= 2.2) {
        stepTick = 0;
        play('playStep', 0.88 + (p.v / maxV) * 0.36);
      }
      dustTick += dt;
      if (dustTick >= 0.09) {
        dustTick = 0;
        createParticleBurst(particles, meterToWorldX(p.m) - 10, laneFootY(p.lane), 1, '#c89b7b', 28, 18);
      }
    }

    // Spawn crisp speed lines near top velocity
    if (p.v > maxV * 0.76 && Math.random() < (p.v / maxV - 0.68) * 1.4) {
      speedLines.push({
        x: CANVAS_W + 10,
        y: 165 + Math.random() * 145,
        len: 28 + Math.random() * 44,
        speed: 480 + Math.random() * 260,
        alpha: 0.28 + Math.random() * 0.35,
      });
    }

    if (prevM < RACE_DIST && p.m >= RACE_DIST) {
      const frac = (RACE_DIST - prevM) / Math.max(0.0001, p.m - prevM);
      p.finishTime = raceTime - dt * (1 - frac);
      finishing = true;
      rolloutTimer = 0;
      flashAlpha = 0.72;
      triggerShake(3.5, 0.28);

      const place = getPlayerPlace();
      if (!tapeBroken) {
        tapeBroken = true;
        tapeBreakTime = 0;
        tapeBreakX = FINISH_X;
        finishWinner = p;
      }

      createParticleBurst(particles, FINISH_X, laneFootY(p.lane) - 16, 26, '#ffd166', 140, 75);
      createParticleBurst(particles, FINISH_X, laneFootY(p.lane) - 16, 18, '#f7f3e3', 110, 60);

      const finalTime = round2(p.finishTime);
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

  function finalizeResult() {
    const p = getPlayer();
    const finalTime = round2(p?.finishTime ?? raceTime);
    const place = getPlayerPlace();
    const windStr = `${wind >= 0 ? '+' : ''}${wind.toFixed(1)} m/s`;
    const wrTag = finalTime <= eventMeta.worldRecord ? ' · NEW WR!' : '';
    const reactTag = reactionTime !== null ? ` · RT ${reactionTime.toFixed(2)}s` : '';

    phase = 'result';
    result = {
      eventId: EVENT_ID,
      value: finalTime,
      fouled: false,
      details: `${ordinal(place)} PLACE · WIND ${windStr}${reactTag}${wrTag}`,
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

    updateParticles(particles, safeDt, 260);
    if (tapeBroken) tapeBreakTime += safeDt;

    // Update floating callouts
    for (let i = callouts.length - 1; i >= 0; i--) {
      const c = callouts[i];
      c.life -= safeDt;
      c.y += c.vy * safeDt;
      c.vy *= 0.94;
      if (c.life <= 0) callouts.splice(i, 1);
    }

    // Update speed lines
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

      // Any sprint tap after entering "SET" (or impatiently spamming during gun hold) = false start
      if (countdownStage === 1 && stageTimer > 0.25 && (tap?.tapped || pressed)) {
        triggerFalseStart();
        return;
      }

      if (countdownStage === 0 && stageTimer >= 0.85) {
        countdownStage = 1;
        stageTimer = 0;
        play('playBeep', true);
        addCallout('SET!', CANVAS_W / 2, 108, '#ffd166', 0.9, 18, true);
        for (const r of runners) {
          r.pose = 'set';
        }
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
        if (r.isPlayer) {
          updatePlayerRunner(r, safeDt);
        } else {
          updateCpuRunner(r, safeDt);
        }
      }

      // Smooth camera lead tracking player
      const targetCam = player
        ? clamp(meterToWorldX(player.m) - 185, 0, FINISH_X - CANVAS_W + 170)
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
      // Keep celebratory coasting alive subtly behind result panel
      for (const r of runners) {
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
    for (let lane = 0; lane < LANE_COUNT; lane++) {
      const bx = Math.round(START_X - cameraX - 18);
      if (bx < -40 || bx > CANVAS_W + 40) continue;
      const by = laneFootY(lane) - 2;
      // Rail
      ctx.fillStyle = '#334155';
      ctx.fillRect(bx - 12, by - 2, 22, 3);
      // Angled foot pads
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
    // Starter podium
    ctx.fillStyle = '#1d3557';
    ctx.fillRect(sx - 9, sy - 6, 18, 6);
    ctx.fillStyle = '#f7f3e3';
    ctx.fillRect(sx - 8, sy - 5, 16, 2);
    // Tiny pixel official silhouette
    ctx.fillStyle = '#f7f3e3';
    ctx.fillRect(sx - 4, sy - 20, 8, 12); // blazer
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(sx - 3, sy - 10, 3, 4);
    ctx.fillRect(sx + 1, sy - 10, 3, 4);
    ctx.fillStyle = '#d49a6a';
    ctx.fillRect(sx - 3, sy - 26, 6, 6); // head
    ctx.fillStyle = '#c84b31';
    ctx.fillRect(sx - 4, sy - 28, 8, 3); // cap
    // Pistol arm raised on SET/GO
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

    // Back pole
    ctx.fillStyle = '#f7f3e3';
    ctx.fillRect(fx - 2, TRACK_TOP_Y - 62, 4, 62);
    ctx.fillStyle = '#1d3557';
    ctx.fillRect(fx - 2, TRACK_TOP_Y - 56, 4, 6);
    ctx.fillRect(fx - 2, TRACK_TOP_Y - 40, 4, 6);

    // Overhead retro "FINISH" sign
    ctx.fillStyle = '#121619';
    ctx.fillRect(fx - 30, TRACK_TOP_Y - 76, 60, 16);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(fx - 29, TRACK_TOP_Y - 75, 58, 1);
    ctx.fillRect(fx - 29, TRACK_TOP_Y - 62, 58, 1);
    drawPixelText(ctx, 'FINISH', fx, TRACK_TOP_Y - 72, '#ffd166', 9, 'center', true);

    // Tape across all 4 lanes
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
      // Snapped fluttering ribbons!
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

  function drawWorldRecordLine(ctx, cameraX) {
    // Visual pacing reference line based on elapsed time vs 9.58s WR pace!
    if (phase !== 'active' && phase !== 'result') return;
    if (raceTime <= 0 || raceTime > 12) return;
    const wrPaceM = clamp((raceTime / eventMeta.worldRecord) * RACE_DIST, 0, RACE_DIST);
    const wx = Math.round(meterToWorldX(wrPaceM) - cameraX);
    if (wx < -20 || wx > CANVAS_W + 20) return;

    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = '#ffd166';
    for (let y = TRACK_TOP_Y; y < TRACK_TOP_Y + LANE_COUNT * LANE_H; y += 6) {
      ctx.fillRect(wx, y, 2, 3);
    }
    ctx.restore();
    drawPixelText(ctx, 'WR', wx, TRACK_TOP_Y - 12, '#ffd166', 8, 'center', true);
  }

  function drawInfieldScoreStrip(ctx) {
    const stripY = TRACK_TOP_Y + 6 + LANE_COUNT * LANE_H + 2; // 324
    const stripH = CANVAS_H - stripY; // 36

    // Rich dark stadium apron
    ctx.fillStyle = '#14191e';
    ctx.fillRect(0, stripY, CANVAS_W, stripH);
    ctx.fillStyle = '#2d3740';
    ctx.fillRect(0, stripY, CANVAS_W, 2);
    ctx.fillStyle = '#c84b31';
    ctx.fillRect(0, stripY + 2, CANVAS_W, 2);

    const player = getPlayer();
    const prog = clamp((player?.m ?? 0) / RACE_DIST, 0, 1);

    // Mini track progress radar bar
    const barX = 16;
    const barY = stripY + 9;
    const barW = 360;
    const barH = 16;
    ctx.fillStyle = '#0c1013';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.strokeRect(barX + 0.5, barY + 0.5, barW - 1, barH - 1);

    // Tick marks every 10m
    for (let m = 10; m < RACE_DIST; m += 10) {
      const tx = barX + Math.round((m / RACE_DIST) * barW);
      ctx.fillStyle = m === 50 ? '#94a3b8' : '#334155';
      ctx.fillRect(tx, barY + 2, 1, barH - 4);
    }

    // WR pace marker on mini bar
    if (phase === 'active' || phase === 'result') {
      const wrFrac = clamp(raceTime / eventMeta.worldRecord, 0, 1);
      const wx = barX + Math.round(wrFrac * (barW - 4));
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(wx, barY + 1, 2, barH - 2);
    }

    // Runner pips
    for (const r of runners) {
      const frac = clamp(r.m / RACE_DIST, 0, 1);
      const rx = barX + Math.round(frac * (barW - 6));
      const ry = barY + 2 + r.lane * 3;
      ctx.fillStyle = r.isPlayer ? '#ffd166' : r.jersey;
      ctx.fillRect(rx, ry, r.isPlayer ? 6 : 4, r.isPlayer ? 3 : 2);
    }

    drawPixelText(ctx, '0M', barX, barY + barH + 2, '#94a3b8', 7, 'left', false);
    drawPixelText(ctx, '50M', barX + barW / 2, barY + barH + 2, '#94a3b8', 7, 'center', false);
    drawPixelText(ctx, '100M', barX + barW, barY + barH + 2, '#ffd166', 7, 'right', false);

    // Power / speed meter
    const speedRatio = clamp((player?.v ?? 0) / (player?.maxV ?? 12), 0, 1);
    drawPowerMeter(ctx, 396, stripY + 11, 128, 14, speedRatio, 'SPEED');

    // Live Place & Time / Wind readout on right
    const place = getPlayerPlace();
    drawPixelText(
      ctx,
      `${ordinal(place)}`,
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
      wind > 2.0 ? '#ffb703' : '#94a3b8',
      7,
      'right',
      false
    );
  }

  function drawDiegeticPrompts(ctx) {
    const blink = Math.floor(time * 4) % 2 === 0;
    if (phase === 'ready') {
      ctx.fillStyle = 'rgba(18, 22, 25, 0.78)';
      ctx.fillRect(CANVAS_W / 2 - 148, 72, 296, 54);
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2;
      ctx.strokeRect(CANVAS_W / 2 - 147, 73, 294, 52);

      drawPixelText(ctx, '100M DASH', CANVAS_W / 2, 82, '#ffd166', 14, 'center', true);
      if (blink) {
        drawPixelText(ctx, 'PRESS SPACE TO TAKE MARKS', CANVAS_W / 2, 106, '#38f999', 9, 'center', true);
      }
      drawPixelText(ctx, `WR ${eventMeta.worldRecord.toFixed(2)}S  ·  LANE 3`, CANVAS_W / 2, 134, '#f7f3e3', 8, 'center', true);
    } else if (phase === 'false_start') {
      if (blink) {
        drawPixelText(ctx, 'PRESS SPACE TO RE-SET', CANVAS_W / 2, 134, '#f7f3e3', 10, 'center', true);
      }
    } else if (phase === 'active' && !finishing && raceTime < 3.2) {
      const p = getPlayer();
      if (p && p.v < 9.5) {
        drawPixelText(
          ctx,
          blink ? '[A]  << SPRINT >>  [D]' : '<< ALTERNATE [A]/[D] >>',
          CANVAS_W / 2,
          184,
          '#ffd166',
          9,
          'center',
          true
        );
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
      phase === 'result' ? 1.0 : phase === 'active' ? 0.52 + prog * 0.48 : countdownStage >= 1 ? 0.35 : 0.16;

    // 1. Stadium sky + animated crowd grandstand
    drawStadiumSky(ctx, camX, time, { sunX: 495 });
    drawGrandstand(ctx, camX, time, excitement, TRACK_TOP_Y);

    // 2. Track surface (4 lanes, crisp markers every 10m, finish line)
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

    // 3. Starting blocks, official, finish gantry & live WR pace line
    drawStartingBlocks(ctx, camX);
    drawStarterOfficial(ctx, camX);
    drawWorldRecordLine(ctx, camX);

    // Lane labels at start line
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

    // 4. Runners sorted back-to-front by lane
    for (const r of runners) {
      const rx = Math.round(meterToWorldX(r.m) - camX);
      const ry = laneFootY(r.lane);
      if (rx < -48 || rx > CANVAS_W + 48) continue;

      drawRunner(ctx, rx, ry, {
        frame: r.frame,
        pose: r.pose,
        jersey: r.jersey,
        shorts: r.shorts,
        skin: r.skin,
        hair: r.hair,
        headband: r.headband,
        scale: 2.5,
        facing: 1,
      });

      // Subtle floating marker above player runner for instant readability
      if (r.isPlayer) {
        const bounce = Math.round(Math.sin(time * 7) * 1.5);
        ctx.fillStyle = '#ffd166';
        ctx.fillRect(rx - 3, ry - 48 + bounce, 6, 2);
        ctx.fillRect(rx - 2, ry - 46 + bounce, 4, 2);
        ctx.fillRect(rx - 1, ry - 44 + bounce, 2, 2);
      }
    }

    drawFinishGantry(ctx, camX);

    // 5. Particles & speed lines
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

    // 6. Floating callouts
    for (const c of callouts) {
      const alpha = clamp(c.life / (c.maxLife * 0.45), 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      const drawX = c.screenSpace ? Math.round(c.x) : Math.round(c.x - camX);
      drawPixelText(ctx, c.text, drawX, Math.round(c.y), c.color, c.size, 'center', true);
      ctx.restore();
    }

    // 7. Prompts & infield apron scoreboard
    drawDiegeticPrompts(ctx);
    drawInfieldScoreStrip(ctx);

    // 8. Camera / pistol / photo-finish flash
    if (flashAlpha > 0) {
      drawFlashOverlay(ctx, flashAlpha);
    }

    ctx.restore();
  }

  function getHudState() {
    const p = getPlayer();
    const speedRatio = clamp((p?.v ?? 0) / (p?.maxV ?? 12), 0, 1);
    const prog = clamp((p?.m ?? 0) / RACE_DIST, 0, 1);
    const place = getPlayerPlace();

    let primaryLabel = 'TIME';
    let primaryValue = '0.00s';
    let secondaryLabel = 'PLACE';
    let secondaryValue = `${ordinal(place)} / ${runners.length}`;
    let prompt = 'PRESS SPACE TO START';

    if (phase === 'ready') {
      primaryValue = '0.00s';
      secondaryLabel = 'WR';
      secondaryValue = formatResult(EVENT_ID, eventMeta.worldRecord);
      prompt = 'SPACE: TAKE MARKS · A/D: SPRINT';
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
      prompt = finishing ? 'FINISH!' : 'ALTERNATE A / D (◄ / ►) FAST!';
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
