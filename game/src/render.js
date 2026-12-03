// Drawing only: the race state and the current screen in, pixels out. The whole circuit fits
// the 1280x720 field, scaled to the window and centred. The static track (grass, runoff,
// asphalt, kerbs, start line, grid slots) is painted once onto an offscreen canvas; each
// frame then draws that, the tire marks, the cars, and the HUD. Cars are told apart by
// silhouette as well as colour, and the interface keeps to the corners, off the road.
import { CAR, FIELD, FONT, KMH_PER_PIXEL, PALETTE, PLAYER_INDEX, RACE } from './config.js';
import { formatTime } from './race.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_FINISHED = 'finished';

const TIRE_MARK_LIMIT = 900;

export function createRenderer(canvas, track) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();
  const tireMarks = [];

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, weight) {
    const key = `${weight || 400} ${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight || 400} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function panel(x, y, w, h) {
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(x, y, w, h, 12);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.stroke();
  }

  /** Stroke the whole centreline as one closed path at the given width and colour. */
  function strokeLoop(ctx, width, color) {
    ctx.beginPath();
    const pts = track.points;
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  /** Paint the static circuit once: mowed grass, gravel runoff, asphalt, kerbs, lines, grid. */
  function paintTrack() {
    const off = document.createElement('canvas');
    off.width = FIELD.width;
    off.height = FIELD.height;
    const ctx = off.getContext('2d');
    ctx.fillStyle = PALETTE.grass;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.fillStyle = PALETTE.grassDark;
    for (let x = 0; x < FIELD.width; x += 128) ctx.fillRect(x, 0, 64, FIELD.height);
    strokeLoop(ctx, (track.barrier + 14) * 2, PALETTE.runoff);
    strokeLoop(ctx, track.halfWidth * 2 + 10, PALETTE.asphaltLight);
    strokeLoop(ctx, track.halfWidth * 2, PALETTE.asphalt);
    // Kerbs: alternating red and white blocks hugging both edges of the asphalt.
    const pts = track.points;
    for (let i = 0; i < pts.length; i += 4) {
      const p = pts[i];
      const q = pts[(i + 4) % pts.length];
      ctx.strokeStyle = Math.floor(i / 4) % 2 === 0 ? PALETTE.kerbRed : PALETTE.kerbWhite;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(p.x + p.nx * (track.halfWidth + 1), p.y + p.ny * (track.halfWidth + 1));
      ctx.lineTo(q.x + q.nx * (track.halfWidth + 1), q.y + q.ny * (track.halfWidth + 1));
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p.x - p.nx * (track.halfWidth + 1), p.y - p.ny * (track.halfWidth + 1));
      ctx.lineTo(q.x - q.nx * (track.halfWidth + 1), q.y - q.ny * (track.halfWidth + 1));
      ctx.stroke();
    }
    // Dashed centre line.
    ctx.setLineDash([16, 14]);
    strokeLoop(ctx, 3, 'rgba(232, 236, 241, 0.5)');
    ctx.setLineDash([]);
    // Start/finish line: a chequered band across the road at sample 0.
    const s = pts[0];
    const rows = 3;
    const cols = 8;
    const cellAlong = 7;
    const cellAcross = (track.halfWidth * 2) / cols;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        ctx.fillStyle = (r + c) % 2 === 0 ? PALETTE.kerbWhite : PALETTE.startDark;
        const along = (r - rows / 2) * cellAlong;
        const across = -track.halfWidth + c * cellAcross;
        const x = s.x + s.tx * along + s.nx * across;
        const y = s.y + s.ty * along + s.ny * across;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(s.ty, s.tx));
        ctx.fillRect(0, 0, cellAlong, cellAcross);
        ctx.restore();
      }
    }
    // Grid slots behind the line, matching the race's GRID_SLOTS.
    ctx.strokeStyle = 'rgba(232, 236, 241, 0.75)';
    ctx.lineWidth = 2;
    for (const slot of [{ back: 10, lateral: -20 }, { back: 10, lateral: 20 }, { back: 26, lateral: -20 }, { back: 26, lateral: 20 }]) {
      const idx = ((track.count - slot.back) % track.count + track.count) % track.count;
      const p = pts[idx];
      ctx.save();
      ctx.translate(p.x + p.nx * slot.lateral, p.y + p.ny * slot.lateral);
      ctx.rotate(Math.atan2(p.ty, p.tx));
      ctx.strokeRect(-CAR.length / 2 - 3, -CAR.width / 2 - 3, CAR.length + 6, CAR.width + 6);
      ctx.restore();
    }
    // Direction arrows on the straights so the way round is never in doubt.
    ctx.fillStyle = 'rgba(232, 236, 241, 0.55)';
    for (const idx of [60, 300, 520]) {
      const p = pts[idx % pts.length];
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.atan2(p.ty, p.tx));
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(-8, -11);
      ctx.lineTo(-8, 11);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    return off;
  }

  const trackCanvas = paintTrack();

  /** Lay a tire mark where a drifting or grass-sliding car is; marks fade over ~20 seconds. */
  function layTireMark(car) {
    if (Math.abs(car.slip) < 0.2 && !car.onGrass) return;
    if (Math.abs(car.speed) < 90) return;
    tireMarks.push({ x: car.x, y: car.y, heading: car.heading + car.slip, age: 0 });
    if (tireMarks.length > TIRE_MARK_LIMIT) tireMarks.shift();
  }

  function drawTireMarks(dt) {
    context.fillStyle = PALETTE.tireMark;
    for (let i = tireMarks.length - 1; i >= 0; i -= 1) {
      const mark = tireMarks[i];
      mark.age += dt;
      if (mark.age > 20) {
        tireMarks.splice(i, 1);
        continue;
      }
      context.save();
      context.translate(mark.x, mark.y);
      context.rotate(mark.heading);
      context.globalAlpha = Math.max(0, 0.5 - mark.age * 0.025);
      context.fillRect(-3, -CAR.width / 2, 6, 3);
      context.fillRect(-3, CAR.width / 2 - 3, 6, 3);
      context.restore();
    }
    context.globalAlpha = 1;
  }

  /** One car, top-down: wheels, body by silhouette style, cockpit, number, scrape flash. */
  function drawCar(car) {
    const L = CAR.length;
    const W = CAR.width;
    context.save();
    context.translate(car.x, car.y);
    context.rotate(car.heading + car.slip);
    // Shadow.
    context.fillStyle = 'rgba(0, 0, 0, 0.3)';
    context.beginPath();
    context.roundRect(-L / 2 + 2, -W / 2 + 3, L, W, 5);
    context.fill();
    // Wheels.
    context.fillStyle = '#14161a';
    for (const [wx, wy] of [[L / 2 - 9, -W / 2 - 2], [L / 2 - 9, W / 2 - 2], [-L / 2 + 3, -W / 2 - 2], [-L / 2 + 3, W / 2 - 2]]) {
      context.fillRect(wx, wy, 7, 4);
    }
    // Body by style: 0 sleek with a rear wing, 1 boxy, 2 wedge, 3 striped tourer.
    context.fillStyle = car.scrape > 0 ? '#ffffff' : car.color;
    context.beginPath();
    if (car.style === 2) {
      context.moveTo(L / 2, 0);
      context.lineTo(L / 4, -W / 2);
      context.lineTo(-L / 2, -W / 2);
      context.lineTo(-L / 2, W / 2);
      context.lineTo(L / 4, W / 2);
    } else if (car.style === 1) {
      context.roundRect(-L / 2, -W / 2, L, W, 3);
    } else {
      context.moveTo(L / 2, 0);
      context.quadraticCurveTo(L / 2 - 4, -W / 2, L / 6, -W / 2);
      context.lineTo(-L / 2 + 4, -W / 2);
      context.quadraticCurveTo(-L / 2, 0, -L / 2 + 4, W / 2);
      context.lineTo(L / 6, W / 2);
      context.quadraticCurveTo(L / 2 - 4, W / 2, L / 2, 0);
    }
    context.closePath();
    context.fill();
    if (car.style === 0) {
      context.fillStyle = car.trim;
      context.fillRect(-L / 2 - 3, -W / 2 - 2, 6, W + 4);
    }
    if (car.style === 3) {
      context.fillStyle = car.trim;
      context.fillRect(-L / 2 + 4, -3, L - 10, 6);
    }
    // Cockpit and nose stripe.
    context.fillStyle = '#1b2432';
    context.beginPath();
    context.roundRect(-L / 6, -W / 4, L / 3, W / 2, 4);
    context.fill();
    context.fillStyle = car.trim;
    context.fillRect(L / 6, -2, L / 3, 4);
    // Number roundel.
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(-L / 4, 0, 6, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#14161a';
    context.font = `700 9px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(car.index + 1), -L / 4, 0.5);
    context.restore();
    context.textBaseline = 'alphabetic';
    // Player marker: a small chevron above the player's car so it is never lost in the field.
    if (car.index === PLAYER_INDEX) {
      context.fillStyle = PALETTE.accent;
      context.beginPath();
      context.moveTo(car.x, car.y - 26);
      context.lineTo(car.x - 7, car.y - 36);
      context.lineTo(car.x + 7, car.y - 36);
      context.closePath();
      context.fill();
    }
  }

  function drawHud(state) {
    const player = state.cars[PLAYER_INDEX];
    context.textBaseline = 'alphabetic';
    // Top-left: lap and position.
    panel(16, 14, 196, 86);
    text(`LAP ${Math.min(player.lap, RACE.laps)}/${RACE.laps}`, 30, 52, 30, PALETTE.text, 'left', 800);
    text(`POS ${state.playerPosition}/${state.cars.length}`, 30, 86, 24, PALETTE.accent, 'left', 800);
    // Top-centre: race clock and lap times.
    panel(FIELD.width / 2 - 150, 14, 300, 86);
    text(formatTime(state.time), FIELD.width / 2, 52, 30, PALETTE.text, 'center', 800);
    text(`LAST ${formatTime(player.lastLap)}   BEST ${formatTime(player.bestLap)}`, FIELD.width / 2, 84, 16, PALETTE.muted, 'center', 600);
    // Top-right: running order.
    panel(FIELD.width - 212, 14, 196, 86);
    text('ORDER', FIELD.width - 196, 40, 15, PALETTE.muted, 'left', 700);
    state.order.forEach((carIndex, place) => {
      const car = state.cars[carIndex];
      const y = 60 + place * 11;
      context.fillStyle = car.color;
      context.fillRect(FIELD.width - 196, y - 8, 10, 8);
      text(`${place + 1}. ${car.name}${car.finished ? '  ✓' : ''}`, FIELD.width - 180, y, 12, carIndex === PLAYER_INDEX ? PALETTE.accent : PALETTE.text, 'left', 700);
    });
    // Bottom-right: speedometer with a bar.
    const kmh = Math.round(Math.abs(player.speed) * KMH_PER_PIXEL);
    panel(FIELD.width - 232, FIELD.height - 104, 216, 90);
    text(String(kmh), FIELD.width - 116, FIELD.height - 48, 44, PALETTE.text, 'center', 800);
    text('km/h', FIELD.width - 116, FIELD.height - 26, 15, PALETTE.muted, 'center', 600);
    const frac = Math.min(1, Math.abs(player.speed) / CAR.maxSpeed);
    context.fillStyle = PALETTE.lightOff;
    context.fillRect(FIELD.width - 212, FIELD.height - 96, 176, 7);
    context.fillStyle = player.onGrass ? PALETTE.kerbRed : PALETTE.lightGreen;
    context.fillRect(FIELD.width - 212, FIELD.height - 96, 176 * frac, 7);
    if (player.onGrass) text('GRASS!', FIELD.width - 116, FIELD.height - 104 + 4, 13, PALETTE.kerbRed, 'center', 800);
    // Bottom-left: controls reminder, kept small and off the road.
    text('WASD / arrows drive · hold mouse to steer · P pause · R restart', 18, FIELD.height - 16, 14, 'rgba(244, 247, 250, 0.75)', 'left', 600);
    // Banner (GO!, LAP 2, FINAL LAP).
    if (state.banner && state.time < state.bannerUntil) {
      text(state.banner, FIELD.width / 2, 170, 54, PALETTE.accent, 'center', 900);
    }
  }

  function drawCountdown(state) {
    const lit = state.countdown > 2.2 ? 1 : state.countdown > 1.2 ? 2 : state.countdown > 0.2 ? 3 : 0;
    panel(FIELD.width / 2 - 130, 250, 260, 96);
    for (let i = 0; i < 3; i += 1) {
      context.fillStyle = i < lit ? PALETTE.lightRed : PALETTE.lightOff;
      context.beginPath();
      context.arc(FIELD.width / 2 - 62 + i * 62, 292, 22, 0, Math.PI * 2);
      context.fill();
    }
    text('GET READY…', FIELD.width / 2, 332, 18, PALETTE.muted, 'center', 700);
  }

  function drawTitle(best) {
    panel(FIELD.width / 2 - 340, 150, 680, 330);
    text('APEX CIRCUIT', FIELD.width / 2, 238, 58, PALETTE.text, 'center', 900);
    text('Three laps. Four cars. One hairpin that bites.', FIELD.width / 2, 276, 20, PALETTE.muted, 'center', 600);
    const lines = [
      'Drive with WASD or the arrow keys — or hold the mouse and steer toward it.',
      'Brake early for the hairpin. The grass is slow and the wall is slower.',
      'Beat Mira, Vex and Odo over 3 laps. P pauses, R restarts.',
    ];
    lines.forEach((line, i) => text(line, FIELD.width / 2, 322 + i * 30, 17, PALETTE.text, 'center', 500));
    if (best > 0) text(`Your best race: ${formatTime(best)}`, FIELD.width / 2, 424, 17, PALETTE.accent, 'center', 700);
    text('Press Space or click to start', FIELD.width / 2, 456, 22, PALETTE.accent, 'center', 800);
  }

  function drawFinished(state, best) {
    const player = state.cars[PLAYER_INDEX];
    panel(FIELD.width / 2 - 320, 140, 640, 380);
    text('🏁 FINISH', FIELD.width / 2, 206, 46, PALETTE.text, 'center', 900);
    const placeText = ['1st', '2nd', '3rd', '4th'][state.playerPosition - 1] || `${state.playerPosition}th`;
    text(`You finished ${placeText} — ${formatTime(player.finishTime || state.time)}`, FIELD.width / 2, 242, 20, PALETTE.accent, 'center', 700);
    const winner = state.cars[state.finishOrder[0] ?? state.order[0]];
    state.order.forEach((carIndex, place) => {
      const car = state.cars[carIndex];
      const y = 292 + place * 40;
      context.fillStyle = car.color;
      context.fillRect(FIELD.width / 2 - 280, y - 16, 22, 16);
      text(`${place + 1}.  ${car.name}`, FIELD.width / 2 - 248, y, 20, carIndex === PLAYER_INDEX ? PALETTE.accent : PALETTE.text, 'left', 700);
      const gap = car.finished && winner.finished ? (place === 0 ? formatTime(car.finishTime) : `+${(car.finishTime - winner.finishTime).toFixed(2)}s`) : '—';
      text(gap, FIELD.width / 2 + 90, y, 18, PALETTE.text, 'right', 600);
      text(`best ${formatTime(car.bestLap)}`, FIELD.width / 2 + 280, y, 16, PALETTE.muted, 'right', 600);
    });
    if (best > 0) text(`Your best race: ${formatTime(best)}`, FIELD.width / 2, 462, 16, PALETTE.muted, 'center', 600);
    text('Press Space or click to race again', FIELD.width / 2, 492, 20, PALETTE.accent, 'center', 800);
  }

  /** Paint one frame: the circuit, the cars, then the HUD or a screen panel. */
  function draw(state, screen, best, dt) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    context.drawImage(trackCanvas, 0, 0);
    if (screen === SCREEN_PLAY) {
      for (const car of state.cars) layTireMark(car);
    }
    drawTireMarks(dt || 0);
    for (const car of state.cars) drawCar(car);
    if (screen === SCREEN_TITLE) {
      drawTitle(best);
      return;
    }
    drawHud(state);
    if (state.phase === 'countdown') drawCountdown(state);
    if (screen === SCREEN_PAUSED) {
      panel(FIELD.width / 2 - 200, 290, 400, 130);
      text('Paused', FIELD.width / 2, 348, 36, PALETTE.text, 'center', 800);
      text('Press P to resume', FIELD.width / 2, 388, 18, PALETTE.muted, 'center', 600);
    } else if (screen === SCREEN_FINISHED) {
      drawFinished(state, best);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
