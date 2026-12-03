// Apex Circuit: every tuning number, colour and name in one place. The playfield is a fixed
// 1280x720 logical area holding the whole circuit; the renderer scales it to the window, so
// no rule below depends on the screen size. Speeds are in logical pixels per second; the
// speedometer converts them with KMH_PER_PIXEL so the readout looks like a real car's.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const RACE = {
  laps: 3,
  /** Seconds of start lights before the field is released (three reds, then green). */
  countdownSeconds: 3.2,
  /** How long the "GO" and lap banners stay on screen, in seconds. */
  bannerSeconds: 1.6,
};

export const TRACK = {
  /** Half the asphalt's width: a car whose centre is farther than this from the centreline is on the grass. */
  halfWidth: 54,
  /** Grass and runoff beyond the asphalt before the barrier wall stops a car. */
  barrierMargin: 30,
  /** Centreline samples the spline is baked into; progress and laps are counted in samples. */
  samples: 720,
};

export const CAR = {
  length: 37,
  width: 19,
  /** Collision circle radius for car-to-car bumps. */
  radius: 16,
  maxSpeed: 348,
  accel: 268,
  brake: 435,
  reverseMax: 95,
  /** Rolling drag as a fraction of speed lost per second. */
  drag: 0.32,
  /** Radians per second of steering at full lock once rolling. */
  steerRate: 2.75,
  /** On grass the top speed is capped to this fraction and drag rises: cutting corners costs time. */
  grassMaxFactor: 0.4,
  grassDrag: 1.7,
  /** Speed kept after hitting the barrier wall. */
  wallKeep: 0.55,
  /** Speed kept after bumping another car. */
  bumpKeep: 0.82,
};

/** Display conversion: logical pixels per second to the km/h the speedometer shows. */
export const KMH_PER_PIXEL = 0.62;

/**
 * The four cars on the grid. The player starts last and has to fight through the field.
 * `style` picks the silhouette the renderer draws (0 sleek with a wing, 1 boxy, 2 wedge,
 * 3 striped tourer) so every car reads differently at a glance. `skill` scales a rival's
 * cornering speed; the player car's skill is used only by the screenshot autopilot.
 */
export const GRID = [
  { name: 'Mira', color: '#f59e0b', trim: '#7c2d12', style: 2, skill: 0.985, offset: -14 },
  { name: 'Vex', color: '#a855f7', trim: '#581c87', style: 1, skill: 0.97, offset: 12 },
  { name: 'Odo', color: '#84cc16', trim: '#365314', style: 3, skill: 0.955, offset: -6 },
  { name: 'You', color: '#38bdf8', trim: '#0c4a6e', style: 0, skill: 1.0, offset: 0 },
];

/** Index of the player's car in GRID and in the race state's car list. */
export const PLAYER_INDEX = 3;

export const PALETTE = {
  backdrop: '#101820',
  grass: '#4c8a3f',
  grassDark: '#437a37',
  runoff: '#c2b280',
  asphalt: '#3b4048',
  asphaltLight: '#454b55',
  kerbRed: '#d93b3b',
  kerbWhite: '#f2f2f2',
  line: '#e8ecf1',
  startDark: '#15181d',
  panel: 'rgba(13, 18, 26, 0.82)',
  panelEdge: 'rgba(255, 255, 255, 0.16)',
  text: '#f4f7fa',
  muted: '#a7b3c2',
  accent: '#ffd34d',
  lightRed: '#e5484d',
  lightGreen: '#3fb68b',
  lightOff: '#2b3442',
  tireMark: 'rgba(18, 20, 24, 0.4)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best total race time is kept between visits (this browser only). */
export const BEST_KEY = 'apex-circuit.best-total';
