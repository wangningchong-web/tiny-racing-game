// The rival drivers (and the screenshot autopilot, which drives the player's car the same
// way). Each driver follows the centreline with a pure-pursuit aim point, brakes for the
// sharpest curvature ahead, keeps a personal lateral offset, and steps aside to overtake.
// A mild rubber band keeps the field close for the whole race without ever deciding it:
// a rival far behind the player gains a few percent, one far ahead gives a few back.
import { CAR } from './config.js';
import { curvatureAhead, pointAt, wrapAngle } from './track.js';

/** Lateral grip the drivers assume: corner speed = sqrt(grip / curvature). */
const LATERAL_GRIP = 24000;
/** Samples of road a driver reads ahead when choosing a corner speed. */
const BRAKE_LOOKAHEAD = 150;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * The speed a driver wants at its current sample: the slowest corner in the braking zone
 * ahead sets it, scaled by the car's skill and the rubber band. On a straight it is top speed.
 */
export function targetSpeed(car, track, rubberBand) {
  const worst = curvatureAhead(track, car.sample, BRAKE_LOOKAHEAD);
  if (worst <= 0.0004) return CAR.maxSpeed * car.skill * rubberBand;
  const corner = Math.sqrt(LATERAL_GRIP / worst);
  return clamp(corner * car.skill * rubberBand, 62, CAR.maxSpeed * car.skill * rubberBand);
}

/**
 * One step of driving for `car`. `others` is every car (for overtaking); `rubberBand` is the
 * pace multiplier from the race (1 for the player). Returns { throttle, steer } for stepCar.
 */
export function driveCar(car, track, others, rubberBand) {
  // Aim point: ahead along the road, further at speed, at the car's preferred offset —
  // shifted aside when another car sits just ahead on the same line.
  let offset = car.homeOffset;
  let overtaking = false;
  for (const other of others) {
    if (other === car || other.finished) continue;
    const gap = other.progress - car.progress;
    if (gap > 0 && gap < 26 && Math.abs(other.lateral - car.lateral) < 22) {
      offset = clamp(other.lateral + (car.lateral >= other.lateral ? 30 : -30), -track.halfWidth + 14, track.halfWidth - 14);
      overtaking = true;
    }
  }
  // While overtaking, aim closer so the car actually pulls out instead of following.
  const lookahead = (26 + Math.abs(car.speed) * 0.16) * (overtaking ? 0.5 : 1);
  const aim = pointAt(track, car.sample + lookahead, offset);
  const wanted = Math.atan2(aim.y - car.y, aim.x - car.x);
  const steer = clamp(wrapAngle(wanted - car.heading) * 2.4, -1, 1);

  const goal = targetSpeed(car, track, rubberBand);
  let throttle = 0;
  if (car.speed < goal - 6) throttle = 1;
  else if (car.speed > goal + 14) throttle = -1;
  // Ease off while turning hard so the car stays composed through the hairpin.
  if (Math.abs(steer) > 0.75 && car.speed > goal * 0.8) throttle = Math.min(throttle, 0);
  return { throttle, steer };
}
