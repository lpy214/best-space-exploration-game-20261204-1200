// Every tuning number, colour and world fact in one place. The playfield is a
// fixed 1280x720 logical view into a much larger star system; the renderer
// scales the view to the window, so no rule below depends on the screen size.

export const VIEW = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** The star system, in world units. The ship starts docked at the waystation. */
export const WORLD = { width: 6800, height: 4600, starX: 3400, starY: 2300, starRadius: 240 };

export const SHIP = {
  radius: 14,
  turnRate: 3.4, // radians per second
  thrust: 260, // px per second squared
  maxSpeed: 430,
  drag: 0.12, // per second, gentle; space still lets you drift
  brake: 320,
  fuelBurn: 2.4, // per second of thrust
  lifeSupport: 0.03, // fuel per second, always ticking: time is a cost
  scanCost: 1, // fuel spent when a survey completes
  hull: 100,
  fuel: 100,
};

/** Survey: how close you must be, and how long a scan takes to complete. */
export const SURVEY = { range: 110, seconds: 2.5 };

/** Docking at the waystation refuels and repairs; it is free, but flying back costs time and fuel. */
export const DOCK = { range: 130 };

/** Flying inside the star's corona burns the hull. */
export const CORONA = { range: 170, damagePerSecond: 12 };

/** Asteroid belt: a ring of drifting rocks between these radii from the star. */
export const BELT = { inner: 1560, outer: 1780, count: 42, rockMin: 10, rockMax: 26 };

export const ASTEROID_HIT = { damage: 8, invulnerableSeconds: 1 };

/** Out of fuel and barely moving: the mission ends stranded. */
export const STRANDED = { speedBelow: 12, seconds: 3 };

/** Mission clock runs in seconds; the log stamps entries with it. */
export const LOG_MAX = 5;

export const BEST_KEY = 'voidlight-survey.best-chart';

/**
 * The bodies worth reaching. Planets sit on fixed orbits around the star;
 * anomalies drift where the story left them. `value` is the credits a survey
 * pays, `data` the survey points; the far bodies pay more, so the map rewards
 * going further. `blurb` is what the log records when the survey lands.
 */
export const BODIES = [
  {
    id: 'ember', name: 'Ember', kind: 'planet', orbit: 560, angle: 0.6, radius: 46,
    color: '#e2603a', dark: '#7a2c14', value: 40, data: 10,
    blurb: 'Ember: lava plains under a sulphur sky. First core samples in a century.',
  },
  {
    id: 'thalassa', name: 'Thalassa', kind: 'planet', orbit: 940, angle: 2.4, radius: 58,
    color: '#3f8fd2', dark: '#173f63', value: 55, data: 12,
    blurb: 'Thalassa: a world ocean, no land at all. Something sings below the ice shelf.',
  },
  {
    id: 'vireo', name: 'Vireo', kind: 'planet', orbit: 1240, angle: 4.2, radius: 62,
    color: '#58b368', dark: '#1e5230', value: 45, data: 10,
    blurb: 'Vireo: garden world, home port. The waystation keeps its light on for us.',
  },
  {
    id: 'dunemere', name: 'Dunemere', kind: 'planet', orbit: 1560, angle: 5.5, radius: 52,
    color: '#d9a441', dark: '#6e4d16', value: 70, data: 14,
    blurb: 'Dunemere: dune seas and buried riverbeds. Water ice under the third dune line.',
  },
  {
    id: 'glaciem', name: 'Glaciem', kind: 'planet', orbit: 1900, angle: 1.2, radius: 50,
    color: '#bcd8e8', dark: '#5d7f92', value: 80, data: 16,
    blurb: 'Glaciem: methane glaciers, geysers on the night side. Beautiful and lethal.',
  },
  {
    id: 'zephyrus', name: 'Zephyrus', kind: 'planet', orbit: 2280, angle: 3.1, radius: 96,
    color: '#c98f5f', dark: '#6e4526', value: 95, data: 18,
    blurb: 'Zephyrus: banded gas giant, storms wider than Vireo. Its rings hum with static.',
  },
  {
    id: 'nyx', name: 'Nyx', kind: 'planet', orbit: 2680, angle: 5.9, radius: 40,
    color: '#8d7fc9', dark: '#3a2f66', value: 120, data: 24,
    blurb: 'Nyx: a frozen dark world at the edge. Its shadow side hides a warm vent — life?',
  },
  {
    id: 'ark', name: 'Derelict Ark K-77', kind: 'anomaly', x: 2400, y: 1150, radius: 34,
    color: '#c9c2b4', dark: '#5c564a', value: 90, data: 20,
    blurb: 'Ark K-77: a colony ship, dark for 90 years. Her log ends mid-sentence. Salvage: rich.',
  },
  {
    id: 'monolith', name: 'The Monolith', kind: 'anomaly', x: 4650, y: 3300, radius: 30,
    color: '#e8e4da', dark: '#4a4a52', value: 140, data: 28,
    blurb: 'The Monolith: older than the star chart. It answered the scan with a prime-number pulse.',
  },
  {
    id: 'comet', name: "Comet Ilya", kind: 'anomaly', x: 1500, y: 3200, radius: 26,
    color: '#a8d8e0', dark: '#3d6a72', value: 75, data: 15, moves: true,
    blurb: "Comet Ilya: a dirty snowball on a long loop. Its tail seeds the belt with ice.",
  },
];

/** The waystation orbits Vireo; docking here refuels and repairs the skiff. */
export const WAYSTATION = { orbitBody: 'vireo', orbit: 130, angle: 1.0, radius: 22 };

export const PALETTE = {
  space: '#05070f',
  star: '#ffd9a0',
  starCore: '#fff3d6',
  orbit: 'rgba(148, 163, 196, 0.20)',
  ship: '#e8eef7',
  shipAccent: '#ffb454',
  thrust: '#ff9a3c',
  surveyed: '#f2c94c',
  unsurveyed: '#8b93a3',
  panel: 'rgba(10, 15, 28, 0.78)',
  panelEdge: 'rgba(148, 163, 196, 0.35)',
  text: '#eef1f5',
  muted: '#9aa5b8',
  good: '#7ddb8a',
  warn: '#ffb454',
  bad: '#e5534b',
  scan: '#7dd8ff',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
