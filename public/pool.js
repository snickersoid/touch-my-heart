/* Touch My Heart — физика бильярда (07.12.2026). Один и тот же файл считает удар на сервере и рисует его в телефоне.
   Только + − × ÷ и sqrt — результат одинаковый в любом движке, поэтому у обоих игроков шары ложатся одинаково.
   Стол 1 × 2 (ширина × длина), игрок бьёт снизу вверх. Шар 0 — биток. */
(function (root) {
  'use strict';
  const W = 1, H = 2, R = 0.03;
  const PK = [[0, 0, 0.074], [1, 0, 0.074], [0, 1, 0.064], [1, 1, 0.064], [0, 2, 0.074], [1, 2, 0.074]];   // x, y, радиус захвата
  const DT = 1 / 240, FR = 1.55, VMAX = 5.4, CUSH = 0.8, BB = 0.95, STOP = 0.01, TMAX = 14;
  const CUE0 = [0.5, 1.52];
  // расстановка: Сердца — 7 шаров, Восьмёрка — 15; a — розовые, b — золотые, k — чёрный (последний)
  const RACKS = { hearts: [[1, 2, 3, 1], 'abaakbb'], eight: [[1, 2, 3, 4, 5], 'abaakbbabaabbab'], coop: [[1, 2, 3, 1], 'abaakbb'] };
  function rack(mode) {
    const [rows, pat] = RACKS[mode] || RACKS.hearts;
    const b = [CUE0.slice()], ty = ['c'];
    const dy = R * 2 * 0.8661 + 0.0008, gap = 2 * R + 0.0008;
    let y = 0.56, k = 0;
    for (let i = 0; i < rows.length; i++) {
      const n = rows[i];
      if (i > 0) y -= n === rows[i - 1] + 1 ? dy : gap;
      for (let j = 0; j < n; j++) { b.push([0.5 + (j - (n - 1) / 2) * (2 * R + 0.0008), y]); ty.push(pat[k++]); }
    }
    return { b, ty: ty.join('') };
  }
  const clampN = (v, a, z) => (v < a ? a : v > z ? z : v);
  // свободно ли место для битка (шар в руке)
  function free(b, x, y) {
    if (!(x >= R && x <= W - R && y >= R && y <= H - R)) return false;
    for (const p of PK) { const dx = x - p[0], dy = y - p[1]; if (dx * dx + dy * dy < (p[2] + R * 0.6) * (p[2] + R * 0.6)) return false; }
    for (let i = 1; i < b.length; i++) { const q = b[i]; if (!q) continue; const dx = x - q[0], dy = y - q[1]; if (dx * dx + dy * dy < 4.2 * R * R) return false; }
    return true;
  }
  function spot(b) {   // куда вернуть биток после фола, если игрок его не двигал
    for (let k = 0; k < 40; k++) { const x = 0.5 + ((k % 2) ? 1 : -1) * Math.floor((k + 1) / 2) * 0.05, y = CUE0[1]; if (free(b, x, y)) return [x, y]; }
    for (let y = 1.9; y > 0.1; y -= 0.07) for (let x = 0.1; x < 0.95; x += 0.07) if (free(b, x, y)) return [x, y];
    return CUE0.slice();
  }
  // удар: shot = { dx, dy (единичный вектор), p (0..1), sx (винт вбок), sy (накат + / оттяжка −) }
  function Sim(b, shot) {
    this.q = b.map((p) => (p ? { x: p[0], y: p[1], vx: 0, vy: 0, on: true, m: false } : { x: 0, y: 0, vx: 0, vy: 0, on: false, m: false }));
    let dx = +shot.dx || 0, dy = +shot.dy || 0; const l = Math.sqrt(dx * dx + dy * dy) || 1; dx /= l; dy /= l;
    const v = clampN(+shot.p || 0, 0, 1) * VMAX, c = this.q[0];
    c.vx = dx * v; c.vy = dy * v; c.m = v > 0;
    this.dx = dx; this.dy = dy; this.sy = clampN(+shot.sy || 0, -1, 1); this.sx = clampN(+shot.sx || 0, -1, 1);
    this.t = 0; this.done = !c.m; this.first = -1; this.pots = []; this.cush = 0; this.hits = 0; this.ev = [];
  }
  Sim.prototype.step = function () {
    if (this.done) return;
    const q = this.q, n = q.length; let moving = false;
    this.ev.length = 0;
    for (let i = 0; i < n; i++) {
      const a = q[i]; if (!a.on || !a.m) continue;
      a.x += a.vx * DT; a.y += a.vy * DT;
      // луза
      for (let k = 0; k < 6; k++) {
        const p = PK[k], ex = a.x - p[0], ey = a.y - p[1];
        if (ex * ex + ey * ey < p[2] * p[2]) { a.on = false; a.m = false; a.vx = a.vy = 0; this.pots.push(i); this.ev.push({ t: 'pot', i, k, x: a.x, y: a.y }); break; }
      }
      if (!a.on) continue;
      // борт
      let hit = 0;
      if (a.x < R) { a.x = R + (R - a.x); a.vx = -a.vx * CUSH; hit = 1; }
      else if (a.x > W - R) { a.x = W - R - (a.x - (W - R)); a.vx = -a.vx * CUSH; hit = 1; }
      if (a.y < R) { a.y = R + (R - a.y); a.vy = -a.vy * CUSH; hit = 2; }
      else if (a.y > H - R) { a.y = H - R - (a.y - (H - R)); a.vy = -a.vy * CUSH; hit = 2; }
      if (hit) {
        this.cush++;
        if (i === 0 && this.sx !== 0) {   // боковой винт: отскок от борта уводит в сторону
          const sp = Math.sqrt(a.vx * a.vx + a.vy * a.vy);
          if (hit === 1) a.vy += this.sx * 0.28 * sp * (a.vx > 0 ? 1 : -1); else a.vx += this.sx * 0.28 * sp * (a.vy > 0 ? -1 : 1);
          this.sx *= 0.45;
        }
        this.ev.push({ t: 'cush', i, s: Math.sqrt(a.vx * a.vx + a.vy * a.vy) });
      }
    }
    // столкновения шаров
    for (let i = 0; i < n; i++) {
      const a = q[i]; if (!a.on) continue;
      for (let j = i + 1; j < n; j++) {
        const b = q[j]; if (!b.on || (!a.m && !b.m)) continue;
        const ex = b.x - a.x, ey = b.y - a.y, d2 = ex * ex + ey * ey;
        if (d2 >= 4 * R * R || d2 === 0) continue;
        const d = Math.sqrt(d2), nx = ex / d, ny = ey / d, ov = (2 * R - d) / 2;
        a.x -= nx * ov; a.y -= ny * ov; b.x += nx * ov; b.y += ny * ov;
        const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rv >= 0) continue;
        const sp0 = i === 0 && this.first < 0 ? Math.sqrt(a.vx * a.vx + a.vy * a.vy) : 0;
        const im = (1 + BB) / 2 * rv;
        a.vx += im * nx; a.vy += im * ny; b.vx -= im * nx; b.vy -= im * ny; a.m = b.m = true;
        this.hits++;
        if (i === 0 && this.first < 0) {
          this.first = j;
          if (this.sy !== 0) { a.vx += this.dx * this.sy * 0.6 * sp0; a.vy += this.dy * this.sy * 0.6 * sp0; }   // накат / оттяжка
        }
        this.ev.push({ t: 'hit', i, j, s: -rv });
      }
    }
    // сукно гасит скорость
    for (let i = 0; i < n; i++) {
      const a = q[i]; if (!a.on || !a.m) continue;
      const sp = Math.sqrt(a.vx * a.vx + a.vy * a.vy), ns = sp - FR * DT;
      if (ns <= STOP) { a.vx = a.vy = 0; a.m = false; } else { a.vx *= ns / sp; a.vy *= ns / sp; moving = true; }
    }
    this.t += DT;
    if (!moving || this.t > TMAX) { this.done = true; for (const a of q) { a.vx = a.vy = 0; a.m = false; } }
  };
  Sim.prototype.balls = function () { return this.q.map((a) => (a.on ? [a.x, a.y] : null)); };
  function run(b, shot) {
    const s = new Sim(b, shot); let k = 0;
    while (!s.done && k++ < 4000) s.step();
    return { b: s.balls(), first: s.first, pots: s.pots.slice(), cush: s.cush, t: s.t };
  }
  // прицел: куда придёт биток (первый шар или борт), призрак и разлёт
  function aim(b, x0, y0, dx, dy) {
    let best = 1e9, hit = -1;
    for (let j = 1; j < b.length; j++) {
      const q = b[j]; if (!q) continue;
      const ox = q[0] - x0, oy = q[1] - y0, pr = ox * dx + oy * dy; if (pr <= 0) continue;
      const pp = ox * ox + oy * oy - pr * pr, rr = 4 * R * R; if (pp >= rr) continue;
      const t = pr - Math.sqrt(rr - pp); if (t < best) { best = t; hit = j; }
    }
    let wt = 1e9;
    if (dx > 0) wt = Math.min(wt, (W - R - x0) / dx); else if (dx < 0) wt = Math.min(wt, (R - x0) / dx);
    if (dy > 0) wt = Math.min(wt, (H - R - y0) / dy); else if (dy < 0) wt = Math.min(wt, (R - y0) / dy);
    if (hit < 0 || wt < best) return { hit: -1, gx: x0 + dx * wt, gy: y0 + dy * wt };
    const gx = x0 + dx * best, gy = y0 + dy * best, q = b[hit];
    let nx = q[0] - gx, ny = q[1] - gy; const l = Math.sqrt(nx * nx + ny * ny) || 1; nx /= l; ny /= l;
    const dot = dx * nx + dy * ny;
    return { hit, gx, gy, ox: nx * dot, oy: ny * dot, cx: dx - nx * dot, cy: dy - ny * dot };
  }
  const api = { W, H, R, PK, DT, CUE0, rack, free, spot, Sim, run, aim };
  root.TMHPool = api;
  if (typeof module === 'object' && module) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
