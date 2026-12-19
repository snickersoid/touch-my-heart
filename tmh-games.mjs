// TMH-GAMES 07.12.2026 (Олег): игры для всех — любимые, друзья, анонимные разговоры, группы, помощники.
// Бильярд (Сердца / Восьмёрка / Вместе) и настоящие крестики-нолики. Ходы хранятся: сделал ход и ушёл — второму придёт «твой ход».
// Сервер сам считает удар (public/pool.js) — подделать результат нельзя. Премиум пары даёт только оформление стола.
// Второму в анонимном разговоре не уходят ни id, ни настоящее имя: в виде — только места за столом и псевдонимы.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { initBowl } from './tmh-bowl.mjs';   // TMH-BOWL 16.12 (Олег «добавь ещё боулинг»): правила, бот и тексты — в tmh-bowl.mjs, физика — public/bowl.js
// TMH-GAMES2 07.12 (Олег «делай идеи»): реплики Ингрид/Эрика в играх, счёт недели пары, партия на желание, ролик удара для Сторис

const NOTE = {
  turnPool: { ru: '🎱 {n}: удар сделан. Твой ход в бильярде', uk: '🎱 {n}: удар зроблено. Твій хід у більярді', en: '🎱 {n} took a shot. Your turn at pool', es: '🎱 {n} ya tiró. Te toca en el billar', pt: '🎱 {n} já jogou. Sua vez na sinuca', de: '🎱 {n} hat gestoßen. Du bist am Zug beim Billard', tr: '🎱 {n} vuruşunu yaptı. Bilardoda sıra sende', ar: '🎱 {n} سدّد ضربته. دورك في البلياردو', zh: '🎱 {n} 已击球，轮到你打台球了', ja: '🎱 {n}が打ちました。ビリヤードはあなたの番です', ko: '🎱 {n}님이 쳤어요. 당구 당신 차례예요', hi: '🎱 {n} ने शॉट लगाया। बिलियर्ड्स में आपकी बारी', id: '🎱 {n} sudah memukul. Giliranmu main biliar', vi: '🎱 {n} đã đánh. Đến lượt bạn chơi bi-a' },
  turnTtt: { ru: '❌⭕ {n}: ход сделан. Твой ход в крестиках-ноликах', uk: '❌⭕ {n}: хід зроблено. Твій хід у хрестиках-нуликах', en: '❌⭕ {n} made a move. Your turn at tic-tac-toe', es: '❌⭕ {n} ya movió. Te toca en el tres en raya', pt: '❌⭕ {n} já jogou. Sua vez no jogo da velha', de: '❌⭕ {n} hat gezogen. Du bist dran bei Tic-Tac-Toe', tr: '❌⭕ {n} hamlesini yaptı. XOX’ta sıra sende', ar: '❌⭕ {n} لعب حركته. دورك في إكس أو', zh: '❌⭕ {n} 已落子，轮到你下井字棋了', ja: '❌⭕ {n}が置きました。三目並べはあなたの番です', ko: '❌⭕ {n}님이 뒀어요. 틱택토 당신 차례예요', hi: '❌⭕ {n} ने चाल चली। टिक-टैक-टो में आपकी बारी', id: '❌⭕ {n} sudah jalan. Giliranmu main tic-tac-toe', vi: '❌⭕ {n} đã đi. Đến lượt bạn chơi cờ caro' },
  newPool: { ru: '🎱 {n} зовёт сыграть в бильярд', uk: '🎱 {n} кличе зіграти в більярд', en: '🎱 {n} invites you to a game of pool', es: '🎱 {n} te invita a jugar al billar', pt: '🎱 {n} chama você para uma sinuca', de: '🎱 {n} lädt dich zu einer Runde Billard ein', tr: '🎱 {n} seni bilardo oynamaya çağırıyor', ar: '🎱 {n} يدعوك للعب البلياردو', zh: '🎱 {n} 邀你打一局台球', ja: '🎱 {n}がビリヤードに誘っています', ko: '🎱 {n}님이 당구 한 판 하자고 해요', hi: '🎱 {n} आपको बिलियर्ड्स खेलने बुला रहे हैं', id: '🎱 {n} mengajakmu main biliar', vi: '🎱 {n} rủ bạn chơi bi-a' },
  newTtt: { ru: '❌⭕ {n} зовёт сыграть в крестики-нолики', uk: '❌⭕ {n} кличе зіграти в хрестики-нулики', en: '❌⭕ {n} invites you to tic-tac-toe', es: '❌⭕ {n} te invita al tres en raya', pt: '❌⭕ {n} chama você para o jogo da velha', de: '❌⭕ {n} lädt dich zu Tic-Tac-Toe ein', tr: '❌⭕ {n} seni XOX oynamaya çağırıyor', ar: '❌⭕ {n} يدعوك للعب إكس أو', zh: '❌⭕ {n} 邀你下井字棋', ja: '❌⭕ {n}が三目並べに誘っています', ko: '❌⭕ {n}님이 틱택토 하자고 해요', hi: '❌⭕ {n} आपको टिक-टैक-टो खेलने बुला रहे हैं', id: '❌⭕ {n} mengajakmu main tic-tac-toe', vi: '❌⭕ {n} rủ bạn chơi cờ caro' },
};
const SKINS_FREE = ['classic', 'wine'], SKINS_PREM = ['ice', 'night', 'rose'];
const REACT = ['❤️', '😂', '👏', '😮', '😎', '🙈'];
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const COOP_LIM = 12;

export function initGames(o) {
  const { db, dir, toUser, isOnline, isMob, mobLive, whoName, pairPremium, notifyOnce, langOf } = o;
  const src = fs.readFileSync(path.join(dir, 'public', 'pool.js'), 'utf8');
  const mod = { exports: null }; new Function('module', src)(mod); const P = mod.exports;
  const BW = initBowl({ dir }); Object.assign(NOTE, BW.NOTE);   // TMH-BOWL
  const FILE = path.join(dir, 'data', 'games.json');
  let G = {}; try { G = JSON.parse(fs.readFileSync(FILE, 'utf8')) || {}; } catch {}
  let tm = 0;
  const save = () => { if (tm) return; tm = setTimeout(() => { tm = 0; try { fs.writeFileSync(FILE + '.tmp', JSON.stringify(G)); fs.renameSync(FILE + '.tmp', FILE); } catch (e) { console.error('games save', e.message); } }, 700); };
  const aimAt = new Map();

  const rec = (key) => (G[key] = G[key] || { score: { pool: {}, ttt: {} }, best: 0, last: {}, cur: null, skin: 'classic' });
  const membersOf = (room, grp) => (grp ? room.members.slice() : [String(room.a), String(room.b)]);
  const nameOf = (room, grp, x) => (grp ? (db.users[x] || {}).first_name || '…' : whoName(room, x) || '…');
  const team = (gm, i) => (gm.mode === 'coop' ? 0 : gm.kind === 'bowl' ? i : i % 2);   // TMH-BOWL: в боулинге каждый сам за себя
  const prem = (room, grp) => !grp && !(room.anon && !room.anon.done) && !!pairPremium(room.key);
  // счёт недели (неделя с понедельника по Москве) и «на желание» — только у пары любимых (не друзья, не помощники, не аноним)
  const weekId = () => Math.floor((Date.now() + 3 * 3600e3 + 3 * 864e5) / (7 * 864e5));
  const dateOk = (room, grp) => !grp && !room.kid && !room.bot && !(room.anon && !room.anon.done) && ![room.a, room.b].some((s) => isMob(s));

  // ---- TMH-GAMES3 07.12 (Олег): турнир недели «Мужчины против женщин» и рейтинг пар ----
  // Пол не угадываем (правило проекта): команду человек выбирает сам; выбрав, появляется в рейтинге под именем из Telegram.
  // Очки: победа в бильярде 3, в крестиках 1; партии с помощниками и «Вместе» не считаются; на пару (комнату) — до 10 засчитанных партий в сутки.
  const TOUR_PTS = { pool: 3, ttt: 1, bowl: 2 /* TMH-BOWL */ }, TOUR_DAY_MAX = 10;
  const dayId = () => Math.floor((Date.now() + 3 * 3600e3) / 864e5);
  const tourSum = (T) => { const t = { m: 0, f: 0 }, teams = G.__teams || {}; for (const [x, p] of Object.entries(T.pl)) if (teams[x]) t[teams[x]] += p.pts; return t; };   // счёт команды = очки её участников за неделю
  function tourRec() {
    const id = weekId(); let T = G.__tour;
    if (!T || T.id !== id) { const last = T && T.id === id - 1 ? tourSum(T) : null; T = G.__tour = { id, pl: {}, pairs: {}, day: 0, dc: {}, last }; }
    if (T.day !== dayId()) { T.day = dayId(); T.dc = {}; }
    return T;
  }
  function tourCount(room, grp, gm) {
    if (gm.st !== 'over' || gm.tourDone || gm.mode === 'coop') return;
    gm.tourDone = true;
    if (gm.seats.some((s) => isMob(s))) return;
    if (gm.kind === 'bowl' && (gm.solo || BW.short(gm))) return;   // TMH-BOWL: тренировка и брошенная партия (меньше 3 фреймов) не считаются
    if ((gm.kind === 'ttt' && gm.n < 5) || (gm.kind === 'pool' && gm.n < 2)) return;   // брошенные партии не считаем
    const T = tourRec(), teams = G.__teams || {}, o = gm.over || {};
    T.dc[room.key] = (T.dc[room.key] || 0) + 1; if (T.dc[room.key] > TOUR_DAY_MAX) return;
    gm.tourPts = {};
    gm.seats.forEach((s, i) => {
      const p = (T.pl[s] = T.pl[s] || { g: 0, w: 0, pts: 0 }); p.g++;
      if (o.win >= 0 && team(gm, i) === o.win) { const pts = TOUR_PTS[gm.kind] || 1; p.w++; p.pts += pts; if (teams[s]) gm.tourPts[s] = { p: pts, t: teams[s] }; }
    });
    if (!grp && !(room.anon && !room.anon.done)) T.pairs[room.key] = (T.pairs[room.key] || 0) + 1;
  }
  function tourView(uid) {
    const T = tourRec(), teams = G.__teams || {}, nm = (x) => (db.users[x] || {}).first_name || '…';
    const pl = Object.entries(T.pl).filter(([x, p]) => teams[x] && p.pts > 0).sort((a, b) => b[1].pts - a[1].pts || b[1].w - a[1].w);
    const pairs = Object.entries(T.pairs).map(([k, g]) => {
      const p = (db.pairs || {})[k]; if (!p || p.status !== 'active' || (p.anon && !p.anon.done) || !teams[p.a] || !teams[p.b]) return null;   // в рейтинге пар — только где оба в турнире
      return { n: nm(p.a) + ' & ' + nm(p.b), g, me: [String(p.a), String(p.b)].includes(uid) };
    }).filter(Boolean).sort((a, b) => b.g - a.g).slice(0, 10);
    const me = T.pl[uid] || { g: 0, w: 0, pts: 0 }, place = pl.findIndex(([x]) => x === uid);
    return {
      team: tourSum(T), last: T.last, my: teams[uid] || '', canSwitch: !(me.pts > 0), me: { ...me, place: place + 1 },
      top: pl.slice(0, 10).map(([x, p]) => ({ n: nm(x), t: teams[x], pts: p.pts, w: p.w, me: x === uid })), pairs,
      ends: ((T.id + 1) * 7 - 3) * 864e5 - 3 * 3600e3,
    };
  }
  function view(r, room, grp, x) {
    const gm = r.cur;
    const v = { skin: r.skin, prem: prem(room, grp), best: r.best || 0, cur: null, dateOk: dateOk(room, grp) };
    if (!grp && r.wk && r.wk.id === weekId() && Object.values(r.wk.s).some((n) => n > 0)) v.week = membersOf(room, grp).map((s) => ({ n: nameOf(room, grp, s), w: r.wk.s[s] || 0, me: s === x }));
    if (!gm) return v;
    const sc = r.score[gm.kind] || {};
    v.cur = {
      id: gm.id, n: gm.n, kind: gm.kind, mode: gm.mode, st: gm.st, turn: gm.turn, you: gm.seats.indexOf(x), host: gm.seats[0] === x,
      seats: gm.seats.map((s, i) => ({ n: nameOf(room, grp, s), w: sc[s] || 0, on: isMob(s) || isOnline(s, room.key), bot: isMob(s), tm: team(gm, i) })),
      over: gm.over || null, res: gm.res || null, date: !!gm.date, wished: !!gm.wished,
      tour: gm.tourPts && gm.tourPts[x] ? gm.tourPts[x] : null,   // сколько очков команде принесла эта партия смотрящему
    };
    if (gm.kind === 'bowl') Object.assign(v.cur, BW.view(gm, r));   // TMH-BOWL
    else if (gm.kind === 'pool') Object.assign(v.cur, { b: gm.b, ty: gm.ty, grp: gm.grp, hand: !!gm.hand, shots: gm.shots || 0, lim: gm.mode === 'coop' ? COOP_LIM : 0 });
    else Object.assign(v.cur, { c: gm.c || '.........', line: gm.line || null, first: gm.first || 0 });
    return v;
  }
  function push(room, grp, extra = {}) {
    const r = rec(room.key);
    for (const x of membersOf(room, grp)) if (!isMob(x)) toUser(x, { t: 'game', g: view(r, room, grp, x), ...extra }, room.key);
  }
  function nudge(room, grp, x, kind, by, isNew) {   // «твой ход» тому, кого нет в комнате (не чаще раза в 3 часа; приглашение — раз в 30 минут)
    if (isMob(x) || isOnline(x, room.key)) return;
    const k = (isNew ? 'new' : 'turn') + (kind === 'pool' ? 'Pool' : kind === 'bowl' ? 'Bowl' : 'Ttt');
    const nm = nameOf(room, grp, by);
    notifyOnce('g' + k, room.key, x, isNew ? 30 * 60000 : 3 * 3600000, (u) => { const d = NOTE[k]; return (d[langOf(u)] || d.en).replace('{n}', nm); });
  }
  function begin(r, gm) {
    gm.st = 'play';
    const last = r.last[gm.kind];
    gm.turn = last != null && gm.seats.length === 2 && gm.seats[0] === last ? 1 : 0;   // начинает по очереди
    r.last[gm.kind] = gm.seats[gm.turn];
    if (gm.kind === 'bowl') BW.begin(gm);   // TMH-BOWL
    else if (gm.kind === 'pool') { const k = P.rack(gm.mode); gm.b = k.b; gm.ty = k.ty; gm.grp = null; gm.hand = true; gm.shots = 0; }
    else { gm.c = '.........'; gm.line = null; }
  }
  function finish(r, gm, win, why) {
    gm.st = 'over'; gm.over = { win, why };
    if (gm.kind === 'bowl' && gm.solo) { BW.best(r, gm); return; }   // TMH-BOWL: тренировка — только личный рекорд
    if (gm.mode === 'coop') { if (win === 0 && (!r.best || gm.shots < r.best)) r.best = gm.shots; return; }
    if (win < 0) return;
    const wk = weekId(); if (!r.wk || r.wk.id !== wk) r.wk = { id: wk, s: {} };
    gm.seats.forEach((s, i) => { if (team(gm, i) === win) r.wk.s[s] = (r.wk.s[s] || 0) + 1; });
    const sc =(r.score[gm.kind] = r.score[gm.kind] || {});
    gm.seats.forEach((s, i) => { if (team(gm, i) === win) sc[s] = (sc[s] || 0) + 1; });
  }
  const nextTurn = (gm) => { gm.turn = (gm.turn + 1) % gm.seats.length; };

  // ---- крестики-нолики ----
  function tttMove(r, gm, i) {
    if (gm.c[i] !== '.') return false;
    const xo = gm.turn === gm.first ? 'x' : 'o';   // кто начинает — крестики
    gm.c = gm.c.slice(0, i) + xo + gm.c.slice(i + 1); gm.n++;
    for (const l of LINES) if (gm.c[l[0]] !== '.' && gm.c[l[0]] === gm.c[l[1]] && gm.c[l[1]] === gm.c[l[2]]) { gm.line = l; finish(r, gm, gm.turn, 'line'); return true; }
    if (!gm.c.includes('.')) { finish(r, gm, -1, 'draw'); return true; }
    nextTurn(gm); return true;
  }
  function tttBot(gm) {
    const me = gm.turn === gm.first ? 'x' : 'o', he = me === 'x' ? 'o' : 'x', c = gm.c.split('');
    const free = c.map((v, i) => (v === '.' ? i : -1)).filter((i) => i >= 0);
    const winAt = (who) => free.find((i) => LINES.some((l) => l.includes(i) && l.every((j) => j === i || c[j] === who)));
    let m = winAt(me); if (m == null && Math.random() < 0.85) m = winAt(he);
    if (m == null && c[4] === '.' && Math.random() < 0.7) m = 4;
    if (m == null) { const cr = [0, 2, 6, 8].filter((i) => c[i] === '.'); m = cr.length && Math.random() < 0.6 ? cr[Math.floor(Math.random() * cr.length)] : free[Math.floor(Math.random() * free.length)]; }
    return m;
  }

  // ---- бильярд: правила ----
  function judge(r, gm, res) {
    const ty = gm.ty, tm = team(gm, gm.turn), before = gm.b;
    const cnt = (b, t) => b.reduce((n, q, i) => n + (q && ty[i] === t ? 1 : 0), 0);
    const pots = res.pots, cue = pots.includes(0), black = pots.some((i) => ty[i] === 'k');
    const firstT = res.first > 0 ? ty[res.first] : '';
    gm.shots = (gm.shots || 0) + 1; gm.n++;
    let foul = '';
    if (cue) foul = 'scratch'; else if (res.first < 0) foul = 'nohit';
    if (gm.mode === 'coop') {
      if (foul) gm.shots++;   // фол — минус удар
      const left = cnt(res.b, 'a') + cnt(res.b, 'b');
      if (black) { if (left > 0 || cue) finish(r, gm, 1, 'black'); else finish(r, gm, 0, 'clear'); }
      else if (gm.shots >= COOP_LIM) finish(r, gm, 1, 'shots');
      gm.b = res.b; gm.hand = !!foul;
      if (!gm.b[0]) gm.b[0] = P.spot(gm.b);
      if (gm.st === 'play') nextTurn(gm);
      return { foul, pots: pots.length };
    }
    const mine = gm.grp ? gm.grp[tm] : '';
    if (!foul && res.first > 0) {
      if (!mine && firstT === 'k') foul = 'wrong';
      else if (mine && firstT !== mine && !(firstT === 'k' && cnt(before, mine) === 0)) foul = 'wrong';
    }
    if (black) {
      const ok = !foul && mine && cnt(before, mine) === 0;
      finish(r, gm, ok ? tm : 1 - tm, ok ? 'black' : 'early');
      gm.b = res.b; return { foul, pots: pots.length };
    }
    gm.b = res.b;
    let cont = false;
    if (!foul) {
      let my = gm.grp ? gm.grp[tm] : '';
      if (!my) { const f = pots.find((i) => ty[i] === 'a' || ty[i] === 'b'); if (f != null) { my = ty[f]; gm.grp = { [tm]: my, [1 - tm]: my === 'a' ? 'b' : 'a' }; } }
      cont = !!my && pots.some((i) => ty[i] === my);
    }
    gm.hand = !!foul;
    if (!gm.b[0]) gm.b[0] = P.spot(gm.b);
    if (!cont) nextTurn(gm);
    return { foul, pots: pots.length };
  }
  function poolShot(r, gm, m, bot) {
    const b = gm.b.map((q) => (q ? q.slice() : null));
    if (gm.hand && isFinite(+m.cx) && isFinite(+m.cy) && P.free(b, +m.cx, +m.cy)) b[0] = [+m.cx, +m.cy];
    let dx = +m.dx, dy = +m.dy; const l = Math.sqrt(dx * dx + dy * dy);
    if (!isFinite(l) || l < 1e-6) return null;
    dx /= l; dy /= l;
    const shot = { dx, dy, p: Math.max(0.02, Math.min(1, +m.p || 0)), sx: Math.max(-1, Math.min(1, +m.sx || 0)), sy: Math.max(-1, Math.min(1, +m.sy || 0)) };
    const res = P.run(b, shot);
    const by = gm.turn;
    const out = judge(r, gm, res);
    gm.res = { by, foul: out.foul, pots: res.pots.map((i) => gm.ty[i]).join(''), bot: !!bot };
    return { before: b, ...shot };
  }
  function poolBot(gm) {   // Ингрид / Эрик: ищут удар в лузу своим шаром, с человеческой погрешностью
    const b = gm.b.map((q) => (q ? q.slice() : null)), ty = gm.ty, tm = team(gm, gm.turn);
    let cue = b[0];
    if (gm.hand) { cue = P.spot(b); b[0] = cue; }
    const mine = gm.mode === 'coop' ? '' : gm.grp ? gm.grp[tm] : '';
    const ownLeft = b.some((q, i) => q && i > 0 && (mine ? ty[i] === mine : ty[i] !== 'k'));
    const targets = b.map((q, i) => i).filter((i) => i > 0 && b[i] && (ownLeft ? (mine ? ty[i] === mine : ty[i] !== 'k') : ty[i] === 'k'));
    let best = null;
    for (const j of targets) for (const pk of P.PK) for (const p of [0.42, 0.62, 0.85]) {
      const tx = pk[0] - b[j][0], tyy = pk[1] - b[j][1], tl = Math.sqrt(tx * tx + tyy * tyy) || 1;
      const gx = b[j][0] - (tx / tl) * 2 * P.R, gy = b[j][1] - (tyy / tl) * 2 * P.R;
      let dx = gx - cue[0], dy = gy - cue[1]; const dl = Math.sqrt(dx * dx + dy * dy) || 1; dx /= dl; dy /= dl;
      const rr = P.run(b, { dx, dy, p, sx: 0, sy: 0 });
      let sc = 0;
      if (rr.pots.includes(0) || rr.first < 0) sc -= 30;
      if (rr.first > 0 && ty[rr.first] === ty[j]) sc += 3;
      for (const i of rr.pots) { if (i === 0) continue; if (ty[i] === 'k') sc += ownLeft ? -100 : 60; else if (!mine || ty[i] === mine) sc += 12; else sc -= 6; }
      if (!best || sc > best.sc) best = { sc, dx, dy, p };
    }
    if (!best) { let dx = 0.5 - cue[0], dy = 0.4 - cue[1]; const dl = Math.sqrt(dx * dx + dy * dy) || 1; best = { dx: dx / dl, dy: dy / dl, p: 0.6 }; }
    const a = (Math.random() - 0.5) * 0.05, c = Math.cos(a), s = Math.sin(a);   // рука дрогнула
    return { dx: best.dx * c - best.dy * s, dy: best.dx * s + best.dy * c, p: best.p, cx: cue[0], cy: cue[1] };
  }
  // реплики Ингрид / Эрика в их комнатах: короткие, не на каждый удар (тексты — в games.js на 14 языках)
  function say(room, grp, gm, k, prob = 1) {
    if (!k || Math.random() > prob) return;
    const i = gm.seats.findIndex((s) => isMob(s)); if (i < 0) return;
    setTimeout(() => { for (const x of membersOf(room, grp)) if (!isMob(x)) toUser(x, { t: 'game_say', i, k, id: gm.id }, room.key); }, 350);
  }
  function react(room, grp, gm, byBot) {
    if (!gm.seats.some((s) => isMob(s))) return;
    if (gm.st === 'over') {
      const o = gm.over || {}, bi = gm.seats.findIndex((s) => isMob(s));
      if (gm.mode === 'coop') return say(room, grp, gm, o.win === 0 ? 'u_win' : 'b_miss');
      return say(room, grp, gm, o.win < 0 ? 'draw' : team(gm, bi) === o.win ? 'b_win' : 'u_win');
    }
    if (gm.kind === 'bowl') { const k = BW.say(gm, byBot); return k ? say(room, grp, gm, k[0], k[1]) : undefined; }   // TMH-BOWL
    if (gm.kind !== 'pool' || !gm.res) return;
    const potted = !gm.res.foul && /[ab]/.test(gm.res.pots || '');
    if (byBot) say(room, grp, gm, potted ? 'b_pot' : 'b_miss', 0.45);
    else say(room, grp, gm, gm.res.foul ? 'u_foul' : potted ? 'u_pot' : '', 0.6);
  }
  function botTurn(room, grp) {
    const r = rec(room.key), gm = r.cur;
    if (!gm || gm.st !== 'play') return;
    const s = gm.seats[gm.turn];
    if (!isMob(s) || mobLive(s)) return;
    const id = gm.id, n = gm.n;
    setTimeout(() => {
      const g2 = rec(room.key).cur; if (!g2 || g2.id !== id || g2.n !== n || g2.st !== 'play') return;
      if (g2.kind === 'bowl') { const rl = BW.roll(r, g2, BW.bot(g2), true, finish); save(); push(room, grp, { roll: rl }); }   // TMH-BOWL
      else if (g2.kind === 'ttt') { tttMove(r, g2, tttBot(g2)); save(); push(room, grp); }
      else { const sh = poolShot(r, g2, poolBot(g2), true); save(); push(room, grp, { shot: sh }); }
      react(room, grp, g2, true);
      botTurn(room, grp);
    }, gm.kind === 'bowl' ? BW.botDelay() : gm.kind === 'pool' ? 1800 + Math.random() * 1400 : 900 + Math.random() * 900);   // TMH-BOWL
  }

  // ---- сообщения из комнаты ----
  function ws(s, m, c) {
    const { uid, p: room, g } = c, grp = !!g, r = rec(room.key);
    const members = membersOf(room, grp);
    if (!members.includes(uid)) return;
    let gm = r.cur;
    if (m.t === 'game_get') return toUser(uid, { t: 'game', g: view(r, room, grp, uid) }, room.key);
    if (m.t === 'game_tour') return toUser(uid, { t: 'game_tour', v: tourView(uid) }, room.key);
    if (m.t === 'game_team') {   // команду человек выбирает сам; сменить — только пока нет очков на этой неделе
      const tm = String(m.team || ''); if (!['m', 'f', ''].includes(tm) || isMob(uid)) return;
      const teams = (G.__teams = G.__teams || {}), me = tourRec().pl[uid];
      if (teams[uid] && me && me.pts > 0) return toUser(uid, { t: 'game_tour', v: tourView(uid), err: 'locked' }, room.key);
      if (tm) teams[uid] = tm; else delete teams[uid];
      save(); return toUser(uid, { t: 'game_tour', v: tourView(uid) }, room.key);
    }
    if (m.t === 'game_react') {
      if (!REACT.includes(m.e) || !gm) return;
      const i = gm.seats.indexOf(uid);
      for (const x of members) if (!isMob(x)) toUser(x, { t: 'game_react', e: m.e, i }, room.key);
      return;
    }
    if (m.t === 'game_aim') {   // прицел вживую: второй видит, как тянут кий (в базу не пишется)
      if (!gm || gm.st !== 'play' || gm.kind !== 'pool' || gm.seats[gm.turn] !== uid) return;
      const t0 = aimAt.get(s) || 0; if (Date.now() - t0 < 60) return; aimAt.set(s, Date.now());
      const msg = { t: 'game_aim', id: gm.id, n: gm.n, dx: +(+m.dx || 0).toFixed(4), dy: +(+m.dy || 0).toFixed(4), p: +(+m.p || 0).toFixed(3) };
      if (gm.hand && isFinite(+m.cx) && isFinite(+m.cy)) { msg.cx = +(+m.cx).toFixed(4); msg.cy = +(+m.cy).toFixed(4); }
      for (const x of members) if (x !== uid && !isMob(x)) toUser(x, msg, room.key);
      return;
    }
    if (m.t === 'game_skin') {
      const sk = String(m.skin || '');
      if (SKINS_FREE.includes(sk) || (SKINS_PREM.includes(sk) && prem(room, grp))) { r.skin = sk; save(); push(room, grp); }
      else toUser(uid, { t: 'game', g: view(r, room, grp, uid), err: 'skin' }, room.key);
      return;
    }
    if (m.t === 'game_new') {
      const kind = m.kind === 'ttt' ? 'ttt' : m.kind === 'bowl' ? 'bowl' : 'pool', mode = kind === 'ttt' ? 'ttt' : kind === 'bowl' ? (m.mode === 'five' ? 'five' : 'ten') : ['hearts', 'eight', 'coop'].includes(m.mode) ? m.mode : 'hearts';   // TMH-BOWL: 10 фреймов или быстрые 5
      if (gm && gm.st === 'play' && gm.seats.includes(uid) && gm.n > 0 && !m.force) return toUser(uid, { t: 'game', g: view(r, room, grp, uid), err: 'busy' }, room.key);
      gm = r.cur = { id: Math.random().toString(36).slice(2, 10), kind, mode, seats: [uid], st: 'wait', turn: 0, n: 0, first: 0, t: Date.now(), date: !!m.date && mode !== 'coop' && dateOk(room, grp) };
      if (kind === 'bowl' && m.solo) { begin(r, gm); gm.first = gm.turn; }   // TMH-BOWL: тренировка — одному, сразу
      else if (!grp) {
        gm.seats.push(String(members.find((x) => x !== uid)));
        begin(r, gm); gm.first = gm.turn;
      }
      save(); push(room, grp);
      if (!gm.solo) for (const x of members) if (x !== uid) nudge(room, grp, x, kind, uid, true);   // TMH-BOWL: на тренировку не зовём
      return botTurn(room, grp);
    }
    if (!gm) return;
    if (m.t === 'game_sit') {
      if (gm.st !== 'wait' || gm.seats.includes(uid)) return;
      const max = gm.kind === 'ttt' ? 2 : 4; if (gm.seats.length >= max) return;
      gm.seats.push(uid);
      if (gm.kind === 'ttt' && gm.seats.length === 2) { begin(r, gm); gm.first = gm.turn; }
      save(); return push(room, grp);
    }
    if (m.t === 'game_start') {
      if (gm.st !== 'wait' || gm.seats[0] !== uid) return;
      const k = gm.seats.length; if (gm.kind !== 'bowl' && (k < 2 || (gm.mode !== 'coop' && k === 3)))   /* TMH-BOWL: боулинг — от 1 до 4 */ return toUser(uid, { t: 'game', g: view(r, room, grp, uid), err: 'need24' }, room.key);
      begin(r, gm); gm.first = gm.turn; save(); push(room, grp);
      return;
    }
    if (m.t === 'game_wish') {   // победитель партии «на желание» спрятал желание под иней (само послание идёт обычным secret_note)
      const i = gm.seats.indexOf(uid);
      if (!gm.date || gm.st !== 'over' || !gm.over || gm.over.win < 0 || gm.wished || i < 0 || team(gm, i) !== gm.over.win) return;
      gm.wished = true; save(); return push(room, grp);
    }
    if (m.t === 'game_quit') {
      if (!gm.seats.includes(uid) && gm.st !== 'over') return;
      r.cur = null; save(); return push(room, grp);
    }
    if (gm.st !== 'play' || gm.seats[gm.turn] !== uid) return;
    if (m.t === 'game_move' && gm.kind === 'ttt') {
      const i = m.i | 0; if (i < 0 || i > 8 || !tttMove(r, gm, i)) return;
      tourCount(room, grp, gm); save(); push(room, grp);
    } else if (m.t === 'game_shot' && gm.kind === 'pool') {
      const sh = poolShot(r, gm, m); if (!sh) return;
      tourCount(room, grp, gm); save(); push(room, grp, { shot: sh });
    } else if (m.t === 'game_roll' && gm.kind === 'bowl') {   // TMH-BOWL: бросок считает сервер (bowl.js), телефон шлёт только x0, dx, p, spin
      const rl = BW.roll(r, gm, m, false, finish); if (!rl) return;
      tourCount(room, grp, gm); save(); push(room, grp, { roll: rl });
    } else return;
    if (gm.st === 'play') { const nx = gm.seats[gm.turn]; if (nx !== uid) nudge(room, grp, nx, gm.kind, uid, false); }
    react(room, grp, gm, false);
    botTurn(room, grp);
  }
  // ---- ролик удара для Сторис: телефон пишет холст (webm/mp4) → ffmpeg → mp4 720×1280, имя случайное, живёт 2 суток ----
  const CLIP = path.join(dir, 'data', 'gclip'); try { fs.mkdirSync(CLIP, { recursive: true }); } catch {}
  const clipAt = new Map(); let busy = 0;
  function clean() { fs.readdir(CLIP, (e, l) => { if (e) return; for (const f of l) { const p = path.join(CLIP, f); fs.stat(p, (e2, st) => { if (!e2 && Date.now() - st.mtimeMs > 48 * 3600e3) fs.rm(p, () => {}); }); } }); }
  function http(req, res, url, authFn) {
    const end = (code, obj) => { if (res.headersSent) return; res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    const mm = url.pathname.match(/^\/gclip\/([0-9a-f]{24})\.mp4$/);
    if (req.method === 'GET' && mm) {
      const f = path.join(CLIP, mm[1] + '.mp4');
      if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
      const size = fs.statSync(f).size, rg = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
      if (rg) {   // iPhone без Range видео не проиграет
        const a = rg[1] ? +rg[1] : 0, b = rg[2] ? Math.min(+rg[2], size - 1) : size - 1;
        if (a >= size || a > b) { res.writeHead(416, { 'content-range': `bytes */${size}` }); return res.end(); }
        res.writeHead(206, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${b}/${size}`, 'content-length': b - a + 1, 'cache-control': 'max-age=86400' });
        return fs.createReadStream(f, { start: a, end: b }).pipe(res);
      }
      res.writeHead(200, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': size, 'cache-control': 'max-age=86400' });
      return fs.createReadStream(f).pipe(res);
    }
    if (req.method === 'POST' && url.pathname === '/gclip/up') {
      let a = null; try { a = authFn(); } catch {}
      if (!a || !a.user || !a.user.id) { req.resume(); return end(401, { error: 'auth' }); }
      const uid = String(a.user.id);
      if (Date.now() - (clipAt.get(uid) || 0) < 15000 || busy >= 3) { req.resume(); return end(429, { error: 'slow' }); }
      clipAt.set(uid, Date.now());
      const ext = /mp4/.test(req.headers['content-type'] || '') ? 'mp4' : 'webm';
      const id = crypto.randomBytes(12).toString('hex'), src = path.join(CLIP, id + '.src.' + ext), out = path.join(CLIP, id + '.mp4');
      const chunks = []; let size = 0, bad = false;
      req.on('data', (c) => { size += c.length; if (size > 9e6) { bad = true; end(413, { error: 'size' }); req.destroy(); } else chunks.push(c); });
      req.on('end', () => {
        if (bad) return; if (size < 2000) return end(400, { error: 'size' });
        try { fs.writeFileSync(src, Buffer.concat(chunks)); } catch { return end(500, { error: 'disk' }); }
        busy++;
        const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-t', '12', '-vf', 'scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2:color=0x140a12,fps=30,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-movflags', '+faststart', '-an', out], { stdio: ['ignore', 'ignore', 'pipe'] });
        let err = ''; ff.stderr.on('data', (d) => { err += d; });
        const kill = setTimeout(() => ff.kill('SIGKILL'), 30000);
        ff.on('close', (code) => {
          clearTimeout(kill); busy--; fs.rm(src, () => {});
          if (code === 0 && fs.existsSync(out)) end(200, { url: '/gclip/' + id + '.mp4' });
          else { console.error('gclip ffmpeg', code, err.slice(0, 300)); end(500, { error: 'ff' }); }
        });
        clean();
      });
      return;
    }
    res.writeHead(404); res.end();
  }
  // вход в комнату: состояние партии сразу (значок «твой ход» на кнопке игр)
  function onJoin(room, grp, uid) {
    const r = G[room.key]; if (!r || !r.cur) return;
    toUser(uid, { t: 'game', g: view(r, room, grp, uid), quiet: true }, room.key);
    botTurn(room, grp);
  }
  return { ws, onJoin, http, P };
}
