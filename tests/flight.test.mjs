// Node logic tests for the Sky Courier flight model and course.
// Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';

import { buildCourse, terrainHeight, RUNWAYS } from '../game/src/world.js';
import { createFlight, headingDegrees, nextRing, stepFlight, gradeFor } from '../game/src/flight.js';
import { COURSE, FUEL, HULL, PLANE, SCORE } from '../game/src/config.js';

const neutral = { roll: 0, pitch: 0, boost: false, brake: false };
const run = (state, input, seconds) => {
  const step = 1 / 120;
  for (let t = 0; t < seconds; t += step) stepFlight(state, input, step);
  return state;
};
const fresh = () => createFlight(buildCourse());

test('course has eight rings ending over the destination runway', () => {
  const rings = buildCourse();
  assert.equal(rings.length, COURSE.ringCount);
  const last = rings[rings.length - 1];
  assert.equal(last.x, 0);
  assert.ok(Math.abs(last.z - RUNWAYS[1].z) < 800, 'final ring on approach to destination strip');
  for (let i = 1; i < rings.length; i++) {
    assert.ok(rings[i].z < rings[i - 1].z, 'course heads north');
  }
});

test('terrain rises above the sea on islands and stays below it offshore', () => {
  assert.ok(terrainHeight(560, -980) > 40, 'island peak');
  assert.ok(terrainHeight(-1500, -2600) < 0, 'open sea away from the islands');
  assert.ok(RUNWAYS.length === 2 && RUNWAYS.every((r) => r.y > 4), 'runways sit on land');
});

test('level flight holds altitude and moves north', () => {
  const state = run(fresh(), neutral, 3);
  assert.ok(Math.abs(state.pos.y - COURSE.startAltitude) < 2);
  assert.ok(state.pos.z < 160 - PLANE.cruiseSpeed * 2.5);
  assert.equal(Math.round(headingDegrees(state)), 0);
});

test('banking turns the plane and climbing gains altitude', () => {
  const turning = run(fresh(), { ...neutral, roll: 1 }, 2);
  assert.ok(headingDegrees(turning) > 25, `heading ${headingDegrees(turning)}`);
  assert.ok(turning.roll > 0.7);
  const climbing = run(fresh(), { ...neutral, pitch: 1 }, 3);
  assert.ok(climbing.pos.y > COURSE.startAltitude + 35);
});

test('diving trades altitude for speed; braking slows below cruise', () => {
  const diving = run(fresh(), { ...neutral, pitch: -1 }, 2);
  assert.ok(diving.speed > PLANE.cruiseSpeed + 10);
  assert.ok(diving.pos.y < COURSE.startAltitude - 20);
  const braking = run(fresh(), { ...neutral, brake: true }, 4);
  assert.ok(braking.speed < PLANE.cruiseSpeed - 12);
});

test('boost burns extra fuel and reaches boost speed', () => {
  const boosted = run(fresh(), { ...neutral, boost: true }, 4);
  const cruised = run(fresh(), neutral, 4);
  assert.ok(boosted.speed > PLANE.boostSpeed - 6);
  assert.ok(boosted.fuel < cruised.fuel - FUEL.boostBurn * 3);
});

test('threading a ring scores, a centred pass scores the perfect bonus', () => {
  const state = fresh();
  const ring = nextRing(state);
  state.pos = { x: ring.x + 18, y: ring.y, z: ring.z };
  stepFlight(state, neutral, 1 / 120);
  assert.equal(state.ringsPassed, 1);
  assert.equal(state.score, SCORE.ring);

  const centred = fresh();
  const first = nextRing(centred);
  centred.pos = { x: first.x, y: first.y, z: first.z };
  stepFlight(centred, neutral, 1 / 120);
  assert.equal(centred.perfectRings, 1);
  assert.equal(centred.score, SCORE.ring + SCORE.perfectBonus);
});

test('only the next ring counts, out-of-order rings are ignored', () => {
  const state = fresh();
  const later = state.rings[3];
  state.pos = { x: later.x, y: later.y, z: later.z };
  stepFlight(state, neutral, 1 / 120);
  assert.equal(state.ringsPassed, 0);
  assert.equal(state.score, 0);
});

test('terrain strike costs hull, bounces the plane up, and grants grace', () => {
  const state = fresh();
  state.pos = { x: 560, y: terrainHeight(560, -980) + 1, z: -980 };
  stepFlight(state, neutral, 1 / 120);
  assert.equal(state.hull, HULL.max - 1);
  assert.ok(state.pos.y > terrainHeight(560, -980) + 8);
  assert.ok(state.invulnerable > 0);
  assert.equal(state.phase, 'flying');
});

test('losing the last hull point ends the flight', () => {
  const state = fresh();
  state.hull = 1;
  state.pos = { x: 560, y: terrainHeight(560, -980) + 1, z: -980 };
  stepFlight(state, neutral, 1 / 120);
  assert.equal(state.phase, 'crashed');
});

test('empty tanks cut the engine and a sea touchdown ditches', () => {
  const state = fresh();
  state.fuel = 0.01;
  run(state, neutral, 0.2);
  assert.equal(state.engineOut, true);
  state.pos = { x: -1500, y: 1.5, z: -2600 };
  stepFlight(state, neutral, 1 / 120);
  assert.equal(state.phase, 'ditched');
});

test('stall drops the nose when too slow', () => {
  const state = fresh();
  state.speed = PLANE.stallSpeed - 4;
  let minPitch = 1;
  let sawStall = false;
  for (let t = 0; t < 2; t += 1 / 120) {
    stepFlight(state, { ...neutral, pitch: 1 }, 1 / 120);
    minPitch = Math.min(minPitch, state.pitch);
    sawStall = sawStall || state.stall;
  }
  assert.ok(sawStall, 'stall flag raised');
  assert.ok(minPitch < -0.05, `nose dropped to ${minPitch}`);
});

test('clearing every ring wins with hull, fuel and time bonuses', () => {
  const state = fresh();
  state.time = 100;
  for (const ring of state.rings) {
    state.pos = { x: ring.x, y: ring.y, z: ring.z };
    stepFlight(state, neutral, 1 / 120);
  }
  assert.equal(state.phase, 'victory');
  assert.equal(state.ringsPassed, COURSE.ringCount);
  assert.ok(state.bonuses.hullBonus > 0);
  assert.ok(state.bonuses.timeBonus > 0);
  assert.ok(['S', 'A', 'B', 'C'].includes(gradeFor(state)));
});

test('ceiling caps the climb', () => {
  const state = fresh();
  state.pos.y = PLANE.ceiling + 30;
  stepFlight(state, { ...neutral, pitch: 1 }, 1 / 120);
  assert.ok(state.pos.y <= PLANE.ceiling);
});
