// The flight model: arcade aerodynamics, fuel, ring threading, terrain
// strikes and the win/lose verdicts. Pure logic over plain state objects —
// the renderer and HUD only read what this produces, and node tests drive it
// directly.

import { COURSE, FUEL, HULL, PLANE, SCORE } from './config.js';
import { terrainHeight } from './world.js';

export function createFlight(rings) {
  return {
    phase: 'flying', // flying | victory | crashed | ditched
    pos: { x: 0, y: COURSE.startAltitude, z: 160 },
    heading: 0, // radians; 0 = north (-z), positive turns east
    pitch: 0,
    roll: 0,
    speed: PLANE.cruiseSpeed,
    fuel: FUEL.capacity,
    hull: HULL.max,
    invulnerable: 0,
    score: 0,
    ringsPassed: 0,
    perfectRings: 0,
    time: 0,
    stall: false,
    engineOut: false,
    events: [], // drained by the shell each frame: ring / perfect / hit / win / lose
    rings,
  };
}

export function headingDegrees(state) {
  const deg = (state.heading * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

export function nextRing(state) {
  return state.rings[state.ringsPassed] || null;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const approach = (v, target, rate, dt) =>
  v + clamp(target - v, -rate * dt, rate * dt);

// input: { roll: -1..1, pitch: -1..1 (positive climbs), boost, brake }
export function stepFlight(state, input, dt) {
  if (state.phase !== 'flying' || dt <= 0) return state;
  state.time += dt;
  state.invulnerable = Math.max(0, state.invulnerable - dt);

  // --- attitude -----------------------------------------------------------
  const rollTarget = clamp(input.roll, -1, 1) * PLANE.maxRoll;
  state.roll = approach(state.roll, rollTarget, 2.6, dt);

  let pitchTarget = clamp(input.pitch, -1, 1) * PLANE.maxPitch;
  state.stall = state.speed < PLANE.stallSpeed;
  if (state.stall) pitchTarget = Math.min(pitchTarget, -0.18); // nose drops
  state.pitch = approach(state.pitch, pitchTarget, 1.9, dt);

  // Banked turns: faster flight, wider turn.
  const turnAuthority = PLANE.turnRate * (PLANE.cruiseSpeed / Math.max(state.speed, 30));
  state.heading += Math.sin(state.roll) * turnAuthority * dt;

  // --- speed & fuel -------------------------------------------------------
  let targetSpeed = PLANE.cruiseSpeed;
  if (input.boost && state.fuel > 0) targetSpeed = PLANE.boostSpeed;
  if (input.brake) targetSpeed = PLANE.brakeSpeed;
  if (state.engineOut) targetSpeed = PLANE.minSpeed + 6;
  // A steep climb starves the engine of acceleration, so holding the nose
  // up at low speed bleeds into a stall instead of powering through it.
  let throttleRate = (input.boost ? 17 : 11) * (state.pitch > 0.25 ? 0.3 : 1);
  // Drag pulls an overspeed back gently, so a dive really does gain speed;
  // only the brake bites hard.
  if (state.speed > targetSpeed && !input.brake) throttleRate = Math.min(throttleRate, 4.5);
  state.speed = approach(state.speed, targetSpeed, throttleRate, dt);
  // Trading height for speed: dives accelerate, climbs bleed.
  state.speed = clamp(state.speed - Math.sin(state.pitch) * 21 * dt, PLANE.minSpeed, PLANE.maxSpeed);

  if (state.fuel > 0) {
    const burn = FUEL.cruiseBurn + (input.boost ? FUEL.boostBurn : 0);
    state.fuel = Math.max(0, state.fuel - burn * dt);
    if (state.fuel === 0 && !state.engineOut) {
      state.engineOut = true;
      state.events.push({ type: 'engine-out' });
    }
  }

  // --- integrate position -------------------------------------------------
  const cosPitch = Math.cos(state.pitch);
  const vx = Math.sin(state.heading) * cosPitch * state.speed;
  const vy = Math.sin(state.pitch) * state.speed;
  const vz = -Math.cos(state.heading) * cosPitch * state.speed;
  state.pos.x += vx * dt;
  state.pos.y += vy * dt;
  state.pos.z += vz * dt;

  if (state.pos.y > PLANE.ceiling) {
    state.pos.y = PLANE.ceiling;
    state.pitch = Math.min(state.pitch, 0);
  }

  // --- ring threading -----------------------------------------------------
  const ring = nextRing(state);
  if (ring) {
    const dx = state.pos.x - ring.x;
    const dy = state.pos.y - ring.y;
    const dz = state.pos.z - ring.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < ring.r) {
      const perfect = dist < COURSE.perfectRadius;
      ring.passed = true;
      ring.perfect = perfect;
      state.ringsPassed += 1;
      if (perfect) state.perfectRings += 1;
      const gained = SCORE.ring + (perfect ? SCORE.perfectBonus : 0);
      state.score += gained;
      state.events.push({ type: perfect ? 'perfect' : 'ring', gained, ring });
      if (state.ringsPassed >= state.rings.length) {
        finishVictory(state);
        return state;
      }
    }
  }

  // --- terrain / sea strikes ----------------------------------------------
  const ground = Math.max(terrainHeight(state.pos.x, state.pos.z), 0);
  if (state.pos.y <= ground + 2.2) {
    if (state.engineOut || state.hull <= 1) {
      state.phase = ground <= 0.5 ? 'ditched' : 'crashed';
      state.pos.y = ground + 2.2;
      state.events.push({ type: 'lose', phase: state.phase });
      return state;
    }
    if (state.invulnerable <= 0) {
      state.hull -= 1;
      state.invulnerable = HULL.invulnerableSeconds;
      state.events.push({ type: 'hit', hull: state.hull, ground });
    }
    // Bounce back into the sky, slower and nose-up.
    state.pos.y = ground + 16;
    state.pitch = Math.max(state.pitch, 0.22);
    state.speed = Math.max(PLANE.minSpeed + 8, state.speed * 0.68);
  }

  return state;
}

function finishVictory(state) {
  state.phase = 'victory';
  const hullBonus = state.hull * SCORE.hullBonus;
  const fuelBonus = Math.round(state.fuel) * SCORE.fuelBonusPerUnit;
  const timeBonus = Math.max(0, Math.round(SCORE.parTimeSeconds - state.time)) * SCORE.timeBonusPerSecond;
  state.score += hullBonus + fuelBonus + timeBonus;
  state.bonuses = { hullBonus, fuelBonus, timeBonus };
  state.events.push({ type: 'win', score: state.score });
}

export function gradeFor(state) {
  if (state.phase !== 'victory') return '—';
  if (state.perfectRings >= 5 && state.hull === HULL.max) return 'S';
  if (state.score >= 2100) return 'A';
  if (state.score >= 1600) return 'B';
  return 'C';
}
