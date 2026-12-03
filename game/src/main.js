// Boot and the one loop: input is read every frame, the race advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The
// game moves between four screens: title, play (grid, countdown, racing), paused, finished.
// The mouse drives as well as the keys: hold the button and the car steers toward the pointer.
//
// ?seed=N fixes the rivals' pace nudges. ?shot=start|play|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady.
import { BEST_KEY, PLAYER_INDEX, STEP } from './config.js';
import { createRandom } from './random.js';
import { createRace, EVENT_GO, EVENT_PLAYER_FINISH, EVENT_PLAYER_LAP, EVENT_RACE_OVER, EVENT_SCRAPE, formatTime } from './race.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer, SCREEN_FINISHED, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';
import { wrapAngle } from './track.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const race = createRace(createRandom(seed));
const renderer = createRenderer(canvas, race.state.track);

function readBest() {
  try {
    return Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '0') || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, race);
  let painted = 0;
  function paint() {
    renderer.draw(race.state, scene.screen, scene.best, 0);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastFrameSeconds = 0;

  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    race.reset();
    race.startCountdown();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('On the grid. Watch the lights.');
  }

  function finishRace() {
    screen = SCREEN_FINISHED;
    const player = race.player();
    if (player.finished && (best === 0 || player.finishTime < best)) {
      best = player.finishTime;
      saveBest(best);
    }
    announce(`Race over. You finished position ${race.state.playerPosition} in ${formatTime(player.finishTime)}.`);
  }

  /** Keyboard driving, or mouse driving while the button is held: steer toward the pointer. */
  function playerInput() {
    const pointer = input.pointer();
    if (pointer.down && screen === SCREEN_PLAY && race.state.phase === 'racing') {
      const player = race.player();
      const wanted = Math.atan2(pointer.y - player.y, pointer.x - player.x);
      const steer = Math.max(-1, Math.min(1, wrapAngle(wanted - player.heading) * 2.2));
      const dist = Math.hypot(pointer.x - player.x, pointer.y - player.y);
      return { throttle: dist > 26 ? 1 : 0, steer };
    }
    return input.drive();
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_RESTART && screen !== SCREEN_TITLE) {
      startRace();
      return;
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_FINISHED)) startRace();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Racing.');
    }
  }

  function step() {
    const events = race.step(STEP, playerInput(), false);
    if (events & EVENT_GO) announce('Go!');
    if (events & EVENT_SCRAPE) announce('You scraped the wall.');
    if (events & EVENT_PLAYER_LAP) {
      const player = race.player();
      announce(`Lap ${player.lap}. Last lap ${formatTime(player.lastLap)}. Position ${race.state.playerPosition}.`);
    }
    if (events & EVENT_PLAYER_FINISH) finishRace();
    else if (events & EVENT_RACE_OVER) finishRace();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const elapsed = Math.min((now - last) / 1000, MAX_FRAME);
    lastFrameSeconds = elapsed;
    accumulator += elapsed;
    last = now;
    handleActions();
    if (screen === SCREEN_PLAY || screen === SCREEN_FINISHED) {
      while (accumulator >= STEP && (screen === SCREEN_PLAY || screen === SCREEN_FINISHED)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(race.state, screen, best, screen === SCREEN_PLAY ? lastFrameSeconds : 0);
  }

  // Leaving the tab pauses a running race rather than letting the field race on unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Apex Circuit. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
