// Chase-camera renderer: a real 3D projection of the analytic island
// heightfield onto a 2D canvas — sunset sky and sun, glittering sea, shaded
// terrain, runways, pines and cottages, billboard clouds, glowing delivery
// rings and the courier plane itself, banked in the lower centre of frame.

import { RUNWAYS, terrainHeight } from './world.js';
import { mulberry32 } from './rng.js';

const SUN_DIR = normalize({ x: -0.34, y: 0.15, z: -0.93 });
const HORIZON = [255, 166, 102];

function normalize(v) {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const cross = (a, b) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

function mix(c1, c2, t) {
  return [
    Math.round(c1[0] + (c2[0] - c1[0]) * t),
    Math.round(c1[1] + (c2[1] - c1[1]) * t),
    Math.round(c1[2] + (c2[2] - c1[2]) * t),
  ];
}
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// Terrain palette, warmed by the low sun.
function terrainColor(height, checker) {
  let c;
  if (height < 2.2) c = [238, 205, 150]; // sand
  else if (height < 16) c = mix([122, 184, 96], [86, 158, 84], height / 16);
  else if (height < 48) c = mix([86, 158, 84], [52, 116, 72], (height - 16) / 32);
  else if (height < 84) c = mix([52, 116, 72], [128, 104, 84], (height - 48) / 36);
  else if (height < 112) c = mix([128, 104, 84], [168, 140, 118], (height - 84) / 28);
  else c = mix([168, 140, 118], [250, 238, 224], Math.min(1, (height - 112) / 30));
  if (checker) c = mix(c, [255, 190, 120], 0.035);
  return c;
}

// --- pre-rendered cloud sprites (warm-lit and dusk-shaded) ------------------
function makeCloudSprite(lit) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  const rand = mulberry32(lit ? 11 : 23);
  for (let i = 0; i < 26; i++) {
    const x = 34 + rand() * 188;
    const y = 52 + rand() * 34 - Math.abs(x - 128) * 0.12;
    const r = 17 + rand() * 30;
    const grad = g.createRadialGradient(x, y - r * 0.35, r * 0.1, x, y, r);
    if (lit) {
      grad.addColorStop(0, 'rgba(255,244,226,0.85)');
      grad.addColorStop(0.65, 'rgba(255,205,168,0.55)');
      grad.addColorStop(1, 'rgba(255,170,140,0)');
    } else {
      grad.addColorStop(0, 'rgba(214,196,226,0.8)');
      grad.addColorStop(0.65, 'rgba(150,128,180,0.5)');
      grad.addColorStop(1, 'rgba(120,100,160,0)');
    }
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

export class Renderer {
  constructor(canvas, world) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.world = world; // { clouds, trees, houses }
    this.cloudLit = makeCloudSprite(true);
    this.cloudShade = makeCloudSprite(false);
    this.particles = [];
    this.stars = [];
    const rand = mulberry32(99);
    for (let i = 0; i < 130; i++) {
      this.stars.push({ x: rand(), y: rand() * 0.42, r: 0.6 + rand() * 1.4, tw: rand() * 6.28 });
    }
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.W = this.canvas.clientWidth;
    this.H = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.W * dpr);
    this.canvas.height = Math.round(this.H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.focal = this.H * 1.12;
  }

  burst(x, y, color, count = 42) {
    const rand = Math.random;
    for (let i = 0; i < count; i++) {
      const angle = rand() * Math.PI * 2;
      const speed = 60 + rand() * 320;
      this.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        life: 0.9 + rand() * 0.7,
        age: 0,
        size: 2 + rand() * 4,
        color,
        gravity: 260,
      });
    }
  }

  puff(x, y, big = false) {
    this.particles.push({
      x: x + (Math.random() - 0.5) * 14,
      y,
      vx: (Math.random() - 0.5) * 26,
      vy: 90 + Math.random() * 70,
      life: 0.85,
      age: 0,
      size: big ? 13 : 8,
      color: '255,240,224',
      gravity: -30,
      soft: true,
    });
  }

  // scene: { state, time, camera: {pos, lookAt, roll}, showPlane }
  // returns screen info for the next ring so the HUD can draw its guide arrow.
  draw(scene, dt) {
    const { ctx, W, H } = this;
    const { state, time } = scene;
    const cam = scene.camera;
    const fwd = normalize(sub(cam.lookAt, cam.pos));
    let right = normalize(cross(fwd, { x: 0, y: 1, z: 0 }));
    let up = cross(right, fwd);
    if (cam.roll) {
      const cos = Math.cos(cam.roll);
      const sin = Math.sin(cam.roll);
      const r2 = {
        x: right.x * cos + up.x * sin,
        y: right.y * cos + up.y * sin,
        z: right.z * cos + up.z * sin,
      };
      const u2 = {
        x: up.x * cos - right.x * sin,
        y: up.y * cos - right.y * sin,
        z: up.z * cos - right.z * sin,
      };
      right = r2;
      up = u2;
    }
    const project = (p) => {
      const rel = sub(p, cam.pos);
      const cz = dot(rel, fwd);
      if (cz < 1.2) return null;
      return {
        x: W / 2 + (dot(rel, right) / cz) * this.focal,
        y: H / 2 - (dot(rel, up) / cz) * this.focal,
        z: cz,
      };
    };
    this.project = project;

    this.drawSky(time, project, cam);
    this.drawSea(time, project, cam, fwd);
    this.drawTerrain(project, cam);
    this.drawRunways(project);
    this.drawBillboards(project, time);
    const ringInfo = this.drawRings(project, state, time);
    this.drawParticles(dt);
    if (scene.showPlane) this.drawPlane(state, time);
    this.drawVignette();
    return ringInfo;
  }

  drawSky(time, project, cam) {
    const { ctx, W, H } = this;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#232052');
    grad.addColorStop(0.34, '#5c3a72');
    grad.addColorStop(0.58, '#c65a6e');
    grad.addColorStop(0.76, '#ff8f52');
    grad.addColorStop(0.9, '#ffc46b');
    grad.addColorStop(1, '#ffe3a1');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Early stars in the indigo band.
    for (const star of this.stars) {
      const alpha = (1 - star.y / 0.42) * (0.35 + 0.3 * Math.sin(time * 1.7 + star.tw));
      if (alpha <= 0.02) continue;
      ctx.fillStyle = `rgba(255,246,230,${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(star.x * W, star.y * H, star.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sun disc + glow, projected from its fixed direction.
    const sunPoint = project({
      x: cam.pos.x + SUN_DIR.x * 6000,
      y: cam.pos.y + SUN_DIR.y * 6000,
      z: cam.pos.z + SUN_DIR.z * 6000,
    });
    this.sunScreen = sunPoint;
    if (sunPoint) {
      const glow = ctx.createRadialGradient(sunPoint.x, sunPoint.y, 4, sunPoint.x, sunPoint.y, H * 0.55);
      glow.addColorStop(0, 'rgba(255,236,190,0.95)');
      glow.addColorStop(0.12, 'rgba(255,196,110,0.55)');
      glow.addColorStop(0.45, 'rgba(255,140,80,0.18)');
      glow.addColorStop(1, 'rgba(255,120,70,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#ffe6a8';
      ctx.beginPath();
      ctx.arc(sunPoint.x, sunPoint.y, H * 0.045, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawSea(time, project, cam, fwd) {
    const { ctx, W, H } = this;
    const horizonPoint = project({
      x: cam.pos.x + fwd.x * 7000,
      y: 0,
      z: cam.pos.z + fwd.z * 7000,
    });
    const horizonY = horizonPoint ? horizonPoint.y : H * 0.62;
    if (horizonY >= H) return;
    const top = Math.max(0, horizonY);
    const grad = ctx.createLinearGradient(0, top, 0, H);
    grad.addColorStop(0, '#e8906a');
    grad.addColorStop(0.14, '#7e6a8e');
    grad.addColorStop(0.42, '#2e5f7e');
    grad.addColorStop(1, '#173d5c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, top, W, H - top);

    // Sun glitter: a shimmering column under the sun.
    if (this.sunScreen) {
      const rand = mulberry32(Math.floor(time * 9));
      ctx.fillStyle = 'rgba(255,214,150,0.5)';
      for (let i = 0; i < 90; i++) {
        const t = rand();
        const y = top + 4 + t * t * (H - top - 8);
        const spread = 14 + t * 150;
        const x = this.sunScreen.x + (rand() - 0.5) * 2 * spread;
        const w = 3 + rand() * (6 + t * 26);
        ctx.globalAlpha = 0.12 + rand() * 0.4 * (1 - t * 0.5);
        ctx.fillRect(x - w / 2, y, w, 1.6);
      }
      ctx.globalAlpha = 1;
    }
  }

  drawTerrain(project, cam) {
    const { ctx, W, H } = this;
    const step = 46;
    const half = 1564;
    const originX = Math.round(cam.pos.x / step) * step;
    const originZ = Math.round(cam.pos.z / step) * step;
    const n = Math.floor((half * 2) / step);
    const grid = [];
    for (let j = 0; j <= n; j++) {
      const row = [];
      for (let i = 0; i <= n; i++) {
        const x = originX - half + i * step;
        const z = originZ - half + j * step;
        const y = terrainHeight(x, z);
        row.push({ x, y, z, screen: y > -2 ? project({ x, y, z }) : null });
      }
      grid.push(row);
    }
    const quads = [];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const a = grid[j][i];
        const b = grid[j][i + 1];
        const c = grid[j + 1][i + 1];
        const d = grid[j + 1][i];
        const avgY = (a.y + b.y + c.y + d.y) / 4;
        if (avgY < 0.4) continue;
        if (!a.screen || !b.screen || !c.screen || !d.screen) continue;
        const depth = (a.screen.z + b.screen.z + c.screen.z + d.screen.z) / 4;
        const minX = Math.min(a.screen.x, b.screen.x, c.screen.x, d.screen.x);
        const maxX = Math.max(a.screen.x, b.screen.x, c.screen.x, d.screen.x);
        const minY = Math.min(a.screen.y, b.screen.y, c.screen.y, d.screen.y);
        const maxY = Math.max(a.screen.y, b.screen.y, c.screen.y, d.screen.y);
        if (maxX < -80 || minX > W + 80 || maxY < -80 || minY > H + 80) continue;
        quads.push({ a, b, c, d, avgY, depth, checker: (i + j) % 2 === 0 });
      }
    }
    quads.sort((p, q) => q.depth - p.depth);
    for (const quad of quads) {
      const fog = 1 - Math.exp(-quad.depth / 1750);
      // Slope shading: west faces catch the low sun, east faces fall to shade.
      const westSlope = (quad.a.y + quad.d.y - quad.b.y - quad.c.y) / 2;
      const shade = Math.max(-0.2, Math.min(0.22, westSlope * 0.016));
      let base = terrainColor(quad.avgY, quad.checker);
      base = shade >= 0 ? mix(base, [255, 206, 150], shade) : mix(base, [52, 44, 84], -shade);
      const color = mix(base, HORIZON, fog * 0.82);
      ctx.fillStyle = rgb(color);
      ctx.beginPath();
      ctx.moveTo(quad.a.screen.x, quad.a.screen.y);
      ctx.lineTo(quad.b.screen.x, quad.b.screen.y);
      ctx.lineTo(quad.c.screen.x, quad.c.screen.y);
      ctx.lineTo(quad.d.screen.x, quad.d.screen.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawRunways(project) {
    const { ctx } = this;
    for (const runway of RUNWAYS) {
      const hw = runway.width / 2;
      const hl = runway.length / 2;
      const corners = [
        { x: runway.x - hw, y: runway.y, z: runway.z - hl },
        { x: runway.x + hw, y: runway.y, z: runway.z - hl },
        { x: runway.x + hw, y: runway.y, z: runway.z + hl },
        { x: runway.x - hw, y: runway.y, z: runway.z + hl },
      ].map(project);
      if (corners.some((p) => !p)) continue;
      ctx.fillStyle = '#3d3a44';
      ctx.beginPath();
      corners.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fill();
      // Centreline dashes + threshold bars.
      ctx.strokeStyle = 'rgba(255,244,214,0.9)';
      for (let t = -0.92; t <= 0.92; t += 0.16) {
        const p1 = project({ x: runway.x, y: runway.y + 0.2, z: runway.z + t * hl });
        const p2 = project({ x: runway.x, y: runway.y + 0.2, z: runway.z + (t + 0.07) * hl });
        if (!p1 || !p2) continue;
        ctx.lineWidth = Math.max(1, (2.2 * this.focal) / p1.z);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }
      // Edge lights, lit for the dusk arrival.
      ctx.fillStyle = '#ffd98a';
      for (let t = -1; t <= 1.01; t += 0.2) {
        for (const side of [-1, 1]) {
          const p = project({ x: runway.x + side * (hw + 2), y: runway.y + 1, z: runway.z + t * hl });
          if (!p) continue;
          const r = Math.max(1.1, (1.1 * this.focal) / p.z);
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  drawBillboards(project, time) {
    const { ctx, W, H } = this;
    const items = [];
    for (const cloud of this.world.clouds) {
      const p = project(cloud);
      if (!p || p.z > 4200) continue;
      items.push({ kind: 'cloud', p, cloud });
    }
    for (const tree of this.world.trees) {
      const p = project(tree);
      if (!p || p.z > 2400) continue;
      items.push({ kind: 'tree', p, tree });
    }
    for (const house of this.world.houses) {
      const p = project(house);
      if (!p || p.z > 2400) continue;
      items.push({ kind: 'house', p, house });
    }
    items.sort((a, b) => b.p.z - a.p.z);

    for (const item of items) {
      const { p } = item;
      if (p.x < -420 || p.x > W + 420 || p.y < -320 || p.y > H + 160) continue;
      const fog = 1 - Math.exp(-p.z / 2000);
      if (item.kind === 'cloud') {
        const w = (item.cloud.scale * this.focal) / p.z;
        const sprite = item.cloud.shade > 0.45 ? this.cloudLit : this.cloudShade;
        ctx.globalAlpha = Math.max(0.14, 0.92 - fog * 0.75);
        ctx.drawImage(sprite, p.x - w / 2, p.y - w / 4, w, w / 2);
        ctx.globalAlpha = 1;
      } else if (item.kind === 'tree') {
        const h = (item.tree.size * this.focal) / p.z;
        if (h < 3) continue;
        const w = h * 0.42;
        const green = mix([30, 92, 58], [58, 132, 74], item.tree.tone);
        ctx.fillStyle = rgb(mix(green, HORIZON, fog * 0.8));
        for (let tier = 0; tier < 3; tier++) {
          const ty = p.y - (h * tier) / 3;
          const tw = w * (1 - tier * 0.26);
          ctx.beginPath();
          ctx.moveTo(p.x - tw / 2, ty);
          ctx.lineTo(p.x + tw / 2, ty);
          ctx.lineTo(p.x, ty - h * 0.44);
          ctx.closePath();
          ctx.fill();
        }
        ctx.fillStyle = rgb(mix([96, 66, 44], HORIZON, fog * 0.8));
        ctx.fillRect(p.x - Math.max(1, w * 0.05), p.y - h * 0.06, Math.max(2, w * 0.1), h * 0.08);
      } else {
        const s = (11 * this.focal) / p.z;
        if (s < 4) continue;
        const wall = mix([246, 232, 210], [232, 196, 168], item.house.hue);
        ctx.fillStyle = rgb(mix(wall, HORIZON, fog * 0.8));
        ctx.fillRect(p.x - s * 0.55, p.y - s * 0.62, s * 1.1, s * 0.62);
        ctx.fillStyle = rgb(mix([168, 74, 58], HORIZON, fog * 0.8));
        ctx.beginPath();
        ctx.moveTo(p.x - s * 0.68, p.y - s * 0.6);
        ctx.lineTo(p.x + s * 0.68, p.y - s * 0.6);
        ctx.lineTo(p.x, p.y - s * 1.08);
        ctx.closePath();
        ctx.fill();
        // Lit windows for the evening round.
        ctx.fillStyle = `rgba(255,206,110,${0.95 - fog * 0.6})`;
        ctx.fillRect(p.x - s * 0.34, p.y - s * 0.44, s * 0.2, s * 0.24);
        ctx.fillRect(p.x + s * 0.16, p.y - s * 0.44, s * 0.2, s * 0.24);
      }
    }
    void time;
  }

  drawRings(project, state, time) {
    const { ctx } = this;
    let nextInfo = null;
    // Far rings first so the next ring always draws on top.
    const ordered = [...state.rings].sort((a, b) => {
      const da = Math.hypot(a.x - state.pos.x, a.z - state.pos.z);
      const db = Math.hypot(b.x - state.pos.x, b.z - state.pos.z);
      return db - da;
    });
    for (const ring of ordered) {
      const isNext = ring.index === state.ringsPassed && state.phase === 'flying';
      const centre = project(ring);
      if (isNext) {
        const dist = Math.hypot(ring.x - state.pos.x, ring.y - state.pos.y, ring.z - state.pos.z);
        nextInfo = centre
          ? { x: centre.x, y: centre.y, behind: false, dist }
          : { x: this.W / 2, y: this.H / 2, behind: true, dist };
      }
      if (!centre || centre.z > 3400) continue;
      const n = ring.normal;
      const u = normalize(cross(n, { x: 0, y: 1, z: 0 }));
      const v = cross(n, u);
      const points = [];
      let ok = true;
      for (let i = 0; i <= 30; i++) {
        const a = (i / 30) * Math.PI * 2;
        const p = project({
          x: ring.x + (u.x * Math.cos(a) + v.x * Math.sin(a)) * ring.r,
          y: ring.y + (u.y * Math.cos(a) + v.y * Math.sin(a)) * ring.r,
          z: ring.z + (u.z * Math.cos(a) + v.z * Math.sin(a)) * ring.r,
        });
        if (!p) { ok = false; break; }
        points.push(p);
      }
      if (!ok) continue;

      if (isNext) {
        // Beacon column so the target reads from across the archipelago.
        const top = project({ x: ring.x, y: ring.y + 300, z: ring.z });
        if (top) {
          const beam = ctx.createLinearGradient(0, top.y, 0, centre.y);
          beam.addColorStop(0, 'rgba(255,205,90,0)');
          beam.addColorStop(1, 'rgba(255,205,90,0.34)');
          ctx.fillStyle = beam;
          const bw = Math.max(3, (7 * this.focal) / centre.z);
          ctx.fillRect(centre.x - bw / 2, top.y, bw, centre.y - top.y);
        }
      }

      const pulse = isNext ? 0.82 + 0.18 * Math.sin(time * 4.2) : 1;
      const tube = Math.max(1.6, (2.1 * this.focal) / centre.z);
      const stroke = (width, style) => {
        ctx.strokeStyle = style;
        ctx.lineWidth = width;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke();
      };
      if (ring.passed) {
        stroke(tube * 2.2, 'rgba(110,255,170,0.16)');
        stroke(tube, 'rgba(140,255,190,0.55)');
      } else if (isNext) {
        stroke(tube * 3.4, `rgba(255,180,60,${0.3 * pulse})`);
        stroke(tube * 1.7, `rgba(255,205,80,${0.95 * pulse})`);
        stroke(tube * 0.7, 'rgba(255,248,220,0.98)');
        // Orbiting chevrons + centre diamond.
        ctx.fillStyle = 'rgba(255,230,160,0.95)';
        for (let k = 0; k < 4; k++) {
          const a = time * 1.6 + (k * Math.PI) / 2;
          const px = centre.x + Math.cos(a) * ((ring.r * this.focal) / centre.z) * 1.16;
          const py = centre.y + Math.sin(a) * ((ring.r * this.focal) / centre.z) * 1.16;
          const s = Math.max(3, (2.4 * this.focal) / centre.z);
          ctx.beginPath();
          ctx.moveTo(px, py - s);
          ctx.lineTo(px + s * 0.7, py);
          ctx.lineTo(px, py + s);
          ctx.lineTo(px - s * 0.7, py);
          ctx.closePath();
          ctx.fill();
        }
        const d = Math.max(3.5, (2.6 * this.focal) / centre.z);
        ctx.beginPath();
        ctx.moveTo(centre.x, centre.y - d);
        ctx.lineTo(centre.x + d * 0.65, centre.y);
        ctx.lineTo(centre.x, centre.y + d);
        ctx.lineTo(centre.x - d * 0.65, centre.y);
        ctx.closePath();
        ctx.fill();
      } else {
        stroke(tube * 2, 'rgba(140,220,255,0.14)');
        stroke(tube * 0.9, 'rgba(170,232,255,0.6)');
      }
    }
    return nextInfo;
  }

  drawParticles(dt) {
    const { ctx } = this;
    this.particles = this.particles.filter((p) => (p.age += dt) < p.life);
    for (const p of this.particles) {
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const fade = 1 - p.age / p.life;
      if (p.soft) {
        const r = p.size * (1 + p.age * 1.8);
        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        grad.addColorStop(0, `rgba(${p.color},${0.34 * fade})`);
        grad.addColorStop(1, `rgba(${p.color},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(${p.color},${fade})`;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size * 0.62);
      }
    }
  }

  // The courier plane, rear three-quarter view, banked with the roll input.
  drawPlane(state, time) {
    const { ctx, W, H } = this;
    const s = H / 720;
    const cx = W / 2 - Math.sin(state.roll) * 46 * s;
    const cy = H * 0.645 - state.pitch * 130 * s;
    this.planeScreen = { x: cx, y: cy };

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(state.roll * 0.82);
    ctx.scale(s, s);

    const shade = (points, fill) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      ctx.fill();
    };

    // Soft shadow-glow under the airframe to lift it off the terrain.
    const glow = ctx.createRadialGradient(0, 18, 8, 0, 18, 230);
    glow.addColorStop(0, 'rgba(40,16,60,0.34)');
    glow.addColorStop(1, 'rgba(40,16,60,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-240, -70, 480, 190);

    // Tailplane + fin (behind everything).
    shade([[-72, 34], [-16, 26], [16, 26], [72, 34], [66, 46], [-66, 46]], '#c93b3b');
    shade([[-66, 46], [66, 46], [60, 52], [-60, 52]], '#8e2626');
    shade([[-7, 30], [0, -34], [9, 30], [5, 44], [-5, 44]], '#d64545');
    shade([[0, -34], [9, 30], [5, 44], [0, 44]], '#a52f2f');
    ctx.fillStyle = '#ffe9bd';
    ctx.beginPath();
    ctx.arc(1, 6, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c93b3b';
    ctx.beginPath();
    ctx.arc(1, 6, 4.2, 0, Math.PI * 2);
    ctx.fill();

    // Main wing with dihedral, cream top, red tips.
    shade([[-196, -16], [-30, 2], [30, 2], [196, -16], [188, 4], [26, 22], [-26, 22], [-188, 4]], '#f6e3c2');
    shade([[-196, -16], [-146, -11], [-140, 9], [-188, 4]], '#d64545');
    shade([[196, -16], [146, -11], [140, 9], [188, 4]], '#d64545');
    shade([[-188, 4], [188, 4], [182, 13], [-182, 13]], 'rgba(190,140,90,0.55)');
    ctx.fillStyle = 'rgba(120,72,40,0.75)';
    ctx.font = '700 13px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('SKY·8', -96, 3);
    ctx.fillText('SKY·8', 96, 3);

    // Fuselage: red teardrop from tail to nose.
    const body = ctx.createLinearGradient(-24, 0, 24, 0);
    body.addColorStop(0, '#8e2626');
    body.addColorStop(0.38, '#e05252');
    body.addColorStop(0.62, '#f06a5a');
    body.addColorStop(1, '#9c2b2b');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(0, -52);
    ctx.bezierCurveTo(23, -46, 27, -12, 24, 14);
    ctx.bezierCurveTo(21, 36, 10, 50, 0, 54);
    ctx.bezierCurveTo(-10, 50, -21, 36, -24, 14);
    ctx.bezierCurveTo(-27, -12, -23, -46, 0, -52);
    ctx.fill();
    // Cream cheatline.
    ctx.strokeStyle = 'rgba(255,233,189,0.9)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-22, 16);
    ctx.quadraticCurveTo(0, 26, 22, 16);
    ctx.stroke();

    // Canopy glass with the pilot's silhouette.
    const glass = ctx.createLinearGradient(-14, -34, 16, 8);
    glass.addColorStop(0, '#bfe9ff');
    glass.addColorStop(0.5, '#5fa8c9');
    glass.addColorStop(1, '#2c5f7e');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.ellipse(0, -14, 15, 25, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(38,30,52,0.85)';
    ctx.beginPath();
    ctx.arc(0, -8, 7, 0, Math.PI * 2); // helmet
    ctx.fill();
    ctx.fillRect(-8, -2, 16, 12); // shoulders
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(-4, -20, 6, 13, -0.35, Math.PI * 0.9, Math.PI * 1.7);
    ctx.stroke();

    // Parcel crate slung under the belly.
    shade([[-17, 34], [17, 34], [14, 58], [-14, 58]], '#b07a45');
    shade([[-17, 34], [17, 34], [16, 42], [-16, 42]], '#8a5a30');
    ctx.strokeStyle = 'rgba(90,58,30,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 34);
    ctx.lineTo(0, 58);
    ctx.moveTo(-16, 46);
    ctx.lineTo(16, 46);
    ctx.stroke();
    ctx.fillStyle = '#fff6e0';
    ctx.fillRect(4, 44, 10, 8);

    // Landing gear.
    ctx.strokeStyle = '#4a3a3a';
    ctx.lineWidth = 4;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 34, 14);
      ctx.lineTo(side * 44, 40);
      ctx.stroke();
      ctx.fillStyle = '#2c2626';
      ctx.beginPath();
      ctx.ellipse(side * 46, 46, 8, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c9b8a0';
      ctx.beginPath();
      ctx.arc(side * 46, 46, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Propeller: blurred disc + spinning blades + spinner.
    ctx.fillStyle = 'rgba(255,240,220,0.13)';
    ctx.beginPath();
    ctx.ellipse(0, -56, 66, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,240,220,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, -56, 66, 15, 0, 0, Math.PI * 2);
    ctx.stroke();
    const bladeAngle = time * 34;
    ctx.strokeStyle = 'rgba(70,44,30,0.85)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    for (let k = 0; k < 2; k++) {
      const a = bladeAngle + k * Math.PI;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * -60, -56 + Math.sin(a) * -13);
      ctx.lineTo(Math.cos(a) * 60, -56 + Math.sin(a) * 13);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffe9bd';
    ctx.beginPath();
    ctx.ellipse(0, -56, 9, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Navigation lights: red port, green starboard, blinking tail strobe.
    const light = (x, y, color, r = 5) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3.2);
      g.addColorStop(0, color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r * 3.2, 0, Math.PI * 2);
      ctx.fill();
    };
    light(-194, -8, 'rgba(255,70,70,0.95)');
    light(194, -8, 'rgba(80,255,150,0.95)');
    if (Math.sin(time * 5.2) > 0.55) light(0, 54, 'rgba(255,255,255,0.95)', 4);

    ctx.restore();
  }

  drawVignette() {
    const { ctx, W, H } = this;
    const grad = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
    grad.addColorStop(0, 'rgba(20,8,40,0)');
    grad.addColorStop(1, 'rgba(20,8,40,0.34)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }
}
