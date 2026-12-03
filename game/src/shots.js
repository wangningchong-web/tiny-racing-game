// The screenshot scenes behind ?shot=start|play|end. Each one plays the real race forward
// from a fresh grid for a fixed number of steps, with the rival-driver code also driving the
// player's car, so every frame is what a real race looks like and the same seed always gives
// the same frame. Nothing here paints a fake picture: it only runs the simulation.
import { PLAYER_INDEX, STEP } from './config.js';
import { SCREEN_FINISHED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** Seconds of racing before the play scene's frame: mid lap 2, field spread but close. */
const PLAY_SECONDS = 24;
/** Upper bound for the end scene: long enough for the autopilot to finish all 3 laps. */
const END_LIMIT_SECONDS = 240;

const IDLE_INPUT = { throttle: 0, steer: 0 };

/**
 * Set `race` to the named scene (start, play or end; any other name is start) and return the
 * screen to draw over it and the best total time to show.
 */
export function stageShot(name, race) {
  race.reset();
  if (name !== 'play' && name !== 'end') {
    return { screen: SCREEN_TITLE, best: 0 };
  }
  race.startCountdown();
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  const steps = Math.round(limit / STEP);
  for (let i = 0; i < steps; i += 1) {
    race.step(STEP, IDLE_INPUT, true);
    if (name === 'end' && race.player().finished) break;
    if (race.state.phase === 'finished') break;
  }
  if (name === 'end') {
    // Let the rest of the field cross too, so the results table is complete.
    for (let i = 0; i < steps && race.state.phase !== 'finished'; i += 1) {
      race.step(STEP, IDLE_INPUT, true);
    }
    return { screen: SCREEN_FINISHED, best: race.player().finishTime };
  }
  return { screen: SCREEN_PLAY, best: 0 };
}
