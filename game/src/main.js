// Sky Courier shell: screen flow (title → flight → victory / crash), the
// fixed-step game loop, chase camera, and wiring flight-model events to
// banners, particles and sound. `?scene=` presets stage deterministic
// moments for screenshots; normal play never touches them.

import { buildClouds, buildCourse, buildVegetation } from './world.js';
import { createFlight, gradeFor, stepFlight } from './flight.js';
import { Renderer } from './render.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';

const canvas = document.getElementById('game');
const world = { clouds: buildClouds(), ...buildVegetation() };
const renderer = new Renderer(canvas, world);
const hud = new Hud();
const sound = new SoundBank();

let screen = 'title'; // title | flying | paused | ended
let state = createFlight(buildCourse());
let clock = 0;
let camHeading = 0;
let camPitch = 0;
let puffTimer = 0;
let demoFrozen = false;

const $ = (id) => document.getElementById(id);
const titleScreen = $('title-screen');
const endScreen = $('end-screen');
const pauseScreen = $('pause-screen');
const flash = $('flash');

function startFlight() {
  sound.ensure();
  state = createFlight(buildCourse());
  camHeading = state.heading;
  camPitch = 0;
  screen = 'flying';
  demoFrozen = false;
  titleScreen.classList.remove('show');
  endScreen.classList.remove('show');
  pauseScreen.classList.remove('show');
  hud.showBanner('DELIVER 8 PARCELS', 'follow the golden arrow to the first ring', '#ffd166', clock, 2.4);
}

function endFlight() {
  screen = 'ended';
  sound.stopFlight();
  const won = state.phase === 'victory';
  $('end-title').textContent = won
    ? 'ALL PARCELS DELIVERED'
    : state.phase === 'ditched'
      ? 'DITCHED IN THE SEA'
      : 'DOWN AMONG THE PINES';
  $('end-grade').textContent = won ? gradeFor(state) : '✕';
  $('end-grade').style.color = won ? '#ffd166' : '#ff8f8f';
  const minutes = Math.floor(state.time / 60);
  const seconds = String(Math.floor(state.time % 60)).padStart(2, '0');
  const rows = [
    ['Parcels delivered', `${state.ringsPassed} / ${state.rings.length}`],
    ['Perfect threadings', state.perfectRings],
    ['Flight time', `${minutes}:${seconds}`],
  ];
  if (won && state.bonuses) {
    rows.push(['Hull bonus', `+${state.bonuses.hullBonus}`]);
    rows.push(['Fuel bonus', `+${state.bonuses.fuelBonus}`]);
    rows.push(['Time bonus', `+${state.bonuses.timeBonus}`]);
  }
  rows.push(['FINAL SCORE', state.score.toLocaleString('en-US')]);
  $('end-stats').innerHTML = rows
    .map(([label, value], i) =>
      `<div class="row${i === rows.length - 1 ? ' total' : ''}"><span>${label}</span><span>${value}</span></div>`)
    .join('');
  endScreen.classList.add('show');
  if (won) sound.fanfare();
  else sound.sadTrombone();
}

function togglePause() {
  if (screen === 'flying') {
    screen = 'paused';
    pauseScreen.classList.add('show');
    sound.stopFlight();
  } else if (screen === 'paused') {
    screen = 'flying';
    pauseScreen.classList.remove('show');
  }
}

function toggleMute() {
  sound.ensure();
  sound.setMuted(!sound.muted);
  $('mute-btn').textContent = sound.muted ? '🔇 Sound off' : '🔊 Sound on';
}

const input = new Input(canvas, {
  onStart: () => { if (screen === 'title' || screen === 'ended') startFlight(); },
  onRestart: () => { if (screen !== 'title') startFlight(); },
  onMute: toggleMute,
  onPause: togglePause,
  onGesture: () => sound.ensure(),
});
$('start-btn').addEventListener('click', startFlight);
$('again-btn').addEventListener('click', startFlight);
$('resume-btn').addEventListener('click', togglePause);
$('mute-btn').addEventListener('click', toggleMute);
window.addEventListener('resize', () => renderer.resize());

function handleEvents(ringInfo) {
  for (const event of state.events.splice(0)) {
    if (event.type === 'ring' || event.type === 'perfect') {
      const perfect = event.type === 'perfect';
      hud.showBanner(
        perfect ? 'PERFECT THREADING!' : 'PARCEL DELIVERED',
        `+${event.gained} · ${state.ringsPassed} of ${state.rings.length} delivered`,
        perfect ? '#7dffb0' : '#ffd166',
        clock,
      );
      sound.ring(perfect);
      const at = ringInfo && !ringInfo.behind
        ? ringInfo
        : { x: renderer.W / 2, y: renderer.H * 0.42 };
      renderer.burst(at.x, at.y, perfect ? '125,255,176' : '255,209,102', perfect ? 64 : 40);
    } else if (event.type === 'hit') {
      hud.showBanner('HULL DAMAGE!', `${event.hull} ${event.hull === 1 ? 'heart' : 'hearts'} left — mind the peaks`, '#ff9a8a', clock);
      sound.thud();
      flash.style.opacity = '1';
      setTimeout(() => { flash.style.opacity = '0'; }, 90);
    } else if (event.type === 'engine-out') {
      hud.showBanner('ENGINE OUT!', 'glide through the remaining rings', '#ffb0a0', clock, 2.6);
      sound.sputter();
    } else if (event.type === 'win' || event.type === 'lose') {
      endFlight();
    }
  }
}

const angleLerp = (a, b, t) => {
  let diff = (b - a) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
};

function chaseCamera(dt) {
  camHeading = angleLerp(camHeading, state.heading, Math.min(1, dt * 3.4));
  camPitch += (state.pitch - camPitch) * Math.min(1, dt * 3);
  const back = {
    x: Math.sin(camHeading),
    z: -Math.cos(camHeading),
  };
  const pos = {
    x: state.pos.x - back.x * 31,
    y: state.pos.y + 10.5 - camPitch * 7,
    z: state.pos.z - back.z * 31,
  };
  const lookAt = {
    x: state.pos.x + Math.sin(state.heading) * 66,
    y: state.pos.y + Math.sin(state.pitch * 0.62) * 66 + 2,
    z: state.pos.z - Math.cos(state.heading) * 66,
  };
  return { pos, lookAt, roll: -state.roll * 0.3 };
}

// Title backdrop: the courier circles the home island at golden hour.
function titleScene(dt) {
  clock += dt;
  const angle = clock * 0.11;
  state.pos = {
    x: Math.sin(angle) * 330,
    y: 118 + Math.sin(clock * 0.4) * 9,
    z: 60 + Math.cos(angle) * 330,
  };
  state.heading = angle + Math.PI / 2 + Math.PI;
  state.roll = 0.42;
  state.pitch = 0.02;
  state.speed = 56;
  camHeading = angleLerp(camHeading, state.heading, Math.min(1, dt * 2));
}

let lastTimestamp = performance.now();
let accumulator = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastTimestamp) / 1000);
  lastTimestamp = now;

  if (screen === 'title') {
    titleScene(dt);
  } else if (screen === 'flying' && !demoFrozen) {
    clock += dt;
    accumulator += dt;
    const step = 1 / 120;
    const controls = input.read(renderer.W, renderer.H);
    while (accumulator >= step) {
      stepFlight(state, controls, step);
      accumulator -= step;
      if (state.phase !== 'flying') break;
    }
    sound.updateFlight(state.speed, controls.boost, state.engineOut);
    puffTimer -= dt;
    if (puffTimer <= 0 && renderer.planeScreen) {
      puffTimer = controls.boost ? 0.035 : 0.075;
      renderer.puff(renderer.planeScreen.x, renderer.planeScreen.y + 52 * (renderer.H / 720), controls.boost);
    }
  } else if (demoFrozen) {
    clock += dt; // prop, pulse and glitter keep living in staged scenes
  }

  const ringInfo = renderer.draw(
    { state, time: clock, camera: chaseCamera(screen === 'title' ? dt : Math.max(dt, 0.001)), showPlane: true },
    screen === 'paused' ? 0 : dt,
  );
  if (screen === 'flying' || screen === 'ended') handleEvents(ringInfo);
  hud.update(state, screen === 'flying' ? ringInfo : null, clock, renderer.W, renderer.H);
}

// --- staged scenes for screenshots (deterministic, physics frozen) ----------
function stageScene(name) {
  const rings = buildCourse();
  state = createFlight(rings);
  const pass = (index, perfect) => {
    rings[index].passed = true;
    rings[index].perfect = perfect;
  };
  if (name === 'cover' || name === 'perfect' || name === 'victory') {
    titleScreen.classList.remove('show');
    screen = 'flying';
    demoFrozen = true;
  }
  if (name === 'cover') {
    pass(0, true);
    pass(1, false);
    state.ringsPassed = 2;
    state.perfectRings = 1;
    state.score = 1250;
    state.time = 47;
    state.fuel = 79;
    const ring = rings[2];
    state.pos = { x: ring.x - 46, y: ring.y + 7, z: ring.z + 268 };
    state.heading = Math.atan2(ring.x - state.pos.x, -(ring.z - state.pos.z));
    state.roll = -0.17;
    state.pitch = 0.045;
    state.speed = 61;
  } else if (name === 'perfect') {
    pass(0, true);
    pass(1, false);
    pass(2, true);
    pass(3, true);
    state.ringsPassed = 4;
    state.perfectRings = 3;
    state.score = 2100;
    state.time = 83;
    state.fuel = 61;
    const ring = rings[3];
    state.pos = { x: ring.x + 14, y: ring.y + 3, z: ring.z - 96 };
    state.heading = Math.atan2(rings[4].x - state.pos.x, -(rings[4].z - state.pos.z));
    state.roll = 0.38;
    state.pitch = 0.1;
    state.speed = 72;
    hud.showBanner('PERFECT THREADING!', '+250 · 4 of 8 delivered', '#7dffb0', 0, 9999);
    setTimeout(() => renderer.burst(renderer.W / 2, renderer.H * 0.4, '125,255,176', 70), 320);
  } else if (name === 'victory') {
    rings.forEach((ring, i) => pass(i, i % 2 === 0));
    state.ringsPassed = 8;
    state.perfectRings = 4;
    state.time = 128;
    state.fuel = 34;
    state.hull = 3;
    state.phase = 'victory';
    state.bonuses = { hullBonus: 600, fuelBonus: 136, timeBonus: 132 };
    state.score = 800 + 600 + 868;
    const ring = rings[7];
    state.pos = { x: ring.x - 30, y: ring.y + 16, z: ring.z + 210 };
    state.heading = 0.12;
    state.roll = 0.14;
    state.pitch = 0.03;
    state.speed = 54;
    endFlight();
  }
  camHeading = state.heading;
  camPitch = state.pitch;
}

const sceneParam = new URLSearchParams(location.search).get('scene');
if (sceneParam) stageScene(sceneParam);

// Read-only handle for automated play-tests.
window.__skyCourier = { get state() { return state; }, get screen() { return screen; } };

requestAnimationFrame(frame);
