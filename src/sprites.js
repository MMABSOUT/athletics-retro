// Crisp 1984 retro Olympic pixel-art canvas drawing helpers (640x360 logical resolution).

import { CANVAS_W, CANVAS_H, PALETTE } from './constants.js';

const FONT_STACK = "'Press Start 2P', 'Silkscreen', ui-monospace, monospace";

function i(n) {
  return Math.round(n);
}

function posMod(a, b) {
  return ((a % b) + b) % b;
}

// Deterministic pseudo-random helper for stable crowd/cloud layouts.
function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function prep(ctx) {
  ctx.imageSmoothingEnabled = false;
}

function rect(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(i(x), i(y), i(w), i(h));
}

export function drawStadiumSky(ctx, camX = 0, time = 0, opts = {}) {
  prep(ctx);
  const horizonY = opts.horizonY ?? 150;

  // Stepped retro sky bands (warm 1984 LA Olympics golden afternoon)
  const bands = [
    { h: 24, c: PALETTE.skyTop },
    { h: 22, c: '#29609e' },
    { h: 22, c: '#3976b4' },
    { h: 22, c: PALETTE.skyMid },
    { h: 20, c: '#7fb0d4' },
    { h: 18, c: '#c9b898' },
    { h: horizonY - 128 > 14 ? horizonY - 128 : 28, c: PALETTE.skyHorizon },
  ];

  let y = 0;
  for (const b of bands) {
    rect(ctx, 0, y, CANVAS_W, b.h + 1, b.c);
    y += b.h;
  }
  if (y < CANVAS_H) {
    rect(ctx, 0, y, CANVAS_W, CANVAS_H - y, PALETTE.skyHorizon);
  }

  // Pixel sun with stepped retro halo
  const sunX = i(opts.sunX ?? 516 - (camX * 0.015) % 40);
  const sunY = i(opts.sunY ?? 58);
  rect(ctx, sunX - 24, sunY - 16, 48, 32, 'rgba(255, 232, 158, 0.22)');
  rect(ctx, sunX - 18, sunY - 22, 36, 44, 'rgba(255, 232, 158, 0.22)');
  rect(ctx, sunX - 14, sunY - 10, 28, 20, PALETTE.sun);
  rect(ctx, sunX - 10, sunY - 14, 20, 28, PALETTE.sun);
  rect(ctx, sunX - 8, sunY - 8, 16, 16, '#fff7d6');

  // Crisp parallax pixel clouds
  const cloudPeriod = 760;
  const clouds = [
    { x: 60, y: 28, w: 68, h: 12 },
    { x: 210, y: 48, w: 54, h: 10 },
    { x: 365, y: 24, w: 80, h: 14 },
    { x: 560, y: 42, w: 60, h: 10 },
    { x: 680, y: 30, w: 46, h: 9 },
  ];
  const drift = time * 4 + camX * 0.05;
  for (const c of clouds) {
    const cx = i(posMod(c.x - drift, cloudPeriod) - 80);
    const cy = c.y;
    rect(ctx, cx, cy + 4, c.w, c.h, '#f7e5be');
    rect(ctx, cx + 6, cy + 1, c.w - 14, c.h, PALETTE.skyCloud);
    rect(ctx, cx + Math.floor(c.w * 0.28), cy - 4, Math.floor(c.w * 0.42), 8, PALETTE.skyCloud);
    rect(ctx, cx + 2, cy + c.h + 1, c.w - 4, 3, '#e7c995');
  }

  // Distant San Gabriel-inspired pixel mountain ridge
  const mBase = horizonY - 22;
  const mScroll = camX * 0.08;
  for (let x = 0; x < CANVAS_W; x += 8) {
    const wx = Math.floor((x + mScroll) / 8);
    const h = 14 + Math.floor((Math.sin(wx * 0.16) * 0.5 + 0.5) * 18 + (Math.cos(wx * 0.37) * 0.5 + 0.5) * 8);
    rect(ctx, x, mBase - h, 8, h + 24, '#5a6e94');
    if (h > 30) {
      rect(ctx, x, mBase - h, 8, 4, '#7d92b8');
    }
  }

  // Midground palm silhouettes / stadium cypresses
  const pPeriod = 96;
  const pOffset = posMod(camX * 0.16, pPeriod);
  for (let x = -pOffset; x < CANVAS_W + pPeriod; x += pPeriod) {
    const px = i(x + 22);
    rect(ctx, px, mBase - 22, 3, 24, '#2d4558');
    rect(ctx, px - 7, mBase - 25, 17, 4, '#2a5a4d');
    rect(ctx, px - 4, mBase - 28, 11, 4, '#36735f');
  }
}

export function drawGrandstand(ctx, camX = 0, time = 0, excitement = 0.2, yBottom = 204) {
  prep(ctx);
  const exc = Math.max(0, Math.min(1, excitement));
  const roofY = yBottom - 84;
  const wallTopY = yBottom - 20;

  // Far concrete back wall
  rect(ctx, 0, roofY + 8, CANVAS_W, yBottom - roofY - 8, '#28303b');

  // Stadium roof fascia with 1984 Olympic colorful horizontal stripes
  rect(ctx, 0, roofY, CANVAS_W, 12, '#3d4652');
  rect(ctx, 0, roofY, CANVAS_W, 3, '#616d7d');
  rect(ctx, 0, roofY + 9, CANVAS_W, 3, '#1f252d');

  // Retro roof color bunting flags
  const flagSpacing = 26;
  const flagOff = posMod(camX * 0.35, flagSpacing);
  const buntingColors = ['#e63946', '#ffd166', '#2a9d8f', '#f4a261', '#f7f3e3'];
  let fIdx = Math.floor((camX * 0.35) / flagSpacing);
  for (let x = -flagOff; x < CANVAS_W + flagSpacing; x += flagSpacing) {
    const col = buntingColors[posMod(fIdx, buntingColors.length)];
    const wave = Math.round(Math.sin(time * 4 + fIdx * 0.9) * 1.2);
    rect(ctx, x, roofY + 11, 18, 5, col);
    rect(ctx, x + 3, roofY + 16 + wave, 12, 4, col);
    rect(ctx, x + 7, roofY + 20 + wave, 5, 3, col);
    fIdx++;
  }

  // Tall stadium floodlight towers
  const towerPeriod = 260;
  const tOff = posMod(camX * 0.35, towerPeriod);
  for (let x = -tOff + 70; x < CANVAS_W + towerPeriod; x += towerPeriod) {
    const tx = i(x);
    rect(ctx, tx - 2, roofY - 36, 4, 38, '#556170');
    rect(ctx, tx - 14, roofY - 46, 28, 12, '#2a323d');
    rect(ctx, tx - 12, roofY - 44, 24, 8, '#171c22');
    for (let lx = -10; lx <= 8; lx += 6) {
      for (let ly = -43; ly <= -39; ly += 4) {
        rect(ctx, tx + lx, roofY + ly, 4, 3, '#fff8dc');
      }
    }
    // Subtle warm glow under lights
    rect(ctx, tx - 16, roofY - 34, 32, 8, 'rgba(255, 246, 200, 0.12)');
  }

  // Tiered concrete seating rows
  const tiers = 5;
  const tierH = 10;
  const seatTop = roofY + 20;
  const crowdScroll = camX * 0.42;

  for (let row = 0; row < tiers; row++) {
    const ry = seatTop + row * tierH;
    rect(ctx, 0, ry, CANVAS_W, tierH, row % 2 === 0 ? '#2f3742' : '#252c36');
    rect(ctx, 0, ry + tierH - 2, CANVAS_W, 2, PALETTE.crowdDark);

    // Animated spectators per seat column
    const step = 8;
    const startCol = Math.floor(crowdScroll / step) - 1;
    const cols = Math.ceil(CANVAS_W / step) + 2;
    for (let k = 0; k < cols; k++) {
      const col = startCol + k;
      // Leave periodic stair aisles
      if (posMod(col, 24) === 0 || posMod(col, 24) === 1) {
        rect(ctx, col * step - crowdScroll, ry, step, tierH, '#515c6b');
        continue;
      }

      const seed = hash(col * 17.3 + row * 91.7);
      if (seed < 0.08) continue; // occasional empty seat

      const sx = i(col * step - crowdScroll);
      const shirt = PALETTE.crowdColors[Math.floor(hash(col * 3.1 + row * 13.7) * PALETTE.crowdColors.length)];
      const skin = hash(col * 7.7 + row * 2.9) > 0.45 ? '#e0ac69' : '#8d5524';
      const freq = 5 + exc * 10 + seed * 3;
      const bounceAmp = 0.6 + exc * 2.8;
      const bounce = seed < 0.35 + exc * 0.65 ? Math.max(0, Math.round(Math.sin(time * freq + seed * 20) * bounceAmp)) : 0;

      // Body + head
      rect(ctx, sx + 1, ry + 4 - bounce, 6, 5, shirt);
      rect(ctx, sx + 2, ry + 1 - bounce, 4, 3, skin);
      // Raised cheering arms when excited
      if (exc > 0.35 && Math.sin(time * (freq + 2) + seed * 15) > 0.25 - exc * 0.5) {
        rect(ctx, sx, ry - bounce, 1, 4, skin);
        rect(ctx, sx + 7, ry - bounce, 1, 4, skin);
      }
    }
  }

  // Stadium inner perimeter wall & retro sponsor/event banners
  rect(ctx, 0, wallTopY, CANVAS_W, 20, '#d8d2c3');
  rect(ctx, 0, wallTopY, CANVAS_W, 3, '#f7f3e3');
  rect(ctx, 0, wallTopY + 17, CANVAS_W, 3, '#9d9789');

  // Repeating Olympic color blocks & crisp marquee plates on wall
  const panelW = 128;
  const pOff = posMod(camX * 0.6, panelW);
  let pIdx = Math.floor((camX * 0.6) / panelW);
  for (let x = -pOff; x < CANVAS_W + panelW; x += panelW) {
    const px = i(x);
    const kind = posMod(pIdx, 3);
    if (kind === 0) {
      rect(ctx, px + 6, wallTopY + 4, 116, 12, '#1d3557');
      drawPixelText(ctx, "ATHLETICS '84", px + 64, wallTopY + 6, PALETTE.gold, 8, 'center', false);
    } else if (kind === 1) {
      rect(ctx, px + 6, wallTopY + 4, 116, 12, PALETTE.track);
      rect(ctx, px + 10, wallTopY + 6, 108, 2, PALETTE.gold);
      rect(ctx, px + 10, wallTopY + 12, 108, 2, PALETTE.cream);
    } else {
      rect(ctx, px + 6, wallTopY + 4, 116, 12, '#155e59');
      drawPixelText(ctx, 'WORLD GAMES', px + 64, wallTopY + 6, PALETTE.cream, 8, 'center', false);
    }
    pIdx++;
  }
}

export function drawTrackSurface(ctx, camX = 0, opts = {}) {
  prep(ctx);
  const {
    topY = 204,
    laneCount = 4,
    laneH = 28,
    meterScale = 22,
    startX = 120,
    finishMeter = 100,
    showMarkers = true,
    worldRecordMeter = null,
  } = opts;

  const trackH = laneCount * laneH;

  // Inner concrete apron / curb between wall and lane 0
  rect(ctx, 0, topY, CANVAS_W, 4, '#c7c1b4');
  rect(ctx, 0, topY + 4, CANVAS_W, 2, '#69665e');

  const lanesTop = topY + 6;
  for (let lane = 0; lane < laneCount; lane++) {
    const ly = lanesTop + lane * laneH;
    const baseColor = lane % 2 === 0 ? PALETTE.track : PALETTE.trackDark;
    rect(ctx, 0, ly, CANVAS_W, laneH, baseColor);
    // Subtle sunlit sheen strip inside each lane
    rect(ctx, 0, ly + 4, CANVAS_W, 3, PALETTE.trackLight);
    // Crisp white lane divider line
    rect(ctx, 0, ly, CANVAS_W, 2, PALETTE.laneLine);
  }
  // Bottom white border line
  rect(ctx, 0, lanesTop + trackH, CANVAS_W, 2, PALETTE.laneLine);

  // Subtle tartan rubber grain texture scrolling with camera
  const grainOff = posMod(camX, 32);
  for (let x = -grainOff; x < CANVAS_W + 32; x += 32) {
    for (let lane = 0; lane < laneCount; lane++) {
      const ly = lanesTop + lane * laneH;
      rect(ctx, x + (lane * 7) % 24, ly + 12, 2, 2, 'rgba(0,0,0,0.12)');
      rect(ctx, x + (lane * 13 + 9) % 24, ly + 20, 2, 1, 'rgba(255,255,255,0.1)');
    }
  }

  // Remaining foreground turf below the track
  const belowY = lanesTop + trackH + 2;
  if (belowY < CANVAS_H) {
    rect(ctx, 0, belowY, CANVAS_W, CANVAS_H - belowY, PALETTE.grass);
    const stripeOff = posMod(camX, 48);
    for (let x = -stripeOff; x < CANVAS_W + 48; x += 48) {
      rect(ctx, x, belowY, 24, CANVAS_H - belowY, PALETTE.grassStripe);
    }
    rect(ctx, 0, belowY, CANVAS_W, 3, '#22592c');
  }

  // Starting line at meter 0
  const zeroX = i(startX - camX);
  if (zeroX >= -8 && zeroX <= CANVAS_W + 8) {
    rect(ctx, zeroX - 2, lanesTop, 4, trackH + 2, PALETTE.cream);
  }

  // Meter distance markers every 10m
  if (showMarkers && meterScale > 0) {
    for (let m = 10; m <= finishMeter; m += 10) {
      const mx = i(startX + m * meterScale - camX);
      if (mx < -40 || mx > CANVAS_W + 40) continue;
      rect(ctx, mx - 1, lanesTop, 2, trackH + 2, 'rgba(247, 243, 227, 0.35)');
      if (m < finishMeter) {
        // Painted ground marker plaque along bottom grass edge
        rect(ctx, mx - 14, belowY + 5, 28, 12, '#1d3557');
        rect(ctx, mx - 13, belowY + 6, 26, 10, PALETTE.scoreboard);
        drawPixelText(ctx, `${m}M`, mx, belowY + 7, PALETTE.cream, 7, 'center', false);
      }
    }
  }

  // Optional World Record gold reference line
  if (worldRecordMeter !== null && Number.isFinite(worldRecordMeter) && meterScale > 0) {
    const wrX = i(startX + worldRecordMeter * meterScale - camX);
    if (wrX >= -30 && wrX <= CANVAS_W + 30) {
      for (let y = lanesTop; y < lanesTop + trackH; y += 8) {
        rect(ctx, wrX - 1, y, 3, 5, PALETTE.gold);
      }
      rect(ctx, wrX - 14, topY - 12, 28, 11, PALETTE.scoreboard);
      drawPixelText(ctx, 'WR', wrX, topY - 10, PALETTE.gold, 7, 'center', false);
    }
  }

  // Checkered finish line + vertical finish poles
  if (finishMeter !== null && finishMeter > 0 && meterScale > 0) {
    const fx = i(startX + finishMeter * meterScale - camX);
    if (fx >= -20 && fx <= CANVAS_W + 20) {
      const sq = 4;
      for (let row = 0; row * sq < trackH; row++) {
        for (let col = 0; col < 2; col++) {
          const isWhite = (row + col) % 2 === 0;
          rect(ctx, fx - 4 + col * sq, lanesTop + row * sq, sq, Math.min(sq, trackH - row * sq), isWhite ? PALETTE.cream : PALETTE.ink);
        }
      }
      // Small crimson checkered post on top and bottom edges
      rect(ctx, fx - 2, lanesTop - 16, 4, 16, PALETTE.cream);
      rect(ctx, fx - 2, lanesTop - 16, 4, 4, '#e63946');
      rect(ctx, fx - 2, lanesTop + trackH, 4, 14, PALETTE.cream);
      rect(ctx, fx - 2, lanesTop + trackH + 10, 4, 4, '#e63946');
    }
  }
}

export function drawGrassField(ctx, camX = 0, topY = 204, h = 156, meterScale = 6, startX = 120) {
  prep(ctx);
  // Concrete curb along top edge
  rect(ctx, 0, topY, CANVAS_W, 4, '#d1cbbd');
  rect(ctx, 0, topY + 4, CANVAS_W, 2, '#69665e');

  const fieldY = topY + 6;
  const fieldH = Math.max(0, h - 6);
  rect(ctx, 0, fieldY, CANVAS_W, fieldH, PALETTE.grass);

  // Mowed vertical turf stripes anchored to world coordinates
  const stripeW = Math.max(16, Math.round(meterScale * 5));
  const stripeOff = posMod(camX - startX, stripeW * 2);
  for (let x = -stripeOff; x < CANVAS_W + stripeW * 2; x += stripeW * 2) {
    rect(ctx, x, fieldY, stripeW, fieldH, PALETTE.grassStripe);
  }

  // Slight sunlit horizon band near curb
  rect(ctx, 0, fieldY, CANVAS_W, 12, 'rgba(255, 255, 220, 0.08)');

  // Pixel grass tufts
  const tuftOff = posMod(camX, 40);
  for (let x = -tuftOff; x < CANVAS_W + 40; x += 40) {
    const col = Math.floor((x + camX) / 40);
    const ty = fieldY + 18 + Math.floor(hash(col * 5.7) * Math.max(10, fieldH - 36));
    rect(ctx, x + 6, ty, 3, 2, PALETTE.grassLight);
    rect(ctx, x + 22, fieldY + 12 + Math.floor(hash(col * 11.3) * Math.max(10, fieldH - 28)), 2, 2, '#286431');
  }
}

export function drawRunner(ctx, x, y, opts = {}) {
  prep(ctx);
  const {
    frame = 0,
    pose = 'idle',
    jersey = '#e63946',
    shorts = '#1d3557',
    skin = '#d49a6a',
    hair = '#2b1d14',
    scale = 2,
    facing = 1,
    angle = 0,
    carryJavelin = false,
    headband = '#ffd166',
  } = opts;

  const s = scale;
  const f = frame;

  // Ground shadow beneath feet (skip when rotated sharply mid-air? No, keep subtle grounding)
  const isAirborne = pose === 'jump' || pose === 'hurdle';
  const shadowW = isAirborne ? 14 * s : 12 * s;
  ctx.fillStyle = isAirborne ? 'rgba(0,0,0,0.18)' : 'rgba(0,0,0,0.32)';
  ctx.fillRect(i(x - shadowW * 0.5), i(y - s), i(shadowW), i(Math.max(2, s * 1.5)));

  ctx.save();
  ctx.translate(i(x), i(y));
  if (facing < 0) ctx.scale(-1, 1);
  if (angle !== 0) {
    ctx.translate(0, -12 * s);
    ctx.rotate(angle);
    ctx.translate(0, 12 * s);
  }

  // Color helpers for back-limb depth separation
  const skinDark = '#b07b50';
  const shoeColor = '#f7f3e3';
  const shoeSole = '#1d3557';

  // Helper to draw a jointed limb segment as crisp pixel blocks
  const drawLimb = (x1, y1, x2, y2, w, color) => {
    const steps = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / (s * 0.85)));
    ctx.fillStyle = color;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const px = i(x1 + (x2 - x1) * t - w * 0.5);
      const py = i(y1 + (y2 - y1) * t - w * 0.5);
      ctx.fillRect(px, py, i(w), i(w));
    }
  };

  // Pose joint coordinates in pixel units relative to feet (0, 0), multiplied by s
  let bobY = 0;
  let leanX = 1;
  let hip = [0, -10];
  let shoulder = [1, -18];
  let head = [2, -23];

  // Legs: [kneeX, kneeY, footX, footY]
  let fLeg = [1, -5, 1, -1];
  let bLeg = [-1, -5, -2, -1];
  // Arms: [elbowX, elbowY, handX, handY]
  let fArm = [2, -14, 4, -11];
  let bArm = [-2, -14, -1, -11];

  if (pose === 'idle') {
    const breath = Math.sin(f * 0.12) * 0.4;
    bobY = breath;
    shoulder = [0, -18 + breath];
    head = [1, -23 + breath];
    fLeg = [2, -5, 2, -1];
    bLeg = [-2, -5, -2, -1];
    fArm = [2, -14 + breath, 3, -10 + breath];
    bArm = [-2, -14 + breath, -3, -10 + breath];
  } else if (pose === 'set') {
    // Low sprinter crouch in starting blocks
    hip = [-4, -9];
    shoulder = [4, -13];
    head = [7, -16];
    leanX = 4;
    fLeg = [1, -5, -1, -1];
    bLeg = [-3, -3, -7, -1];
    fArm = [5, -7, 7, -1];
    bArm = [3, -7, 4, -1];
  } else if (pose === 'run') {
    const p = f * 0.65;
    const stride = Math.sin(p);
    bobY = -Math.abs(Math.cos(p)) * 1.6;
    leanX = 2.5;
    hip = [0, -10 + bobY];
    shoulder = [2.5, -18 + bobY];
    head = [4, -23 + bobY];

    // Front leg
    const fkX = stride * 5.2;
    const fkY = -5.5 - Math.max(0, stride) * 2.2 + bobY;
    const ffX = stride * 7.2 - (stride < 0 ? 1.5 : 0);
    const ffY = -1.2 - Math.abs(Math.min(0, stride)) * 2.5 - Math.max(0, stride) * 0.8;
    fLeg = [fkX, fkY, ffX, ffY];

    // Back leg (opposite phase)
    const bs = -stride;
    const bkX = bs * 5.2;
    const bkY = -5.5 - Math.max(0, bs) * 2.2 + bobY;
    const bfX = bs * 7.2 - (bs < 0 ? 1.5 : 0);
    const bfY = -1.2 - Math.abs(Math.min(0, bs)) * 2.5 - Math.max(0, bs) * 0.8;
    bLeg = [bkX, bkY, bfX, bfY];

    // Pumping arms opposite legs
    const fa = -stride;
    fArm = [2 + fa * 3.5, -14 + bobY, 4 + fa * 5.2, -16 + Math.abs(fa) * 2 + bobY];
    const ba = stride;
    bArm = [1 + ba * 3.5, -14 + bobY, 2 + ba * 5.0, -16 + Math.abs(ba) * 2 + bobY];
  } else if (pose === 'jump') {
    // Dynamic long-jump sail pose: legs reaching forward, torso slight lean, arms up/forward
    hip = [-1, -11];
    shoulder = [1, -19];
    head = [3, -24];
    fLeg = [5, -8, 9, -6];
    bLeg = [2, -6, 6, -4];
    fArm = [4, -18, 8, -21];
    bArm = [-2, -19, -5, -23];
  } else if (pose === 'hurdle') {
    // Lead leg extended flat forward, trail leg bent high to side, deep forward torso lean
    hip = [-1, -11];
    shoulder = [4, -17];
    head = [6, -21];
    fLeg = [6, -11, 11, -11];
    bLeg = [-5, -8, -9, -11];
    fArm = [7, -15, 11, -14];
    bArm = [-2, -16, -6, -13];
  } else if (pose === 'stumble') {
    // Arms flailing, torso knocked backward, off-balance stride
    const wobble = Math.sin(f * 1.4) * 1.5;
    hip = [0, -10];
    shoulder = [-2.5 + wobble * 0.4, -17];
    head = [-4 + wobble * 0.6, -22];
    fLeg = [4, -6, 6, -2];
    bLeg = [-4, -6, -7, -1];
    fArm = [3, -20, 7, -23];
    bArm = [-5, -19, -9, -22];
  } else if (pose === 'throw') {
    // Cocked windup or explosive follow-through controlled by frame (0..1+)
    const t = Math.max(0, Math.min(1, f));
    if (t < 0.5) {
      hip = [-1, -10];
      shoulder = [-2, -18];
      head = [-1, -23];
      fLeg = [3, -5, 6, -1];
      bLeg = [-4, -5, -6, -1];
      fArm = [4, -18, 8, -19];
      bArm = [-6, -19, -10, -19];
    } else {
      hip = [1, -10];
      shoulder = [4, -17];
      head = [6, -22];
      fLeg = [4, -5, 5, -1];
      bLeg = [-3, -6, -8, -3];
      fArm = [8, -21, 11, -24];
      bArm = [-2, -14, -5, -12];
    }
  } else if (pose === 'cheer') {
    // Victory V-arms + joyful hop
    const hop = Math.max(0, Math.sin(f * 0.35)) * 2.5;
    hip = [0, -10 - hop];
    shoulder = [0, -18 - hop];
    head = [0, -23 - hop];
    fLeg = [2, -5 - hop, 3, -1 - hop];
    bLeg = [-2, -5 - hop, -3, -1 - hop];
    fArm = [4, -22 - hop, 6, -26 - hop];
    bArm = [-4, -22 - hop, -6, -26 - hop];
  }

  // Back arm
  drawLimb(shoulder[0] * s, shoulder[1] * s, bArm[0] * s, bArm[1] * s, 2.2 * s, skinDark);
  drawLimb(bArm[0] * s, bArm[1] * s, bArm[2] * s, bArm[3] * s, 2.0 * s, skinDark);

  // Back leg + shoe
  drawLimb(hip[0] * s, hip[1] * s, bLeg[0] * s, bLeg[1] * s, 2.6 * s, shorts);
  drawLimb(bLeg[0] * s, bLeg[1] * s, bLeg[2] * s, bLeg[3] * s, 2.2 * s, skinDark);
  rect(ctx, (bLeg[2] - 1) * s, (bLeg[3] - 0.5) * s, 4 * s, 1.8 * s, shoeColor);
  rect(ctx, (bLeg[2] - 1) * s, (bLeg[3] + 0.8) * s, 4 * s, 0.9 * s, shoeSole);

  // Torso (jersey + trim stripe + shorts)
  const tx = (hip[0] + shoulder[0]) * 0.5;
  const ty = (hip[1] + shoulder[1]) * 0.5;
  rect(ctx, (tx - 3.2) * s, (ty - 4.2) * s, 6.4 * s, 6.2 * s, jersey);
  rect(ctx, (tx - 3.2) * s, (ty - 1.2) * s, 6.4 * s, 1.2 * s, headband);
  // Shorts
  rect(ctx, (hip[0] - 3.3) * s, (hip[1] - 2.0) * s, 6.6 * s, 3.6 * s, shorts);

  // Front leg + shoe
  drawLimb(hip[0] * s, hip[1] * s, fLeg[0] * s, fLeg[1] * s, 2.8 * s, shorts);
  drawLimb(fLeg[0] * s, fLeg[1] * s, fLeg[2] * s, fLeg[3] * s, 2.4 * s, skin);
  rect(ctx, (fLeg[2] - 1) * s, (fLeg[3] - 0.5) * s, 4.2 * s, 1.8 * s, shoeColor);
  rect(ctx, (fLeg[2] - 1) * s, (fLeg[3] + 0.8) * s, 4.2 * s, 0.9 * s, shoeSole);

  // Head + hair + headband + fluttering tails
  const hx = head[0] * s;
  const hy = head[1] * s;
  rect(ctx, hx - 2.8 * s, hy - 2.6 * s, 5.6 * s, 5.2 * s, skin);
  // Hair cap
  rect(ctx, hx - 3.0 * s, hy - 3.2 * s, 5.8 * s, 2.1 * s, hair);
  rect(ctx, hx - 3.2 * s, hy - 1.8 * s, 1.6 * s, 2.4 * s, hair);
  // Eye pixel
  rect(ctx, hx + 1.2 * s, hy - 0.2 * s, 1.1 * s, 1.1 * s, PALETTE.ink);
  // Headband
  rect(ctx, hx - 3.0 * s, hy - 1.4 * s, 6.0 * s, 1.2 * s, headband);
  // Animated headband tails trailing behind
  const tailWave = Math.sin(f * 0.9 + (pose === 'run' ? 0 : 0.4)) * 1.4;
  rect(ctx, hx - 5.2 * s, hy - 1.1 * s + tailWave * s * 0.3, 2.4 * s, 1.0 * s, headband);
  rect(ctx, hx - 7.0 * s, hy - 0.5 * s + tailWave * s * 0.7, 2.0 * s, 0.9 * s, headband);

  // Optional javelin carried over shoulder
  if (carryJavelin) {
    ctx.save();
    ctx.translate(shoulder[0] * s, (shoulder[1] - 2.5) * s);
    const javAng = pose === 'throw' ? -0.45 : -0.1;
    ctx.rotate(javAng);
    rect(ctx, -18 * s, -0.6 * s, 36 * s, 1.2 * s, '#dce3ea');
    rect(ctx, -3 * s, -0.9 * s, 6 * s, 1.8 * s, '#e63946');
    rect(ctx, 18 * s, -0.8 * s, 4 * s, 1.6 * s, '#9aa5b1');
    rect(ctx, 21 * s, -0.4 * s, 2 * s, 0.8 * s, '#ffffff');
    ctx.restore();
  }

  // Front arm
  drawLimb(shoulder[0] * s, shoulder[1] * s, fArm[0] * s, fArm[1] * s, 2.4 * s, skin);
  drawLimb(fArm[0] * s, fArm[1] * s, fArm[2] * s, fArm[3] * s, 2.2 * s, skin);

  // Extra pixel shoulder accent for jersey crispness
  rect(ctx, (shoulder[0] - 1.4) * s, (shoulder[1] - 1.2) * s, 2.8 * s, 2.2 * s, jersey);

  // Tiny subtle reference to leanX so lint stays clean
  void leanX;

  ctx.restore();
}

export function drawHurdle(ctx, x, y, knocked = false, knockAngle = 0) {
  prep(ctx);
  ctx.save();
  ctx.translate(i(x), i(y));
  const ang = knocked ? (knockAngle !== 0 ? knockAngle : 1.25) : 0;
  ctx.rotate(ang);

  // Ground shadow
  if (!knocked) {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(-12, -2, 24, 4);
  }

  // Steel base foot (L-frame)
  ctx.scale(1.25, 1.25);
  rect(ctx, -10, -3, 18, 3, '#c8d0d8');
  rect(ctx, -10, -3, 4, 3, '#52606d');

  // Vertical support strut
  rect(ctx, -2, -29, 3, 27, '#cbd2d9');
  rect(ctx, -1, -29, 1, 27, '#f5f7fa');

  // Top crossbar with classic red & white hurdle stripes
  rect(ctx, -6, -32, 12, 6, PALETTE.cream);
  rect(ctx, -6, -32, 3, 6, '#e63946');
  rect(ctx, 0, -32, 3, 6, '#e63946');
  rect(ctx, -6, -32, 12, 1, '#ffffff');
  rect(ctx, -6, -27, 12, 1, '#adb5bd');

  ctx.restore();
}

export function drawFlag(ctx, x, y, color = '#ffd166', label = '', time = 0) {
  prep(ctx);
  const px = i(x);
  const py = i(y);
  ctx.save();
  ctx.translate(px, py);
  ctx.scale(1.4, 1.4);
  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.26)';
  ctx.fillRect(-4, -1, 10, 3);
  // Pole
  rect(ctx, -1, -28, 2, 28, PALETTE.cream);
  rect(ctx, -2, -30, 4, 3, PALETTE.gold);

  // Fluttering pennant
  const w1 = Math.round(Math.sin(time * 7) * 1.2);
  const w2 = Math.round(Math.sin(time * 7 - 1.2) * 1.8);
  rect(ctx, 1, -28, 6, 10, color);
  rect(ctx, 7, -27 + w1, 6, 8, color);
  rect(ctx, 13, -26 + w2, 4, 5, color);

  if (label) {
    rect(ctx, -16, -43, 32, 11, PALETTE.scoreboard);
    drawPixelText(ctx, label, 0, -41, color, 7, 'center', false);
  }
  ctx.restore();
}

export function createParticleBurst(list, x, y, count, color, speed = 80, upBias = 60) {
  if (!Array.isArray(list)) return;
  const colors = Array.isArray(color) ? color : [color];
  for (let k = 0; k < count; k++) {
    const angle = Math.random() * Math.PI * 2;
    const spd = speed * (0.35 + Math.random() * 0.85);
    const life = 0.25 + Math.random() * 0.45;
    list.push({
      x,
      y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd - upBias * (0.4 + Math.random() * 0.8),
      size: 2 + Math.floor(Math.random() * 3),
      color: colors[Math.floor(Math.random() * colors.length)],
      life,
      maxLife: life,
    });
  }
}

export function updateParticles(list, dt, gravity = 280) {
  if (!Array.isArray(list)) return;
  for (let k = list.length - 1; k >= 0; k--) {
    const p = list[k];
    p.life -= dt;
    if (p.life <= 0) {
      list.splice(k, 1);
      continue;
    }
    p.vy += gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
}

export function drawParticles(ctx, particles, camX = 0) {
  if (!Array.isArray(particles)) return;
  prep(ctx);
  for (let k = 0; k < particles.length; k++) {
    const p = particles[k];
    const alpha = Math.max(0, Math.min(1, p.life / (p.maxLife || 0.4)));
    ctx.globalAlpha = alpha;
    rect(ctx, p.x - camX - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size, p.color);
  }
  ctx.globalAlpha = 1;
}

export function drawPixelText(ctx, text, x, y, color = '#f7f3e3', size = 10, align = 'left', shadow = true) {
  prep(ctx);
  ctx.font = `bold ${i(size)}px ${FONT_STACK}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  const tx = i(x);
  const ty = i(y);
  if (shadow) {
    ctx.fillStyle = PALETTE.ink;
    ctx.fillText(String(text), tx + 1, ty + 1);
    if (size >= 14) {
      ctx.fillText(String(text), tx + 2, ty + 2);
    }
  }
  ctx.fillStyle = color;
  ctx.fillText(String(text), tx, ty);
}

export function drawAngleGauge(ctx, x, y, angleDeg, optimalMin = 36, optimalMax = 44, power = 1) {
  prep(ctx);
  const cx = i(x);
  const cy = i(y);
  const r = 38;
  const clampedAngle = Math.max(0, Math.min(90, angleDeg));
  const clampedPower = Math.max(0, Math.min(1, power));

  // Beveled dark housing quadrant
  ctx.fillStyle = 'rgba(21, 28, 32, 0.88)';
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, r + 6, -Math.PI * 0.5, 0, false);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = PALETTE.cream;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 6, -Math.PI * 0.5, 0, false);
  ctx.lineTo(cx, cy);
  ctx.closePath();
  ctx.stroke();

  // Base arc
  ctx.strokeStyle = '#47545c';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 2, -Math.PI * 0.5, 0, false);
  ctx.stroke();

  // Optimal sweet-spot emerald band
  const optStart = (-optimalMax * Math.PI) / 180;
  const optEnd = (-optimalMin * Math.PI) / 180;
  ctx.strokeStyle = PALETTE.scoreboardGreen;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 2, optStart, optEnd, false);
  ctx.stroke();

  // Power arc inside gauge
  if (clampedPower > 0) {
    ctx.strokeStyle = clampedPower > 0.82 ? PALETTE.gold : PALETTE.scoreboardAmber;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 11, 0, -Math.PI * 0.5 * clampedPower, true);
    ctx.stroke();
  }

  // Animated needle
  const rad = (-clampedAngle * Math.PI) / 180;
  const nx = cx + Math.cos(rad) * (r + 1);
  const ny = cy + Math.sin(rad) * (r + 1);
  const inSweet = clampedAngle >= optimalMin && clampedAngle <= optimalMax;
  ctx.strokeStyle = inSweet ? PALETTE.scoreboardGreen : PALETTE.scoreboardAmber;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(i(nx), i(ny));
  ctx.stroke();

  // Pivot cap
  rect(ctx, cx - 3, cy - 3, 6, 6, PALETTE.cream);

  // Degree readout badge
  drawPixelText(
    ctx,
    `${Math.round(clampedAngle)}°`,
    cx + 2,
    cy - r - 18,
    inSweet ? PALETTE.scoreboardGreen : PALETTE.gold,
    9,
    'left',
    true
  );
}

export function drawPowerMeter(ctx, x, y, w, h, ratio, label = 'SPEED') {
  prep(ctx);
  const px = i(x);
  const py = i(y);
  const pw = i(w);
  const ph = i(h);
  const clamped = Math.max(0, Math.min(1, ratio));

  if (label) {
    drawPixelText(ctx, label, px, py - 10, PALETTE.cream, 7, 'left', true);
  }

  // Frame
  rect(ctx, px - 2, py - 2, pw + 4, ph + 4, PALETTE.cream);
  rect(ctx, px, py, pw, ph, PALETTE.scoreboard);

  // Segmented retro LED bars
  const segCount = Math.max(6, Math.floor(pw / 8));
  const gap = 2;
  const segW = Math.max(2, (pw - gap * (segCount + 1)) / segCount);
  const filledSegs = Math.round(clamped * segCount);

  for (let k = 0; k < segCount; k++) {
    const sx = px + gap + k * (segW + gap);
    let col = '#253138';
    if (k < filledSegs) {
      const pct = (k + 1) / segCount;
      col = pct > 0.85 ? PALETTE.scoreboardRed : pct > 0.6 ? PALETTE.gold : PALETTE.scoreboardGreen;
    }
    rect(ctx, sx, py + 2, segW, ph - 4, col);
  }
}

export function drawFlashOverlay(ctx, alpha) {
  const a = Math.max(0, Math.min(1, alpha));
  if (a <= 0.005) return;
  ctx.save();
  ctx.fillStyle = `rgba(255, 252, 235, ${a.toFixed(3)})`;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.restore();
}
