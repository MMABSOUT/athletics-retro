import {
  CANVAS_W,
  CANVAS_H,
  GROUND_Y,
  PALETTE,
  formatResult,
  getEventById,
} from '../constants.js';
import {
  drawStadiumSky,
  drawGrandstand,
  drawGrassField,
  drawRunner,
  drawFlag,
  createParticleBurst,
  updateParticles,
  drawParticles,
  drawPixelText,
  drawAngleGauge,
  drawFlashOverlay,
} from '../sprites.js';

const EVENT_ID = 'longjump';
const MAX_ATTEMPTS = 3;
const WORLD_RECORD = getEventById(EVENT_ID)?.worldRecord ?? 8.95;
const QUALIFY_MARK = getEventById(EVENT_ID)?.qualify ?? 7.2;

// World geometry (pixels & meters)
const METER_PX = 32;
const START_X = 120;
const RUNWAY_M = 34; // Approach runway length
const BOARD_WIDTH_M = 0.75; // Wide readable white takeoff board
const FOUL_TOLERANCE_M = 0.22; // Slight red-strip tip generosity
const PIT_START_OFFSET_M = 0.9; // Gap from foul edge to sand edge
const PIT_LENGTH_M = 11.4; // Covers up to 12.3m from board
const BOARD_X = START_X + RUNWAY_M * METER_PX;
const RUNWAY_TOP_Y = 236;
const RUNWAY_H = 66;
const SAND_TOP_Y = 232;
const SAND_H = 74;

// Physics tuning (classic Track & Field '84 feel)
const MAX_SPEED_MPS = 11.5;
const ALT_BOOST_MPS = 0.86;
const SAME_BOOST_MPS = 0.25;
const RUNWAY_DRAG = 3.15;
const ANGLE_MIN_DEG = 8;
const ANGLE_MAX_DEG = 78;
const ANGLE_SWEEP_SPEED = 118; // deg/s
const OPT_MIN_DEG = 38;
const OPT_MAX_DEG = 46;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function randomWind() {
  return Math.round((-1.8 + Math.random() * 3.8) * 10) / 10;
}

function formatWind(wind) {
  const sign = wind >= 0 ? '+' : '';
  return `${sign}${wind.toFixed(1)} m/s`;
}

function computeJumpDistance(speedMps, angleDeg, windMps, takeoffM) {
  const speedRatio = clamp(speedMps / 11.2, 0, 1.04);
  // Smooth bell curve peaking right inside 38°–46° (center 42°)
  const delta = angleDeg - 42;
  const rawCos = Math.cos((delta * Math.PI) / 76);
  const angleEff = clamp(rawCos > 0 ? Math.pow(rawCos, 0.9) : 0.15, 0.18, 1.0);
  const windBonus = windMps * 0.16;
  const airDistM = (3.4 + 5.75 * Math.pow(speedRatio, 1.14)) * angleEff + windBonus;
  const boardOffsetM = takeoffM - RUNWAY_M; // negative = behind line (early takeoff)
  const measuredM = Math.max(0.1, boardOffsetM + airDistM);
  return {
    airDistM: Math.max(0.4, airDistM),
    boardOffsetM,
    measuredM: Math.round(measuredM * 100) / 100,
    speedRatio: clamp(speedRatio, 0, 1),
    angleEff,
  };
}

function drawWindSock(ctx, x, y, wind, time) {
  const px = Math.round(x);
  const py = Math.round(y);
  // Pole
  ctx.fillStyle = '#d5dde5';
  ctx.fillRect(px, py - 46, 3, 46);
  ctx.fillStyle = '#7e8a97';
  ctx.fillRect(px + 2, py - 46, 1, 46);
  ctx.fillStyle = PALETTE.gold || '#ffd166';
  ctx.fillRect(px - 1, py - 48, 5, 3);

  const dir = wind >= 0 ? 1 : -1;
  const strength = clamp(Math.abs(wind) / 2.0, 0.15, 1);
  const segLen = 5;
  const segs = 4;
  for (let i = 0; i < segs; i++) {
    const wave = Math.sin(time * (4 + strength * 6) - i * 0.9) * (1.2 + strength * 1.4);
    const droop = (1 - strength) * i * 2.4 + i * 0.4;
    const sx = px + 2 + dir * (i * segLen + (dir < 0 ? segLen : 0));
    const sy = py - 45 + droop + wave;
    const sh = Math.max(3, 8 - i);
    ctx.fillStyle = i % 2 === 0 ? '#e63946' : '#f7f3e3';
    ctx.fillRect(Math.round(sx), Math.round(sy), segLen, sh);
  }
}

function drawCallout(ctx, c, camX) {
  const progress = 1 - c.life / c.maxLife;
  const sx = c.screen ? c.x : c.x - camX;
  const sy = c.y - progress * 24;
  ctx.save();
  ctx.globalAlpha = clamp(c.life / Math.min(0.45, c.maxLife), 0, 1);
  drawPixelText(ctx, c.text, Math.round(sx), Math.round(sy), c.color, c.size || 10, 'center', true);
  ctx.restore();
}

export function createLongJump(deps = {}) {
  const audio = deps.audio;
  const input = deps.input;
  const onEventComplete = deps.onEventComplete;

  let phase = 'ready'; // 'ready'|'active'|'flying'|'result'|'foul'
  let time = 0;
  let attempt = 1;
  let wind = 0.6;
  let attempts = []; // history of all 3 attempts
  let bestSoFar = null;
  let currentResult = null;

  // Runner state
  let posM = 0; // meters along runway (board foul edge is RUNWAY_M)
  let speedMps = 0;
  let runFrame = 0;
  let stepAccum = 0;
  let facing = 1;
  let stumbleTimer = 0;
  let cheerTimer = 0;
  let foulStopM = RUNWAY_M + 1.4;

  // Angle charge state
  let chargingAngle = false;
  let angleDeg = 0;
  let angleDir = 1;
  let launchAngleDeg = 40;
  let takeoffM = 0;
  let takeoffSpeed = 0;

  // Flight state
  let flightT = 0;
  let flightDuration = 1.0;
  let flightStartM = 0;
  let flightEndM = 0;
  let flightApexPx = 60;
  let flightHeightPx = 0;
  let measuredMark = 0;
  let pendingBoardOffset = 0;
  let isNewWRThisAttempt = false;
  let showFlagProgress = 0;

  // Camera & juice
  let camX = 0;
  let shakeTimer = 0;
  let shakeMag = 0;
  let flashAlpha = 0;
  let crowdExcitement = 0.25;
  let particles = [];
  let callouts = [];
  let sandMarks = []; // { markM, attempt, color }
  let speedLines = [];
  let lastAttemptFlagM = null;
  let lastAttemptFouled = false;

  // Seed subtle speed-line coordinates
  for (let i = 0; i < 14; i++) {
    speedLines.push({
      x: Math.random() * CANVAS_W,
      y: 205 + Math.random() * 145,
      len: 18 + Math.random() * 34,
      speed: 380 + Math.random() * 240,
    });
  }

  function addCallout(text, x, y, color = PALETTE.gold, size = 11, maxLife = 1.35, screen = false) {
    callouts.push({ text, x, y, color, size, life: maxLife, maxLife, screen });
  }

  function triggerShake(mag, duration) {
    shakeMag = Math.max(shakeMag, mag);
    shakeTimer = Math.max(shakeTimer, duration);
  }

  function initAttempt(isFullReset) {
    if (isFullReset) {
      attempt = 1;
      attempts = [];
      bestSoFar = null;
      sandMarks = [];
    }
    phase = 'ready';
    wind = randomWind();
    currentResult = null;
    posM = 0;
    speedMps = 0;
    runFrame = 0;
    stepAccum = 0;
    facing = 1;
    stumbleTimer = 0;
    cheerTimer = 0;
    chargingAngle = false;
    angleDeg = 0;
    angleDir = 1;
    launchAngleDeg = 40;
    takeoffM = 0;
    takeoffSpeed = 0;
    flightT = 0;
    flightDuration = 1.0;
    flightStartM = 0;
    flightEndM = 0;
    flightApexPx = 60;
    flightHeightPx = 0;
    measuredMark = 0;
    pendingBoardOffset = 0;
    isNewWRThisAttempt = false;
    showFlagProgress = 0;
    lastAttemptFlagM = null;
    lastAttemptFouled = false;
    particles = [];
    callouts = [];
    flashAlpha = 0;
    shakeTimer = 0;
    shakeMag = 0;
    crowdExcitement = 0.22;
    camX = Math.max(0, START_X - 110);
    input?.reset?.();
  }

  function finalizeAttempt(fouled, markM) {
    const entry = {
      attempt,
      value: fouled ? 0 : markM,
      fouled,
      wind,
      angle: fouled ? null : Math.round(launchAngleDeg),
      speedKmh: Math.round(takeoffSpeed * 3.6 * 10) / 10,
      boardOffset: Math.round(pendingBoardOffset * 100) / 100,
    };
    attempts.push(entry);

    if (!fouled && (bestSoFar === null || markM > bestSoFar)) {
      bestSoFar = markM;
    }

    const finished = attempt >= MAX_ATTEMPTS;
    currentResult = {
      eventId: EVENT_ID,
      value: finished ? (bestSoFar ?? 0) : (fouled ? 0 : markM),
      fouled: finished ? bestSoFar === null : fouled,
      details: {
        attempts: attempts.map((a) => ({ ...a })),
        lastAttemptValue: fouled ? 0 : markM,
        lastAttemptFouled: fouled,
        wind,
        angle: entry.angle,
        takeoffOffset: entry.boardOffset,
        speedKmh: entry.speedKmh,
        isWorldRecord: !fouled && markM >= WORLD_RECORD,
      },
      attempt,
      maxAttempts: MAX_ATTEMPTS,
      finished,
      bestSoFar,
    };

    onEventComplete?.(currentResult);
  }

  function startLeap() {
    chargingAngle = false;
    takeoffM = posM;
    takeoffSpeed = Math.max(2.6, speedMps);
    launchAngleDeg = clamp(angleDeg || 30, ANGLE_MIN_DEG, ANGLE_MAX_DEG);

    const calc = computeJumpDistance(takeoffSpeed, launchAngleDeg, wind, takeoffM);
    pendingBoardOffset = calc.boardOffsetM;
    measuredMark = calc.measuredM;
    flightStartM = takeoffM;
    flightEndM = takeoffM + calc.airDistM;

    const angleRad = (launchAngleDeg * Math.PI) / 180;
    flightDuration = 0.72 + 0.56 * Math.sin(angleRad) * (0.62 + 0.38 * calc.speedRatio);
    flightApexPx = (24 + 56 * Math.sin(angleRad)) * (0.58 + 0.42 * calc.speedRatio);
    flightT = 0;
    phase = 'flying';
    crowdExcitement = 0.78;
    audio?.playJump?.();

    const bx = START_X + takeoffM * METER_PX;
    createParticleBurst(particles, bx, GROUND_Y, 12, PALETTE.cream, 70, 50);

    // Takeoff quality feedback
    if (launchAngleDeg >= OPT_MIN_DEG && launchAngleDeg <= OPT_MAX_DEG && Math.abs(pendingBoardOffset) <= 0.35) {
      addCallout('PERFECT JUMP!', bx, GROUND_Y - 76, PALETTE.gold, 11, 1.3);
    } else if (launchAngleDeg >= OPT_MIN_DEG && launchAngleDeg <= OPT_MAX_DEG) {
      addCallout('GREAT ANGLE!', bx, GROUND_Y - 72, PALETTE.scoreboardGreen, 10, 1.1);
    } else if (Math.abs(pendingBoardOffset) <= 0.25) {
      addCallout('GREAT BOARD!', bx, GROUND_Y - 72, PALETTE.cream, 10, 1.1);
    } else if (launchAngleDeg < 22) {
      addCallout('TOO LOW!', bx, GROUND_Y - 68, PALETTE.scoreboardAmber, 10, 1.0);
    } else if (launchAngleDeg > 58) {
      addCallout('TOO HIGH!', bx, GROUND_Y - 68, PALETTE.scoreboardAmber, 10, 1.0);
    }
  }

  function triggerFoul() {
    phase = 'foul';
    chargingAngle = false;
    takeoffSpeed = speedMps;
    pendingBoardOffset = posM - RUNWAY_M;
    foulStopM = Math.min(posM + 1.5, RUNWAY_M + 1.7);
    stumbleTimer = 0.8;
    lastAttemptFouled = true;
    showFlagProgress = 0;
    crowdExcitement = 0.35;
    flashAlpha = 0.28;
    triggerShake(5, 0.35);
    audio?.playFoul?.();

    const bx = BOARD_X + 4;
    createParticleBurst(particles, bx, GROUND_Y, 18, '#e63946', 90, 55);
    createParticleBurst(particles, bx, GROUND_Y, 12, PALETTE.trackLight, 70, 40);
    addCallout('FOUL!', bx, GROUND_Y - 78, PALETTE.scoreboardRed, 15, 1.8);

    finalizeAttempt(true, 0);
  }

  function landInSand() {
    phase = 'result';
    posM = flightEndM;
    flightHeightPx = 0;
    lastAttemptFlagM = measuredMark;
    showFlagProgress = 0;

    const landX = BOARD_X + measuredMark * METER_PX;
    const isWR = measuredMark >= WORLD_RECORD;
    isNewWRThisAttempt = isWR;
    const isBest = bestSoFar === null || measuredMark > bestSoFar;

    sandMarks.push({
      markM: measuredMark,
      attempt,
      color: isWR ? PALETTE.gold : isBest ? PALETTE.scoreboardGreen : PALETTE.cream,
    });

    // Sand splash bursts
    createParticleBurst(particles, landX - 4, GROUND_Y, 22, PALETTE.sand, 105, 85);
    createParticleBurst(particles, landX + 4, GROUND_Y, 16, PALETTE.sandLight, 90, 75);
    createParticleBurst(particles, landX, GROUND_Y + 2, 10, PALETTE.sandDark, 65, 45);
    triggerShake(isWR ? 6 : 3.5, isWR ? 0.36 : 0.2);
    audio?.playLand?.();

    if (isWR) {
      crowdExcitement = 1.0;
      cheerTimer = 4.0;
      flashAlpha = 0.45;
      audio?.playRecord?.();
      audio?.playCrowdCheer?.();
      createParticleBurst(particles, landX, GROUND_Y - 40, 26, PALETTE.gold, 130, 120);
      createParticleBurst(particles, landX, GROUND_Y - 40, 18, PALETTE.cream, 110, 110);
      addCallout('NEW WORLD RECORD!', landX, GROUND_Y - 96, PALETTE.gold, 12, 2.2);
    } else if (measuredMark >= QUALIFY_MARK) {
      crowdExcitement = 0.9;
      cheerTimer = 2.8;
      audio?.playCrowdCheer?.();
      addCallout(
        measuredMark >= 8.2 ? 'MONSTER JUMP!' : 'GREAT JUMP!',
        landX,
        GROUND_Y - 82,
        PALETTE.scoreboardGreen,
        11,
        1.7
      );
    } else {
      crowdExcitement = 0.45;
      audio?.playFinish?.();
    }

    addCallout(`${measuredMark.toFixed(2)}m`, landX, GROUND_Y - 62, PALETTE.cream, 12, 2.2);
    finalizeAttempt(false, measuredMark);
  }

  function reset() {
    initAttempt(true);
  }

  function nextAttemptOrFinish() {
    if (attempt >= MAX_ATTEMPTS) {
      return false;
    }
    if (phase !== 'result' && phase !== 'foul') {
      return false;
    }
    attempt += 1;
    initAttempt(false);
    return true;
  }

  function update(rawDt) {
    const dt = Math.min(0.05, Math.max(0, rawDt || 0));
    time += dt;

    updateParticles(particles, dt, 290);

    for (let i = callouts.length - 1; i >= 0; i--) {
      callouts[i].life -= dt;
      if (callouts[i].life <= 0) callouts.splice(i, 1);
    }

    if (flashAlpha > 0) flashAlpha = Math.max(0, flashAlpha - dt * 1.4);
    if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);
    if (stumbleTimer > 0) stumbleTimer = Math.max(0, stumbleTimer - dt);
    if (cheerTimer > 0) cheerTimer = Math.max(0, cheerTimer - dt);

    // Update ambient speed lines
    for (const sl of speedLines) {
      sl.x -= sl.speed * dt;
      if (sl.x + sl.len < 0) {
        sl.x = CANVAS_W + Math.random() * 80;
        sl.y = 206 + Math.random() * 140;
      }
    }

    if (phase === 'ready') {
      crowdExcitement += (0.24 - crowdExcitement) * Math.min(1, dt * 3);
      const tap = input?.consumeAlternatingTap?.() || { tapped: false };
      if (tap.tapped) {
        audio?.unlock?.();
        phase = 'active';
        speedMps = (tap.alternate ? ALT_BOOST_MPS * 1.55 : SAME_BOOST_MPS * 1.5) * (input?.sprintMultiplier || 1);
        audio?.playStep?.(0.95);
        const rx = START_X + posM * METER_PX;
        createParticleBurst(particles, rx - 4, GROUND_Y, 6, PALETTE.trackLight, 50, 28);
      } else if (input?.consumeActionPressed?.()) {
        audio?.unlock?.();
        phase = 'active';
        addCallout('SPRINT!', START_X + 20, GROUND_Y - 64, PALETTE.gold, 10, 0.9);
      }
    } else if (phase === 'active') {
      const tap = input?.consumeAlternatingTap?.() || { tapped: false };
      const actionPressed = input?.consumeActionPressed?.() || false;
      const actionReleased = input?.consumeActionReleased?.() || false;
      const actionDown = input?.isActionDown?.() || false;

      if (tap.tapped && !chargingAngle) {
        const speedFactor = 1 - (speedMps / (MAX_SPEED_MPS + 1.5)) * 0.42;
        const boost = (tap.alternate ? ALT_BOOST_MPS : SAME_BOOST_MPS) * speedFactor * (input?.sprintMultiplier || 1);
        speedMps = Math.min(MAX_SPEED_MPS, speedMps + boost);
      } else {
        // Gentle drag so coasting slows gradually, less drag while holding angle charge
        const drag = chargingAngle ? RUNWAY_DRAG * 0.45 : RUNWAY_DRAG;
        speedMps = Math.max(0, speedMps - drag * dt);
      }

      // Advance along runway
      posM += speedMps * dt;
      runFrame += speedMps * dt * 2.4;

      // Footstep SFX & track dust puffs
      if (speedMps > 1.2) {
        stepAccum += speedMps * dt;
        if (stepAccum >= 1.95) {
          stepAccum -= 1.95;
          const rx = START_X + posM * METER_PX;
          audio?.playStep?.(0.85 + (speedMps / MAX_SPEED_MPS) * 0.45);
          createParticleBurst(particles, rx - 4, GROUND_Y, 4, PALETTE.trackLight, 40, 20);
        }
      }

      // Angle charge with Space / Up / W
      if (!chargingAngle && (actionPressed || (actionDown && posM > 2.5))) {
        chargingAngle = true;
        angleDeg = 12;
        angleDir = 1;
      }

      // Check foul line violation before accepting launch!
      if (posM > RUNWAY_M + FOUL_TOLERANCE_M) {
        triggerFoul();
        return;
      }

      if (chargingAngle) {
        angleDeg += angleDir * ANGLE_SWEEP_SPEED * dt;
        if (angleDeg >= ANGLE_MAX_DEG) {
          angleDeg = ANGLE_MAX_DEG;
          angleDir = -1;
        } else if (angleDeg <= 18) {
          angleDeg = 18;
          angleDir = 1;
        }
        if (actionReleased || !actionDown) {
          startLeap();
          return;
        }
      }

      crowdExcitement += (0.28 + (speedMps / MAX_SPEED_MPS) * 0.44 - crowdExcitement) * Math.min(1, dt * 4);
    } else if (phase === 'flying') {
      flightT += dt;
      const u = clamp(flightT / flightDuration, 0, 1);
      posM = flightStartM + (flightEndM - flightStartM) * u;
      flightHeightPx = 4 * flightApexPx * u * (1 - u);

      // Subtle wind sparkle trail near peak speed
      if (Math.random() < 0.45) {
        const rx = START_X + posM * METER_PX;
        particles.push({
          x: rx - 6,
          y: GROUND_Y - flightHeightPx - 16 + (Math.random() - 0.5) * 10,
          vx: -18 - Math.random() * 20,
          vy: (Math.random() - 0.5) * 12,
          life: 0.28,
          maxLife: 0.28,
          color: PALETTE.cream,
          size: 2,
        });
      }

      if (u >= 1) {
        landInSand();
      }
    } else if (phase === 'foul') {
      showFlagProgress = Math.min(1, showFlagProgress + dt * 4.5);
      if (posM < foulStopM) {
        const slideSpeed = Math.max(0.8, speedMps * 0.55);
        posM = Math.min(foulStopM, posM + slideSpeed * dt);
        speedMps *= Math.max(0, 1 - dt * 3.8);
      } else {
        speedMps = 0;
      }
      crowdExcitement += (0.22 - crowdExcitement) * Math.min(1, dt * 2.5);
    } else if (phase === 'result') {
      showFlagProgress = Math.min(1, showFlagProgress + dt * 4.2);
      const targetExcite = isNewWRThisAttempt ? 0.96 : measuredMark >= QUALIFY_MARK ? 0.65 : 0.3;
      crowdExcitement += (targetExcite - crowdExcitement) * Math.min(1, dt * 2.0);
    }

    // Smooth camera tracking
    const runnerWorldX = START_X + posM * METER_PX;
    let targetCamX = runnerWorldX - 210;
    if (phase === 'ready') {
      targetCamX = Math.max(0, START_X - 110);
    } else if (phase === 'flying') {
      targetCamX = runnerWorldX - 250;
    } else if (phase === 'result') {
      // Frame both the takeoff board edge and the landing flag comfortably!
      const landX = BOARD_X + measuredMark * METER_PX;
      const midX = (BOARD_X + landX) * 0.5;
      targetCamX = midX - CANVAS_W * 0.48;
      if (landX - BOARD_X > 360) {
        targetCamX = landX - CANVAS_W * 0.68;
      }
    } else if (phase === 'foul') {
      targetCamX = BOARD_X - CANVAS_W * 0.52;
    }
    const maxCamX = BOARD_X + (PIT_START_OFFSET_M + PIT_LENGTH_M + 1.5) * METER_PX - CANVAS_W;
    targetCamX = clamp(targetCamX, 0, Math.max(0, maxCamX));
    camX += (targetCamX - camX) * Math.min(1, dt * (phase === 'flying' ? 8 : 6.2));
  }

  function render(ctx) {
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    const shakeX = shakeTimer > 0 ? Math.round((Math.random() - 0.5) * 2 * shakeMag) : 0;
    const shakeY = shakeTimer > 0 ? Math.round((Math.random() - 0.5) * 2 * shakeMag) : 0;
    const rxCam = Math.round(camX) + shakeX;

    ctx.save();
    ctx.translate(0, shakeY);

    // 1. Sky & animated cheering grandstand
    drawStadiumSky(ctx, rxCam, time, {});
    drawGrandstand(ctx, rxCam, time, crowdExcitement, 204);

    // 2. Grass infield background framing runway & sand pit
    drawGrassField(ctx, rxCam, 204, CANVAS_H - 204, 16, START_X);

    // 3. Apron curb between grass & runway/pit
    const runwayStartSX = START_X - 90 - rxCam;
    const pitStartX = BOARD_X + PIT_START_OFFSET_M * METER_PX;
    const pitEndX = pitStartX + PIT_LENGTH_M * METER_PX;
    const pitStartSX = pitStartX - rxCam;
    const pitWidthPx = PIT_LENGTH_M * METER_PX;

    // White concrete track apron curb
    ctx.fillStyle = '#d8d5ca';
    ctx.fillRect(Math.round(runwayStartSX), RUNWAY_TOP_Y - 4, Math.round(pitEndX - (START_X - 90) + 20), 4);
    ctx.fillRect(Math.round(runwayStartSX), RUNWAY_TOP_Y + RUNWAY_H, Math.round(pitEndX - (START_X - 90) + 20), 4);

    // 4. Tartan runway
    const runwayEndSX = pitStartSX;
    const runwayDrawW = runwayEndSX - runwayStartSX;
    ctx.fillStyle = PALETTE.track || '#c84b31';
    ctx.fillRect(Math.round(runwayStartSX), RUNWAY_TOP_Y, Math.round(runwayDrawW), RUNWAY_H);
    // Darker shading band on top & lighter highlight band along center
    ctx.fillStyle = PALETTE.trackDark || '#9e3621';
    ctx.fillRect(Math.round(runwayStartSX), RUNWAY_TOP_Y, Math.round(runwayDrawW), 10);
    ctx.fillRect(Math.round(runwayStartSX), RUNWAY_TOP_Y + RUNWAY_H - 10, Math.round(runwayDrawW), 10);
    ctx.fillStyle = PALETTE.trackLight || '#da6448';
    ctx.fillRect(Math.round(runwayStartSX), RUNWAY_TOP_Y + 24, Math.round(runwayDrawW), 18);

    // Lane boundary lines
    ctx.fillStyle = PALETTE.laneLine || '#f7f3e3';
    ctx.fillRect(Math.round(runwayStartSX), RUNWAY_TOP_Y + 2, Math.round(runwayDrawW), 2);
    ctx.fillRect(Math.round(runwayStartSX), RUNWAY_TOP_Y + RUNWAY_H - 4, Math.round(runwayDrawW), 2);

    // Runway distance countdown stripes (every 5m, plus 3m & 1m ticks)
    const startLineSX = Math.round(START_X - rxCam);
    ctx.fillStyle = PALETTE.laneLine || '#f7f3e3';
    ctx.fillRect(startLineSX - 1, RUNWAY_TOP_Y + 4, 3, RUNWAY_H - 8);

    for (let m = 4; m < RUNWAY_M - 1; m++) {
      const mx = Math.round(BOARD_X - m * METER_PX - rxCam);
      if (mx < -40 || mx > CANVAS_W + 40) continue;
      if (m % 5 === 0 || m === 10 || m === 3 || m === 1) {
        ctx.fillStyle = m <= 5 ? PALETTE.gold || '#ffd166' : 'rgba(247,243,227,0.75)';
        ctx.fillRect(mx, RUNWAY_TOP_Y + 4, 2, 10);
        ctx.fillRect(mx, RUNWAY_TOP_Y + RUNWAY_H - 14, 2, 10);
        if (m % 5 === 0 || m === 3) {
          drawPixelText(ctx, `${m}M`, mx, RUNWAY_TOP_Y - 13, m === 5 ? PALETTE.gold : PALETTE.cream, 7, 'center', true);
        }
      }
    }

    // Subtle pulsing "HOLD SPACE" diegetic cue band on last 6m of runway
    if (phase === 'active' && !chargingAngle && posM >= RUNWAY_M - 9 && posM <= RUNWAY_M) {
      const pulse = Math.sin(time * 14) > 0;
      if (pulse) {
        const cueX = Math.round(BOARD_X - 3.5 * METER_PX - rxCam);
        drawPixelText(ctx, 'HOLD SPACE!', cueX, RUNWAY_TOP_Y - 26, PALETTE.gold, 8, 'center', true);
      }
    }

    // 5. Crisp white takeoff board + red plasticine foul indicator strip
    const boardW = Math.round(BOARD_WIDTH_M * METER_PX);
    const boardEdgeSX = Math.round(BOARD_X - rxCam);
    const boardLeftSX = boardEdgeSX - boardW;
    ctx.fillStyle = '#f7f3e3';
    ctx.fillRect(boardLeftSX, RUNWAY_TOP_Y + 4, boardW, RUNWAY_H - 8);
    ctx.fillStyle = '#d8d5ca';
    ctx.fillRect(boardLeftSX, RUNWAY_TOP_Y + RUNWAY_H - 10, boardW, 6);
    // Red plasticine foul strip immediately past white edge
    ctx.fillStyle = '#e63946';
    ctx.fillRect(boardEdgeSX, RUNWAY_TOP_Y + 4, 7, RUNWAY_H - 8);
    ctx.fillStyle = '#a81c28';
    ctx.fillRect(boardEdgeSX + 5, RUNWAY_TOP_Y + 4, 2, RUNWAY_H - 8);
    // Board label & foul line tick
    drawPixelText(ctx, 'BOARD', boardLeftSX + Math.round(boardW / 2), RUNWAY_TOP_Y + RUNWAY_H + 8, PALETTE.cream, 7, 'center', true);

    // 6. Detailed pixel-art Sand Pit
    ctx.fillStyle = '#dfd9c7'; // concrete outer rim
    ctx.fillRect(Math.round(pitStartSX - 4), SAND_TOP_Y - 4, Math.round(pitWidthPx + 8), SAND_H + 8);
    ctx.fillStyle = '#a98456'; // wood inner border shadow
    ctx.fillRect(Math.round(pitStartSX - 2), SAND_TOP_Y - 2, Math.round(pitWidthPx + 4), SAND_H + 4);
    ctx.fillStyle = PALETTE.sand || '#e9c46a';
    ctx.fillRect(Math.round(pitStartSX), SAND_TOP_Y, Math.round(pitWidthPx), SAND_H);
    // Shaded back rim & subtle pixel grain texture
    ctx.fillStyle = PALETTE.sandDark || '#c9a24b';
    ctx.fillRect(Math.round(pitStartSX), SAND_TOP_Y, Math.round(pitWidthPx), 8);
    ctx.fillStyle = PALETTE.sandLight || '#f6df9d';
    ctx.fillRect(Math.round(pitStartSX), SAND_TOP_Y + SAND_H - 7, Math.round(pitWidthPx), 7);

    // Deterministic sand speckles
    ctx.fillStyle = PALETTE.sandDark || '#c9a24b';
    for (let sx = 6; sx < pitWidthPx - 6; sx += 18) {
      const px = Math.round(pitStartSX + sx);
      if (px < -10 || px > CANVAS_W + 10) continue;
      ctx.fillRect(px, SAND_TOP_Y + 14 + ((sx * 7) % 44), 3, 2);
      ctx.fillRect(px + 9, SAND_TOP_Y + 20 + ((sx * 13) % 40), 2, 2);
    }
    ctx.fillStyle = PALETTE.sandLight || '#f6df9d';
    for (let sx = 12; sx < pitWidthPx - 6; sx += 22) {
      const px = Math.round(pitStartSX + sx);
      if (px < -10 || px > CANVAS_W + 10) continue;
      ctx.fillRect(px, SAND_TOP_Y + 16 + ((sx * 11) % 42), 2, 2);
    }

    // Distance markers along pit rim (5m..11m) + Qualify line + WR line
    for (let m = 2; m <= 11; m++) {
      const mx = Math.round(BOARD_X + m * METER_PX - rxCam);
      if (mx < pitStartSX - 2 || mx > CANVAS_W + 40) continue;
      if (m >= 5 && m <= 10) {
        ctx.fillStyle = 'rgba(138, 102, 42, 0.5)';
        ctx.fillRect(mx, SAND_TOP_Y + 2, 1, SAND_H - 4);
        drawPixelText(ctx, `${m}M`, mx, SAND_TOP_Y + SAND_H + 8, PALETTE.cream, 7, 'center', true);
      } else {
        ctx.fillStyle = 'rgba(138, 102, 42, 0.25)';
        ctx.fillRect(mx, SAND_TOP_Y + 2, 1, 6);
      }
    }

    // Qualify mark subtle dashed line (7.20m)
    const qualSX = Math.round(BOARD_X + QUALIFY_MARK * METER_PX - rxCam);
    if (qualSX > pitStartSX && qualSX < CANVAS_W + 30) {
      ctx.fillStyle = PALETTE.scoreboardAmber || '#ffb703';
      for (let yy = SAND_TOP_Y + 4; yy < SAND_TOP_Y + SAND_H - 4; yy += 8) {
        ctx.fillRect(qualSX, yy, 2, 4);
      }
      drawPixelText(ctx, `Q ${QUALIFY_MARK.toFixed(2)}`, qualSX, SAND_TOP_Y - 14, PALETTE.scoreboardAmber, 6, 'center', true);
    }

    // World Record line (8.95m) & tall golden flag
    const wrSX = Math.round(BOARD_X + WORLD_RECORD * METER_PX - rxCam);
    if (wrSX > -40 && wrSX < CANVAS_W + 50) {
      ctx.fillStyle = PALETTE.gold || '#ffd166';
      ctx.fillRect(wrSX, SAND_TOP_Y, 2, SAND_H);
      drawFlag(ctx, wrSX, SAND_TOP_Y - 2, PALETTE.gold || '#ffd166', 'WR', time);
    }

    // 7. Wind sock near the takeoff board
    drawWindSock(ctx, boardEdgeSX + 12, RUNWAY_TOP_Y - 8, wind, time);

    // 8. Previous & current sand footprints / pit divots + small attempt pins
    for (const sm of sandMarks) {
      const mx = Math.round(BOARD_X + sm.markM * METER_PX - rxCam);
      if (mx < -30 || mx > CANVAS_W + 30) continue;
      // Permanent footprint crater in sand
      ctx.fillStyle = PALETTE.sandDark || '#c9a24b';
      ctx.fillRect(mx - 8, GROUND_Y - 6, 14, 7);
      ctx.fillRect(mx - 4, GROUND_Y - 2, 10, 4);
      ctx.fillStyle = PALETTE.sandLight || '#f6df9d';
      ctx.fillRect(mx - 9, GROUND_Y + 1, 16, 2);

      // Small numbered marker pin for prior attempts
      if (phase !== 'result' || sm.attempt !== attempt) {
        ctx.fillStyle = sm.color;
        ctx.fillRect(mx, GROUND_Y - 22, 2, 20);
        ctx.fillRect(mx + 2, GROUND_Y - 22, 9, 8);
        drawPixelText(ctx, `${sm.attempt}`, mx + 6, GROUND_Y - 20, PALETTE.ink, 6, 'center', false);
      }
    }

    // 9. Speed lines when sprinting hard
    if ((phase === 'active' && speedMps > 8.0) || phase === 'flying') {
      const ratio = phase === 'flying' ? 0.55 : clamp((speedMps - 8.0) / 3.5, 0, 1);
      ctx.fillStyle = `rgba(255, 246, 224, ${(ratio * 0.42).toFixed(2)})`;
      for (const sl of speedLines) {
        ctx.fillRect(Math.round(sl.x), Math.round(sl.y), Math.round(sl.len * (0.6 + ratio * 0.6)), 2);
      }
    }

    // 10. Official referee flag on landing or foul
    if (phase === 'foul') {
      const fx = boardEdgeSX + 4;
      const lift = Math.round(showFlagProgress * 12);
      drawFlag(ctx, fx, GROUND_Y - 34 - lift, '#ff4d4d', 'FOUL', time);
    } else if (phase === 'result' && lastAttemptFlagM !== null) {
      const fx = Math.round(BOARD_X + lastAttemptFlagM * METER_PX - rxCam);
      const lift = Math.round((1 - showFlagProgress) * 16);
      drawFlag(
        ctx,
        fx,
        GROUND_Y - 8 + lift,
        isNewWRThisAttempt ? PALETTE.gold : PALETTE.cream,
        `${lastAttemptFlagM.toFixed(2)}`,
        time
      );
    }

    // 11. Athlete sprite + dynamic flight shadow
    const runnerSX = Math.round(START_X + posM * METER_PX - rxCam);
    let pose = 'idle';
    let runnerAngle = 0;
    if (phase === 'active') {
      pose = 'run';
      runnerAngle = chargingAngle ? -0.1 : 0;
    } else if (phase === 'flying') {
      const u = clamp(flightT / flightDuration, 0, 1);
      pose = 'jump';
      // Lean forward on takeoff, tuck mid-air, kick feet out for landing
      runnerAngle = u < 0.35 ? -0.14 : u < 0.72 ? 0.08 : -0.22;
    } else if (phase === 'foul') {
      pose = stumbleTimer > 0 ? 'stumble' : 'idle';
    } else if (phase === 'result') {
      pose = cheerTimer > 0 ? 'cheer' : 'idle';
    }

    // Ground shadow when airborne (shrinks gracefully with height)
    if (phase === 'flying' && flightHeightPx > 1) {
      const shadowScale = clamp(1 - flightHeightPx / 150, 0.38, 0.95);
      const sw = Math.round(28 * shadowScale);
      ctx.fillStyle = `rgba(17, 20, 23, ${(0.32 * shadowScale).toFixed(2)})`;
      ctx.fillRect(runnerSX - Math.round(sw / 2), GROUND_Y - 3, sw, 5);
    }

    drawRunner(ctx, runnerSX, Math.round(GROUND_Y - flightHeightPx), {
      frame: runFrame,
      pose,
      jersey: '#e63946',
      shorts: '#1d3557',
      skin: '#d49a6a',
      hair: '#2b1d14',
      headband: PALETTE.gold || '#ffd166',
      scale: 2.5,
      facing,
      angle: runnerAngle,
      carryJavelin: false,
    });

    // 12. Angle gauge beside athlete while charging launch angle
    if (phase === 'active' && chargingAngle) {
      const gx = clamp(runnerSX + 26, 70, CANVAS_W - 105);
      const gy = GROUND_Y - 36;
      drawAngleGauge(ctx, gx, gy, angleDeg, OPT_MIN_DEG, OPT_MAX_DEG, clamp(speedMps / MAX_SPEED_MPS, 0, 1));
    }

    // 13. Particles & floating callouts
    drawParticles(ctx, particles, rxCam);
    for (const c of callouts) {
      drawCallout(ctx, c, rxCam);
    }

    // 14. Diegetic canvas prompt on ready screen
    if (phase === 'ready') {
      const blink = Math.sin(time * 5.5) > -0.2;
      if (blink) {
        drawPixelText(
          ctx,
          'TAP A/D OR ◄/► TO SPRINT',
          CANVAS_W / 2,
          178,
          PALETTE.cream,
          10,
          'center',
          true
        );
      }
      drawPixelText(
        ctx,
        `ATTEMPT ${attempt}/${MAX_ATTEMPTS}  ·  WIND ${formatWind(wind)}`,
        CANVAS_W / 2,
        194,
        PALETTE.gold,
        8,
        'center',
        true
      );
    }

    // 15. Subtle lower turf distance strip scoreboard
    ctx.fillStyle = 'rgba(17, 20, 23, 0.72)';
    ctx.fillRect(0, CANVAS_H - 22, CANVAS_W, 22);
    ctx.fillStyle = PALETTE.gold || '#ffd166';
    ctx.fillRect(0, CANVAS_H - 22, CANVAS_W, 1);

    const bestLabel = bestSoFar !== null ? `BEST ${bestSoFar.toFixed(2)}m` : 'BEST --';
    const windColor = wind >= 0 ? PALETTE.scoreboardGreen : PALETTE.scoreboardAmber;
    drawPixelText(ctx, `ATT ${attempt}/${MAX_ATTEMPTS}`, 12, CANVAS_H - 15, PALETTE.cream, 8, 'left', false);
    drawPixelText(ctx, bestLabel, 132, CANVAS_H - 15, PALETTE.gold, 8, 'left', false);
    drawPixelText(ctx, `WIND ${formatWind(wind)}`, 298, CANVAS_H - 15, windColor, 8, 'left', false);
    drawPixelText(ctx, `WR ${WORLD_RECORD.toFixed(2)}m`, CANVAS_W - 12, CANVAS_H - 15, PALETTE.cream, 8, 'right', false);

    // 16. Camera flash overlay (WR / foul)
    if (flashAlpha > 0.01) {
      drawFlashOverlay(ctx, flashAlpha);
    }

    ctx.restore();
  }

  function getHudState() {
    let prompt = '';
    if (phase === 'ready') prompt = 'TAP A/D TO SPRINT';
    else if (phase === 'active') {
      prompt = chargingAngle ? 'RELEASE SPACE AT 38°-46°!' : posM > RUNWAY_M - 10 ? 'HOLD & RELEASE SPACE!' : 'KEEP TAPPING A/D!';
    } else if (phase === 'flying') prompt = 'FLYING...';
    else if (phase === 'foul') prompt = attempt < MAX_ATTEMPTS ? 'FOUL! TRY AGAIN' : 'FOUL!';
    else if (phase === 'result') prompt = isNewWRThisAttempt ? 'NEW WORLD RECORD!' : `${measuredMark.toFixed(2)}m!`;

    const primaryValue =
      phase === 'result'
        ? formatResult(EVENT_ID, measuredMark, false)
        : phase === 'foul'
        ? 'FOUL'
        : phase === 'flying'
        ? `${Math.max(0, posM - RUNWAY_M).toFixed(2)}m`
        : bestSoFar !== null
        ? formatResult(EVENT_ID, bestSoFar, false)
        : '--';

    const secondaryValue = chargingAngle
      ? `${Math.round(angleDeg)}°`
      : phase === 'flying' || phase === 'result'
      ? `${Math.round(launchAngleDeg)}°`
      : formatWind(wind);

    const secondaryLabel = chargingAngle || phase === 'flying' || phase === 'result' ? 'ANGLE' : 'WIND';

    return {
      phase,
      primaryLabel: phase === 'result' || phase === 'foul' ? 'MARK' : bestSoFar !== null ? 'BEST' : 'MARK',
      primaryValue,
      secondaryLabel,
      secondaryValue,
      prompt,
      speedRatio: clamp(speedMps / MAX_SPEED_MPS, 0, 1),
      wind,
      progress: clamp(posM / (RUNWAY_M + 10), 0, 1),
      attempt,
      maxAttempts: MAX_ATTEMPTS,
    };
  }

  function getResult() {
    return currentResult;
  }

  // Initialize first attempt on creation
  initAttempt(true);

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
