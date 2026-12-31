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

const EVENT_ID = 'javelin';
const MAX_ATTEMPTS = 3;
const WORLD_RECORD = getEventById(EVENT_ID)?.worldRecord ?? 98.48;
const QUALIFY_MARK = getEventById(EVENT_ID)?.qualify ?? 70.0;

// World geometry (runway + wide striped infield)
const START_X = 110;
const RUNWAY_M = 30;
const RUNWAY_PX_PER_M = 28; // Heroic close-up approach
const FOUL_ARC_X = START_X + RUNWAY_M * RUNWAY_PX_PER_M; // 950px
const FOUL_TOLERANCE_M = 0.2;
const FIELD_PX_PER_M = 16; // Sweeping 100m infield pan!
const MAX_FIELD_M = 114;

const RUNWAY_TOP_Y = 248;
const RUNWAY_H = 48;

// Physics tuning (classic Track & Field '84 feel)
const MAX_SPEED_MPS = 11.2;
const ALT_BOOST_MPS = 0.84;
const SAME_BOOST_MPS = 0.24;
const RUNWAY_DRAG = 3.15;
const ANGLE_MIN_DEG = 8;
const ANGLE_MAX_DEG = 74;
const ANGLE_SWEEP_SPEED = 112; // deg/s
const OPT_MIN_DEG = 34;
const OPT_MAX_DEG = 42;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function randomWind() {
  return Math.round((-2.0 + Math.random() * 4.5) * 10) / 10;
}

function formatWind(wind) {
  const sign = wind >= 0 ? '+' : '';
  return `${sign}${wind.toFixed(1)} m/s`;
}

function computeThrowDistance(speedMps, angleDeg, windMps, releaseM) {
  const speedRatio = clamp(speedMps / MAX_SPEED_MPS, 0, 1.04);
  // Smooth curve peaking inside 34°–42° (center 38°)
  const delta = angleDeg - 38;
  const rawCos = Math.cos((delta * Math.PI) / 68);
  const angleEff = clamp(rawCos > 0 ? Math.pow(rawCos, 0.92) : 0.16, 0.18, 1.0);
  const windBonus = windMps * 1.15;
  const airDistM = (30 + 70.5 * Math.pow(speedRatio, 1.12)) * angleEff + windBonus;

  // Releasing well behind the foul arc costs real field distance
  const earlyPenaltyM = Math.max(0, RUNWAY_M - releaseM) * 0.72;
  const measuredM = Math.max(4.0, airDistM - earlyPenaltyM);

  return {
    airDistM: Math.max(4.0, measuredM),
    measuredM: Math.round(measuredM * 100) / 100,
    speedRatio: clamp(speedRatio, 0, 1),
    angleEff,
    lineOffsetM: releaseM - RUNWAY_M,
  };
}

function drawJavelinSprite(ctx, x, y, angleRad, wobble = 0, showGlint = false) {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(angleRad + wobble);

  // Tapered metallic shaft (centered around grip at x=0)
  ctx.fillStyle = '#3a506b';
  ctx.fillRect(-26, -1, 50, 3);
  ctx.fillStyle = '#b9c8d8';
  ctx.fillRect(-24, -1, 46, 2);
  ctx.fillStyle = '#eef4fa';
  ctx.fillRect(-10, -1, 24, 1);

  // Tail fins / rear taper
  ctx.fillStyle = '#457b9d';
  ctx.fillRect(-29, -1, 4, 2);
  ctx.fillStyle = PALETTE.gold || '#ffd166';
  ctx.fillRect(-22, -1, 4, 2);

  // Center crimson grip wrap
  ctx.fillStyle = '#e63946';
  ctx.fillRect(-5, -2, 10, 4);
  ctx.fillStyle = '#a81c28';
  ctx.fillRect(-5, 1, 10, 1);

  // Gleaming steel tip (points toward +X)
  ctx.fillStyle = '#d5dde5';
  ctx.fillRect(22, -2, 5, 4);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(25, -1, 6, 2);
  ctx.fillRect(30, 0, 3, 1);

  if (showGlint) {
    ctx.fillStyle = '#fff6e0';
    ctx.fillRect(28, -3, 2, 2);
    ctx.fillRect(29, 2, 2, 1);
  }

  ctx.restore();
}

function drawWindSock(ctx, x, y, wind, time) {
  const px = Math.round(x);
  const py = Math.round(y);
  ctx.fillStyle = '#d5dde5';
  ctx.fillRect(px, py - 46, 3, 46);
  ctx.fillStyle = '#7e8a97';
  ctx.fillRect(px + 2, py - 46, 1, 46);
  ctx.fillStyle = PALETTE.gold || '#ffd166';
  ctx.fillRect(px - 1, py - 48, 5, 3);

  const dir = wind >= 0 ? 1 : -1;
  const strength = clamp(Math.abs(wind) / 2.5, 0.15, 1);
  for (let i = 0; i < 4; i++) {
    const wave = Math.sin(time * (4 + strength * 6) - i * 0.9) * (1.2 + strength * 1.4);
    const droop = (1 - strength) * i * 2.4 + i * 0.4;
    const sx = px + 2 + dir * (i * 5 + (dir < 0 ? 5 : 0));
    const sy = py - 45 + droop + wave;
    const sh = Math.max(3, 8 - i);
    ctx.fillStyle = i % 2 === 0 ? '#e63946' : '#f7f3e3';
    ctx.fillRect(Math.round(sx), Math.round(sy), 5, sh);
  }
}

function drawPaintedArc(ctx, worldX, color, thickness = 2, dashed = false) {
  // Subtle perspective curved distance arc spanning the green infield
  const steps = 16;
  const yStart = 208;
  const yEnd = 336;
  const curveDepth = 18;
  ctx.fillStyle = color;
  for (let i = 0; i <= steps; i++) {
    if (dashed && i % 2 === 1) continue;
    const t = i / steps;
    const y = yStart + (yEnd - yStart) * t;
    const curve = Math.sin(t * Math.PI) * curveDepth;
    ctx.fillRect(Math.round(worldX + curve), Math.round(y), thickness, Math.ceil((yEnd - yStart) / steps) + 1);
  }
}

function drawCallout(ctx, c, camX) {
  const progress = 1 - c.life / c.maxLife;
  const sx = c.screen ? c.x : c.x - camX;
  const sy = c.y - progress * 22;
  ctx.save();
  ctx.globalAlpha = clamp(c.life / Math.min(0.45, c.maxLife), 0, 1);
  drawPixelText(ctx, c.text, Math.round(sx), Math.round(sy), c.color, c.size || 10, 'center', true);
  ctx.restore();
}

export function createJavelin(deps = {}) {
  const audio = deps.audio;
  const input = deps.input;
  const onEventComplete = deps.onEventComplete;

  let phase = 'ready'; // 'ready'|'active'|'flying'|'result'|'foul'
  let time = 0;
  let attempt = 1;
  let wind = 0.8;
  let attempts = [];
  let bestSoFar = null;
  let currentResult = null;

  // Runner state
  let posM = 0;
  let speedMps = 0;
  let runFrame = 0;
  let stepAccum = 0;
  let stumbleTimer = 0;
  let cheerTimer = 0;
  let followThroughTimer = 0;
  let foulStopM = RUNWAY_M + 1.2;

  // Angle charge state
  let chargingAngle = false;
  let angleDeg = 14;
  let angleDir = 1;
  let releaseAngleDeg = 38;
  let releaseM = 0;
  let releaseSpeed = 0;

  // Javelin flight state
  let javWorldX = 0;
  let javWorldY = GROUND_Y - 40;
  let javAngleRad = -0.5;
  let javAltitudePx = 0;
  let javStartX = 0;
  let javStartY = 0;
  let javEndX = 0;
  let javApexPx = 110;
  let flightT = 0;
  let flightDuration = 2.4;
  let measuredMark = 0;
  let landingStickAngle = 0.72; // downward pitch when planted
  let wobbleTimer = 0;
  let trail = []; // { x, y, life, maxLife }
  let stuckJavelins = []; // { markM, worldX, angleRad, attempt, color }
  let isNewWRThisAttempt = false;
  let showFlagProgress = 0;
  let lastAttemptFlagM = null;
  let crowdCrossedMilestones = { m70: false, m85: false, mWR: false };

  // Camera & juice
  let camX = 0;
  let shakeTimer = 0;
  let shakeMag = 0;
  let flashAlpha = 0;
  let crowdExcitement = 0.24;
  let particles = [];
  let callouts = [];

  function addCallout(text, x, y, color = PALETTE.gold, size = 11, maxLife = 1.45, screen = false) {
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
      stuckJavelins = [];
    }
    phase = 'ready';
    wind = randomWind();
    currentResult = null;
    posM = 0;
    speedMps = 0;
    runFrame = 0;
    stepAccum = 0;
    stumbleTimer = 0;
    cheerTimer = 0;
    followThroughTimer = 0;
    chargingAngle = false;
    angleDeg = 14;
    angleDir = 1;
    releaseAngleDeg = 38;
    releaseM = 0;
    releaseSpeed = 0;
    flightT = 0;
    flightDuration = 2.4;
    javAltitudePx = 0;
    javWorldX = START_X + 10;
    javWorldY = GROUND_Y - 40;
    javAngleRad = -0.35;
    measuredMark = 0;
    wobbleTimer = 0;
    trail = [];
    isNewWRThisAttempt = false;
    showFlagProgress = 0;
    lastAttemptFlagM = null;
    crowdCrossedMilestones = { m70: false, m85: false, mWR: false };
    particles = [];
    callouts = [];
    flashAlpha = 0;
    shakeTimer = 0;
    shakeMag = 0;
    crowdExcitement = 0.22;
    camX = Math.max(0, START_X - 105);
    input?.reset?.();
  }

  function finalizeAttempt(fouled, markM) {
    const entry = {
      attempt,
      value: fouled ? 0 : markM,
      fouled,
      wind,
      angle: fouled ? null : Math.round(releaseAngleDeg),
      speedKmh: Math.round(releaseSpeed * 3.6 * 10) / 10,
      releaseOffset: Math.round((releaseM - RUNWAY_M) * 100) / 100,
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
        releaseOffset: entry.releaseOffset,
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

  function launchJavelin() {
    chargingAngle = false;
    followThroughTimer = 0.55;
    releaseM = posM;
    releaseSpeed = Math.max(2.5, speedMps);
    releaseAngleDeg = clamp(angleDeg || 34, ANGLE_MIN_DEG, ANGLE_MAX_DEG);

    const calc = computeThrowDistance(releaseSpeed, releaseAngleDeg, wind, releaseM);
    measuredMark = calc.measuredM;

    javStartX = START_X + releaseM * RUNWAY_PX_PER_M + 14;
    javStartY = GROUND_Y - 42;
    javEndX = FOUL_ARC_X + measuredMark * FIELD_PX_PER_M;

    const angleRad = (releaseAngleDeg * Math.PI) / 180;
    flightDuration = 1.65 + 1.3 * Math.sin(angleRad) * (0.58 + 0.42 * calc.speedRatio);
    javApexPx = Math.min(182, (56 + 118 * Math.sin(angleRad)) * (0.55 + 0.45 * calc.speedRatio));
    landingStickAngle = 0.58 + clamp(Math.sin(angleRad) * 0.46, 0.1, 0.48);

    javWorldX = javStartX;
    javWorldY = javStartY;
    javAngleRad = -angleRad;
    flightT = 0;
    phase = 'flying';
    crowdExcitement = 0.72;
    audio?.playThrow?.();

    createParticleBurst(particles, javStartX, javStartY, 10, PALETTE.cream, 70, 35);

    const lineOffset = releaseM - RUNWAY_M;
    if (releaseAngleDeg >= OPT_MIN_DEG && releaseAngleDeg <= OPT_MAX_DEG && Math.abs(lineOffset) <= 0.6) {
      addCallout('PERFECT RELEASE!', javStartX, GROUND_Y - 82, PALETTE.gold, 11, 1.3);
    } else if (releaseAngleDeg >= OPT_MIN_DEG && releaseAngleDeg <= OPT_MAX_DEG) {
      addCallout('GREAT ANGLE!', javStartX, GROUND_Y - 76, PALETTE.scoreboardGreen, 10, 1.1);
    } else if (releaseAngleDeg < 22) {
      addCallout('TOO FLAT!', javStartX, GROUND_Y - 72, PALETTE.scoreboardAmber, 10, 1.0);
    } else if (releaseAngleDeg > 58) {
      addCallout('TOO HIGH!', javStartX, GROUND_Y - 72, PALETTE.scoreboardAmber, 10, 1.0);
    }
  }

  function triggerFoul() {
    phase = 'foul';
    chargingAngle = false;
    releaseSpeed = speedMps;
    releaseM = posM;
    foulStopM = Math.min(posM + 1.4, RUNWAY_M + 1.6);
    stumbleTimer = 0.85;
    showFlagProgress = 0;
    crowdExcitement = 0.34;
    flashAlpha = 0.28;
    triggerShake(5, 0.35);
    audio?.playFoul?.();

    createParticleBurst(particles, FOUL_ARC_X + 4, GROUND_Y, 18, '#e63946', 90, 55);
    addCallout('FOUL!', FOUL_ARC_X + 4, GROUND_Y - 78, PALETTE.scoreboardRed, 15, 1.8);
    finalizeAttempt(true, 0);
  }

  function landJavelin() {
    phase = 'result';
    javWorldX = javEndX;
    javWorldY = GROUND_Y - 6;
    javAngleRad = landingStickAngle;
    javAltitudePx = 0;
    wobbleTimer = 1.15;
    showFlagProgress = 0;
    lastAttemptFlagM = measuredMark;

    const isWR = measuredMark >= WORLD_RECORD;
    isNewWRThisAttempt = isWR;
    const isBest = bestSoFar === null || measuredMark > bestSoFar;

    stuckJavelins.push({
      markM: measuredMark,
      worldX: javEndX,
      angleRad: landingStickAngle,
      attempt,
      color: isWR ? PALETTE.gold : isBest ? PALETTE.scoreboardGreen : PALETTE.cream,
    });

    // Grass clod & turf burst
    createParticleBurst(particles, javEndX + 12, GROUND_Y, 18, PALETTE.grassLight, 85, 78);
    createParticleBurst(particles, javEndX + 10, GROUND_Y, 12, '#6b4f35', 70, 62);
    triggerShake(isWR ? 6 : 3.5, isWR ? 0.38 : 0.22);
    audio?.playLand?.();

    if (isWR) {
      crowdExcitement = 1.0;
      cheerTimer = 4.0;
      flashAlpha = 0.45;
      audio?.playRecord?.();
      audio?.playCrowdCheer?.();
      createParticleBurst(particles, javEndX, GROUND_Y - 50, 26, PALETTE.gold, 130, 120);
      createParticleBurst(particles, javEndX, GROUND_Y - 50, 18, PALETTE.cream, 110, 110);
      addCallout('NEW WORLD RECORD!', javEndX, GROUND_Y - 102, PALETTE.gold, 12, 2.3);
    } else if (measuredMark >= QUALIFY_MARK) {
      crowdExcitement = 0.9;
      cheerTimer = 2.8;
      audio?.playCrowdCheer?.();
      addCallout(
        measuredMark >= 88 ? 'MONSTER THROW!' : 'GREAT THROW!',
        javEndX,
        GROUND_Y - 84,
        PALETTE.scoreboardGreen,
        11,
        1.7
      );
    } else {
      crowdExcitement = 0.45;
      audio?.playFinish?.();
    }

    addCallout(`${measuredMark.toFixed(2)}m`, javEndX, GROUND_Y - 64, PALETTE.cream, 12, 2.2);
    finalizeAttempt(false, measuredMark);
  }

  function reset() {
    initAttempt(true);
  }

  function nextAttemptOrFinish() {
    if (attempt >= MAX_ATTEMPTS) return false;
    if (phase !== 'result' && phase !== 'foul') return false;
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

    for (let i = trail.length - 1; i >= 0; i--) {
      trail[i].life -= dt;
      if (trail[i].life <= 0) trail.splice(i, 1);
    }

    if (flashAlpha > 0) flashAlpha = Math.max(0, flashAlpha - dt * 1.4);
    if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);
    if (stumbleTimer > 0) stumbleTimer = Math.max(0, stumbleTimer - dt);
    if (cheerTimer > 0) cheerTimer = Math.max(0, cheerTimer - dt);
    if (followThroughTimer > 0) followThroughTimer = Math.max(0, followThroughTimer - dt);
    if (wobbleTimer > 0) wobbleTimer = Math.max(0, wobbleTimer - dt);

    if (phase === 'ready') {
      crowdExcitement += (0.24 - crowdExcitement) * Math.min(1, dt * 3);
      const tap = input?.consumeAlternatingTap?.() || { tapped: false };
      if (tap.tapped) {
        audio?.unlock?.();
        phase = 'active';
        speedMps = (tap.alternate ? ALT_BOOST_MPS * 1.5 : SAME_BOOST_MPS * 1.4) * (input?.sprintMultiplier || 1);
        audio?.playStep?.(0.95);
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
        const drag = chargingAngle ? RUNWAY_DRAG * 0.4 : RUNWAY_DRAG;
        speedMps = Math.max(0, speedMps - drag * dt);
      }

      posM += speedMps * dt;
      runFrame += speedMps * dt * 2.25;

      if (speedMps > 1.2) {
        stepAccum += speedMps * dt;
        if (stepAccum >= 1.9) {
          stepAccum -= 1.9;
          const rx = START_X + posM * RUNWAY_PX_PER_M;
          audio?.playStep?.(0.84 + (speedMps / MAX_SPEED_MPS) * 0.42);
          createParticleBurst(particles, rx - 4, GROUND_Y, 4, PALETTE.trackLight, 38, 18);
        }
      }

      if (!chargingAngle && (actionPressed || (actionDown && posM > 2.2))) {
        chargingAngle = true;
        angleDeg = 14;
        angleDir = 1;
      }

      // Check foul arc violation before accepting throw!
      if (posM > RUNWAY_M + FOUL_TOLERANCE_M) {
        triggerFoul();
        return;
      }

      if (chargingAngle) {
        angleDeg += angleDir * ANGLE_SWEEP_SPEED * dt;
        if (angleDeg >= ANGLE_MAX_DEG) {
          angleDeg = ANGLE_MAX_DEG;
          angleDir = -1;
        } else if (angleDeg <= 16) {
          angleDeg = 16;
          angleDir = 1;
        }
        if (actionReleased || !actionDown) {
          launchJavelin();
          return;
        }
      }

      crowdExcitement += (0.26 + (speedMps / MAX_SPEED_MPS) * 0.42 - crowdExcitement) * Math.min(1, dt * 4);
    } else if (phase === 'flying') {
      flightT += dt;
      const u = clamp(flightT / flightDuration, 0, 1);

      // Smooth parabolic path across the giant stadium infield
      const prevX = javWorldX;
      const prevY = javWorldY;
      javWorldX = javStartX + (javEndX - javStartX) * u;
      const groundLerp = javStartY + (GROUND_Y - 6 - javStartY) * u;
      javAltitudePx = 4 * javApexPx * u * (1 - u);
      javWorldY = groundLerp - javAltitudePx;

      // Tangent rotation so javelin noses up on climb and pitches down into the grass!
      const dx = javWorldX - prevX;
      const dy = javWorldY - prevY;
      if (Math.abs(dx) + Math.abs(dy) > 0.05) {
        javAngleRad = Math.atan2(dy, dx);
      }

      // Wind/sparkle trail
      if (trail.length === 0 || Math.hypot(javWorldX - trail[trail.length - 1].x, javWorldY - trail[trail.length - 1].y) > 9) {
        trail.push({ x: javWorldX, y: javWorldY, life: 0.48, maxLife: 0.48 });
      }

      // Dynamic runner braking slide after release
      if (followThroughTimer > 0) {
        speedMps *= Math.max(0, 1 - dt * 4.2);
        posM = Math.min(RUNWAY_M + 0.15, posM + speedMps * dt * 0.35);
      }

      // Crowd excitement builds as the javelin passes distance milestones
      const currentDistM = (javWorldX - FOUL_ARC_X) / FIELD_PX_PER_M;
      if (currentDistM >= 70 && !crowdCrossedMilestones.m70) {
        crowdCrossedMilestones.m70 = true;
        crowdExcitement = Math.max(crowdExcitement, 0.82);
      }
      if (currentDistM >= 85 && !crowdCrossedMilestones.m85) {
        crowdCrossedMilestones.m85 = true;
        crowdExcitement = Math.max(crowdExcitement, 0.94);
        addCallout('85M+!', javWorldX, javWorldY - 22, PALETTE.gold, 9, 0.9);
      }
      if (currentDistM >= WORLD_RECORD && !crowdCrossedMilestones.mWR) {
        crowdCrossedMilestones.mWR = true;
        crowdExcitement = 1.0;
        addCallout('PAST WR!!', javWorldX, javWorldY - 26, PALETTE.gold, 10, 1.0);
      }

      if (u >= 1) {
        landJavelin();
      }
    } else if (phase === 'foul') {
      showFlagProgress = Math.min(1, showFlagProgress + dt * 4.5);
      if (posM < foulStopM) {
        posM = Math.min(foulStopM, posM + Math.max(0.7, speedMps * 0.5) * dt);
        speedMps *= Math.max(0, 1 - dt * 3.8);
      } else {
        speedMps = 0;
      }
      crowdExcitement += (0.22 - crowdExcitement) * Math.min(1, dt * 2.5);
    } else if (phase === 'result') {
      showFlagProgress = Math.min(1, showFlagProgress + dt * 4.2);
      const targetExcite = isNewWRThisAttempt ? 0.96 : measuredMark >= QUALIFY_MARK ? 0.68 : 0.3;
      crowdExcitement += (targetExcite - crowdExcitement) * Math.min(1, dt * 2.0);
    }

    // Dynamic camera panning
    let targetCamX = START_X + posM * RUNWAY_PX_PER_M - 200;
    if (phase === 'ready') {
      targetCamX = Math.max(0, START_X - 105);
    } else if (phase === 'flying') {
      // Smooth forward lookahead during epic flight across infield
      targetCamX = javWorldX - CANVAS_W * 0.36;
    } else if (phase === 'result') {
      targetCamX = javEndX - CANVAS_W * 0.54;
    } else if (phase === 'foul') {
      targetCamX = FOUL_ARC_X - CANVAS_W * 0.52;
    }
    const maxCamX = FOUL_ARC_X + MAX_FIELD_M * FIELD_PX_PER_M - CANVAS_W;
    targetCamX = clamp(targetCamX, 0, Math.max(0, maxCamX));
    camX += (targetCamX - camX) * Math.min(1, dt * (phase === 'flying' ? 7.5 : 5.8));
  }

  function render(ctx) {
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    const shakeX = shakeTimer > 0 ? Math.round((Math.random() - 0.5) * 2 * shakeMag) : 0;
    const shakeY = shakeTimer > 0 ? Math.round((Math.random() - 0.5) * 2 * shakeMag) : 0;
    const rxCam = Math.round(camX) + shakeX;

    ctx.save();
    ctx.translate(0, shakeY);

    // 1. Sky & cheering grandstand
    drawStadiumSky(ctx, rxCam, time, {});
    drawGrandstand(ctx, rxCam, time, crowdExcitement, 204);

    // 2. Lush striped green infield turf
    drawGrassField(ctx, rxCam, 204, CANVAS_H - 204, 16, FOUL_ARC_X);

    // 3. Sector fan lines radiating slightly across the infield
    const foulSX = FOUL_ARC_X - rxCam;
    if (foulSX < CANVAS_W + 60) {
      ctx.strokeStyle = 'rgba(247, 243, 227, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(Math.round(foulSX), RUNWAY_TOP_Y - 12);
      ctx.lineTo(Math.round(foulSX + MAX_FIELD_M * FIELD_PX_PER_M), 206);
      ctx.moveTo(Math.round(foulSX), RUNWAY_TOP_Y + RUNWAY_H + 12);
      ctx.lineTo(Math.round(foulSX + MAX_FIELD_M * FIELD_PX_PER_M), 342);
      ctx.stroke();
    }

    // 4. Painted distance arcs (every 10m from 20m to 110m)
    for (let m = 20; m <= 110; m += 10) {
      const arcSX = FOUL_ARC_X + m * FIELD_PX_PER_M - rxCam;
      if (arcSX < -60 || arcSX > CANVAS_W + 60) continue;
      const isQual = m === 70;
      const color = isQual ? 'rgba(255, 183, 3, 0.85)' : 'rgba(247, 243, 227, 0.55)';
      drawPaintedArc(ctx, arcSX, color, isQual ? 3 : 2, isQual);
      drawPixelText(ctx, `${m}M`, Math.round(arcSX + 16), 214, isQual ? PALETTE.scoreboardAmber : PALETTE.cream, 7, 'center', true);
      drawPixelText(ctx, `${m}M`, Math.round(arcSX + 16), 316, isQual ? PALETTE.scoreboardAmber : PALETTE.cream, 7, 'center', true);
    }

    // World Record golden arc (98.48m) + waving flag
    const wrSX = FOUL_ARC_X + WORLD_RECORD * FIELD_PX_PER_M - rxCam;
    if (wrSX > -50 && wrSX < CANVAS_W + 60) {
      drawPaintedArc(ctx, wrSX, PALETTE.gold || '#ffd166', 3, false);
      drawFlag(ctx, Math.round(wrSX + 18), 240, PALETTE.gold || '#ffd166', 'WR', time);
    }

    // 5. Tartan javelin runway
    const runwayStartSX = Math.round(START_X - 90 - rxCam);
    const runwayEndSX = Math.round(FOUL_ARC_X - rxCam);
    if (runwayEndSX > -20) {
      const rw = runwayEndSX - runwayStartSX;
      ctx.fillStyle = PALETTE.track || '#c84b31';
      ctx.fillRect(runwayStartSX, RUNWAY_TOP_Y, rw, RUNWAY_H);
      ctx.fillStyle = PALETTE.trackDark || '#9e3621';
      ctx.fillRect(runwayStartSX, RUNWAY_TOP_Y, rw, 8);
      ctx.fillRect(runwayStartSX, RUNWAY_TOP_Y + RUNWAY_H - 8, rw, 8);
      ctx.fillStyle = PALETTE.trackLight || '#da6448';
      ctx.fillRect(runwayStartSX, RUNWAY_TOP_Y + 18, rw, 12);
      ctx.fillStyle = PALETTE.laneLine || '#f7f3e3';
      ctx.fillRect(runwayStartSX, RUNWAY_TOP_Y + 2, rw, 2);
      ctx.fillRect(runwayStartSX, RUNWAY_TOP_Y + RUNWAY_H - 4, rw, 2);

      // Approach distance ticks
      for (let m = 5; m < RUNWAY_M; m += 5) {
        const mx = Math.round(FOUL_ARC_X - m * RUNWAY_PX_PER_M - rxCam);
        if (mx < -30 || mx > CANVAS_W + 30) continue;
        ctx.fillStyle = m === 5 ? PALETTE.gold : 'rgba(247,243,227,0.75)';
        ctx.fillRect(mx, RUNWAY_TOP_Y + 4, 2, 8);
        ctx.fillRect(mx, RUNWAY_TOP_Y + RUNWAY_H - 12, 2, 8);
        drawPixelText(ctx, `${m}M`, mx, RUNWAY_TOP_Y - 12, m === 5 ? PALETTE.gold : PALETTE.cream, 7, 'center', true);
      }

      // Crisp white curved foul arc
      drawPaintedArc(ctx, foulSX - 10, '#f7f3e3', 5, false);
      drawPaintedArc(ctx, foulSX - 5, '#e63946', 2, false);
      drawPixelText(ctx, 'FOUL ARC', Math.round(foulSX - 6), RUNWAY_TOP_Y + RUNWAY_H + 10, PALETTE.cream, 7, 'center', true);

      // Wind sock beside foul arc
      drawWindSock(ctx, foulSX + 18, RUNWAY_TOP_Y - 6, wind, time);
    }

    // Diegetic "HOLD SPACE!" flash approaching the foul arc
    if (phase === 'active' && !chargingAngle && posM >= RUNWAY_M - 10 && posM <= RUNWAY_M) {
      if (Math.sin(time * 14) > 0) {
        drawPixelText(ctx, 'HOLD SPACE!', Math.round(foulSX - 88), RUNWAY_TOP_Y - 26, PALETTE.gold, 8, 'center', true);
      }
    }

    // 6. Previously landed javelins stuck in the infield turf
    for (const sj of stuckJavelins) {
      const sx = sj.worldX - rxCam;
      if (sx < -60 || sx > CANVAS_W + 60) continue;
      const isCurrent = phase === 'result' && sj.attempt === attempt;
      const wobble = isCurrent && wobbleTimer > 0
        ? Math.exp(-(1.15 - wobbleTimer) * 4.2) * Math.sin((1.15 - wobbleTimer) * 38) * 0.14
        : 0;

      // Ground shadow under stuck shaft
      ctx.fillStyle = 'rgba(17, 20, 23, 0.28)';
      ctx.fillRect(Math.round(sx - 10), GROUND_Y - 1, 24, 3);

      drawJavelinSprite(ctx, sx, GROUND_Y - 14, sj.angleRad, wobble, false);

      if (!isCurrent) {
        ctx.fillStyle = sj.color;
        ctx.fillRect(Math.round(sx + 12), GROUND_Y - 22, 2, 20);
        ctx.fillRect(Math.round(sx + 14), GROUND_Y - 22, 9, 8);
        drawPixelText(ctx, `${sj.attempt}`, Math.round(sx + 18), GROUND_Y - 20, PALETTE.ink, 6, 'center', false);
      }
    }

    // 7. Referee flag on landing or foul
    if (phase === 'foul') {
      const lift = Math.round(showFlagProgress * 12);
      drawFlag(ctx, Math.round(foulSX + 8), GROUND_Y - 34 - lift, '#ff4d4d', 'FOUL', time);
    } else if (phase === 'result' && lastAttemptFlagM !== null) {
      const fx = Math.round(javEndX - rxCam + 12);
      const lift = Math.round((1 - showFlagProgress) * 16);
      drawFlag(
        ctx,
        fx,
        GROUND_Y - 4 + lift,
        isNewWRThisAttempt ? PALETTE.gold : PALETTE.cream,
        `${lastAttemptFlagM.toFixed(1)}M`,
        time
      );
    }

    // 8. Athlete sprite on the runway
    const runnerSX = Math.round(START_X + posM * RUNWAY_PX_PER_M - rxCam);
    if (runnerSX > -60 && runnerSX < CANVAS_W + 60) {
      let pose = 'idle';
      let carry = phase === 'ready' || phase === 'active' || phase === 'foul';
      let runnerFrame = runFrame;
      if (phase === 'active') {
        pose = chargingAngle ? 'throw' : 'run';
        if (chargingAngle) runnerFrame = 0.1; // cocked windup!
      } else if (phase === 'flying') {
        pose = followThroughTimer > 0 ? 'throw' : 'idle';
        if (followThroughTimer > 0) runnerFrame = 0.9; // follow-through!
      } else if (phase === 'foul') pose = stumbleTimer > 0 ? 'stumble' : 'idle';
      else if (phase === 'result') pose = cheerTimer > 0 ? 'cheer' : 'idle';

      drawRunner(ctx, runnerSX, GROUND_Y, {
        frame: runnerFrame,
        pose,
        jersey: '#e63946',
        shorts: '#1d3557',
        skin: '#d49a6a',
        hair: '#2b1d14',
        headband: PALETTE.gold || '#ffd166',
        scale: 2.5,
        facing: 1,
        angle: chargingAngle ? -0.1 : 0,
        carryJavelin: carry,
      });

      // Angle gauge next to athlete when cocked to throw
      if (phase === 'active' && chargingAngle) {
        const gx = clamp(runnerSX + 28, 72, CANVAS_W - 105);
        drawAngleGauge(ctx, gx, GROUND_Y - 40, angleDeg, OPT_MIN_DEG, OPT_MAX_DEG, clamp(speedMps / MAX_SPEED_MPS, 0, 1));
      }
    }

    // 9. Flying javelin trail, ground shadow & spinning gleaming javelin
    if (phase === 'flying') {
      for (const tr of trail) {
        const alpha = clamp(tr.life / tr.maxLife, 0, 1) * 0.58;
        ctx.fillStyle = `rgba(255, 246, 224, ${alpha.toFixed(2)})`;
        ctx.fillRect(Math.round(tr.x - rxCam - 2), Math.round(tr.y - 1), 4, 2);
      }

      const jsx = javWorldX - rxCam;
      const jsy = javWorldY;
      // Ground shadow gliding across the striped grass
      const shadowScale = clamp(1 - javAltitudePx / 260, 0.25, 0.95);
      const sw = Math.round(38 * shadowScale);
      ctx.fillStyle = `rgba(17, 20, 23, ${(0.3 * shadowScale).toFixed(2)})`;
      ctx.fillRect(Math.round(jsx - sw / 2), GROUND_Y - 2, sw, 4);

      drawJavelinSprite(ctx, jsx, jsy, javAngleRad, 0, true);

      // Live flying distance tag right under the javelin shadow
      const curM = Math.max(0, (javWorldX - FOUL_ARC_X) / FIELD_PX_PER_M);
      drawPixelText(ctx, `${curM.toFixed(1)}m`, Math.round(jsx), GROUND_Y + 8, PALETTE.cream, 7, 'center', true);
    }

    // 10. Particles & floating callouts
    drawParticles(ctx, particles, rxCam);
    for (const c of callouts) {
      drawCallout(ctx, c, rxCam);
    }

    // 11. Ready screen diegetic prompt
    if (phase === 'ready') {
      if (Math.sin(time * 5.5) > -0.2) {
        drawPixelText(ctx, 'TAP A/D OR ◄/► TO RUN UP', CANVAS_W / 2, 178, PALETTE.cream, 10, 'center', true);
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

    // 12. Bottom scoreboard bar
    ctx.fillStyle = 'rgba(17, 20, 23, 0.72)';
    ctx.fillRect(0, CANVAS_H - 22, CANVAS_W, 22);
    ctx.fillStyle = PALETTE.gold || '#ffd166';
    ctx.fillRect(0, CANVAS_H - 22, CANVAS_W, 1);

    const bestLabel = bestSoFar !== null ? `BEST ${bestSoFar.toFixed(2)}m` : 'BEST --';
    const windColor = wind >= 0 ? PALETTE.scoreboardGreen : PALETTE.scoreboardAmber;
    drawPixelText(ctx, `ATT ${attempt}/${MAX_ATTEMPTS}`, 12, CANVAS_H - 15, PALETTE.cream, 8, 'left', false);
    drawPixelText(ctx, bestLabel, 132, CANVAS_H - 15, PALETTE.gold, 8, 'left', false);
    drawPixelText(ctx, `WIND ${formatWind(wind)}`, 300, CANVAS_H - 15, windColor, 8, 'left', false);
    drawPixelText(ctx, `WR ${WORLD_RECORD.toFixed(2)}m`, CANVAS_W - 12, CANVAS_H - 15, PALETTE.cream, 8, 'right', false);

    if (flashAlpha > 0.01) {
      drawFlashOverlay(ctx, flashAlpha);
    }

    ctx.restore();
  }

  function getHudState() {
    let prompt = '';
    if (phase === 'ready') prompt = 'TAP A/D TO RUN UP';
    else if (phase === 'active') {
      prompt = chargingAngle
        ? 'RELEASE SPACE AT 34°-42°!'
        : posM > RUNWAY_M - 10
        ? 'HOLD & RELEASE SPACE!'
        : 'KEEP TAPPING A/D!';
    } else if (phase === 'flying') prompt = 'FLYING...';
    else if (phase === 'foul') prompt = attempt < MAX_ATTEMPTS ? 'FOUL! TRY AGAIN' : 'FOUL!';
    else if (phase === 'result') prompt = isNewWRThisAttempt ? 'NEW WORLD RECORD!' : `${measuredMark.toFixed(2)}m!`;

    const flyingDist = Math.max(0, (javWorldX - FOUL_ARC_X) / FIELD_PX_PER_M);
    const primaryValue =
      phase === 'result'
        ? formatResult(EVENT_ID, measuredMark, false)
        : phase === 'foul'
        ? 'FOUL'
        : phase === 'flying'
        ? `${flyingDist.toFixed(1)}m`
        : bestSoFar !== null
        ? formatResult(EVENT_ID, bestSoFar, false)
        : '--';

    const secondaryValue = chargingAngle
      ? `${Math.round(angleDeg)}°`
      : phase === 'flying' || phase === 'result'
      ? `${Math.round(releaseAngleDeg)}°`
      : formatWind(wind);

    const secondaryLabel = chargingAngle || phase === 'flying' || phase === 'result' ? 'ANGLE' : 'WIND';
    const progress =
      phase === 'flying' || phase === 'result'
        ? clamp(0.35 + (flyingDist / 105) * 0.65, 0, 1)
        : clamp((posM / RUNWAY_M) * 0.35, 0, 0.35);

    return {
      phase,
      primaryLabel: phase === 'result' || phase === 'foul' ? 'MARK' : bestSoFar !== null ? 'BEST' : 'MARK',
      primaryValue,
      secondaryLabel,
      secondaryValue,
      prompt,
      speedRatio: clamp(speedMps / MAX_SPEED_MPS, 0, 1),
      wind,
      progress,
      attempt,
      maxAttempts: MAX_ATTEMPTS,
    };
  }

  function getResult() {
    return currentResult;
  }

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
