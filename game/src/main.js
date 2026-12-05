// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between five screens: title, play, paused, mission complete and mission lost.
//
// ?seed=N fixes the starfield and the asteroid belt. ?shot=start|play|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets window.__shotReady.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_COMPLETE, EVENT_DISCOVERY, EVENT_DOCK, EVENT_HIT, EVENT_OVER, PHASE_COMPLETE, PHASE_OVER } from './world.js';
import { ACTION_CONFIRM, ACTION_CYCLE_TARGET, ACTION_DOCK, ACTION_MUTE, ACTION_PAUSE, ACTION_SCAN, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_COMPLETE, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';
import { bodyPosition } from './world.js';
import { BODIES } from './config.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best chart then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  const time = world.state.clock;
  // Paint twice, synchronously: headless captures may never schedule a frame,
  // and the scene is deterministic, so there is nothing to wait for.
  for (let i = 0; i < 2; i += 1) {
    renderer.draw(world.state, scene.screen, scene.best, {
      dt: STEP,
      time,
      grade: world.grade(),
      score: world.score(),
    });
  }
  window.__shotReady = true;
}

function runGame() {
  // Clicking a body targets it (the renderer draws the guide line); clicking
  // empty space clears the target. The click also counts as a launch press.
  const input = createInput(canvas, (clientX, clientY) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = 1280 / rect.width;
    const scaleY = 720 / rect.height;
    const viewX = (clientX - rect.left) * scaleX;
    const viewY = (clientY - rect.top) * scaleY;
    // The camera is centred on the ship: turn the view point into a world point.
    const camX = Math.max(0, Math.min(6800 - 1280, world.state.ship.x - 640));
    const camY = Math.max(0, Math.min(4600 - 720, world.state.ship.y - 360));
    const wx = viewX + camX;
    const wy = viewY + camY;
    let picked = null;
    for (const body of BODIES) {
      const pos = bodyPosition(body, world.state);
      if (Math.hypot(wx - pos.x, wy - pos.y) < body.radius + 30) {
        picked = body.id;
        break;
      }
    }
    world.state.targetId = picked;
  });
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let elapsed = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each discovery.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.unlock();
    announce('Launched. Chart the Halcyon Reach.');
  }

  function endGame(complete) {
    screen = complete ? SCREEN_COMPLETE : SCREEN_OVER;
    const chart = world.chartPercent();
    if (chart > best) {
      best = chart;
      saveBest(best);
    }
    announce(complete
      ? `Chart complete. Score ${world.score()}.`
      : `Mission lost. Charted ${chart} percent.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_COMPLETE || screen === SCREEN_OVER)) {
      audio.unlock();
      startGame();
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.setThrust(false);
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Flying.');
    }
    if (actions & ACTION_CYCLE_TARGET && screen === SCREEN_PLAY) {
      const remaining = BODIES.filter((b) => !world.state.surveyed.has(b.id));
      if (remaining.length > 0) {
        const current = remaining.findIndex((b) => b.id === world.state.targetId);
        world.state.targetId = remaining[(current + 1) % remaining.length].id;
      }
    }
    return actions;
  }

  function step(actions) {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { turn: 0, thrust: false, brake: false, scan: false, dock: false }, true);
      return;
    }
    const controls = {
      turn: input.turn(),
      thrust: input.thrusting(),
      brake: input.braking(),
      scan: Boolean(actions & ACTION_SCAN),
      dock: Boolean(actions & ACTION_DOCK),
    };
    audio.setThrust(controls.thrust && world.state.fuel > 0);
    const events = world.step(STEP, controls, false);
    if (events & EVENT_DISCOVERY) {
      audio.discovery();
      announce(`Survey complete. Chart ${world.chartPercent()} percent.`);
    }
    if (events & EVENT_HIT) audio.thud();
    if (events & EVENT_DOCK) audio.dock();
    if (events & EVENT_COMPLETE) endGame(true);
    else if (events & EVENT_OVER) {
      audio.setThrust(false);
      endGame(false);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const frameDt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    elapsed += frameDt;
    const actions = handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      accumulator += frameDt;
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(actions);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, {
      dt: frameDt,
      time: elapsed,
      thrusting: screen === SCREEN_PLAY && input.thrusting() && world.state.fuel > 0,
      grade: world.grade(),
      score: world.score(),
    });
  }

  // Leaving the tab pauses a running game rather than letting fuel burn unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.setThrust(false);
      announce('Paused.');
    }
  });

  announce('Voidlight Survey. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
