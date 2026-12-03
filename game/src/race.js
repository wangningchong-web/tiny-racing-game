// The race itself: the grid, the start lights, laps and timing, positions, the finish. This
// module owns the rules and the state; it draws nothing and reads no browser input. step()
// advances one fixed step and returns event flags so the caller can announce what happened.
// Phases: 'grid' (cars staged, waiting), 'countdown' (lights), 'racing', 'finished'.
import { GRID, PLAYER_INDEX, RACE } from './config.js';
import { buildTrack } from './track.js';
import { bumpCars, createCar, placeCar, stepCar } from './car.js';
import { driveCar } from './ai.js';
import { randomRange } from './random.js';

export const EVENT_GO = 1;
export const EVENT_PLAYER_LAP = 2;
export const EVENT_PLAYER_FINISH = 4;
export const EVENT_RACE_OVER = 8;
export const EVENT_SCRAPE = 16;

/** Grid slots behind the start line, in samples back and lateral offset: two staggered columns. */
const GRID_SLOTS = [
  { back: 10, lateral: -20 },
  { back: 10, lateral: 20 },
  { back: 26, lateral: -20 },
  { back: 26, lateral: 20 },
];

export function createRace(random) {
  const track = buildTrack();
  const cars = GRID.map((spec, index) => createCar(spec, index));
  const state = {
    track,
    cars,
    phase: 'grid',
    /** Seconds since the green light (the race clock). */
    time: 0,
    /** Seconds left of the start lights. */
    countdown: 0,
    /** Banner currently on screen: 'GO', 'FINAL LAP', a lap time, or ''. */
    banner: '',
    bannerUntil: 0,
    /** Car indices in current race order, leader first. */
    order: cars.map((car) => car.index),
    /** Finishing order as cars cross the line for the last time. */
    finishOrder: [],
    /** Player's position, 1-based. */
    playerPosition: GRID.length,
  };

  /** Stage every car on the grid and reset the clocks. Rival pace gets a seeded nudge per race. */
  function reset() {
    for (const car of cars) {
      const slot = GRID_SLOTS[car.index];
      placeCar(car, track, -slot.back, slot.lateral);
      car.skill = GRID[car.index].skill * (car.index === PLAYER_INDEX ? 1 : randomRange(random, 0.99, 1.01));
    }
    state.phase = 'grid';
    state.time = 0;
    state.countdown = RACE.countdownSeconds;
    state.banner = '';
    state.bannerUntil = 0;
    state.finishOrder = [];
    updateOrder();
  }

  /** Begin the start lights. Cars stay locked until the green. */
  function startCountdown() {
    if (state.phase === 'grid') state.phase = 'countdown';
  }

  function setBanner(text) {
    state.banner = text;
    state.bannerUntil = state.time + RACE.bannerSeconds;
  }

  /** Race order: finished cars by finish time first, then everyone else by progress. */
  function updateOrder() {
    const sorted = [...cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    state.order = sorted.map((car) => car.index);
    state.playerPosition = state.order.indexOf(PLAYER_INDEX) + 1;
  }

  /**
   * The rubber band for a rival: a few percent faster when well behind the player, a few
   * percent slower when well ahead, fading to nothing near the player. The player gets 1.
   */
  function rubberBandFor(car) {
    if (car.index === PLAYER_INDEX) return 1;
    const player = cars[PLAYER_INDEX];
    const gap = (player.progress - car.progress) / track.count;
    return 1 + Math.max(-0.055, Math.min(0.055, gap * 0.35));
  }

  /** Track one car's progress across the start line: laps, lap times, the finish. */
  function trackProgress(car, events) {
    const n = track.count;
    let delta = car.sample - car.lastSample;
    if (delta > n / 2) delta -= n;
    if (delta < -n / 2) delta += n;
    car.lastSample = car.sample;
    car.progress += delta;
    const lapNow = Math.floor(car.progress / n) + 1;
    if (lapNow > car.lap && state.phase === 'racing') {
      const lapTime = state.time - car.lapStart;
      if (car.lapStart > 0 || car.lap > 1) {
        car.lastLap = lapTime;
        if (car.bestLap === 0 || lapTime < car.bestLap) car.bestLap = lapTime;
      }
      car.lapStart = state.time;
      car.lap = lapNow;
      if (car.index === PLAYER_INDEX) {
        events |= EVENT_PLAYER_LAP;
        if (car.lap === RACE.laps) setBanner('FINAL LAP');
        else if (car.lap <= RACE.laps) setBanner(`LAP ${car.lap}`);
      }
    }
    if (!car.finished && car.progress >= RACE.laps * n && state.phase === 'racing') {
      car.finished = true;
      car.finishTime = state.time;
      state.finishOrder.push(car.index);
      if (car.index === PLAYER_INDEX) events |= EVENT_PLAYER_FINISH;
    }
    return events;
  }

  /**
   * One fixed step. `playerInput` is { throttle, steer } for the player's car; with
   * `autopilot` set, the rival driver code drives the player's car too (screenshot scenes).
   * During the countdown every car is locked; finished cars keep circulating slowly.
   */
  function step(dt, playerInput, autopilot) {
    let events = 0;
    if (state.phase === 'grid') return events;
    if (state.phase === 'countdown') {
      state.countdown -= dt;
      if (state.countdown <= 0) {
        state.phase = 'racing';
        state.time = 0;
        for (const car of cars) {
          car.lapStart = 0;
          car.lastSample = car.sample;
        }
        setBanner('GO!');
        events |= EVENT_GO;
      }
      return events;
    }
    if (state.phase === 'finished') {
      // Cool-down lap: everyone cruises so the results screen sits over a living track.
      for (const car of cars) {
        const input = driveCar(car, track, cars, 0.55);
        stepCar(car, input, dt, track);
      }
      return events;
    }

    state.time += dt;
    for (const car of cars) {
      let input;
      if (car.finished) input = driveCar(car, track, cars, 0.6);
      else if (car.index === PLAYER_INDEX && !autopilot) input = playerInput;
      // The screenshot autopilot drives the player's car a touch quicker than the field,
      // so the staged scenes show a fight at the front rather than a procession at the back.
      else if (car.index === PLAYER_INDEX && autopilot) input = driveCar(car, track, cars, 1.045);
      else input = driveCar(car, track, cars, rubberBandFor(car));
      if (stepCar(car, input, dt, track) & 1) {
        if (car.index === PLAYER_INDEX) events |= EVENT_SCRAPE;
      }
    }
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) bumpCars(cars[i], cars[j]);
    }
    for (const car of cars) events = trackProgress(car, events);
    updateOrder();
    if (state.finishOrder.length === cars.length) {
      state.phase = 'finished';
      events |= EVENT_RACE_OVER;
    }
    return events;
  }

  /** The player's car, for the HUD and the camera-free renderer. */
  function player() {
    return cars[PLAYER_INDEX];
  }

  reset();
  for (const car of cars) car.lastSample = car.sample;
  return { state, reset, startCountdown, step, player };
}

/** Format seconds as m:ss.cc for lap and race times; 0 (no time yet) reads as --:--.--. */
export function formatTime(seconds) {
  if (!seconds || seconds <= 0) return '--:--.--';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  const whole = Math.floor(rest);
  const cents = Math.floor((rest - whole) * 100);
  return `${minutes}:${String(whole).padStart(2, '0')}.${String(cents).padStart(2, '0')}`;
}
