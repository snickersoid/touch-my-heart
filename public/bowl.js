/* Touch My Heart — физика боулинга (TMH-BOWL, 16.12.2026, Олег «добавь ещё боулинг»).
   Один и тот же файл считает бросок на сервере и проигрывает его в телефоне.
   Только + − × ÷ и sqrt (без sin/cos/random/pow) — результат одинаковый в любом движке.
   Метры: x — поперёк дорожки (0 — середина), y — вдоль (0 — линия заступа, головная кегля на HEAD). */
(function (root) {
  'use strict';
  const LW = 1.0414, HW = LW / 2;        // ширина дорожки
  const GW = 0.235, KX = HW + GW;        // жёлоб и стенки ямы (отбойники) по бокам площадки кеглей
  const HEAD = 18.29, SP = 0.3048, ROW = 0.26397;
  const DECK = HEAD - 0.32, PIT = HEAD + 3 * ROW + 0.36, BACK = PIT + 0.55;
  const BR = 0.109, PR = 0.061, PF = 0.095;    // шар, стоящая кегля, лежащая кегля (длинная — задевает шире)
  const MB = 7.0, MP = 1.55;                  // массы шара и кегли
  const DT = 1 / 240, TMAX = 7.5, KNOCK = 0.32, FRP = 3.5, EP = 0.3, DRIVE = 0.7, VB0 = 4.6, VB1 = 9.4, HOOK = 1.25;
  // кегли 1…10: головная, затем ряды 2–3, 4–6, 7–10 (номер 7 — дальний левый, 10 — дальний правый)
  const PINS = [[0, 0], [-1, 1], [1, 1], [-2, 2], [0, 2], [2, 2], [-3, 3], [-1, 3], [1, 3], [3, 3]].map((a) => [a[0] * SP / 2, HEAD + a[1] * ROW]);
  const clamp = (v, a, z) => (v < a ? a : v > z ? z : v);
  const rack = () => PINS.map((p) => p.slice());
  // бросок: x0 — откуда выпущен шар (поперёк), dx — уход в сторону на метр пути, p — сила 0..1, spin — подкрутка −1..1 (минус — крюк влево)
  function norm(r) {
    const n = (v, a, z, d) => { v = +v; if (!(v === v) || v === Infinity || v === -Infinity) v = d; v = clamp(v, a, z); return Math.round(v * 10000) / 10000; };
    return { x0: n(r && r.x0, -HW + BR, HW - BR, 0), dx: n(r && r.dx, -0.06, 0.06, 0), p: n(r && r.p, 0, 1, 0.5), spin: n(r && r.spin, -1, 1, 0) };
  }
  function Sim(pins, roll) {
    const r = norm(roll), v = VB0 + (VB1 - VB0) * r.p, l = Math.sqrt(1 + r.dx * r.dx);
    this.r = r;
    this.b = { x: r.x0, y: 0.3, vx: (v * r.dx) / l, vy: v / l, s: r.spin, on: true, gut: false, out: false };
    this.q = [];
    for (let i = 0; i < 10; i++) { const p = pins && pins[i]; this.q.push(p ? { x: p[0], y: p[1], vx: 0, vy: 0, st: 0, m: false, fx: 0, fy: 1, ft: -1, w: 0 } : { x: 0, y: 0, vx: 0, vy: 0, st: 2, m: false, fx: 0, fy: 1, ft: -1, w: 0, was: true }); }
    this.t = 0; this.done = false; this.ev = []; this.first = -1; this.gut = false; this.wall = 0;
  }
  // кеглю сбили: ложится по направлению удара (для рисунка) и начинает скользить
  function fell(a, t, ev, i) { if (a.st !== 0) return; a.st = 1; a.m = true; a.ft = t; const s = Math.sqrt(a.vx * a.vx + a.vy * a.vy); if (s > 1e-6) { a.fx = a.vx / s; a.fy = a.vy / s; } ev.push({ t: 'knock', i }); }
  Sim.prototype.step = function () {
    if (this.done) return;
    const b = this.b, q = this.q, ev = this.ev; ev.length = 0;
    const t = this.t;
    // шар: в масле катится прямо, на сухом конце дорожки подкрутка уводит его в сторону (крюк)
    if (b.on) {
      if (!b.gut) {
        const k = clamp((b.y - 8.5) / 5, 0, 1);
        b.vx += b.s * HOOK * k * DT;
        b.vy -= 0.06 * DT;
      }
      b.x += b.vx * DT; b.y += b.vy * DT;
      if (!b.gut && (b.x > HW || b.x < -HW) && b.y < DECK) {   // в жёлоб до кеглей — дальше только по жёлобу, кегли не трогает
        b.gut = true; this.gut = true; b.x = b.x > 0 ? HW + GW / 2 : -HW - GW / 2; b.vx = 0; ev.push({ t: 'gut' });
      }
      if (!b.out && (b.x > KX - BR || b.x < BR - KX)) { b.out = true; b.vx = 0; }   // после кеглей ушёл к стенке ямы
      if (b.y > BACK) { b.on = false; ev.push({ t: 'pit' }); }
    }
    // шар и кегли
    if (b.on && !b.gut && !b.out && b.y > DECK - 0.4) {
      for (let i = 0; i < 10; i++) {
        const a = q[i]; if (a.st === 2) continue;
        const rr = BR + (a.st === 0 ? PR : PF), ex = a.x - b.x, ey = a.y - b.y, d2 = ex * ex + ey * ey;
        if (d2 >= rr * rr || d2 === 0) continue;
        const d = Math.sqrt(d2), nx = ex / d, ny = ey / d;
        const rv = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        const ov = rr - d; b.x -= nx * ov * 0.25; b.y -= ny * ov * 0.25; a.x += nx * ov * 0.75; a.y += ny * ov * 0.75;
        if (rv >= 0) continue;
        const j = (-(1 + 0.78) * rv) / (1 / MB + 1 / MP);
        b.vx -= (j / MB) * nx; b.vy -= (j / MB) * ny; a.vx += (j / MP) * nx; a.vy += (j / MP) * ny; a.m = true;
        { const sp = Math.sqrt(a.vx * a.vx + a.vy * a.vy), bs = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1; a.vx = a.vx * (1 - DRIVE) + (b.vx / bs) * sp * DRIVE; a.vy = a.vy * (1 - DRIVE) + (b.vy / bs) * sp * DRIVE; }   // тяжёлый шар уводит кеглю за собой
        if (this.first < 0) this.first = i;
        ev.push({ t: 'hit', i, s: -rv, ball: 1 });
        if (a.st === 0) fell(a, t, ev, i);
      }
    }
    // кегли между собой: лежащая сбивает стоящую, если ударила достаточно сильно
    for (let i = 0; i < 10; i++) {
      const a = q[i]; if (a.st === 2) continue;
      for (let j = i + 1; j < 10; j++) {
        const c = q[j]; if (c.st === 2 || (!a.m && !c.m)) continue;
        const rr = (a.st === 0 ? PR : PF) + (c.st === 0 ? PR : PF), ex = c.x - a.x, ey = c.y - a.y, d2 = ex * ex + ey * ey;
        if (d2 >= rr * rr || d2 === 0) continue;
        const d = Math.sqrt(d2), nx = ex / d, ny = ey / d, rv = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny;
        const fa = a.st === 0 ? 0 : 1, fc = c.st === 0 ? 0 : 1;   // стоящая кегля держится, пока удар слабый
        const ov = rr - d;
        if (rv >= 0) { if (fa + fc === 2) { a.x -= nx * ov / 2; a.y -= ny * ov / 2; c.x += nx * ov / 2; c.y += ny * ov / 2; } continue; }
        if ((fa && fc) || -rv > KNOCK) {
          const im = (-(1 + EP) * rv) / 2;
          a.vx -= im * nx; a.vy -= im * ny; c.vx += im * nx; c.vy += im * ny;
          if (fa && fc) { a.x -= nx * ov / 2; a.y -= ny * ov / 2; c.x += nx * ov / 2; c.y += ny * ov / 2; }
          else if (fa) { a.x -= nx * ov; a.y -= ny * ov; } else { c.x += nx * ov; c.y += ny * ov; }
          ev.push({ t: 'hit', i, j, s: -rv });
          if (a.st === 0) fell(a, t, ev, i);
          if (c.st === 0) fell(c, t, ev, j);
          a.m = c.m = true;
        } else {   // лёгкое касание: стоящая только качнулась, лежащая отскочила
          const k = -(1 + 0.4) * rv;
          if (fa) { a.vx -= k * nx; a.vy -= k * ny; a.x -= nx * ov; a.y -= ny * ov; c.w = 1; }
          else { c.vx += k * nx; c.vy += k * ny; c.x += nx * ov; c.y += ny * ov; a.w = 1; }
          ev.push({ t: 'wob', i: fa ? j : i });
        }
      }
    }
    // лежащие кегли скользят, отлетают от стенок ямы, падают в жёлоб и в яму
    let moving = false;
    for (let i = 0; i < 10; i++) {
      const a = q[i]; if (a.st !== 1 || !a.m) continue;
      a.x += a.vx * DT; a.y += a.vy * DT;
      if (a.x > KX - PF) { a.x = KX - PF; if (a.vx > 0) { a.vx = -a.vx * 0.5; this.wall++; ev.push({ t: 'wall', s: -a.vx }); } }
      else if (a.x < -KX + PF) { a.x = -KX + PF; if (a.vx < 0) { a.vx = -a.vx * 0.5; this.wall++; ev.push({ t: 'wall', s: a.vx }); } }
      if (a.y > PIT) { a.st = 2; a.m = false; continue; }
      if (a.y < DECK - 0.5) { a.vy = a.vy < 0 ? -a.vy * 0.3 : a.vy; a.y = DECK - 0.5; }
      const sp = Math.sqrt(a.vx * a.vx + a.vy * a.vy), ns = sp - FRP * DT;
      if (ns <= 0.02) { a.vx = a.vy = 0; a.m = false; } else { a.vx *= ns / sp; a.vy *= ns / sp; moving = true; }
      if (!a.m && (a.x > HW || a.x < -HW)) a.st = 2;   // остановилась над жёлобом — упала в жёлоб
    }
    for (let i = 0; i < 10; i++) if (q[i].w > 0) q[i].w -= DT * 1.5;
    this.t += DT;
    if ((!b.on && !moving) || this.t > TMAX) {
      this.done = true;
      for (const a of q) { a.vx = a.vy = 0; a.m = false; if (a.st === 1 && (a.x > HW || a.x < -HW || a.y > PIT)) a.st = 2; }
    }
  };
  // что осталось стоять: позиции стоящих кеглей, сбитые — null
  Sim.prototype.after = function () { return this.q.map((a) => (a.st === 0 ? [a.x, a.y] : null)); };
  Sim.prototype.down = function () { let n = 0; for (const a of this.q) if (a.st !== 0 && !a.was) n++; return n; };
  function run(pins, roll) {
    const s = new Sim(pins, roll); let k = 0;
    while (!s.done && k++ < 4000) s.step();
    return { after: s.after(), down: s.down(), gut: s.gut, first: s.first, t: s.t, roll: s.r };
  }
  // путь шара без кеглей — для бота и подсказки (где шар будет у головной кегли)
  function lineAt(roll, yy) {
    const s = new Sim(null, roll), b = s.b; let k = 0;
    while (b.on && b.y < yy && k++ < 4000) s.step();
    return { x: b.x, gut: b.gut };
  }
  // сплит: головная сбита, а стоящие кегли распались на несвязные группы
  const NB = [[1, 2], [0, 2, 3, 4], [0, 1, 4, 5], [1, 4, 6, 7], [1, 2, 3, 5, 7, 8], [2, 4, 8, 9], [3, 7], [3, 4, 6, 8], [4, 5, 7, 9], [5, 8]];
  function split(after) {
    if (after[0]) return false;
    const up = []; for (let i = 0; i < 10; i++) if (after[i]) up.push(i);
    if (up.length < 2) return false;
    const seen = {}, st = [up[0]]; seen[up[0]] = 1;
    while (st.length) { const i = st.pop(); for (const j of NB[i]) if (after[j] && !seen[j]) { seen[j] = 1; st.push(j); } }
    return up.some((i) => !seen[i]);
  }
  // ---- счёт: классика. rolls — сбитые кегли за каждый бросок по порядку; nf — фреймов (10 или 5, последний — с доп. бросками) ----
  function frames(rolls, nf) {
    const F = []; let i = 0;
    for (let f = 0; f < nf && i < rolls.length; f++) {
      const last = f === nf - 1, r = [];
      if (!last) {
        r.push(rolls[i]);
        if (rolls[i] !== 10 && i + 1 < rolls.length) r.push(rolls[i + 1]);
        const done = rolls[i] === 10 || r.length === 2;
        let sc = null;
        if (rolls[i] === 10) { if (i + 2 < rolls.length) sc = 10 + rolls[i + 1] + rolls[i + 2]; }
        else if (r.length === 2 && r[0] + r[1] === 10) { if (i + 2 < rolls.length) sc = 10 + rolls[i + 2]; }
        else if (r.length === 2) sc = r[0] + r[1];
        F.push({ r, sc, done });
        i += r.length;
      } else {
        for (let k = 0; k < 3 && i + k < rolls.length; k++) r.push(rolls[i + k]);
        const need = r.length >= 2 && (r[0] === 10 || r[0] + r[1] === 10) ? 3 : 2;
        const done = r.length >= need;
        F.push({ r: r.slice(0, need), sc: done ? r.slice(0, need).reduce((a, z) => a + z, 0) : null, done });
        i += r.length;
      }
    }
    let tot = 0; for (const fr of F) { if (fr.sc == null) { fr.cum = null; continue; } tot += fr.sc; fr.cum = tot; }
    return F;
  }
  function total(rolls, nf) {   // текущий счёт: всё посчитанное плюс сбитое в незакрытых фреймах
    let t = 0; for (const fr of frames(rolls, nf)) t += fr.sc != null ? fr.sc : fr.r.reduce((a, z) => a + z, 0);
    return t;
  }
  // значки для таблицы: X — страйк, / — спэр, − — ноль
  function marks(fr, last) {
    const r = fr.r, out = [];
    for (let k = 0; k < r.length; k++) {
      const v = r[k], prev = k > 0 ? r[k - 1] : -1;
      const fresh = k === 0 || (last && (prev === 10 || (k === 2 && r[0] !== 10 && r[0] + r[1] === 10)));   // свежая стойка
      if (v === 10 && fresh) out.push('X');
      else if (!fresh && prev + v === 10) out.push('/');
      else out.push(v === 0 ? '−' : String(v));
    }
    return out;
  }
  const api = { LW, HW, GW, KX, HEAD, DECK, PIT, BACK, BR, PR, PF, DT, PINS, rack, norm, Sim, run, lineAt, split, frames, total, marks };
  root.TMHBowl = api;
  if (typeof module === 'object' && module) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
