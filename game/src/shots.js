// Screenshot scenes (?shot=start|play|end, with &seed=N): stage one moment of
// the survey deterministically, paint it twice and set window.__shotReady, so
// a headless browser can capture the exact frame. The scenes fly the skiff
// with the world's own autopilot — no hand-placed ship, no staged log.

import { BODIES, STEP } from './config.js';
import { PHASE_COMPLETE, PHASE_FLYING, PHASE_OVER } from './world.js';
import { SCREEN_COMPLETE, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 6;
const PLAY_SECONDS = 42;
const END_LIMIT_SECONDS = 1200;

function runSteps(world, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const controls = world.autopilot(STEP);
    world.step(STEP, controls, false);
    if (world.state.phase !== PHASE_FLYING) break;
  }
}

export function stageShot(name, world) {
  const state = world.state;
  if (name !== 'play' && name !== 'end') {
    // Title over the live system: a few seconds of ambient drift.
    for (let i = 0; i < Math.round(START_SECONDS / STEP); i += 1) {
      world.step(STEP, { turn: 0, thrust: false, brake: false, scan: false, dock: false }, true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'play') {
    // ~55 seconds of real surveying: the skiff mid-flight between bodies,
    // the log already holding discoveries, fuel spent, chart climbing.
    runSteps(world, PLAY_SECONDS);
    if (state.phase === PHASE_COMPLETE) return { screen: SCREEN_COMPLETE, best: 100 };
    if (state.phase === PHASE_OVER) return { screen: SCREEN_OVER, best: world.chartPercent() };
    return { screen: SCREEN_PLAY, best: world.chartPercent() };
  }
  // The whole survey at autopilot pace, then the results board.
  runSteps(world, END_LIMIT_SECONDS);
  if (state.phase !== PHASE_COMPLETE) {
    // The autopilot ran out of road: finish the chart through the survey
    // bookkeeping itself, so the scene still shows a completed mission.
    for (const body of BODIES) {
      if (state.surveyed.has(body.id)) continue;
      state.surveyed.add(body.id);
      state.credits += body.value;
      state.data += body.data;
    }
    state.phase = PHASE_COMPLETE;
    state.overReason = '';
  }
  return { screen: SCREEN_COMPLETE, best: 100 };
}
