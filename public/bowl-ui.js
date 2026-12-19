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
/* Touch My Heart — экран боулинга (TMH-BOWL, 16.12.2026, Олег «добавь ещё боулинг»).
   Грузится из games.js при первом открытии боулинга (bowl-ui.js = bowl.js + этот файл).
   Дорожка в портретной перспективе, кегли и шар на canvas, камера едет за шаром к кеглям; звук — синтез WebAudio. */
(function () {
  'use strict';
  const B = window.TMHBowl;
  /* ДИКТ-БОУЛИНГ: ru, en, uk, es, pt, de, tr, ar, zh, ja, ko, hi, id, vi */
  const BDT = {
    mTen: ['Классика', 'Classic', 'Класика', 'Clásico', 'Clássico', 'Klassisch', 'Klasik', 'كلاسيكي', '经典', 'クラシック', '클래식', 'क्लासिक', 'Klasik', 'Cổ điển'],
    mTenS: ['10 фреймов · страйки, спэры, бонусы', '10 frames · strikes, spares, bonuses', '10 фреймів · страйки, спери, бонуси', '10 frames · strikes, spares y bonos', '10 frames · strikes, spares e bônus', '10 Frames · Strikes, Spares, Boni', '10 frame · strike, spare, bonus', '10 إطارات · سترايك وسبير ومكافآت', '10 局 · 全中、补中、奖励分', '10フレーム · ストライク、スペア、ボーナス', '10프레임 · 스트라이크, 스페어, 보너스', '10 फ़्रेम · स्ट्राइक, स्पेयर, बोनस', '10 frame · strike, spare, bonus', '10 frame · strike, spare, điểm thưởng'],
    mFive: ['Быстрая', 'Quick', 'Швидка', 'Rápida', 'Rápida', 'Schnell', 'Hızlı', 'سريعة', '快速', 'クイック', '빠른 게임', 'झटपट', 'Cepat', 'Nhanh'],
    mFiveS: ['5 фреймов · партия на 5 минут', '5 frames · a 5-minute game', '5 фреймів · партія на 5 хвилин', '5 frames · partida de 5 minutos', '5 frames · partida de 5 minutos', '5 Frames · Spiel für 5 Minuten', '5 frame · 5 dakikalık oyun', '5 إطارات · لعبة 5 دقائق', '5 局 · 5 分钟一局', '5フレーム · 5分で1ゲーム', '5프레임 · 5분 게임', '5 फ़्रेम · 5 मिनट का खेल', '5 frame · main 5 menit', '5 frame · ván 5 phút'],
    solo: ['Тренировка одному', 'Practice alone', 'Тренування наодинці', 'Practicar en solitario', 'Treino individual', 'Allein trainieren', 'Tek başına antrenman', 'تدريب فردي', '单人练习', 'ひとりで練習', '혼자 연습', 'अकेले अभ्यास', 'Latihan sendiri', 'Tập một mình'],
    soloS: ['Без очков и турнира — только твой рекорд', 'No points or tournament — just your record', 'Без очок і турніру — лише твій рекорд', 'Sin puntos ni torneo: solo tu récord', 'Sem pontos nem torneio — só o seu recorde', 'Ohne Punkte und Turnier – nur dein Rekord', 'Puan ve turnuva yok, sadece rekorun', 'بلا نقاط ولا بطولة — رقمك القياسي فقط', '不计分、不进锦标赛，只记个人最佳', 'ポイントもトーナメントもなし。自己ベストだけ', '점수·토너먼트 없이 내 기록만', 'न अंक, न टूर्नामेंट — सिर्फ़ आपका रिकॉर्ड', 'Tanpa poin dan turnamen — hanya rekormu', 'Không tính điểm, không giải đấu — chỉ kỷ lục của bạn'],
    dateOn: ['Играем на желание', 'Playing for a wish', 'Граємо на бажання', 'Jugamos por un deseo', 'Valendo um desejo', 'Wir spielen um einen Wunsch', 'Dilek için oynuyoruz', 'نلعب على أمنية', '为一个愿望而战', '願いごとを賭けて対戦中', '소원 걸고 플레이 중', 'एक ख़्वाहिश के लिए खेल', 'Main taruhan permintaan', 'Đang chơi cược điều ước'],
    with: ['Играешь с', 'Playing with', 'Граєш з', 'Juegas con', 'Jogando com', 'Du spielst mit', 'Birlikte oynadığın', 'تلعب مع', '一起玩的人', '一緒に遊ぶ相手', '함께 플레이', 'साथ खेल रहे हैं', 'Main bersama', 'Chơi cùng'],
    on: ['Вкл', 'On', 'Увімк', 'Sí', 'Sim', 'An', 'Açık', 'تشغيل', '开', 'オン', '켬', 'चालू', 'Aktif', 'Bật'],
    off: ['Выкл', 'Off', 'Вимк', 'No', 'Não', 'Aus', 'Kapalı', 'إيقاف', '关', 'オフ', '끔', 'बंद', 'Mati', 'Tắt'],
    lead: ['Отрыв — {d}', 'Lead: {d}', 'Відрив — {d}', 'Ventaja: {d}', 'Vantagem: {d}', 'Vorsprung: {d}', 'Fark: {d}', 'التقدّم: {d}', '领先 {d}', '{d}差で勝利', '{d}점 차 승리', 'बढ़त: {d}', 'Unggul {d}', 'Dẫn {d}'],
    myRoll: ['Твой бросок', 'Your roll', 'Твій кидок', 'Tu tiro', 'Sua jogada', 'Dein Wurf', 'Senin atışın', 'رميتك', '你的投球', 'あなたの投球', '당신의 투구', 'आपकी थ्रो', 'Lemparanmu', 'Lượt ném của bạn'],
    soloT: ['Тренировка', 'Practice', 'Тренування', 'Práctica', 'Treino', 'Training', 'Antrenman', 'تدريب', '练习', '練習', '연습', 'अभ्यास', 'Latihan', 'Luyện tập'],
    hint: ['Проведи пальцем вверх по дорожке · изгиб — подкрутка', 'Swipe up the lane · curve it for hook', 'Проведи пальцем угору доріжкою · вигин — підкрутка', 'Desliza hacia arriba · curva el gesto para el efecto', 'Deslize para cima · curve para dar efeito', 'Wisch die Bahn hoch · Bogen gibt Drall', 'Pistte yukarı kaydır · kıvırırsan falso', 'اسحب لأعلى على المسار · الانحناء يمنح الدوران', '沿球道向上滑 · 画弧打出旋转', 'レーンを上へスワイプ · 曲げるとフック', '레인을 위로 스와이프 · 휘면 훅', 'लेन पर ऊपर स्वाइप करें · मोड़ें तो स्पिन', 'Usap ke atas · lengkungkan untuk efek', 'Vuốt lên đường băng · uốn cong để xoáy'],
    frameB: ['Фрейм {f} · бросок {b}', 'Frame {f} · ball {b}', 'Фрейм {f} · кидок {b}', 'Frame {f} · tiro {b}', 'Frame {f} · bola {b}', 'Frame {f} · Wurf {b}', 'Frame {f} · atış {b}', 'الإطار {f} · الرمية {b}', '第 {f} 局 · 第 {b} 球', '{f}フレーム · {b}投目', '{f}프레임 · {b}구', 'फ़्रेम {f} · थ्रो {b}', 'Frame {f} · lemparan {b}', 'Frame {f} · lượt ném {b}'],
    rolls: ['Бросает {n}', '{n} is bowling', 'Кидає {n}', 'Lanza {n}', '{n} está jogando', '{n} wirft', 'Atış: {n}', 'يرمي {n}', '{n} 正在投球', '{n}が投球中', '{n} 님이 던지는 중', '{n} की बारी', '{n} sedang melempar', '{n} đang ném'],
    strike: ['Страйк!', 'Strike!', 'Страйк!', '¡Strike!', 'Strike!', 'Strike!', 'Strike!', 'سترايك!', '全中！', 'ストライク！', '스트라이크!', 'स्ट्राइक!', 'Strike!', 'Strike!'],
    double: ['Дубль!', 'Double!', 'Дубль!', '¡Doble!', 'Double!', 'Double!', 'Double!', 'دبل!', '双全中！', 'ダブル！', '더블!', 'डबल!', 'Double!', 'Double!'],
    turkey: ['Три страйка подряд!', 'Three in a row!', 'Три страйки поспіль!', '¡Tres seguidos!', 'Três seguidos!', 'Drei in Folge!', 'Üst üste üç!', 'ثلاثة متتالية!', '三连全中！', '3連続ストライク！', '3연속 스트라이크!', 'लगातार तीन!', 'Tiga beruntun!', 'Ba liên tiếp!'],
    spare: ['Спэр!', 'Spare!', 'Спер!', '¡Spare!', 'Spare!', 'Spare!', 'Spare!', 'سبير!', '补中！', 'スペア！', '스페어!', 'स्पेयर!', 'Spare!', 'Spare!'],
    split: ['Сплит', 'Split', 'Спліт', 'Split', 'Split', 'Split', 'Split', 'سبليت', '分瓶', 'スプリット', '스플릿', 'स्प्लिट', 'Split', 'Split'],
    gutter: ['Жёлоб', 'Gutter ball', 'Жолоб', 'Canal', 'Canaleta', 'Rinne', 'Oluk', 'المجرى', '洗沟', 'ガター', '거터', 'गटर', 'Talang', 'Rãnh'],
    miss: ['Почти!', 'So close!', 'Майже!', '¡Casi!', 'Quase!', 'Fast!', 'Az kaldı!', 'كادت!', '差一点！', '惜しい！', '아깝다!', 'बस ज़रा सा!', 'Hampir!', 'Suýt nữa!'],
    gap: ['Разница — {d}. Реванш?', 'Gap: {d}. Rematch?', 'Різниця — {d}. Реванш?', 'Diferencia: {d}. ¿Revancha?', 'Diferença: {d}. Revanche?', 'Abstand: {d}. Revanche?', 'Fark: {d}. Rövanş?', 'الفارق: {d}. جولة أخرى؟', '差距：{d}。再来一局？', '差は{d}。リベンジする？', '차이: {d}. 복수전?', 'अंतर: {d}। फिर से?', 'Selisih: {d}. Balas?', 'Chênh lệch: {d}. Phục thù?'],
    statX: ['страйки: {x}', 'strikes: {x}', 'страйки: {x}', 'strikes: {x}', 'strikes: {x}', 'Strikes: {x}', 'strike: {x}', 'سترايك: {x}', '全中 {x}', 'ストライク {x}', '스트라이크 {x}', 'स्ट्राइक: {x}', 'strike: {x}', 'strike: {x}'],
    statS: ['спэры: {s}', 'spares: {s}', 'спери: {s}', 'spares: {s}', 'spares: {s}', 'Spares: {s}', 'spare: {s}', 'سبير: {s}', '补中 {s}', 'スペア {s}', '스페어 {s}', 'स्पेयर: {s}', 'spare: {s}', 'spare: {s}'],
    stat: ['страйки {x} · спэры {s}', 'strikes {x} · spares {s}', 'страйки {x} · спери {s}', 'strikes {x} · spares {s}', 'strikes {x} · spares {s}', 'Strikes {x} · Spares {s}', 'strike {x} · spare {s}', 'سترايك {x} · سبير {s}', '全中 {x} · 补中 {s}', 'ストライク {x} · スペア {s}', '스트라이크 {x} · 스페어 {s}', 'स्ट्राइक {x} · स्पेयर {s}', 'strike {x} · spare {s}', 'strike {x} · spare {s}'],
    down: ['Сбито: {k}', 'Pins down: {k}', 'Збито: {k}', 'Bolos caídos: {k}', 'Pinos caídos: {k}', 'Gefallen: {k}', 'Devrilen: {k}', 'القوارير الساقطة: {k}', '击倒：{k}', '倒れたピン：{k}', '쓰러진 핀: {k}', 'गिरीं: {k}', 'Pin jatuh: {k}', 'Đổ: {k}'],
    best: ['Рекорд тренировки: {k}', 'Practice best: {k}', 'Рекорд тренування: {k}', 'Mejor práctica: {k}', 'Recorde de treino: {k}', 'Trainingsrekord: {k}', 'Antrenman rekoru: {k}', 'أفضل نتيجة تدريب: {k}', '练习最佳：{k}', '練習ベスト：{k}', '연습 최고 기록: {k}', 'अभ्यास रिकॉर्ड: {k}', 'Rekor latihan: {k}', 'Kỷ lục tập: {k}'],
    soloEnd: ['Итог тренировки: {k}', 'Practice score: {k}', 'Підсумок тренування: {k}', 'Resultado de práctica: {k}', 'Resultado do treino: {k}', 'Trainingsergebnis: {k}', 'Antrenman skoru: {k}', 'نتيجة التدريب: {k}', '练习得分：{k}', '練習スコア：{k}', '연습 점수: {k}', 'अभ्यास स्कोर: {k}', 'Skor latihan: {k}', 'Điểm tập: {k}'],
    newBest: ['Новый рекорд!', 'New record!', 'Новий рекорд!', '¡Nuevo récord!', 'Novo recorde!', 'Neuer Rekord!', 'Yeni rekor!', 'رقم قياسي جديد!', '新纪录！', '新記録！', '신기록!', 'नया रिकॉर्ड!', 'Rekor baru!', 'Kỷ lục mới!'],
    fast: ['Нажми — быстрее', 'Tap to speed up', 'Натисни — швидше', 'Toca para acelerar', 'Toque para acelerar', 'Tippen = schneller', 'Hızlandırmak için dokun', 'المس للتسريع', '点按加速', 'タップで早送り', '탭하면 빨리', 'तेज़ करने को टैप करें', 'Ketuk untuk mempercepat', 'Chạm để tua nhanh'],
    players: ['От 1 до 4 игроков', '1 to 4 players', 'Від 1 до 4 гравців', 'De 1 a 4 jugadores', 'De 1 a 4 jogadores', '1 bis 4 Spieler', '1–4 oyuncu', 'من 1 إلى 4 لاعبين', '1–4 名玩家', '1〜4人', '1–4명', '1 से 4 खिलाड़ी', '1–4 pemain', '1–4 người chơi'],
    // реплики Ингрид / Эрика (WS game_say k = k_*), без рода
    s_k_ux: ['Страйк! Красота', 'Strike! Beautiful', 'Страйк! Краса', '¡Strike! Precioso', 'Strike! Lindo demais', 'Strike! Wunderschön', 'Strike! Harika', 'سترايك! رائع', '全中！漂亮', 'ストライク！お見事', '스트라이크! 멋져요', 'स्ट्राइक! कमाल', 'Strike! Keren', 'Strike! Đẹp quá'],
    s_k_usp: ['Спэр! Чисто добито', 'Spare! Clean pickup', 'Спер! Чисто добито', '¡Spare! Bien rematado', 'Spare! Bem fechado', 'Spare! Sauber abgeräumt', 'Spare! Tertemiz', 'سبير! إنهاء نظيف', '补中！干净利落', 'スペア！きれいに決まった', '스페어! 깔끔해요', 'स्पेयर! साफ़ सफ़ाई', 'Spare! Rapi', 'Spare! Gọn gàng'],
    s_k_usplit: ['Сплит… сложно, но можно', 'A split… tough, but doable', 'Спліт… складно, але можна', 'Un split… difícil, pero se puede', 'Um split… difícil, mas dá', 'Ein Split… schwer, aber machbar', 'Split… zor ama olur', 'سبليت… صعب لكنه ممكن', '分瓶……难，但能补', 'スプリット…難しいけどいける', '스플릿… 어렵지만 가능해요', 'स्प्लिट… मुश्किल, पर मुमकिन', 'Split… susah, tapi bisa', 'Split… khó nhưng vẫn được'],
    s_k_ug: ['Жёлоб… с кем не бывает', 'Gutter… happens to everyone', 'Жолоб… з ким не буває', 'Canal… le pasa a cualquiera', 'Canaleta… acontece com todo mundo', 'Rinne… passiert jedem mal', 'Oluk… herkesin başına gelir', 'المجرى… يحدث للجميع', '洗沟了……谁都会这样', 'ガター…誰にでもある', '거터… 누구나 그래요', 'गटर… सबके साथ होता है', 'Talang… semua pernah', 'Rãnh… ai cũng từng bị'],
    s_k_bx: ['Страйк! Есть!', 'Strike! Yes!', 'Страйк! Є!', '¡Strike! ¡Sí!', 'Strike! Isso!', 'Strike! Jawohl!', 'Strike! İşte bu!', 'سترايك! نعم!', '全中！好耶！', 'ストライク！よし！', '스트라이크! 좋았어!', 'स्ट्राइक! हाँ!', 'Strike! Yes!', 'Strike! Tuyệt!'],
    s_k_bsp: ['Спэр — уф, добито', 'Spare — phew, got them', 'Спер — фух, добито', 'Spare, ¡uf, conseguido!', 'Spare — ufa, foram todos', 'Spare – puh, alle weg', 'Spare, oh be, hepsi gitti', 'سبير — أخيرًا، سقطت كلها', '补中——呼，全倒了', 'スペア、ふう、全部倒れた', '스페어, 휴, 다 쓰러졌다', 'स्पेयर — उफ़, सब गिर गईं', 'Spare — fiuh, semua jatuh', 'Spare — phù, đổ hết rồi'],
    s_k_bg: ['Ой, жёлоб. Не смотри', 'Oops, gutter. Don’t look', 'Ой, жолоб. Не дивись', 'Uy, canal. No mires', 'Ops, canaleta. Não olha', 'Hoppla, Rinne. Nicht hinsehen', 'Eyvah, oluk. Bakma', 'أوه، المجرى! لنتجاهل هذه', '哎呀，洗沟了。别看', 'あっ、ガター。見ないで', '앗, 거터. 못 본 걸로 해요', 'उफ़, गटर। इसे भूल जाइए', 'Ups, talang. Jangan lihat', 'Ôi, rãnh rồi. Đừng nhìn nhé'],
  };
  /* /ДИКТ-БОУЛИНГ */
  let H = null, LI = 1;
  const bt = (k, a) => { const r = BDT[k]; if (!r) return H.tx(k, a); let s = r[LI] || r[1]; if (a) for (const n in a) s = s.split('{' + n + '}').join(a[n]); return s; };
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const svg = (d, w = 1.6) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const HEART = '<svg viewBox="0 0 24 24"><path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z"/></svg>';
  const ICB = {
    ten: svg('<path d="M12 3.2c-1.3 0-1.9 1.2-1.6 2.6.2 1-.6 1.8-1 3.1-.8 2.2-.3 4.6.6 6.8.6 1.6.8 3.3.6 5.1h2.8"/><path d="M12 3.2c1.3 0 1.9 1.2 1.6 2.6-.2 1 .6 1.8 1 3.1.8 2.2.3 4.6-.6 6.8-.6 1.6-.8 3.3-.6 5.1H12"/><path d="M10.6 7.6h2.8"/>', 1.5),
    five: svg('<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5V9.6M12 13.5l2.6 1.6M10 3.5h4M12 3.5v3"/>', 1.6),
    solo: svg('<circle cx="12" cy="13" r="7.5"/><circle cx="10" cy="10.5" r="1"/><circle cx="13.4" cy="10" r="1"/><circle cx="12.2" cy="13.2" r="1"/>', 1.5),
  };
  const css = () => {
    if (document.getElementById('bwCss')) return;
    const s = el('style'); s.id = 'bwCss';
    s.textContent = `
.bwSt{position:absolute;inset:0;overflow:hidden;border-radius:18px;box-shadow:0 10px 30px rgba(0,0,0,.55)}
.bwCv{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none}
.bwSb{display:grid;gap:2px;width:100%;max-width:560px;margin:0 auto;font:11px/1 var(--serif,Georgia,serif);direction:ltr}
.bwSb .h{font-size:10.5px;font-weight:700;color:#e9c08a;text-align:center;padding:1px 0 0}
.bwNm{display:flex;align-items:center;gap:4px;padding:0 5px;height:30px;border-radius:8px;background:rgba(40,16,28,.75);overflow:hidden;white-space:nowrap;font-size:12px;border:1px solid rgba(211,154,130,.18);min-width:0}
.bwNm span{overflow:hidden;text-overflow:ellipsis;min-width:0}
.bwSb.ten .bwNm{padding:0 4px}.bwSb.ten .bwF b{font-size:11px;letter-spacing:-.02em}.bwSb.ten .bwM i{min-width:9px;font-size:11px}.bwSb.ten .bwNm span{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;line-height:1.08;font-size:11.5px;overflow-wrap:anywhere}
.bwSb.ten .bwNm.me span{color:#ffd27a;font-weight:700}
.bwNm.on{border-left:3px solid #f0c15a;border-color:rgba(240,193,90,.7) rgba(240,193,90,.7) rgba(240,193,90,.7) #f0c15a;color:#fff;background:linear-gradient(90deg,rgba(240,193,90,.16),rgba(40,16,28,.75) 70%)}
.bwNm.me span{color:#fff}
.bwNm i{width:6px;height:6px;border-radius:50%;background:#7dffb0;flex:none}
.bwF{height:30px;border-radius:6px;background:rgba(40,16,28,.55);border:1px solid rgba(211,154,130,.18);display:flex;flex-direction:column;justify-content:space-between;padding:2px 1px 3px;min-width:0;overflow:hidden}
.bwF.cur{border-color:#f0c15a;box-shadow:0 0 8px rgba(240,193,90,.45)}
.bwM{display:flex;justify-content:flex-end;gap:0;font-size:12px;height:14px;line-height:14px;font-weight:700;margin:-2px -1px 0 0}
.bwM i{font-style:normal;min-width:11px;padding:0 1px;text-align:center;color:#ffeadf;border-left:1px solid rgba(211,154,130,.35);border-bottom:1px solid rgba(211,154,130,.35)}
.bwF.nw{animation:bwNw 1.2s ease}@keyframes bwNw{0%,40%{background:rgba(240,193,90,.45);box-shadow:0 0 12px rgba(240,193,90,.7)}}
.bwCrown{width:56px;height:56px;color:#ffd27a;margin:0 auto -2px;filter:drop-shadow(0 0 8px rgba(240,193,90,.7))}
.bwOver li small{font-size:11.5px;opacity:.7;margin-inline-end:6px;white-space:nowrap}
.bwPetal{position:absolute;top:-14px;width:13px;height:10px;border-radius:70% 0 70% 0;background:radial-gradient(circle at 30% 30%,#e0435e,#8e1030 70%);box-shadow:inset -1px -1px 2px rgba(0,0,0,.35);z-index:3;pointer-events:none;animation:bwFall 2.8s cubic-bezier(.35,.2,.6,1) forwards}
.bwSpark{position:absolute;top:-8px;width:5px;height:5px;border-radius:50%;background:#ffe3a0;box-shadow:0 0 6px 2px rgba(255,200,90,.85);z-index:3;pointer-events:none;animation:bwFall 2.6s cubic-bezier(.3,.3,.6,1) forwards}
@keyframes bwFall{0%{opacity:0;translate:0 0}12%{opacity:1}50%{translate:var(--sw,0) 300px}100%{opacity:0;translate:calc(var(--sw,0) * -1) 620px;rotate:300deg}}
.bwCf{position:absolute;top:-10px;width:10px;height:16px;border-radius:3px;z-index:6;box-shadow:0 0 6px rgba(255,210,120,.6);pointer-events:none;animation:bwCf 2.6s cubic-bezier(.3,.6,.6,1) forwards}
@keyframes bwCf{to{transform:translateY(620px) rotate(540deg);opacity:0}}
.bwM i.bx{color:#f0c15a;font-weight:700}.bwM i.bs{color:#ff8fb4;font-weight:700}
.bwF b{font-size:12.5px;text-align:center;color:#ffe9df;font-weight:600;white-space:nowrap}
.bwT{height:30px;display:grid;place-items:center;border-radius:8px;background:linear-gradient(180deg,#5a1d36,#2e0d1d);border:1px solid rgba(240,193,90,.45);font:700 13px/1 var(--serif,Georgia,serif);color:#ffd27a;min-width:0}
.bwPpl{display:flex;gap:14px;justify-content:center;flex-wrap:wrap;margin:2px 0 10px}
.bwPp{display:flex;flex-direction:column;align-items:center;gap:4px;font:13px/1.1 var(--serif,Georgia,serif);max-width:76px;text-align:center}.bwPp span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:76px}
.bwAv{position:relative;width:48px;height:48px;border-radius:50%;display:grid;place-items:center;background:linear-gradient(135deg,#7a1838,#2e0d1d);border:1.5px solid #e3b45a;box-shadow:0 0 12px rgba(240,193,90,.35)}
.bwAv b{font:700 20px/1 var(--serif,Georgia,serif);color:#ffe2b0}.bwAv img{position:absolute;inset:0;width:100%;height:100%;border-radius:50%;object-fit:cover}
.bwAv i{position:absolute;right:0;bottom:1px;width:11px;height:11px;border-radius:50%;background:#7dffb0;border:2px solid #22101a}
.bwSw{justify-self:end;position:relative;width:48px;height:28px;border-radius:14px;background:rgba(20,6,14,.8);border:1px solid rgba(211,154,130,.45);transition:background .25s}.bwSw i{position:absolute;left:3px;top:3px;width:20px;height:20px;border-radius:50%;background:#c9a9a0;box-shadow:0 1px 3px rgba(0,0,0,.5);transition:transform .25s,background .25s}
.bwDate.on .bwSw{background:linear-gradient(180deg,#ff6f9c,#c2185b);border-color:#ffb3c9}.bwDate.on .bwSw i{transform:translateX(20px);background:#fff}
.bwDate{min-height:96px;display:grid;grid-template-columns:50px 1fr auto;gap:12px;align-items:center;width:100%;padding:12px;margin-top:4px;border-radius:18px;text-align:start;color:inherit;background:linear-gradient(180deg,rgba(74,20,48,.7),rgba(34,10,21,.8));border:1.5px solid rgba(211,154,130,.4)}
.bwDate h4{margin:0 0 3px;font:700 16px/1.2 var(--serif,Georgia,serif);color:var(--rg,#ecbfa8)}.bwDate .muted{font-size:12.5px}.bwDate small{display:block;margin-top:3px;color:#ffd27a;font-size:12px}
.bwHeart{width:46px;height:46px;display:grid;place-items:center;border-radius:50%;background:rgba(20,6,14,.6);border:1.5px solid rgba(240,193,90,.6)}.bwHeart svg{width:28px;height:28px;fill:none;stroke:#ff8fb4;stroke-width:1.8;transition:transform .25s}
.bwDate.on{border-color:#ff8fb4;background:linear-gradient(180deg,rgba(120,24,64,.75),rgba(50,10,28,.85));box-shadow:0 0 18px rgba(255,111,145,.35)}.bwDate.on .bwHeart svg{fill:#ff4f8b;stroke:#ffd27a;transform:scale(1.12);filter:drop-shadow(0 0 6px rgba(255,79,139,.8))}
.bwWishP{position:absolute;left:10px;bottom:10px;z-index:2;display:flex;align-items:center;gap:5px;padding:5px 10px 5px 7px;border-radius:999px;background:rgba(20,6,14,.72);border:1px solid rgba(255,143,180,.6);font:600 12px/1 var(--serif,Georgia,serif);color:#ffd9e4;pointer-events:none}.bwWishP svg{width:15px;height:15px;fill:#ff4f8b;stroke:#ffd27a;stroke-width:1.4}
.bwHero{display:block;margin:0 auto 10px;border-radius:16px;box-shadow:0 8px 24px rgba(0,0,0,.5);border:1px solid rgba(211,154,130,.35)}
.bwBan{position:absolute;left:0;right:0;top:18%;text-align:center;pointer-events:none;z-index:3;animation:bwPop .8s cubic-bezier(.2,1.5,.4,1) both}
.bwBan::before{content:'';position:absolute;left:50%;top:50%;width:min(86%,330px);height:calc(100% + 26px);transform:translate(-50%,-50%);border-radius:26px;background:radial-gradient(ellipse at 50% 40%,rgba(74,20,48,.9),rgba(20,6,14,.85));border:1.5px solid rgba(240,193,90,.7);box-shadow:0 0 28px rgba(240,193,90,.35);z-index:-1}
.bwBan{isolation:isolate}
.bwBan b{display:inline-block;font:700 46px/1.05 var(--serif,Georgia,serif);letter-spacing:.02em;background:linear-gradient(180deg,#fff6d6,#f0c15a 48%,#b8782a);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 2px 0 #3a0d20) drop-shadow(0 0 16px rgba(240,193,90,.55));padding:0 8px}
.bwBan.sm b{font-size:36px}
.bwBan small{display:block;margin-top:6px;font:600 16px/1.2 var(--serif,Georgia,serif);color:#ffe2d4;text-shadow:0 1px 6px #000}
@keyframes bwPop{0%{opacity:0;transform:scale(.35)}60%{opacity:1;transform:scale(1.08)}100%{opacity:1;transform:scale(1)}}
.bwWishIn .gmWish{max-width:none;margin-top:10px;background:rgba(74,20,48,.55);border-color:rgba(255,143,180,.5)}.bwWishIn .cpns{display:flex;flex-wrap:wrap;gap:6px}
.bwOver{max-height:calc(100% - 16px);overflow-y:auto;position:absolute;left:12px;right:12px;top:50%;transform:translateY(-50%);z-index:4;padding:16px 14px 14px;border-radius:22px;background:linear-gradient(180deg,rgba(67,32,47,.94),rgba(30,10,20,.95));border:1.5px solid var(--rg,#ecbfa8);box-shadow:0 0 30px rgba(240,160,125,.35);text-align:center;animation:gmPop .5s cubic-bezier(.2,1.4,.4,1)}
.bwOver h3{margin:0 0 4px;font:700 24px/1.2 var(--serif,Georgia,serif);color:#ffe2d4}
.bwOver .sub{font:14px/1.3 var(--serif,Georgia,serif);opacity:.85}
.bwOver ol{list-style:none;margin:10px 0 2px;padding:0}
.bwOver li{display:flex;align-items:center;gap:8px;padding:7px 10px;margin-top:4px;border-radius:12px;background:rgba(40,16,28,.6);font:15px/1.2 var(--serif,Georgia,serif)}
.bwOver li i{font-style:normal;width:18px;color:var(--rg2,#d39a82)}.bwOver li:first-child i{color:#ffd27a}
.bwOver li span{flex:1;text-align:start;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bwOver li b{color:#ffd27a}
.bwOver li.win{background:linear-gradient(90deg,rgba(240,193,90,.35),rgba(120,40,60,.5));border:1px solid #f0c15a;box-shadow:0 0 14px rgba(240,193,90,.35)}
.bwOver li.me span{color:#fff;font-weight:700}
.bwOver .bwBtns{display:flex;gap:8px;margin-top:12px}.bwOver .bwBtns .btn{flex:1;margin:0;min-width:0}
.bwDim{position:absolute;inset:0;background:rgba(12,3,8,.55);z-index:2;animation:gmIn .4s ease}
.bwCrown{animation:bwCr 1.6s ease-in-out infinite}@keyframes bwCr{50%{transform:translateY(-3px) scale(1.08)}}
.bwOver .gmPlus{display:block;color:#ffd29a;margin-top:6px;font-size:14px}
.bwSt .gmSay{top:10px;white-space:normal;max-width:84%;text-align:center}
.bwSt .gmSay::before{display:none}
.bwTap{position:absolute;right:10px;bottom:10px;z-index:3;padding:6px 11px;border-radius:999px;font:600 12px/1 var(--serif,Georgia,serif);color:#ffe9df;background:rgba(20,6,14,.85);border:1px solid rgba(227,180,90,.5);pointer-events:none}
.gmMode .bwI{width:44px;height:44px;display:grid;place-items:center;color:var(--rg,#ecbfa8)}.gmMode .bwI svg{width:32px;height:32px}
.bwSolo{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;margin-top:8px}.bwSolo svg{width:20px;height:20px}
.bwSeats{display:flex;flex-direction:column;gap:6px;margin:8px 0}
.bwSeats div{padding:10px 12px;border-radius:14px;background:rgba(40,16,28,.7);border:1px solid rgba(211,154,130,.3);font:15px/1.2 var(--serif,Georgia,serif);text-align:start}
`;
    document.head.append(s);
  };

  // ---------- звук: синтез WebAudio (качение, удар по кеглям, стенки); кнопка звука — общая с бильярдом (tmh_gsnd) ----------
  const AU = (() => {
    let ac = null, nb = null, roll = null, lastT = 0, cnt = 0;
    const on = () => !!(H && H.SND && H.SND.on) && !document.hidden;
    const ctx = () => {
      if (!ac) { const A_ = window.AudioContext || window.webkitAudioContext; if (!A_) return null; ac = new A_(); }
      if (ac.state === 'suspended') ac.resume().catch(() => {});
      return ac.state === 'running' ? ac : null;
    };
    const noise = (a) => { if (!nb) { nb = a.createBuffer(1, a.sampleRate * 2 | 0, a.sampleRate); const d = nb.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { l = l * 0.6 + (Math.random() * 2 - 1) * 0.4; d[i] = l * 1.6; } } const n = a.createBufferSource(); n.buffer = nb; return n; };
    const env = (g, t, v, d) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + d); };
    const tone = (a, t, f, f2, v, d, type) => { const o = a.createOscillator(), g = a.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d); env(g, t, v, d); o.connect(g).connect(a.destination); o.start(t); o.stop(t + d + 0.03); };
    const hiss = (a, t, f, q, v, d, type) => { const n = noise(a), bf = a.createBiquadFilter(), g = a.createGain(); bf.type = type || 'bandpass'; bf.frequency.value = f; bf.Q.value = q; env(g, t, v, d); n.connect(bf).connect(g).connect(a.destination); n.start(t, Math.random()); n.stop(t + d + 0.03); };
    function rollStart() {
      rollStop(); if (!on()) return; const a = ctx(); if (!a) return;
      const n = noise(a), f = a.createBiquadFilter(), g = a.createGain(), o = a.createOscillator(), og = a.createGain();
      n.loop = true; f.type = 'lowpass'; f.frequency.value = 260; f.Q.value = 0.9; g.gain.value = 0.0001;
      o.type = 'sine'; o.frequency.value = 48; og.gain.value = 0.0001;
      n.connect(f).connect(g).connect(a.destination); o.connect(og).connect(a.destination); n.start(); o.start();
      roll = { n, f, g, o, og, a };
    }
    function rollSet(v, gut, far) {   // v — скорость шара, gut — в жёлобе (гулко), far — шар у кеглей (тише)
      if (!roll) return; if (!on()) return rollStop();
      const t = roll.a.currentTime, k = Math.min(1, v / 8) * (1 - far * 0.45);
      roll.g.gain.setTargetAtTime(0.05 + 0.33 * k, t, 0.08); roll.og.gain.setTargetAtTime(0.05 + 0.12 * k, t, 0.1);
      roll.f.type = gut ? 'bandpass' : 'lowpass'; roll.f.frequency.setTargetAtTime(gut ? 430 : 200 + 140 * k, t, 0.1); roll.f.Q.value = gut ? 3 : 0.9;
    }
    function rollStop() { if (!roll) return; const r = roll; roll = null; const t = r.a.currentTime; r.g.gain.setTargetAtTime(0.0001, t, 0.05); r.og.gain.setTargetAtTime(0.0001, t, 0.05); setTimeout(() => { try { r.n.stop(); r.o.stop(); } catch {} }, 300); }
    function play(k, s) {
      if (!on()) return; const a = ctx(); if (!a) return;
      const now = a.currentTime; if (now - lastT > 0.05) { lastT = now; cnt = 0; } if (++cnt > 4) return;
      const t = now + 0.004;
      if (k === 'pin') {   // кегля: сухой деревянный щелчок, громкость от удара
        const v = Math.min(1, 0.15 + s / 5) * 0.5, f = 950 + Math.random() * 700;
        tone(a, t, f, f * 0.7, v * 0.8, 0.07, 'triangle'); tone(a, t, f * 2.3, 0, v * 0.25, 0.03); hiss(a, t, 2600, 1.4, v * 0.7, 0.05); tone(a, t, 210, 120, v * 0.6, 0.1);
      } else if (k === 'ball') {   // шар врезается в кегли: глухой удар + треск
        tone(a, t, 140, 60, 0.6, 0.22); hiss(a, t, 900, 0.8, 0.45, 0.16, 'lowpass'); hiss(a, t, 3000, 1, 0.3, 0.06);
      } else if (k === 'wall') { tone(a, t, 120, 80, Math.min(0.4, 0.1 + s / 8), 0.12); hiss(a, t, 500, 1, 0.15, 0.07, 'lowpass'); }
      else if (k === 'drop') { tone(a, t, 95, 55, 0.35, 0.2); }
      else if (k === 'cheer') { for (let i = 0; i < 4; i++) tone(a, t + i * 0.07, 660 * [1, 1.25, 1.5, 2][i], 0, 0.12, 0.22); }
    }
    return { rollStart, rollSet, rollStop, play, wake: () => { if (on()) ctx(); } };
  })();

  // ---------- состояние экрана ----------
  let st = null, cv = null, c = null, Wc = 0, Hc = 0, DPR = 1;
  let anim = null, raf = 0, ban = null, camK = 0.16, camGo = null;
  let tr = null, myX = 0.05, pend = 0, pickMode = 'ten', pickDate = false, overShown = '';
  const TS = 1.25;   // проигрываем бросок чуть быстрее жизни — партия не тянется
  const cur = () => H.cur();
  const myTurn = () => { const g = cur(); return !!g && g.kind === 'bowl' && g.st === 'play' && g.you === g.turn && !anim && !camGo; };

  // ---------- картинка из Flow: фон, кегля и шар (webp, грузятся только при открытии боулинга); физика проецируется на фон ----------
  // Калибровка по исходнику 1530×2720: края дорожки — прямые, сходятся в x=765, y≈515,5 (ширина дорожки = 0,833·(y − 515,5) px);
  // линия заступа y≈2376, конец дерева у ямы y≈855, стрелки y≈1400–1470. Отсюда y = HZ + K/d, x = CX + FX·x/d, d = глубина + D0.
  const IM = { W: 1530, H: 2720, CX: 765, HZ: 515.5, K: 8061, D0: 4.333, FX: 6448 };
  // глубина только для рисунка (физика та же): длинная дорожка сжата, площадка кеглей растянута, чтобы стойка читалась треугольником
  const YB = B.HEAD - 0.6, Y1 = YB - 1.5, EX = 4, BACKY = B.HEAD + 3 * 0.26397, BACKV = 18.4;
  const SC = (BACKV - (EX * (YB - Y1)) / 2 - EX * (BACKY - YB)) / (YB - (YB - Y1) / 2);
  const yv = (Y) => (Y <= Y1 ? SC * Y : Y <= YB ? SC * Y + ((EX - SC) * (Y - Y1) * (Y - Y1)) / (2 * (YB - Y1)) : SC * YB + ((EX - SC) * (YB - Y1)) / 2 + EX * (Y - YB));
  const ip = (x, Y, z) => { const d = Math.max(0.8, yv(Y) + IM.D0); return [IM.CX + (IM.FX * x) / d, IM.HZ + IM.K / d - (IM.FX * (z || 0)) / d, IM.FX / d]; };   // [x, y, px на метр] в пикселях исходника
  const KB = 0.16;   // кадр прицеливания
  const ease = (k) => k * k * (3 - 2 * k), cl = (v, a, z) => (v < a ? a : v > z ? z : v);
  // камера: «наезд» = масштаб и сдвиг картинки (исходник 1530 px — при наезде ×2,1 на телефоне пикселей хватает)
  function view(k, bx) {
    const s0 = Math.max(Wc / IM.W, Hc / IM.H), e = ease(cl(k, 0, 1)), s = s0 * (1 + 1.1 * e);
    const hw = Wc / 2 / s, hh = Hc / 2 / s;
    return { s, cx: cl(IM.CX + (bx - IM.CX) * 0.75 * e, hw, IM.W - hw), cy: cl(IM.H / 2 + (930 - IM.H / 2) * e, hh, IM.H - hh) };
  }
  const sc = (V, p) => [(p[0] - V.cx) * V.s + Wc / 2, (p[1] - V.cy) * V.s + Hc / 2, p[2] * V.s];   // на холст; [2] — пикселей холста на метр
  const ground = (V, X, Yc) => { const ix = (X - Wc / 2) / V.s + V.cx, iy = (Yc - Hc / 2) / V.s + V.cy, d = IM.K / Math.max(4, iy - IM.HZ); return [((ix - IM.CX) * d) / IM.FX, (d - IM.D0) / SC]; };
  const VER = ((document.currentScript && document.currentScript.src.match(/v=(\d+)/)) || [])[1] || '1';
  const IMGS = {}; let imgP = null;
  function loadImgs() {
    if (!imgP) imgP = Promise.all(['lane', 'pin', 'ball', 'pindown'].map((n) => new Promise((ok) => { const i = new Image(); i.decoding = 'async'; i.onload = () => { IMGS[n] = i; ok(); }; i.onerror = () => ok(); i.src = 'bowl/' + n + '.webp?v=' + VER; }))).then(() => kick());
    return imgP;
  }
  // пламя свечей на фоне (пиксели исходника) — тёплые ореолы мерцают поверх картинки
  const FL = [[1526, 379, 22], [1477, 378, 20], [426, 536, 14], [1102, 536, 14], [1050, 577, 16], [1128, 575, 12], [1360, 581, 22], [400, 578, 14], [480, 579, 14], [174, 583, 20], [1154, 580, 14], [373, 581, 14], [1075, 583, 14], [457, 584, 14], [1406, 640, 22], [1444, 643, 22], [128, 644, 22], [261, 644, 22], [227, 649, 26], [92, 648, 22], [1278, 640, 16], [1312, 648, 22], [374, 723, 16], [1162, 723, 16], [347, 750, 14], [416, 750, 14], [1184, 751, 16], [1119, 752, 12], [332, 755, 10], [1208, 758, 14], [399, 762, 16], [1140, 760, 14], [1495, 873, 22], [37, 876, 24], [1411, 917, 22], [125, 920, 24], [1450, 935, 28], [87, 937, 26]].map((f, i) => [f[0], f[1] - f[2] * 0.2, f[2], i * 1.7]);
  function flames(V, t) {
    c.globalCompositeOperation = 'lighter';
    for (const f of FL) {
      const x = (f[0] - V.cx) * V.s + Wc / 2, y = (f[1] - V.cy) * V.s + Hc / 2; if (x < -30 || x > Wc + 30 || y < -30 || y > Hc + 30) continue;
      const k = 0.82 + 0.12 * Math.sin(t * 8.3 + f[3]) + 0.06 * Math.sin(t * 21 + f[3] * 2.3), r = f[2] * 1.9 * V.s * k; if (r < 1.2) continue;
      const g = c.createRadialGradient(x, y, 0, x, y, r * 2.4); g.addColorStop(0, `rgba(255,214,150,${0.26 * k})`); g.addColorStop(0.35, `rgba(255,170,80,${0.12 * k})`); g.addColorStop(1, 'rgba(255,140,40,0)');
      c.fillStyle = g; c.fillRect(x - r * 2.4, y - r * 2.4, r * 4.8, r * 4.8);
    }
    c.globalCompositeOperation = 'source-over';
  }
  function bg(V) {
    const i = IMGS.lane; if (!i) { c.fillStyle = '#1a0710'; c.fillRect(0, 0, Wc, Hc); return; }
    const kx = i.width / IM.W, ky = i.height / IM.H, sw = Wc / V.s, sh = Hc / V.s;
    c.drawImage(i, (V.cx - sw / 2) * kx, (V.cy - sh / 2) * ky, sw * kx, sh * ky, 0, 0, Wc, Hc);
  }
  // кегля: спрайт из Flow, масштаб по глубине, мягкая тень и отражение в лаке; падение — поворот и сдвиг спрайта
  function drawPin(V, q, now) {
    const pi = IMGS.pin; if (!pi) return;
    const qx = cl(q.x, -B.HW - 0.12, B.HW + 0.12), P0 = sc(V, ip(qx, q.y, 0)), h = 0.38 * P0[2] * 1.06, w = (h * pi.width) / pi.height;
    let tilt = 0; if (q.st === 1 || (q.st === 2 && q.ft >= 0)) tilt = Math.min(1, (now - q.ft) / 0.3);
    const al = c.globalAlpha;
    if (tilt <= 0) {
      const wob = q.w > 0 ? Math.sin(now * 38) * q.w * 0.12 : 0;
      c.fillStyle = 'rgba(30,8,4,.38)'; c.beginPath(); c.ellipse(P0[0] + w * 0.12, P0[1], w * 0.62, w * 0.17, 0, 0, 7); c.fill();
      c.save(); c.globalAlpha = al * 0.13; c.translate(P0[0], P0[1]); c.scale(1, -0.42); c.rotate(-wob); c.drawImage(pi, -w / 2, -h, w, h); c.restore();
      c.save(); c.translate(P0[0], P0[1]); c.rotate(wob); c.drawImage(pi, -w / 2, -h, w, h); c.restore();
      return;
    }
    const a = ease(tilt) * 1.5708, L = 0.38, sn = Math.sin(a), cs = Math.cos(a);
    const top = sc(V, ip(qx + q.fx * L * sn, q.y + q.fy * L * sn, L * cs + 0.03 * sn));
    const dx = top[0] - P0[0], dy = top[1] - P0[1], dl = Math.sqrt(dx * dx + dy * dy) || 1, len = Math.max(w * 1.2, dl);
    const pd = IMGS.pindown, kL = pd ? cl((a * 57.3 - 50) / 20, 0, 1) : 0;   // 50–70°: стоящий спрайт плавно переходит в лежащий
    c.fillStyle = `rgba(30,8,4,${0.3 * sn})`; c.beginPath(); c.ellipse(P0[0] + dx / 2, P0[1] + Math.max(0, dy / 2) + w * 0.1, Math.abs(dx) / 2 + w * 0.5, w * 0.2, 0, 0, 7); c.fill();
    if (kL < 1) { c.save(); c.globalAlpha = al * (1 - kL); c.translate(P0[0], P0[1]); c.rotate(Math.atan2(dx, -dy)); c.drawImage(pi, -w / 2, -len, w, len); c.restore(); }
    if (kL > 0) {   // лежащая кегля из Flow: повёрнута по направлению падения, масштаб по глубине; к камере / от камеры — короче по оси
      const th = (0.38 * P0[2] * 1.06 * pd.height) / pd.width, ln = Math.max(th * 1.15, dl);
      c.save(); c.globalAlpha = al * kL; c.translate(P0[0], P0[1] - th * 0.14);
      if (dx < 0) { c.scale(-1, 1); c.rotate(Math.atan2(dy, -dx)); } else c.rotate(Math.atan2(dy, dx));   // голова на картинке вправо — для левой стороны зеркалим
      c.drawImage(pd, 0, -th / 2, ln, th); c.restore();
    }
    c.globalAlpha = al;
  }
  // шар: спрайт из Flow, вращается при качении, тень и отражение в лаке
  function drawBall(V, b, rot, alpha) {
    const bi = IMGS.ball; if (!bi) return;
    const bx = cl(b.x, -B.HW - B.GW * 0.45, B.HW + B.GW * 0.45), z = b.gut ? B.BR - 0.07 : B.BR, C = sc(V, ip(bx, b.y, z)), G = sc(V, ip(bx, b.y, 0)), r = B.BR * C[2];
    c.globalAlpha = alpha == null ? 1 : alpha;
    c.fillStyle = 'rgba(25,6,4,.42)'; c.beginPath(); c.ellipse(G[0] + r * 0.05, G[1], r * 0.95, r * 0.28, 0, 0, 7); c.fill();
    if (!b.gut) { c.save(); c.globalAlpha *= 0.1; c.translate(C[0], 2 * G[1] - C[1]); c.scale(1, -0.4); c.rotate(rot); c.drawImage(bi, -r, -r, 2 * r, 2 * r); c.restore(); }
    c.save(); c.translate(C[0], C[1]); c.rotate(rot); c.drawImage(bi, -r, -r, 2 * r, 2 * r); c.restore();
    const g = c.createRadialGradient(C[0] - r * 0.35, C[1] - r * 0.42, 0, C[0] - r * 0.35, C[1] - r * 0.42, r * 0.7); g.addColorStop(0, 'rgba(255,240,220,.35)'); g.addColorStop(1, 'rgba(255,240,220,0)');
    c.fillStyle = g; c.beginPath(); c.arc(C[0], C[1], r, 0, 7); c.fill();   // блик от свечей не крутится вместе с шаром
    c.globalAlpha = 1;
  }

  // ---------- кадр ----------
  function pinsNow() {
    if (anim) return anim.sim.q;
    const g = cur(), p = (g && g.pins) || B.rack();
    return p.map((q) => (q ? { x: q[0], y: q[1], st: 0, w: 0, ft: -1, fx: 0, fy: 1 } : { x: 0, y: 0, st: 2, ft: -1 }));
  }
  let camX = 0, fxShake = 0, fxFlash = 0, panelTxt = '';
  const SERIF = (getComputedStyle(document.documentElement).getPropertyValue('--serif') || '').trim() || 'Georgia, serif';
  const hintN = () => { try { return +localStorage.getItem('tmh_bwhint') || 0; } catch { return 0; } };
  const rrect = (x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
  // мини-схема кеглей в углу: какие стоят (золото) и какие сбиты; головная — внизу, ближе к игроку
  const SCH = [[0, 0], [-1, 1], [1, 1], [-2, 2], [0, 2], [2, 2], [-3, 3], [-1, 3], [1, 3], [3, 3]];
  function scheme(pins) {
    const x0 = 46, y0 = 62, sx = 9.5, sy = 14;
    c.fillStyle = 'rgba(20,6,14,.72)'; rrect(8, 8, 76, 70, 14); c.fill(); c.strokeStyle = 'rgba(227,180,90,.55)'; c.lineWidth = 1; c.stroke();
    SCH.forEach(([a, r], i) => {
      const up = pins[i] && pins[i].st === 0, x = x0 + a * sx, y = y0 - r * sy;
      c.beginPath(); c.arc(x, y, 4.6, 0, 7);
      if (up) { c.fillStyle = '#f0c15a'; c.fill(); } else { c.strokeStyle = 'rgba(255,226,200,.35)'; c.lineWidth = 1; c.stroke(); }
    });
  }
  function draw() {
    if (!c || !Wc) return;
    const now = performance.now() / 1000;
    if (camGo) { const k = Math.min(1, (performance.now() - camGo.t0) / camGo.ms); camK = camGo.a + (camGo.b - camGo.a) * ease(k); if (k >= 1) { camGo = null; status(cur()); } }   // «Твой ход» — только когда камера вернулась
    if (!anim) camX *= 0.85;
    const V = view(camK, ip(camX, B.HEAD, 0)[0]);
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (fxShake > now) { const a = (fxShake - now) * 18; c.translate(Math.sin(now * 90) * a, Math.cos(now * 70) * a); }
    bg(V); flames(V, now);
    const tnow = anim ? anim.sim.t : now;
    const items = [], pins = pinsNow();
    for (const q of pins) {
      if (q.st === 2 && (q.ft < 0 || q.y > B.PIT - 0.05)) continue;   // упавшие в яму — за краем площадки; в жёлобе — лежат до конца броска
      const al = 1;
      items.push({ y: q.y, f: () => { c.globalAlpha = al; drawPin(V, q, tnow); c.globalAlpha = 1; } });
    }
    const g = cur();
    if (anim) { const b = anim.sim.b; if (b.on || b.y < B.BACK) items.push({ y: b.y, f: () => drawBall(V, b, anim.rot, b.y > B.PIT ? Math.max(0, 1 - (b.y - B.PIT) / 0.5) : 1) }); }
    else if (g && g.kind === 'bowl' && g.st === 'play') items.push({ y: 0.3, f: () => drawBall(V, { x: myTurn() ? myX : 0.12, y: 0.3, gut: false }, 0.35, 1) });
    items.sort((a, b) => b.y - a.y); for (const it of items) it.f();
    // свой ход: пульс у шара, стрелки, подсказка, след пальца
    if (!anim && myTurn() && !pend) {
      const s = sc(V, ip(myX, 0.3, B.BR)), r = B.BR * s[2], k = (Math.sin(now * 4) + 1) / 2;
      c.strokeStyle = `rgba(240,193,90,${0.35 + 0.4 * k})`; c.lineWidth = 2; c.setLineDash([5, 5]); c.beginPath(); c.arc(s[0], s[1], r * (1.3 + 0.15 * k), 0, 7); c.stroke(); c.setLineDash([]);
      if (!tr) {
        c.strokeStyle = `rgba(255,226,180,${0.3 + 0.5 * k})`; c.lineWidth = 2.4;
        for (let i = 0; i < 3; i++) { const yy = s[1] - r * 1.7 - i * 11 - k * 6; c.beginPath(); c.moveTo(s[0] - 9, yy + 6); c.lineTo(s[0], yy); c.lineTo(s[0] + 9, yy + 6); c.stroke(); }
        if (hintN() < 2) {   // подсказка на плашке над стрелками, после двух своих бросков не показываем
          const hy = s[1] - r * 1.7 - 62;
          c.font = '600 14px ' + SERIF; c.textAlign = 'center';
          const tw = Math.min(Wc - 16, c.measureText(bt('hint')).width + 28);
          c.fillStyle = 'rgba(20,6,14,.82)'; rrect((Wc - tw) / 2, hy - 20, tw, 30, 15); c.fill(); c.strokeStyle = 'rgba(227,180,90,.55)'; c.lineWidth = 1; c.stroke();
          c.fillStyle = '#ffe9df'; c.fillText(bt('hint'), Wc / 2, hy, Wc - 30);
        }
      }
    }
    if (tr && tr.pts.length > 1) {   // след пальца: цвет и шкала — сила (золото → алый)
      const pw = (tr.pk = Math.max(tr.pk || 0, trPow(tr))), col = `hsl(${Math.max(350, 0) && Math.round(44 - 40 * pw)},92%,${Math.round(62 - 6 * pw)}%)`;
      c.lineCap = 'round'; c.lineJoin = 'round';
      const np = tr.pts.length;
      for (let i = 1; i < np; i++) { const k2 = i / np, a = tr.pts[i - 1], b2 = tr.pts[i]; c.globalAlpha = 0.25 + 0.75 * k2; c.strokeStyle = i > np * 0.6 ? col : '#f0c15a'; c.lineWidth = 2 + 7 * k2; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b2[0], b2[1]); c.stroke(); }
      c.globalAlpha = 0.18; c.strokeStyle = '#ffe2a0'; c.lineWidth = 18; c.beginPath(); tr.pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.stroke();
      c.globalAlpha = 1;
      const e = tr.pts[tr.pts.length - 1]; c.fillStyle = col; c.beginPath(); c.arc(e[0], e[1], 7 + pw * 6, 0, 7); c.fill();
      const bx = Wc - 44, by = Hc * 0.36, bh = Hc * 0.36;   // шкала силы справа, на подложке
      c.fillStyle = 'rgba(20,6,14,.78)'; rrect(bx - 14, by - 30, 42, bh + 42, 14); c.fill(); c.strokeStyle = 'rgba(227,180,90,.5)'; c.lineWidth = 1; c.stroke();
      c.font = '700 11px ' + SERIF; c.textAlign = 'center'; c.fillStyle = '#ffe2b0'; c.fillText(H.tx('pow'), bx + 7, by - 12, 38);
      c.fillStyle = 'rgba(20,6,14,.7)'; rrect(bx, by, 14, bh, 7); c.fill(); c.strokeStyle = 'rgba(227,180,90,.6)'; c.lineWidth = 1; c.stroke();
      c.fillStyle = col; rrect(bx + 2, by + 2 + (bh - 4) * (1 - pw), 10, Math.max(6, (bh - 4) * pw), 5); c.fill();
    }
    const g2 = cur(); if (g2 && g2.kind === 'bowl' && g2.st === 'play') scheme(anim && !anim.ban ? anim.pre : pins);   // схема обновляется вместе с плашкой «Сбито»
    if (fxFlash > now) { c.setTransform(DPR, 0, 0, DPR, 0, 0); c.fillStyle = `rgba(255,240,200,${(fxFlash - now) * 1.6})`; c.fillRect(0, 0, Wc, Hc); }
  }
  function trPow(t) {   // сила по скорости конца свайпа (как в readSwipe)
    const p = t.pts, n = p.length; if (n < 2) return 0;
    let j = n - 1; while (j > 0 && t.ts[n - 1] - t.ts[j] < 120) j--;
    const dt = Math.max(16, t.ts[n - 1] - t.ts[j]), sp = Math.hypot(p[n - 1][0] - p[j][0], p[n - 1][1] - p[j][1]) / Hc / (dt / 1000);
    return Math.max(0, Math.min(1, (sp - 0.35) / 2.6));
  }
  let idleT = 0;
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }
  function frame() {
    raf = 0;
    if (!cv || !cv.isConnected) return;
    if (anim) stepAnim();
    draw();
    if (anim || camGo || (myTurn() && !pend) || tr || Math.abs(camX) > 0.002 || fxShake > performance.now() / 1000) kick();
    else if (!idleT && !document.hidden) idleT = setTimeout(() => { idleT = 0; kick(); }, 50);
  }

  // ---------- бросок: проигрываем тот же расчёт, что сделал сервер ----------
  function stepAnim() {
    const a = anim, t = performance.now();
    if (!a.sim.done) {
      // замедление на 0,7 с в момент удара по кеглям — чтобы было видно разлёт
      const slow = a.hitT != null && a.sim.t - a.hitT < 0.7 && a.spd === 1 ? 0.42 : 1, rate = TS * a.spd * slow;
      const n = Math.min(60, Math.floor(((t - a.last) * rate) / (B.DT * 1000)));
      for (let i = 0; i < n && !a.sim.done; i++) {
        a.sim.step(); if (a.sim.b.on) a.rot += (Math.abs(a.sim.b.vy) * B.DT) / B.BR;
        for (const e of a.sim.ev) onEv(e);
        for (const q of a.sim.q) if (q.st === 2 && q.ft >= 0 && q.gt == null) q.gt = a.sim.t;   // для рисунка: когда кегля ушла в яму или жёлоб
      }
      a.last += (n * B.DT * 1000) / rate;
      const b = a.sim.b;
      if (b.on && b.y < B.HEAD + 0.5) camX += (b.x * 0.9 * ease(Math.min(1, camK)) - camX) * 0.12;
      if (b.on) AU.rollSet(Math.sqrt(b.vx * b.vx + b.vy * b.vy), b.gut, Math.max(0, Math.min(1, (b.y - 12) / 6)));
      if (!b.on || b.y > B.PIT) AU.rollStop();
      const k = Math.max(0, Math.min(1, b.y / (B.HEAD - 2)));
      if (k > camK) camK = k;
      if (a.sim.done) a.end = t;
    } else if (!a.ban) {
      a.ban = true; AU.rollStop(); showBan(a.next);
    } else if (t - a.end > (a.spd > 1 ? 500 : 1300)) finishAnim();
  }
  function onEv(e) {
    const a = anim;
    if (e.t === 'hit') { if (e.ball && !a.ballHit) { a.ballHit = true; a.hitT = a.sim.t; AU.play('ball'); H.hap('heavy'); } else AU.play('pin', e.s); if (e.s > 1.2 && performance.now() - (a.hp || 0) > 90) { a.hp = performance.now(); H.hap('light'); } }
    else if (e.t === 'wall') AU.play('wall', e.s);
    else if (e.t === 'gut') H.hap('soft');
    else if (e.t === 'pit') AU.play('drop');
  }
  function streak(g, i) {   // сколько страйков подряд у игрока к этому броску
    const fr = B.frames(g.rl[i] || [], g.nf), m = []; fr.forEach((f, k) => m.push(...B.marks(f, k === g.nf - 1)));
    let n = 0; for (let k = m.length - 1; k >= 0 && m[k] === 'X'; k--) n++;
    return n;
  }
  function showBan(next) {
    const g = next && next.cur, r = g && g.res; if (!r || !st) return;
    let t = '', s = '', sm = false;
    if (r.mk === 'X') { const n = streak(g, r.by); t = bt(n >= 3 ? 'turkey' : n === 2 ? 'double' : 'strike'); if (n >= 3) s = bt('strike'); AU.play('cheer'); H.hap('heavy'); const nw = performance.now() / 1000; fxShake = nw + 0.35; fxFlash = nw + 0.25; kick(); }
    else if (r.mk === '/') { t = bt('spare'); AU.play('cheer'); }
    else if (r.mk === 'split') { t = bt('split'); s = bt('down', { k: r.k }); sm = true; }
    else if (r.mk === 'gut') { t = bt('gutter'); sm = true; }
    else if (r.mk === 'miss') { t = bt('miss'); sm = true; }
    else { t = bt('down', { k: r.k }); sm = true; }
    banner(t, s, sm);
  }
  function banner(t, s, sm) {
    if (ban) ban.remove();
    ban = el('div', 'bwBan' + (sm ? ' sm' : '')); ban.append(el('b', '', t)); if (s) ban.append(el('small', '', s));
    st.append(ban); const b = ban; setTimeout(() => { if (b.isConnected) b.remove(); }, 1900);
  }
  function startAnim(m) {
    const sh = m.roll;
    anim = { sim: new B.Sim(sh.before, sh.roll), last: performance.now(), next: m.g, spd: 1, rot: 0.35, srv: sh.after, pre: sh.before.map((q) => ({ st: q ? 0 : 2 })) };
    pend = 0; tr = null; camGo = null;
    AU.rollStart();
    const tp = el('div', 'bwTap', bt('fast')); st.append(tp); anim.tap = tp;
    kick();
  }
  function finishAnim() {
    const a = anim; if (!a) return;
    while (!a.sim.done) a.sim.step();
    // проверка: телефон получил то же, что посчитал сервер
    try { if (a.srv && JSON.stringify(a.sim.after()) !== JSON.stringify(a.srv)) console.warn('bowl: расчёт разошёлся с сервером'); } catch {}
    anim = null; AU.rollStop(); if (a.tap) a.tap.remove(); if (ban) { ban.remove(); ban = null; }   // итог броска не висит на следующем ходу
    camGo = { a: camK, b: KB, t0: performance.now(), ms: 420 };
    H.apply(a.next, true);
    H.pump();
    kick();
  }

  // ---------- палец: свайп по дорожке ----------
  function inputs() {
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener('pointerdown', (e) => {
      AU.wake();
      if (anim) { anim.spd = 4; if (anim.tap) anim.tap.remove(); return; }   // ускорить проигрывание
      if (camGo) return;
      if (!myTurn() || pend) return;
      const p = pos(e); if (p[1] < Hc * 0.35) return;
      try { cv.setPointerCapture(e.pointerId); } catch {}
      const gpt = ground(view(KB, IM.CX), p[0], p[1]);
      myX = Math.max(-B.HW + B.BR, Math.min(B.HW - B.BR, gpt[0]));
      tr = { pts: [p], ts: [performance.now()] }; kick();
    });
    cv.addEventListener('pointermove', (e) => { if (!tr) return; const p = pos(e); tr.pts.push(p); tr.ts.push(performance.now()); kick(); if (tr.pts.length > 160) { tr.pts.splice(1, 1); tr.ts.splice(1, 1); } });
    const up = () => {
      if (!tr) return; const t = tr; tr = null; kick();
      const r = readSwipe(t); if (!r) return;
      try { localStorage.setItem('tmh_bwhint', String(hintN() + 1)); } catch {}
      pend = Date.now(); H.send({ t: 'game_roll', x0: r.x0, dx: r.dx, p: r.p, spin: r.spin }); H.hap('medium');
      setTimeout(() => { if (pend && Date.now() - pend >= 3900) { pend = 0; kick(); } }, 4000);
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', () => { tr = null; kick(); });
  }
  // свайп → бросок: откуда (x0), куда (начальное направление), сила (скорость конца свайпа), подкрутка (изгиб)
  function readSwipe(t) {
    const p = t.pts, n = p.length; if (n < 3) return null;
    const a = p[0], z = p[n - 1], cx = z[0] - a[0], cy = z[1] - a[1], L = Math.sqrt(cx * cx + cy * cy);
    if (cy > -30 || L < 40) return null;
    const P = view(KB, IM.CX), g0 = ground(P, a[0], a[1]);
    // начальное направление — по первой трети пути
    let acc = 0, k = 1; const seg = []; for (let i = 1; i < n; i++) { acc += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); seg.push(acc); }
    while (k < n - 1 && seg[k - 1] < acc * 0.35) k++;
    const g1 = ground(P, p[k][0], p[k][1]), dy = g1[1] - g0[1];
    const dx = dy > 0.05 ? (g1[0] - g0[0]) / dy : 0;
    // изгиб: насколько середина пути ушла вбок от хорды (вправо — крюк влево)
    let dev = 0; for (let i = 1; i < n - 1; i++) { const v = (cx * (p[i][1] - a[1]) - cy * (p[i][0] - a[0])) / (L * L); if (Math.abs(v) > Math.abs(dev)) dev = v; }
    const spin = Math.abs(dev) < 0.025 ? 0 : Math.max(-1, Math.min(1, -dev * 6));
    // сила — скорость последних ~120 мс, в высотах экрана за секунду
    let j = n - 1; while (j > 0 && t.ts[n - 1] - t.ts[j] < 120) j--;
    const dt = Math.max(16, t.ts[n - 1] - t.ts[j]), sp = Math.hypot(p[n - 1][0] - p[j][0], p[n - 1][1] - p[j][1]) / Hc / (dt / 1000);
    const pw = Math.max(0, Math.min(1, (sp - 0.35) / 2.6));
    return { x0: +myX.toFixed(4), dx: +Math.max(-0.06, Math.min(0.06, dx)).toFixed(4), p: +pw.toFixed(3), spin: +spin.toFixed(3) };
  }

  // ---------- таблица счёта ----------
  const boardMem = {};
  function board(g) {
    const pl = H.lay().querySelector('.gmPl'); pl.innerHTML = '';
    if (!g || g.kind !== 'bowl' || g.st === 'wait') return;
    const nf = g.nf, sb = el('div', 'bwSb' + (nf > 5 ? ' ten' : ''));
    sb.style.gridTemplateColumns = `minmax(40px,${nf === 5 ? 74 : 58}px) repeat(${nf - 1},minmax(0,1fr)) minmax(0,${nf === 5 ? 1 : 1.75}fr) 34px`;
    sb.append(el('div', 'h', ''));
    for (let f = 1; f <= nf; f++) sb.append(el('div', 'h', String(f)));
    sb.append(el('div', 'h', 'Σ'));
    g.seats.forEach((s, i) => {
      const nm = el('div', 'bwNm' + (g.st === 'play' && g.turn === i ? ' on' : '') + (g.you === i ? ' me' : ''));
      nm.append(el('span', '', s.n + (g.you === i && g.seats.length > 1 && nf === 5 ? ' (' + H.tx('you') + ')' : '')));   // на 10 фреймов «ты» видно по выделению строки, имя — в две строки
      if (s.on && g.you !== i && !s.bot) nm.append(el('i'));
      sb.append(nm);
      const fr = B.frames(g.rl[i] || [], nf);
      for (let f = 0; f < nf; f++) {
        const cell = el('div', 'bwF' + (g.st === 'play' && g.turn === i && g.fi === f ? ' cur' : '')), mk = el('div', 'bwM'), x = fr[f];
        const mm = x ? B.marks(x, f === nf - 1) : [], slots = Array(f === nf - 1 ? 3 : 2).fill('');   // первый бросок — в левом окошке, страйк — в правом, как на табло
        if (f < nf - 1 && mm[0] === 'X') slots[1] = 'X'; else mm.forEach((v, j) => { slots[j] = v; });
        for (const v of slots) mk.append(el('i', v === 'X' ? 'bx' : v === '/' ? 'bs' : '', v || '\u00a0'));
        cell.append(mk, el('b', '', x && x.cum != null ? String(x.cum) : ''));
        const sig = (g.id || '') + ':' + i + ':' + f, val = cell.textContent;   // только что изменившийся фрейм коротко подсвечиваем
        if (val && boardMem[sig] !== undefined && boardMem[sig] !== val) cell.classList.add('nw');
        boardMem[sig] = val;
        sb.append(cell);
      }
      sb.append(el('div', 'bwT', String((g.tot && g.tot[i]) || 0)));
    });
    pl.append(sb);
  }

  // ---------- экраны ----------
  function header(g, lobby) {
    const L = H.lay(), q = (a) => L.querySelector('[data-a=' + a + ']');
    q('chat').style.display = H.C().chat ? '' : 'none';
    q('quit').style.visibility = g && !lobby && g.kind === 'bowl' && g.st !== 'over' && g.you >= 0 ? '' : 'hidden';
    q('rx').style.visibility = g && !lobby && g.kind === 'bowl' ? '' : 'hidden';   // и в тренировке — без дыры в ряду кнопок
    q('snd').style.display = ''; q('clip').style.display = 'none';
  }
  // картинка в лобби: фон из Flow с поставленной стойкой и шаром, крупно
  function hero(wd) {
    const w = Math.max(240, Math.min(420, wd || 340)), h = 170, d = Math.min(2, window.devicePixelRatio || 1);
    const cvs = el('canvas', 'bwHero'); cvs.width = Math.round(w * d); cvs.height = Math.round(h * d); cvs.style.width = w + 'px'; cvs.style.height = h + 'px';
    const paint = () => {
      const keep = [c, Wc, Hc, DPR];
      try {
        c = cvs.getContext('2d'); Wc = w; Hc = h; DPR = d; c.setTransform(d, 0, 0, d, 0, 0);
        const V = { s: w / 1050, cx: IM.CX, cy: 760 }; bg(V); flames(V, 1);
        for (const q of B.rack().map((p) => ({ x: p[0], y: p[1], st: 0, w: 0, ft: -1, fx: 0, fy: 1 })).sort((a, b) => b.y - a.y)) drawPin(V, q, 0);
        drawBall(V, { x: 0.05, y: B.HEAD - 2.2, gut: false }, 0.6, 1);
      } catch {} finally { [c, Wc, Hc, DPR] = keep; }
    };
    loadImgs().then(paint); paint();
    return cvs;
  }
  // кто за дорожкой: аватары пары / группы (фото из Телеграма или буква; у анонимов — только псевдоним)
  function people(r) {
    const list = r.group ? (r.members || []).slice(0, 6) : r.partner ? [r.partner] : [];
    if (!list.length) return null;
    const row = el('div', 'bwPpl');
    for (const u of list) {
      const a = el('div', 'bwAv'), nm = (u.first_name || u.nick || '…');
      a.append(el('b', '', nm.slice(0, 1).toUpperCase()));
      if (u.ava) { const i = el('img'); i.alt = ''; i.src = u.ava; i.onerror = () => i.remove(); a.append(i); }
      if (!r.group && r.online) a.append(el('i'));
      const it = el('div', 'bwPp'); it.append(a, el('span', '', nm)); row.append(it);
    }
    return row;
  }
  function lobbyView(g) {
    const w = el('div', 'gmLob'), r = (H.C().room && H.C().room()) || {};
    if (g && g.st === 'play' && g.kind !== 'bowl') {
      w.append(el('div', 'gmNote', H.tx('busy')));
      const b = el('button', 'btn', H.tx('cont') + ' · ' + H.tx(g.kind)); b.onclick = () => H.show(g.kind); w.append(b);
      return w;
    }
    w.style.alignSelf = 'flex-start';   // лобби прижато к верху, без пустоты над картинкой
    w.append(hero((H.lay().querySelector('.gmSt') || {}).clientWidth - 8));
    for (const [m, t, s] of [['ten', 'mTen', 'mTenS'], ['five', 'mFive', 'mFiveS']]) {
      const b = el('button', 'gmMode' + (pickMode === m ? ' sel' : '')), ic = el('div', 'bwI'); ic.innerHTML = ICB[m];
      const tt = el('div'); tt.append(el('h4', '', bt(t)), el('div', 'muted', bt(s)));
      b.append(ic, tt); b.onclick = () => { pickMode = m; H.hap('soft'); render(); }; w.append(b);
    }
    const V = H.V() || {};
    const bot = r.bot && r.partner ? r.partner.first_name || '' : '';
    const pp = people(r); if (pp) { if (r.partner && !r.group) w.append(el('div', 'gmH', bt('with', { n: r.partner.first_name || '' }))); w.append(pp); }
    if (bot) w.append(el('div', 'gmNote', H.tx('botWith', { n: bot })));
    else if (r.group) w.append(el('div', 'gmNote', bt('players')));
    const canDate = V.dateOk;
    if (canDate) {
      const d = el('button', 'bwDate' + (pickDate ? ' on' : '')), tt = el('div'), hi = el('span', 'bwHeart'); hi.innerHTML = HEART;   // «На желание» — кнопка-сердце: пустое / залитое
      tt.append(el('h4', '', H.tx('dateT')), el('div', 'muted', H.tx('dateS')));
      const sw = el('span', 'bwSw'); sw.append(el('i')); sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', pickDate ? 'true' : 'false'); sw.title = pickDate ? bt('on') : bt('off'); d.append(hi, tt, sw); d.onclick = () => { pickDate = !pickDate; H.hap('soft'); render(); }; w.append(d);
    }
    H.weekLine(w);
    const force = !!(g && g.st === 'over');
    const go = el('button', 'btn', H.tx('play')); go.style.marginTop = '12px'; go.style.width = '100%';
    go.onclick = () => { H.send({ t: 'game_new', kind: 'bowl', mode: pickMode, date: !!(canDate && pickDate), force }); H.lobby(false); H.hap('medium'); };
    const so = el('button', 'btn ghost bwSolo'); so.innerHTML = ICB.solo; so.append(bt('solo'));
    so.onclick = () => { H.send({ t: 'game_new', kind: 'bowl', mode: pickMode, solo: true, force }); H.lobby(false); H.hap('medium'); };
    w.append(go, so, el('div', 'gmNote', bt('soloS')));
    const best = g && g.kind === 'bowl' && g.bbest; if (best) w.append(el('div', 'gmNote', bt('best', { k: best })));
    return w;
  }
  function waitView(g) {
    const w = el('div', 'gmLob');
    w.append(el('div', 'gmNote', H.tx('bowl') + ' · ' + bt(g.mode === 'five' ? 'mFive' : 'mTen')));
    const ls = el('div', 'bwSeats'); g.seats.forEach((s) => ls.append(el('div', '', s.n))); w.append(ls);
    w.append(el('div', 'gmNote', bt('players')));
    if (g.you < 0 && g.seats.length < 4) { const b = el('button', 'btn', H.tx('sit')); b.style.width = '100%'; b.onclick = () => { H.send({ t: 'game_sit' }); H.hap('medium'); }; w.append(b); }
    if (g.host) { const b = el('button', 'btn', H.tx('start')); b.style.width = '100%'; b.style.marginTop = '8px'; b.onclick = () => { H.send({ t: 'game_start' }); H.hap('medium'); }; w.append(b); }
    return w;
  }
  function overView(box, ct, g) {
    const o = g.over || {}, p = el('div', 'bwOver'), tot = g.tot || [];
    if (g.solo) {
      p.append(el('h3', '', bt('soloEnd', { k: tot[0] || 0 })));
      p.append(el('div', 'sub', (tot[0] || 0) >= (g.bbest || 0) && tot[0] ? bt('newBest') : bt('best', { k: g.bbest || 0 })));
    } else {
      const me = g.you >= 0 && o.win === g.you, wn = (g.seats[o.win] || {}).n || '';
      if (o.win >= 0) { const cr = el('div', 'bwCrown'); cr.innerHTML = svg('<path d="M3.5 8l4.2 3.6L12 5l4.3 6.6L20.5 8l-1.8 10H5.3z"/><path d="M5.6 20.5h12.8"/><circle cx="12" cy="14.2" r="1.1"/>', 1.6); p.append(cr); }
      p.append(el('h3', '', o.win < 0 ? H.tx('draw') : me ? H.tx('winMe') : H.tx('winN', { n: wn })));
      if (!me && g.you >= 0 && o.win >= 0) p.append(el('div', 'sub', bt('gap', { d: (tot[o.win] || 0) - (tot[g.you] || 0) })));
      else if (me && g.seats.length > 1) { const sec = Math.max(...tot.filter((x, i) => i !== o.win)); p.append(el('div', 'sub', bt('lead', { d: (tot[o.win] || 0) - sec }))); }
      const ol = el('ol'), ord = g.seats.map((s, i) => i).sort((a, b) => (tot[b] || 0) - (tot[a] || 0));
      const stat = (i) => { let x = 0, s = 0; B.frames(g.rl[i] || [], g.nf).forEach((f, k) => B.marks(f, k === g.nf - 1).forEach((m) => { if (m === 'X') x++; else if (m === '/') s++; })); return [x ? bt('statX', { x }) : '', s ? bt('statS', { s }) : ''].filter(Boolean).join(' · '); };   // нули не показываем
      ord.forEach((i, k) => { const li = el('li', (g.you === i ? 'me ' : '') + (o.win === i ? 'win' : '')); li.append(el('i', '', String(k + 1)), el('span', '', g.seats[i].n), el('small', '', stat(i) || ''), el('b', '', String(tot[i] || 0))); ol.append(li); });
      if (o.win >= 0 && overShown !== g.id) {   // конфетти — один раз на партию
        overShown = g.id;
        for (let k = 0; k < 36; k++) { const sp = k % 3 === 2, f = el('i', sp ? 'bwSpark' : 'bwPetal'); f.style.left = (k * 29) % 100 + '%'; f.style.setProperty('--sw', ((k % 5) - 2) * 18 + 'px'); f.style.animationDelay = (k % 9) * 0.16 + 's'; f.style.animationDuration = 2.4 + (k % 4) * 0.35 + 's'; if (!sp) f.style.transform = 'rotate(' + k * 47 + 'deg)'; box.append(f); setTimeout(() => f.remove(), 4400); }   // лепестки роз и золотые искры
      }
      p.append(ol);
      if (g.tour && g.tour.p) p.append(el('small', 'gmPlus', H.tx('plus', { p: g.tour.p, t: H.tx('tm_' + g.tour.t) })));
      const V = H.V(); if (V && V.week) { const wk = el('div'); H.weekLine(wk); p.append(wk); }
    }
    box.append(el('div', 'bwDim'), p);
    const wishStep = g.date && o.win >= 0 && g.you >= 0;
    if (wishStep) { const wb = el('div', 'bwWishIn'); H.wishView(wb, g, o.win === g.you); p.append(wb); }   // желание — внутри окна итога
    const a = el('button', 'btn', H.tx('again')); a.onclick = () => { H.send({ t: 'game_new', kind: 'bowl', mode: g.mode, date: !!g.date, solo: !!g.solo, force: true }); H.hap('medium'); };
    const m = el('button', 'btn ghost', H.tx('modes')); m.onclick = () => { H.lobby(true); pickMode = g.mode; render(); };
    const bb = el('div', 'bwBtns'); bb.append(a, m); if (!(wishStep && o.win === g.you && !g.wished)) p.append(bb);
  }
  function status(g) {
    panelTxt = g && g.st === 'play' && g.seats[g.turn] ? g.seats[g.turn].n + ' · ' + (g.fi + 1) + '/' + g.nf : '';
    if (!g || g.st !== 'play') return H.setMsg('');
    const fb = bt('frameB', { f: g.fi + 1, b: g.ball + 1 });
    if (anim || camGo) return H.setMsg(g.turn === g.you ? bt('myRoll') : bt('rolls', { n: (g.seats[g.turn] || {}).n || '' }));
    if (g.you < 0) return H.setMsg(H.tx('watch') + ' · ' + bt('rolls', { n: g.seats[g.turn].n }));
    H.setMsg((g.solo ? bt('soloT') + ' · ' : '') + (g.you === g.turn ? H.tx('yourTurn') + ' · ' + fb : bt('rolls', { n: g.seats[g.turn].n }) + ' · ' + fb), g.you === g.turn);
  }
  function sizeCv() {
    if (!cv || !st) return;
    const w = st.clientWidth, h = st.clientHeight; if (w <= 0 || h <= 0) return;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    if (w !== Wc || h !== Hc || cv.width !== Math.round(w * DPR)) { Wc = w; Hc = h; cv.width = Math.round(w * DPR); cv.height = Math.round(h * DPR); }
    loadImgs();
  }
  function render() {
    const L = H.lay(); if (!L) return;
    const g = cur(), lobby = H.lobby() || !g || g.kind !== 'bowl';
    header(g, lobby);
    const box = L.querySelector('.gmSt'), ct = L.querySelector('.gmCt');
    ct.innerHTML = '';
    if (lobby || g.st === 'wait') { board(null); cv = null; st = null; box.innerHTML = ''; box.append(lobby ? lobbyView(g) : waitView(g)); H.setMsg(lobby ? '' : H.tx('waitP', { k: g.seats.length })); return; }
    board(g);
    if (!st || !box.contains(st)) {
      box.innerHTML = ''; st = el('div', 'bwSt'); cv = el('canvas', 'bwCv'); c = cv.getContext('2d'); st.append(cv); box.append(st);
      Wc = Hc = 0; inputs(); requestAnimationFrame(() => { sizeCv(); draw(); kick(); });
    } else { st.querySelectorAll('.bwOver,.bwDim').forEach((x) => x.remove()); sizeCv(); }
    st.querySelectorAll('.bwWishP').forEach((x) => x.remove());
    if (g.date && g.st === 'play') { const wp = el('div', 'bwWishP'); wp.innerHTML = HEART; wp.append(bt('dateOn')); st.append(wp); }   // напоминание: играем на желание
    if (g.st === 'over' && !anim) { if (ban) ban.remove(); overView(st, ct, g); }
    status(g);
    if (!myTurn()) pend = 0;
    kick();
  }
  addEventListener('resize', () => { if (st && st.isConnected) { sizeCv(); draw(); } });

  window.TMHBowlUI = {
    init(h) { H = h; LI = Math.max(0, H.LI()); css(); window.TMHBowlUI._a = api; return api; },
  };
  const api = {
    render,
    busy: () => !!anim,
    roll(m) { if (!st || !st.isConnected) { H.apply(m.g, true); return; } startAnim(m); status(cur()); },
    stop() { if (anim) finishAnim(); AU.rollStop(); tr = null; },
    say(m) {   // Ингрид / Эрик: пузырь над дорожкой
      const g = cur(); if (!g || g.id !== m.id || !st) return;
      const key = 's_' + m.k, txt = BDT[key] ? bt(key) : H.has(key) ? H.tx(key) : ''; if (!txt) return;
      const old = st.querySelector('.gmSay'); if (old) old.remove();
      const b = el('div', 'gmSay', ((g.seats[m.i] || {}).n ? g.seats[m.i].n + ': ' : '') + txt); st.append(b); H.hap('soft');
      setTimeout(() => b.remove(), 3400);
    },
    // для тестов: состояние экрана
    _t: () => ({ anim: !!anim, hit: !!(anim && anim.hitT != null), cam: camK, img: !!IMGS.lane, Wc, Hc, myX }),
    _swipe: readSwipe,
    _send: (m) => H.send(m),   // для проверочных кадров: бросок с заданными параметрами
  };
})();
