// The sunset archipelago: an analytic heightfield of islands over open sea,
// the ring course threaded between them, clouds, trees and two runways.
// Pure data + maths — no DOM — so the flight model and tests share it.

import { COURSE } from './config.js';
import { mulberry32, valueNoise } from './rng.js';

const noiseA = valueNoise(1337);
const noiseB = valueNoise(90210);

// Island peaks: [x, z, radius, height]. The course weaves between them;
// the first and last islands carry the home and destination runways.
export const ISLANDS = [
  { x: 0, z: 260, r: 420, h: 34, runway: true },
  { x: -520, z: -420, r: 380, h: 88 },
  { x: 560, z: -980, r: 430, h: 118 },
  { x: -640, z: -1620, r: 400, h: 96 },
  { x: 480, z: -2280, r: 470, h: 142 },
  { x: -420, z: -2960, r: 390, h: 82 },
  { x: 660, z: -3560, r: 440, h: 124 },
  { x: -560, z: -4240, r: 410, h: 104 },
  { x: 240, z: -4920, r: 460, h: 128 },
  { x: 0, z: -5560, r: 440, h: 36, runway: true },
  // Distant dressing so the horizon is never empty.
  { x: -1500, z: -1400, r: 620, h: 170 },
  { x: 1600, z: -2600, r: 700, h: 195 },
  { x: -1700, z: -3800, r: 660, h: 180 },
  { x: 1500, z: -5000, r: 640, h: 165 },
  { x: -900, z: 700, r: 560, h: 120 },
  { x: 1100, z: 500, r: 600, h: 140 },
];

export function terrainHeight(x, z) {
  let height = -14; // seabed
  for (const island of ISLANDS) {
    const dx = x - island.x;
    const dz = z - island.z;
    const d2 = dx * dx + dz * dz;
    const r2 = island.r * island.r;
    if (d2 > r2 * 2.6) continue;
    const falloff = Math.exp(-d2 / (r2 * 0.55));
    let local = island.h * falloff;
    if (island.runway) {
      // Flatten the top into a plateau the strip can sit on.
      local = Math.min(local, 16 + 6 * falloff);
    } else if (local > 4) {
      const ridge = noiseA(x / 190, z / 190) * 0.65 + noiseB(x / 64, z / 64) * 0.35;
      local *= 0.72 + ridge * 0.62;
    }
    height = Math.max(height, local - 6);
  }
  return height;
}

export const RUNWAYS = ISLANDS.filter((i) => i.runway).map((i) => ({
  x: i.x,
  z: i.z,
  y: terrainHeight(i.x, i.z) + 0.4,
  length: 340,
  width: 30,
  heading: 0, // strips run north–south, along the course
}));

// The delivery course: rings alternate left/right and high/low so the pilot
// banks and climbs through the whole archipelago. The last ring hangs over
// the destination runway.
export function buildCourse() {
  const rings = [];
  for (let i = 0; i < COURSE.ringCount; i++) {
    const last = i === COURSE.ringCount - 1;
    const sway = Math.sin(i * 1.35) * 300;
    rings.push({
      index: i,
      x: last ? 0 : sway,
      y: last ? 78 : 92 + Math.sin(i * 2.1) * 46 + (i % 2) * 26,
      z: COURSE.firstRingZ - i * COURSE.ringSpacingZ,
      r: COURSE.ringRadius,
      passed: false,
      perfect: false,
    });
  }
  // Each ring faces back along the course so it reads as a hoop ahead.
  for (let i = 0; i < rings.length; i++) {
    const from = i === 0 ? { x: 0, y: COURSE.startAltitude, z: 120 } : rings[i - 1];
    const dx = rings[i].x - from.x;
    const dy = rings[i].y - from.y;
    const dz = rings[i].z - from.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    rings[i].normal = { x: dx / len, y: dy / len, z: dz / len };
  }
  return rings;
}

// Billboard clouds scattered along the route at flying altitude.
export function buildClouds() {
  const rand = mulberry32(4242);
  const clouds = [];
  for (let i = 0; i < 130; i++) {
    clouds.push({
      x: (rand() - 0.5) * 3400,
      y: 120 + rand() * 230,
      z: 500 - rand() * 6600,
      scale: 90 + rand() * 190,
      shade: rand(),
    });
  }
  return clouds;
}

// Pine trees and a few lit-window cottages on the gentler island slopes.
export function buildVegetation() {
  const rand = mulberry32(777);
  const trees = [];
  const houses = [];
  for (const island of ISLANDS) {
    if (island.r > 500) continue;
    const attempts = island.runway ? 60 : 150;
    for (let i = 0; i < attempts; i++) {
      const angle = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand()) * island.r * 0.92;
      const x = island.x + Math.cos(angle) * dist;
      const z = island.z + Math.sin(angle) * dist;
      if (island.runway && Math.abs(x - island.x) < 60) continue; // keep the strip clear
      const y = terrainHeight(x, z);
      if (y < 3 || y > 74) continue;
      const slope = Math.abs(terrainHeight(x + 14, z) - y) + Math.abs(terrainHeight(x, z + 14) - y);
      if (slope > 9) continue;
      if (rand() < 0.06 && houses.length < 46) {
        houses.push({ x, y, z, rot: rand() * Math.PI, hue: rand() });
      } else {
        trees.push({ x, y, z, size: 9 + rand() * 11, tone: rand() });
      }
    }
  }
  return { trees, houses };
}
