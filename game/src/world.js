// The simulation: one survey skiff, a star system worth charting, and the
// rules that make a route a decision — fuel that only flows one way, a hull
// that asteroids and the star's corona can hurt, and a chart that only fills
// when you fly out and scan what you find.
//
// The world advances in fixed steps. Planets hold their charted positions;
// the comet loops the star on a long ellipse and the asteroid belt drifts, so
// the map is alive but the same seed always gives the same system.

import {
  ASTEROID_HIT, BELT, BODIES, CORONA, DOCK, SHIP, STEP, STRANDED, SURVEY, WAYSTATION, WORLD,
} from './config.js';

export const EVENT_NONE = 0;
export const EVENT_DISCOVERY = 1;
export const EVENT_HIT = 2;
export const EVENT_DOCK = 4;
export const EVENT_COMPLETE = 8;
export const EVENT_OVER = 16;

export const PHASE_FLYING = 'flying';
export const PHASE_COMPLETE = 'complete';
export const PHASE_OVER = 'over';

/** Where a planet sits: orbit radius and angle around the star. */
export function bodyPosition(body, state) {
  if (body.moves) {
    const a = state.cometAngle;
    return {
      x: WORLD.starX + 2400 * Math.cos(a),
      y: WORLD.starY + 1500 * Math.sin(a),
    };
  }
  if (body.kind === 'planet') {
    return {
      x: WORLD.starX + body.orbit * Math.cos(body.angle),
      y: WORLD.starY + body.orbit * Math.sin(body.angle) * 0.82,
    };
  }
  return { x: body.x, y: body.y };
}

export function waystationPosition(state) {
  const vireo = BODIES.find((b) => b.id === WAYSTATION.orbitBody);
  const p = bodyPosition(vireo, state);
  return {
    x: p.x + WAYSTATION.orbit * Math.cos(WAYSTATION.angle),
    y: p.y + WAYSTATION.orbit * Math.sin(WAYSTATION.angle),
  };
}

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function formatClock(seconds) {
  const total = Math.floor(seconds);
  const mm = String(Math.floor(total / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  return `T+${mm}:${ss}`;
}

export function createWorld(random) {
  // The belt: rocks on slow circular drifts, seeded so every run matches.
  const asteroids = [];
  for (let i = 0; i < BELT.count; i += 1) {
    const angle = random() * Math.PI * 2;
    const radius = BELT.inner + random() * (BELT.outer - BELT.inner);
    asteroids.push({
      angle,
      radius,
      size: BELT.rockMin + random() * (BELT.rockMax - BELT.rockMin),
      spin: (random() - 0.5) * 0.4,
      drift: (random() - 0.5) * 0.02,
      seed: random() * 10,
    });
  }
  // The starfield: three parallax layers of stars across the whole system.
  const stars = [];
  for (let layer = 0; layer < 3; layer += 1) {
    const count = 260 - layer * 60;
    for (let i = 0; i < count; i += 1) {
      stars.push({
        x: random() * WORLD.width,
        y: random() * WORLD.height,
        layer,
        size: 0.6 + random() * (1.6 - layer * 0.4),
        twinkle: random() * Math.PI * 2,
      });
    }
  }

  const state = {
    ship: { x: 0, y: 0, vx: 0, vy: 0, angle: -Math.PI / 2 },
    fuel: SHIP.fuel,
    hull: SHIP.hull,
    credits: 0,
    data: 0,
    clock: 0,
    phase: PHASE_FLYING,
    surveyed: new Set(),
    log: [],
    scan: null, // { bodyId, progress }
    invulnerable: 0,
    strandedTime: 0,
    cometAngle: 2.2,
    asteroids,
    stars,
    targetId: null,
    docked: false,
    overReason: '',
    scanFlash: 0,
  };

  function log(text) {
    state.log.unshift({ t: formatClock(state.clock), text });
    if (state.log.length > 8) state.log.length = 8;
  }

  function nearestUnsurveyed() {
    let best = null;
    let bestDist = Infinity;
    for (const body of BODIES) {
      if (state.surveyed.has(body.id)) continue;
      const p = bodyPosition(body, state);
      const d = distance(state.ship.x, state.ship.y, p.x, p.y);
      if (d < bestDist) {
        bestDist = d;
        best = body;
      }
    }
    return best;
  }

  function reset() {
    const start = waystationPosition(state);
    state.ship.x = start.x;
    state.ship.y = start.y + 90;
    state.ship.vx = 0;
    state.ship.vy = 0;
    state.ship.angle = -Math.PI / 2;
    state.fuel = SHIP.fuel;
    state.hull = SHIP.hull;
    state.credits = 0;
    state.data = 0;
    state.clock = 0;
    state.phase = PHASE_FLYING;
    state.surveyed = new Set();
    state.log = [];
    state.scan = null;
    state.invulnerable = 0;
    state.strandedTime = 0;
    state.cometAngle = 2.2;
    state.targetId = null;
    state.docked = false;
    state.overReason = '';
    state.scanFlash = 0;
    log('Launch from Waystation Kestrel. Chart the Halcyon Reach: 7 planets, 3 anomalies.');
    log('Tip: thrust burns fuel. Dock at the waystation (F) to refuel and repair.');
  }

  /**
   * One fixed step. `controls` is { turn, thrust, brake, scan, dock };
   * `ambient` runs the map without the ship (title screen). Returns event flags.
   */
  function step(dt, controls, ambient) {
    let events = EVENT_NONE;
    if (state.phase !== PHASE_FLYING) return events;
    state.clock += dt;
    state.cometAngle += dt * 0.012;
    for (const rock of state.asteroids) rock.angle += rock.drift * dt;
    if (state.invulnerable > 0) state.invulnerable -= dt;
    if (state.scanFlash > 0) state.scanFlash -= dt;

    const ship = state.ship;
    if (!ambient) {
      // Steering and thrust: Newtonian drift, gentle drag, a capped top speed.
      ship.angle += controls.turn * SHIP.turnRate * dt;
      while (ship.angle > Math.PI) ship.angle -= Math.PI * 2;
      while (ship.angle < -Math.PI) ship.angle += Math.PI * 2;
      const thrusting = controls.thrust && state.fuel > 0;
      if (thrusting) {
        ship.vx += Math.cos(ship.angle) * SHIP.thrust * dt;
        ship.vy += Math.sin(ship.angle) * SHIP.thrust * dt;
        state.fuel = Math.max(0, state.fuel - SHIP.fuelBurn * dt);
      }
      if (controls.brake) {
        const speed = Math.hypot(ship.vx, ship.vy);
        if (speed > 0) {
          const cut = Math.min(speed, SHIP.brake * dt);
          ship.vx -= (ship.vx / speed) * cut;
          ship.vy -= (ship.vy / speed) * cut;
        }
      }
      const drag = Math.max(0, 1 - SHIP.drag * dt);
      ship.vx *= drag;
      ship.vy *= drag;
      const speed = Math.hypot(ship.vx, ship.vy);
      if (speed > SHIP.maxSpeed) {
        ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
        ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
      }
      ship.x += ship.vx * dt;
      ship.y += ship.vy * dt;
      ship.x = Math.max(40, Math.min(WORLD.width - 40, ship.x));
      ship.y = Math.max(40, Math.min(WORLD.height - 40, ship.y));
      state.fuel = Math.max(0, state.fuel - SHIP.lifeSupport * dt);

      // The star's corona burns the hull: the centre of the map is not free.
      const starDist = distance(ship.x, ship.y, WORLD.starX, WORLD.starY);
      if (starDist < WORLD.starRadius + CORONA.range) {
        state.hull = Math.max(0, state.hull - CORONA.damagePerSecond * dt);
        if (state.hull <= 0) {
          state.phase = PHASE_OVER;
          state.overReason = 'Lost to the corona — the star keeps its distance.';
          return EVENT_OVER;
        }
      }

      // Asteroid strikes: a hit costs hull and knocks the skiff sideways.
      if (state.invulnerable <= 0) {
        for (const rock of state.asteroids) {
          const rx = WORLD.starX + rock.radius * Math.cos(rock.angle);
          const ry = WORLD.starY + rock.radius * Math.sin(rock.angle) * 0.82;
          if (distance(ship.x, ship.y, rx, ry) < SHIP.radius + rock.size) {
            state.hull = Math.max(0, state.hull - ASTEROID_HIT.damage);
            state.invulnerable = ASTEROID_HIT.invulnerableSeconds;
            const away = Math.atan2(ship.y - ry, ship.x - rx);
            ship.vx += Math.cos(away) * 160;
            ship.vy += Math.sin(away) * 160;
            events |= EVENT_HIT;
            log('Hull strike — asteroid impact. Plating held, barely.');
            if (state.hull <= 0) {
              state.phase = PHASE_OVER;
              state.overReason = 'Hull breached in the asteroid belt.';
              return events | EVENT_OVER;
            }
            break;
          }
        }
      }

      // Out of fuel and barely moving: adrift, and the mission ends.
      if (state.fuel <= 0 && Math.hypot(ship.vx, ship.vy) < STRANDED.speedBelow) {
        state.strandedTime += dt;
        if (state.strandedTime >= STRANDED.seconds) {
          state.phase = PHASE_OVER;
          state.overReason = 'Out of fuel, adrift between the stars. The beacon is still on.';
          return events | EVENT_OVER;
        }
      } else {
        state.strandedTime = 0;
      }

      // Docking: full fuel and full hull, at the cost of the flight back.
      if (controls.dock) {
        const station = waystationPosition(state);
        if (distance(ship.x, ship.y, station.x, station.y) < DOCK.range) {
          const neededFuel = state.fuel < SHIP.fuel - 1;
          const neededHull = state.hull < SHIP.hull - 1;
          if (neededFuel || neededHull) {
            state.fuel = SHIP.fuel;
            state.hull = SHIP.hull;
            ship.vx = 0;
            ship.vy = 0;
            events |= EVENT_DOCK;
            log('Docked at Waystation Kestrel. Tanks full, hull patched. Fly safe.');
          }
        }
      }

      // Scanning: E starts a survey in range; it runs while you hold position.
      if (controls.scan) {
        if (!state.scan) {
          for (const body of BODIES) {
            if (state.surveyed.has(body.id)) continue;
            const p = bodyPosition(body, state);
            if (distance(ship.x, ship.y, p.x, p.y) < body.radius + SURVEY.range) {
              state.scan = { bodyId: body.id, progress: 0 };
              break;
            }
          }
        }
      }
      if (state.scan) {
        const body = BODIES.find((b) => b.id === state.scan.bodyId);
        const p = bodyPosition(body, state);
        const inRange = distance(ship.x, ship.y, p.x, p.y) < body.radius + SURVEY.range;
        if (inRange && state.fuel > 0) {
          state.scan.progress += dt / SURVEY.seconds;
          if (state.scan.progress >= 1) {
            state.surveyed.add(body.id);
            state.credits += body.value;
            state.data += body.data;
            state.fuel = Math.max(0, state.fuel - SHIP.scanCost);
            state.scanFlash = 0.6;
            state.scan = null;
            events |= EVENT_DISCOVERY;
            log(body.blurb);
            log(`Survey complete: ${body.name} — +${body.value} credits, +${body.data} data.`);
            if (state.surveyed.size === BODIES.length) {
              state.phase = PHASE_COMPLETE;
              return events | EVENT_COMPLETE;
            }
          }
        } else if (!inRange) {
          state.scan = null;
          log('Scan interrupted — out of range. Hold position inside the survey ring.');
        }
      }
    }
    return events;
  }

  /**
   * The autopilot the screenshot scenes use: point at the nearest unsurveyed
   * body, thrust when lined up, brake when close, scan in range, and dock
   * when the tanks run low. It plays by the same rules as a player.
   */
  function autopilot(dt) {
    if (state.phase !== PHASE_FLYING) return { turn: 0, thrust: false, brake: false, scan: false, dock: false };
    const controls = { turn: 0, thrust: false, brake: false, scan: true, dock: false };
    let target = null;
    if (state.targetId) {
      target = BODIES.find((b) => b.id === state.targetId) ?? null;
      if (target && state.surveyed.has(target.id)) target = null;
    }
    if (!target) target = nearestUnsurveyed();
    // Low on fuel: fly home and dock now, while there is still enough in the
    // tanks to get there. The flight home is part of the route, not a detour.
    if (state.fuel < 40) {
      target = null;
      controls.dock = true;
    }
    const aim = target
      ? bodyPosition(target, state)
      : waystationPosition(state);
    const dx = aim.x - state.ship.x;
    const dy = aim.y - state.ship.y;
    const dist = Math.hypot(dx, dy);
    const want = Math.atan2(dy, dx);
    let diff = want - state.ship.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    controls.turn = Math.abs(diff) < 0.05 ? 0 : diff > 0 ? 1 : -1;
    // Rendezvous, not a fly-by: the speed we want falls as we close, so the
    // skiff arrives slow enough to scan — or to dock — instead of overshooting.
    const speed = Math.hypot(state.ship.vx, state.ship.vy);
    const stopDist = target ? (target.radius + SURVEY.range) * 0.55 : DOCK.range * 0.6;
    const wantSpeed = Math.max(0, Math.min(380, (dist - stopDist) * 0.5));
    if (speed < wantSpeed && Math.abs(diff) < 0.6) controls.thrust = true;
    if (speed > wantSpeed + 20) controls.brake = true;
    return controls;
  }

  reset();

  return {
    state,
    reset,
    step,
    autopilot,
    bodyPosition,
    waystationPosition,
    nearestUnsurveyed,
    formatClock,
    chartPercent() {
      return Math.round((state.surveyed.size / BODIES.length) * 100);
    },
    score() {
      const minutes = Math.floor(state.clock / 60);
      return state.credits + state.data * 2 - minutes * 5;
    },
    /** The one-line score shown at the end of a mission. */
    grade() {
      const chart = state.surveyed.size / BODIES.length;
      if (state.phase === PHASE_COMPLETE) return chart >= 1 ? 'S' : 'A';
      if (chart >= 0.7) return 'A';
      if (chart >= 0.4) return 'B';
      return 'C';
    },
  };
}
