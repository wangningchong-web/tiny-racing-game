// One car's state and its arcade physics: throttle, brake, steering, drag, grass slowdown and
// the barrier wall. A car is a point with a heading and a speed; the renderer gives it a body.
// `stepCar` is pure simulation — same inputs, same result — which is what keeps the race and
// the screenshot scenes deterministic.
import { CAR } from './config.js';
import { nearestSample, wrapAngle } from './track.js';

/** A fresh car from its grid spec (see GRID in config.js), parked at the origin until placed. */
export function createCar(spec, index) {
  return {
    index,
    name: spec.name,
    color: spec.color,
    trim: spec.trim,
    style: spec.style,
    skill: spec.skill,
    homeOffset: spec.offset,
    x: 0,
    y: 0,
    heading: 0,
    speed: 0,
    /** Visual drift: how far the body is rotated past the direction of travel, in radians. */
    slip: 0,
    /** Nearest centreline sample and signed lateral offset, refreshed every step. */
    sample: 0,
    lateral: 0,
    onGrass: false,
    /** Total progress in samples since the start line (negative on the grid, behind the line). */
    progress: 0,
    lap: 1,
    lapStart: 0,
    lastLap: 0,
    bestLap: 0,
    finished: false,
    finishTime: 0,
    /** Set for a few frames after a wall hit or a bump, so the renderer can flash the car. */
    scrape: 0,
  };
}

/** Place a car on the grid: at fractional progress `prog`, sideways by `lateral`, facing travel. */
export function placeCar(car, track, prog, lateral) {
  const n = track.count;
  const wrapped = ((prog % n) + n) % n;
  const p = track.points[Math.floor(wrapped)];
  car.x = p.x + p.nx * lateral;
  car.y = p.y + p.ny * lateral;
  car.heading = Math.atan2(p.ty, p.tx);
  car.speed = 0;
  car.slip = 0;
  car.sample = Math.floor(wrapped);
  car.lateral = lateral;
  car.progress = prog;
  car.lap = 1;
  car.lapStart = 0;
  car.lastLap = 0;
  car.bestLap = 0;
  car.finished = false;
  car.finishTime = 0;
  car.scrape = 0;
}

/**
 * Advance one car by dt. `input` is { throttle: -1..1 (negative = brake/reverse), steer: -1..1
 * (negative = left) }. Steering only bites while rolling, and less at walking pace, so a parked
 * car cannot spin on the spot. Off the asphalt the grass caps speed and adds drag. Returns
 * event flags: 1 = hit the barrier this step.
 */
export function stepCar(car, input, dt, track) {
  let events = 0;
  const near = nearestSample(track, car.x, car.y, car.sample);
  car.sample = near.index;
  car.lateral = near.lateral;
  car.onGrass = Math.abs(near.lateral) > track.halfWidth;

  const maxSpeed = car.onGrass ? CAR.maxSpeed * CAR.grassMaxFactor : CAR.maxSpeed;
  if (input.throttle > 0) {
    car.speed += CAR.accel * input.throttle * dt * (1 - Math.max(0, car.speed) / (CAR.maxSpeed * 1.15));
  } else if (input.throttle < 0) {
    if (car.speed > 4) car.speed += CAR.brake * input.throttle * dt;
    else car.speed += CAR.accel * 0.55 * input.throttle * dt;
  }
  const drag = car.onGrass ? CAR.grassDrag : CAR.drag;
  car.speed -= car.speed * drag * dt;
  if (car.speed > maxSpeed) car.speed = Math.max(maxSpeed, car.speed - CAR.brake * 0.7 * dt);
  if (car.speed < -CAR.reverseMax) car.speed = -CAR.reverseMax;
  if (Math.abs(car.speed) < 0.6 && input.throttle === 0) car.speed = 0;

  const grip = Math.min(1, Math.abs(car.speed) / 110);
  const turn = input.steer * CAR.steerRate * grip * dt * (car.speed < 0 ? -1 : 1);
  car.heading = wrapAngle(car.heading + turn);
  // Drift feel: hard steering at speed swings the body past the travel direction and scrubs speed.
  const targetSlip = input.steer * 0.34 * Math.min(1, Math.abs(car.speed) / CAR.maxSpeed) * grip;
  car.slip += (targetSlip - car.slip) * Math.min(1, dt * 7);
  if (Math.abs(car.slip) > 0.22) car.speed -= Math.abs(car.speed) * 0.35 * dt;

  car.x += Math.cos(car.heading) * car.speed * dt;
  car.y += Math.sin(car.heading) * car.speed * dt;

  // Barrier: the wall sits barrierMargin beyond the asphalt. Push the car back inside, keep
  // part of its speed, and point it back along the road so a scrape costs time, not the race.
  const after = nearestSample(track, car.x, car.y, car.sample);
  car.sample = after.index;
  car.lateral = after.lateral;
  if (Math.abs(after.lateral) > track.barrier) {
    const p = track.points[after.index];
    const side = Math.sign(after.lateral);
    car.x = p.x + p.nx * track.barrier * side;
    car.y = p.y + p.ny * track.barrier * side;
    car.lateral = track.barrier * side;
    car.speed *= CAR.wallKeep;
    const roadAngle = Math.atan2(p.ty, p.tx);
    car.heading = wrapAngle(car.heading + wrapAngle(roadAngle - car.heading) * 0.55);
    car.scrape = 0.25;
    events |= 1;
  }
  if (car.scrape > 0) car.scrape = Math.max(0, car.scrape - dt);
  return events;
}

/**
 * Bump two cars apart when their collision circles overlap: each keeps part of its speed and
 * both get pushed out along the line between them. Returns true when they touched.
 */
export function bumpCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const minDist = CAR.radius * 2;
  if (dist === 0 || dist >= minDist) return false;
  const push = (minDist - dist) / 2;
  const ux = dx / dist;
  const uy = dy / dist;
  a.x -= ux * push;
  a.y -= uy * push;
  b.x += ux * push;
  b.y += uy * push;
  const avg = (a.speed + b.speed) / 2;
  a.speed = (a.speed * 0.5 + avg * 0.5) * CAR.bumpKeep + a.speed * 0.18;
  b.speed = (b.speed * 0.5 + avg * 0.5) * CAR.bumpKeep + b.speed * 0.18;
  a.scrape = Math.max(a.scrape, 0.18);
  b.scrape = Math.max(b.scrape, 0.18);
  return true;
}
