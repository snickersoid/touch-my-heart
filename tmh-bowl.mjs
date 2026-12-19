// TMH-BOWL 16.12.2026 (Олег «добавь ещё боулинг»): правила, счёт, бот Ингрид/Эрика и тексты уведомлений.
// Подключается из tmh-games.mjs короткими вставками с меткой TMH-BOWL. Бросок сервер считает сам по public/bowl.js
// (тот же файл проигрывает бросок в телефоне), телефону не верит: от него берутся только x0, dx, p, spin.
import fs from 'node:fs';
import path from 'node:path';

const NOTE = {
  turnBowl: { ru: '🎳 {n}: бросок сделан. Твой ход в боулинге', uk: '🎳 {n}: кидок зроблено. Твій хід у боулінгу', en: '🎳 {n} rolled. Your turn at bowling', es: '🎳 {n} ya lanzó. Te toca en los bolos', pt: '🎳 {n} já jogou. Sua vez no boliche', de: '🎳 {n} hat geworfen. Du bist dran beim Bowling', tr: '🎳 {n} atışını yaptı. Bowlingde sıra sende', ar: '🎳 {n} رمى الكرة. دورك في البولينغ', zh: '🎳 {n} 已投球，轮到你打保龄球了', ja: '🎳 {n}が投げました。ボウリングはあなたの番です', ko: '🎳 {n}님이 던졌어요. 볼링 당신 차례예요', hi: '🎳 {n} ने गेंद फेंकी। बॉलिंग में आपकी बारी', id: '🎳 {n} sudah melempar. Giliranmu main boling', vi: '🎳 {n} đã ném. Đến lượt bạn chơi bowling' },
  newBowl: { ru: '🎳 {n} зовёт сыграть в боулинг', uk: '🎳 {n} кличе зіграти в боулінг', en: '🎳 {n} invites you to a game of bowling', es: '🎳 {n} te invita a jugar a los bolos', pt: '🎳 {n} chama você para um boliche', de: '🎳 {n} lädt dich zu einer Runde Bowling ein', tr: '🎳 {n} seni bowling oynamaya çağırıyor', ar: '🎳 {n} يدعوك للعب البولينغ', zh: '🎳 {n} 邀你打一局保龄球', ja: '🎳 {n}がボウリングに誘っています', ko: '🎳 {n}님이 볼링 한 판 하자고 해요', hi: '🎳 {n} आपको बॉलिंग खेलने बुला रहे हैं', id: '🎳 {n} mengajakmu main boling', vi: '🎳 {n} rủ bạn chơi bowling' },
};

export function initBowl(o) {
  const { dir } = o;
  const src = fs.readFileSync(path.join(dir, 'public', 'bowl.js'), 'utf8');
  const mod = { exports: null }; new Function('module', src)(mod); const B = mod.exports;
  const nfOf = (gm) => (gm.mode === 'five' ? 5 : 10);
  const totals = (gm) => gm.bw.rl.map((r) => B.total(r, gm.bw.nf));

  function begin(gm) {
    gm.solo = gm.seats.length === 1;   // один за дорожкой — тренировка: в счёт комнаты, недели и турнира не идёт
    if (gm.solo) gm.date = false;
    gm.bw = { nf: nfOf(gm), rl: gm.seats.map(() => []), fi: 0, ball: 0, pins: B.rack() };
    gm.res = null;
  }
  function view(gm, r) {
    const bw = gm.bw || { nf: nfOf(gm), rl: [], fi: 0, ball: 0, pins: B.rack() };
    return { nf: bw.nf, rl: bw.rl, fi: bw.fi, ball: bw.ball, pins: bw.pins, solo: !!gm.solo, tot: gm.bw ? totals(gm) : [], bbest: ((r && r.bbest) || {})['bowl' + bw.nf] || 0 };
  }
  // бросок текущего игрока: считаем, пишем в счёт, двигаем фрейм и очередь; finish — общий итог партии из tmh-games
  function roll(r, gm, m, bot, finish) {
    const bw = gm.bw; if (!bw || gm.st !== 'play') return null;
    const s = gm.turn, before = bw.pins.map((q) => (q ? q.slice() : null));
    const fresh = before.every(Boolean);
    const rl0 = B.norm(m), res = B.run(before, rl0);
    const rl = bw.rl[s]; rl.push(res.down); gm.n++;
    const last = bw.fi === bw.nf - 1;
    let mk = '';
    if (fresh && res.down === 10) mk = 'X';
    else if (!fresh && res.after.every((q) => !q)) mk = '/';
    else if (res.gut) mk = 'gut';
    else if (fresh && B.split(res.after)) mk = 'split';
    else if (!res.down) mk = 'miss';
    gm.res = { by: s, k: res.down, mk, bot: !!bot, f: bw.fi, b: bw.ball };
    let over = false;
    if (!last) {
      if (bw.ball === 0 && res.down < 10) { bw.ball = 1; bw.pins = res.after; } else over = true;
    } else {
      const cur = rl.slice(rl.length - (bw.ball + 1));
      if (bw.ball === 0) { bw.ball = 1; bw.pins = res.down === 10 ? B.rack() : res.after; }
      else if (bw.ball === 1 && (cur[0] === 10 || cur[0] + cur[1] === 10)) { bw.ball = 2; bw.pins = cur[0] === 10 && cur[1] !== 10 ? res.after : B.rack(); }
      else over = true;
    }
    if (over) {
      bw.ball = 0; bw.pins = B.rack();
      gm.turn = (s + 1) % gm.seats.length;
      if (gm.turn === 0) bw.fi++;
      if (bw.fi >= bw.nf) {
        const t = totals(gm), mx = Math.max(...t), win = t.filter((x) => x === mx).length === 1 ? t.indexOf(mx) : -1;
        gm.turn = s; finish(r, gm, gm.solo ? 0 : win, 'end');
      }
    }
    return { before, roll: rl0, after: res.after, k: res.down };
  }
  // Ингрид / Эрик: целятся в «карман» с подкруткой, добивают оставшиеся кегли; рука иногда дрожит
  function bot(gm) {
    const pins = gm.bw.pins, up = pins.map((q, i) => (q ? i : -1)).filter((i) => i >= 0);
    const g = () => (Math.random() + Math.random() + Math.random() - 1.5) / 0.5;   // примерно нормальное, σ≈1
    let tx, ty = B.HEAD, spin, p, x0;
    if (up.length === 10) { tx = 0.065; spin = -(0.35 + Math.random() * 0.4); p = 0.6 + Math.random() * 0.35; x0 = 0.12 + Math.random() * 0.18; }
    else {
      let f = up[0]; for (const i of up) if (pins[i][1] < pins[f][1]) f = i;
      let cx = 0; for (const i of up) cx += pins[i][0]; cx /= up.length;
      tx = (pins[f][0] * 2 + cx) / 3; ty = pins[f][1]; spin = -Math.random() * 0.25; p = 0.65 + Math.random() * 0.3; x0 = Math.max(-0.35, Math.min(0.35, -tx * 0.6));
    }
    tx += g() * 0.075;
    let lo = -0.06, hi = 0.06;
    for (let k = 0; k < 24; k++) { const mdx = (lo + hi) / 2, a = B.lineAt({ x0, dx: mdx, p, spin }, ty); if (a.gut ? a.x > 0 : a.x > tx) hi = mdx; else lo = mdx; }
    return { x0, dx: (lo + hi) / 2, p, spin };
  }
  const botDelay = () => 4300 + Math.random() * 1300;   // пусть в комнате досмотрят прошлый бросок
  // короткие реплики помощников (тексты s_k_* — в games.js на 14 языках)
  function say(gm, byBot) {
    const r = gm.res; if (!r) return null;
    if (byBot) return r.mk === 'X' ? ['k_bx', 0.7] : r.mk === '/' ? ['k_bsp', 0.6] : r.mk === 'gut' ? ['k_bg', 0.8] : null;
    return r.mk === 'X' ? ['k_ux', 0.75] : r.mk === '/' ? ['k_usp', 0.65] : r.mk === 'split' ? ['k_usplit', 0.6] : r.mk === 'gut' ? ['k_ug', 0.5] : null;
  }
  // брошенная партия: у кого-то меньше 3 закрытых фреймов — в турнир не идёт
  const short = (gm) => !gm.bw || gm.bw.rl.some((rl) => B.frames(rl, gm.bw.nf).filter((f) => f.done).length < 3);
  function best(r, gm) { const t = totals(gm)[0] || 0; const k = 'bowl' + gm.bw.nf; r.bbest = r.bbest || {}; if (t > (r.bbest[k] || 0)) r.bbest[k] = t; }
  return { B, NOTE, PTS: 2, begin, view, roll, bot, botDelay, say, short, best };
}
