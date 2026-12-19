// The lit instrument panel: big altitude / speed / heading readouts, a
// compass strip, an artificial horizon, fuel and hull gauges, parcel pips,
// score, timer, centre banners and the guide arrow to the next ring.

import { headingDegrees } from './flight.js';

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    this.score = $('hud-score');
    this.parcels = $('hud-parcels');
    this.timer = $('hud-timer');
    this.alt = $('hud-alt');
    this.spd = $('hud-spd');
    this.hdg = $('hud-hdg');
    this.fuelFill = $('hud-fuel-fill');
    this.fuelText = $('hud-fuel-text');
    this.hull = $('hud-hull');
    this.banner = $('hud-banner');
    this.bannerTitle = $('hud-banner-title');
    this.bannerSub = $('hud-banner-sub');
    this.arrow = $('hud-arrow');
    this.arrowDist = $('hud-arrow-dist');
    this.warning = $('hud-warning');
    this.compass = $('hud-compass').getContext('2d');
    this.horizon = $('hud-horizon').getContext('2d');
    this.bannerUntil = 0;
    this.lastParcels = -1;
    this.lastHull = -1;
  }

  showBanner(title, sub, color, now, seconds = 1.7) {
    this.bannerTitle.textContent = title;
    this.bannerSub.textContent = sub || '';
    this.bannerTitle.style.color = color;
    this.banner.classList.add('show');
    this.bannerUntil = now + seconds;
  }

  update(state, ringInfo, now, viewW, viewH) {
    this.score.textContent = state.score.toLocaleString('en-US');
    const minutes = Math.floor(state.time / 60);
    const seconds = Math.floor(state.time % 60);
    this.timer.textContent = `${minutes}:${String(seconds).padStart(2, '0')}`;

    if (state.ringsPassed !== this.lastParcels) {
      this.lastParcels = state.ringsPassed;
      this.parcels.innerHTML = state.rings
        .map((ring) => `<span class="pip${ring.passed ? (ring.perfect ? ' perfect' : ' done') : ''}"></span>`)
        .join('');
    }
    if (state.hull !== this.lastHull) {
      this.lastHull = state.hull;
      this.hull.innerHTML = [0, 1, 2]
        .map((i) => `<span class="hull-heart${i < state.hull ? '' : ' lost'}">♥</span>`)
        .join('');
    }

    this.alt.textContent = Math.max(0, Math.round(state.pos.y));
    this.spd.textContent = Math.round(state.speed * 3.6); // km/h
    const heading = headingDegrees(state);
    this.hdg.textContent = String(Math.round(heading)).padStart(3, '0');

    const fuelPct = Math.max(0, Math.min(100, state.fuel));
    this.fuelFill.style.width = `${fuelPct}%`;
    this.fuelFill.className = fuelPct < 22 ? 'low' : fuelPct < 45 ? 'mid' : '';
    this.fuelText.textContent = state.engineOut ? 'ENGINE OUT' : `${Math.round(fuelPct)}%`;

    this.drawCompass(heading);
    this.drawHorizon(state);

    if (now > this.bannerUntil) this.banner.classList.remove('show');

    // Warnings take the slot under the compass.
    let warning = '';
    if (state.phase === 'flying' && state.engineOut) warning = '⚠ ENGINE OUT — GLIDE TO THE RING';
    else if (state.phase === 'flying' && state.stall) warning = '⚠ STALL — NOSE DOWN, GAIN SPEED';
    else if (state.phase === 'flying' && state.fuel < 22) warning = '⚠ LOW FUEL';
    this.warning.textContent = warning;
    this.warning.classList.toggle('show', Boolean(warning));

    // Guide arrow to the next ring, pinned to the screen edge when needed.
    if (ringInfo && state.phase === 'flying') {
      const dx = ringInfo.x - viewW / 2;
      const dy = ringInfo.y - viewH / 2;
      const distPx = Math.hypot(dx, dy);
      if (!ringInfo.behind && distPx < 150) {
        this.arrow.classList.remove('show');
      } else {
        const angle = ringInfo.behind
          ? Math.atan2(viewH * 0.32, dx >= 0 ? -viewW * 0.4 : viewW * 0.4)
          : Math.atan2(dy, dx);
        const marginX = viewW * 0.42;
        const marginY = viewH * 0.36;
        const scale = Math.min(
          marginX / Math.max(Math.abs(Math.cos(angle)), 0.001),
          marginY / Math.max(Math.abs(Math.sin(angle)), 0.001),
        );
        const ax = viewW / 2 + Math.cos(angle) * Math.min(scale, Math.max(distPx, 190));
        const ay = viewH / 2 + Math.sin(angle) * Math.min(scale, Math.max(distPx, 190));
        this.arrow.style.transform = `translate(${ax}px, ${ay}px)`;
        this.arrow.querySelector('.arrow-head').style.transform = `rotate(${angle + Math.PI / 2}rad)`;
        this.arrowDist.textContent = `${Math.round(ringInfo.dist)} m`;
        this.arrow.classList.add('show');
      }
    } else {
      this.arrow.classList.remove('show');
    }
  }

  drawCompass(heading) {
    const ctx = this.compass;
    const W = 380;
    const H = 36;
    ctx.clearRect(0, 0, W, H);
    const pxPerDeg = 2.6;
    ctx.textAlign = 'center';
    for (let deg = -80; deg <= 80; deg += 5) {
      const value = ((Math.round(heading / 5) * 5 + deg) % 360 + 360) % 360;
      const x = W / 2 + (value - heading + (value - heading > 180 ? -360 : value - heading < -180 ? 360 : 0)) * pxPerDeg;
      if (x < 4 || x > W - 4) continue;
      const major = value % 45 === 0;
      ctx.strokeStyle = major ? 'rgba(255,220,160,0.95)' : 'rgba(255,240,220,0.45)';
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(x, H - 4);
      ctx.lineTo(x, H - (major ? 15 : 9));
      ctx.stroke();
      if (major) {
        const label = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[value];
        ctx.fillStyle = value === 0 ? '#ffb84d' : '#ffeeda';
        ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(label, x, 15);
      }
    }
    // Heading bug.
    ctx.fillStyle = '#ffb84d';
    ctx.beginPath();
    ctx.moveTo(W / 2 - 7, 0);
    ctx.lineTo(W / 2 + 7, 0);
    ctx.lineTo(W / 2, 9);
    ctx.closePath();
    ctx.fill();
  }

  drawHorizon(state) {
    const ctx = this.horizon;
    const W = 92;
    const H = 92;
    const cx = W / 2;
    const cy = H / 2;
    const r = 42;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-state.roll);
    const pitchPx = state.pitch * 46;
    ctx.fillStyle = '#7ec8e8';
    ctx.fillRect(-r - 8, -r - 8 + pitchPx, (r + 8) * 2, r + 8);
    ctx.fillStyle = '#a86a42';
    ctx.fillRect(-r - 8, pitchPx, (r + 8) * 2, r + 8);
    ctx.fillStyle = '#ffeeda';
    ctx.fillRect(-r - 8, pitchPx - 1.2, (r + 8) * 2, 2.4);
    ctx.restore();
    // Fixed aircraft symbol + bezel.
    ctx.strokeStyle = '#ffd98a';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 24, cy);
    ctx.lineTo(cx - 8, cy);
    ctx.lineTo(cx, cy + 5);
    ctx.lineTo(cx + 8, cy);
    ctx.lineTo(cx + 24, cy);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,220,160,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
}
