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
/* Touch My Heart — игры на стекле (07.12.2026, Олег): бильярд и крестики-нолики для всех.
   Грузится только при входе в комнату, рисует по требованию (кадры идут, только пока что-то движется). */
(function () {
  'use strict';
  const P = window.TMHPool;
  const LG = ['ru', 'en', 'uk', 'es', 'pt', 'de', 'tr', 'ar', 'zh', 'ja', 'ko', 'hi', 'id', 'vi'];
  /* ДИКТ */
  const DT = {
    pool: ['Бильярд', 'Pool', 'Більярд', 'Billar', 'Sinuca', 'Billard', 'Bilardo', 'بلياردو', '台球', 'ビリヤード', '당구', 'बिलियर्ड्स', 'Biliar', 'Bi-a'],
    poolS: ['Вдвоём вживую или по очереди: ударил — второй ответит, когда зайдёт.', 'Play live together or take turns: make your shot, the other answers when they drop in.', 'Удвох наживо або по черзі: вдарив — інший відповість, коли зайде.', 'En vivo o por turnos: tiras y la otra persona responde cuando entre.', 'Ao vivo ou por turnos: você joga e a outra pessoa responde quando entrar.', 'Live zu zweit oder abwechselnd: du stößt, die andere Person antwortet, wenn sie reinschaut.', 'Canlı ya da sırayla: sen vur, diğeri girdiğinde cevap versin.', 'العبا مباشرة أو بالتناوب: سدّد ضربتك، والآخر يرد عندما يدخل.', '一起实时玩，或轮流打：你击球后，对方上线再回应。', '一緒にリアルタイムでも交代でも。打ったら相手は来た時に返します。', '함께 실시간으로, 또는 번갈아: 치고 나가면 상대가 들어와서 받아쳐요.', 'साथ में लाइव या बारी-बारी: आप शॉट लगाइए, दूसरा आने पर जवाब देगा।', 'Main langsung berdua atau bergiliran: pukul, yang lain membalas saat masuk.', 'Chơi trực tiếp hoặc lần lượt: bạn đánh, người kia đáp lại khi vào.'],
    ttt: ['Крестики-нолики', 'Tic-tac-toe', 'Хрестики-нулики', 'Tres en raya', 'Jogo da velha', 'Tic-Tac-Toe', 'XOX', 'إكس أو', '井字棋', '三目並べ', '틱택토', 'टिक-टैक-टो', 'Tic-tac-toe', 'Cờ caro'],
    tttS: ['Настоящая партия со счётом. Ходите, когда удобно.', 'A real match with a score. Move whenever it suits you.', 'Справжня партія з рахунком. Ходіть, коли зручно.', 'Una partida de verdad con marcador. Mueve cuando quieras.', 'Uma partida de verdade com placar. Jogue quando quiser.', 'Ein echtes Spiel mit Punktestand. Zieh, wann es dir passt.', 'Skorlu gerçek bir oyun. Ne zaman istersen hamle yap.', 'مباراة حقيقية بنتيجة. العب متى يناسبك.', '真正的对局，带比分。方便时再落子。', 'スコア付きの本格対戦。好きな時に置けます。', '점수가 있는 진짜 대결. 편할 때 두세요.', 'स्कोर के साथ असली मुकाबला। जब मन हो, चाल चलें।', 'Pertandingan sungguhan dengan skor. Jalan kapan saja.', 'Ván đấu thật có tỉ số. Đi lúc nào tiện.'],
    play: ['Играть', 'Play', 'Грати', 'Jugar', 'Jogar', 'Spielen', 'Oyna', 'العب', '开始', 'プレイ', '시작', 'खेलें', 'Main', 'Chơi'],
    cont: ['Продолжить', 'Continue', 'Продовжити', 'Continuar', 'Continuar', 'Weiter', 'Devam', 'متابعة', '继续', '続ける', '계속', 'जारी रखें', 'Lanjut', 'Tiếp tục'],
    yourTurn: ['Твой ход', 'Your turn', 'Твій хід', 'Te toca', 'Sua vez', 'Du bist dran', 'Sıra sende', 'دورك', '轮到你了', 'あなたの番', '당신 차례', 'आपकी बारी', 'Giliranmu', 'Đến lượt bạn'],
    turnOf: ['Ходит {n}', '{n}’s turn', 'Ходить {n}', 'Turno de {n}', 'Vez de {n}', '{n} ist dran', 'Sıra: {n}', 'دور {n}', '轮到 {n}', '{n}の番', '{n} 차례', '{n} की बारी', 'Giliran {n}', 'Lượt của {n}'],
    mHearts: ['Сердца', 'Hearts', 'Серця', 'Corazones', 'Corações', 'Herzen', 'Kalpler', 'قلوب', '心之局', 'ハート', '하트', 'दिल', 'Hati', 'Trái tim'],
    mHeartsS: ['7 шаров · 3–4 минуты', '7 balls · 3–4 minutes', '7 куль · 3–4 хвилини', '7 bolas · 3–4 minutos', '7 bolas · 3–4 minutos', '7 Kugeln · 3–4 Minuten', '7 top · 3–4 dakika', '7 كرات · 3–4 دقائق', '7 颗球 · 3–4 分钟', '7球 · 3〜4分', '공 7개 · 3–4분', '7 गेंदें · 3–4 मिनट', '7 bola · 3–4 menit', '7 bi · 3–4 phút'],
    mEight: ['Восьмёрка', 'Eight-ball', 'Вісімка', 'Bola 8', 'Bola 8', '8-Ball', '8 top', 'الكرة 8', '八球', 'エイトボール', '에이트볼', 'एट-बॉल', 'Bola 8', 'Bi số 8'],
    mEightS: ['Классика · 15 шаров', 'Classic · 15 balls', 'Класика · 15 куль', 'Clásico · 15 bolas', 'Clássico · 15 bolas', 'Klassisch · 15 Kugeln', 'Klasik · 15 top', 'كلاسيكي · 15 كرة', '经典 · 15 颗球', 'クラシック · 15球', '클래식 · 공 15개', 'क्लासिक · 15 गेंदें', 'Klasik · 15 bola', 'Cổ điển · 15 bi'],
    mCoop: ['Вместе', 'Together', 'Разом', 'Juntos', 'Juntos', 'Zusammen', 'Birlikte', 'معًا', '一起', '協力', '함께', 'साथ में', 'Bersama', 'Cùng nhau'],
    mCoopS: ['Против стола · 12 ударов на всех', 'Against the table · 12 shots shared', 'Проти столу · 12 ударів на всіх', 'Contra la mesa · 12 tiros entre todos', 'Contra a mesa · 12 tacadas para todos', 'Gegen den Tisch · 12 Stöße für alle', 'Masaya karşı · herkese 12 vuruş', 'ضد الطاولة · 12 ضربة للجميع', '对抗球桌 · 共 12 杆', '台に挑戦 · 全員で12打', '테이블과 대결 · 모두 합쳐 12타', 'टेबल के ख़िलाफ़ · सबके लिए 12 शॉट', 'Lawan meja · 12 pukulan bersama', 'Đấu với bàn · 12 cú cho cả nhóm'],
    botWith: ['{n} сыграет с тобой', '{n} will play with you', '{n} зіграє з тобою', '{n} jugará contigo', '{n} vai jogar com você', '{n} spielt mit dir', '{n} seninle oynayacak', '{n} سيلعب معك', '{n} 会陪你玩', '{n}が一緒に遊びます', '{n} 님과 함께 플레이', '{n} आपके साथ खेलेंगे', '{n} akan main denganmu', '{n} sẽ chơi cùng bạn'],
    table: ['Стол', 'Table', 'Стіл', 'Mesa', 'Mesa', 'Tisch', 'Masa', 'الطاولة', '球桌', 'テーブル', '테이블', 'टेबल', 'Meja', 'Bàn'],
    premT: ['Этот стол — с Премиумом пары', 'This table comes with the couple’s Premium', 'Цей стіл — з Преміумом пари', 'Esta mesa viene con el Premium de la pareja', 'Esta mesa vem com o Premium do casal', 'Dieser Tisch gehört zum Premium des Paares', 'Bu masa çiftin Premium’u ile gelir', 'هذه الطاولة ضمن بريميوم الثنائي', '此球桌需情侣高级版', 'このテーブルはペアのプレミアム特典です', '이 테이블은 커플 프리미엄 전용이에요', 'यह टेबल जोड़ी के प्रीमियम के साथ है', 'Meja ini untuk Premium pasangan', 'Bàn này có trong gói Premium của cặp đôi'],
    hint: ['Тяни назад и отпусти · тап — прицел', 'Pull back and release · tap to aim', 'Тягни назад і відпусти · тап — приціл', 'Tira hacia atrás y suelta · toca para apuntar', 'Puxe para trás e solte · toque para mirar', 'Zurückziehen und loslassen · tippen zum Zielen', 'Geri çek ve bırak · nişan için dokun', 'اسحب للخلف ثم اترك · المس للتصويب', '向后拉再松手 · 点按瞄准', '後ろに引いて離す · タップで狙う', '뒤로 당겼다 놓기 · 탭하면 조준', 'पीछे खींचें और छोड़ें · टैप से निशाना', 'Tarik ke belakang lalu lepas · ketuk untuk membidik', 'Kéo lùi rồi thả · chạm để ngắm'],
    hintHand: ['Биток в руке — передвинь его или сразу бей', 'Ball in hand — move the cue ball or just shoot', 'Биток у руці — пересунь його або одразу бий', 'Bola en mano: mueve la blanca o tira ya', 'Bola na mão: mova a branca ou já jogue', 'Ball in der Hand: Weiße verschieben oder gleich stoßen', 'Top elinde: beyaz topu taşı ya da hemen vur', 'الكرة في يدك: حرّك البيضاء أو سدّد مباشرة', '自由球：移动母球或直接击球', 'フリーボール：手球を動かすか、そのまま打つ', '프리볼: 흰 공을 옮기거나 바로 치세요', 'बॉल इन हैंड: सफ़ेद गेंद खिसकाएँ या सीधे मारें', 'Bola di tangan: geser bola putih atau langsung pukul', 'Bi trong tay: kéo bi cái hoặc đánh luôn'],
    open: ['Стол открыт', 'Open table', 'Стіл відкритий', 'Mesa abierta', 'Mesa aberta', 'Offener Tisch', 'Masa açık', 'الطاولة مفتوحة', '开放球局', 'オープンテーブル', '오픈 테이블', 'टेबल खुली है', 'Meja terbuka', 'Bàn mở'],
    yoursA: ['Твои — розовые', 'Yours: pink', 'Твої — рожеві', 'Las tuyas: rosas', 'As suas: rosa', 'Deine: rosa', 'Seninkiler: pembe', 'كراتك: الوردية', '你的：粉色球', 'あなた：ピンク', '내 공: 분홍', 'आपकी: गुलाबी', 'Milikmu: merah muda', 'Của bạn: hồng'],
    yoursB: ['Твои — золотые', 'Yours: gold', 'Твої — золоті', 'Las tuyas: doradas', 'As suas: douradas', 'Deine: gold', 'Seninkiler: altın', 'كراتك: الذهبية', '你的：金色球', 'あなた：ゴールド', '내 공: 금색', 'आपकी: सुनहरी', 'Milikmu: emas', 'Của bạn: vàng'],
    foul: ['Фол', 'Foul', 'Фол', 'Falta', 'Falta', 'Foul', 'Faul', 'خطأ', '犯规', 'ファウル', '파울', 'फ़ाउल', 'Pelanggaran', 'Phạm lỗi'],
    fScratch: ['биток в лузе', 'cue ball potted', 'биток у лузі', 'la blanca entró', 'a branca caiu', 'Weiße versenkt', 'beyaz top deliğe girdi', 'دخلت الكرة البيضاء', '母球落袋', '手球がポケットに', '흰 공이 포켓에', 'सफ़ेद गेंद पॉकेट में', 'bola putih masuk', 'bi cái rơi lỗ'],
    fNoHit: ['ни один шар не задет', 'no ball hit', 'жодна куля не зачеплена', 'no tocó ninguna bola', 'não tocou em nenhuma bola', 'keine Kugel getroffen', 'hiçbir topa değmedi', 'لم تُصب أي كرة', '未碰到任何球', 'どの球にも当たらず', '아무 공도 못 맞힘', 'कोई गेंद नहीं लगी', 'tidak mengenai bola', 'không chạm bi nào'],
    fWrong: ['первым задет не тот шар', 'wrong ball hit first', 'першою зачеплена не та куля', 'primero tocó una bola equivocada', 'primeiro tocou a bola errada', 'zuerst die falsche Kugel getroffen', 'önce yanlış topa değdi', 'أصابت كرة خاطئة أولًا', '先碰到了错误的球', '最初に違う球に当たった', '다른 공을 먼저 맞힘', 'पहले गलत गेंद लगी', 'bola salah kena duluan', 'chạm sai bi trước'],
    winMe: ['Победа за тобой!', 'You win!', 'Перемога за тобою!', '¡Ganaste!', 'Você venceu!', 'Du gewinnst!', 'Kazandın!', 'لقد فزت!', '你赢了！', 'あなたの勝ち！', '승리!', 'जीत आपकी!', 'Kamu menang!', 'Bạn thắng!'],
    winN: ['Победа: {n}', '{n} wins', 'Перемога: {n}', 'Gana {n}', 'Vitória: {n}', '{n} gewinnt', 'Kazanan: {n}', 'الفائز: {n}', '{n} 获胜', '{n}の勝ち', '{n} 승리', 'जीत: {n}', '{n} menang', '{n} thắng'],
    lose: ['В этот раз не вышло', 'Not this time', 'Цього разу не вийшло', 'Esta vez no', 'Não foi desta vez', 'Diesmal nicht', 'Bu sefer olmadı', 'ليس هذه المرة', '这次没成', '今回は残念', '이번엔 아쉽네요', 'इस बार नहीं', 'Belum kali ini', 'Lần này chưa được'],
    draw: ['Ничья', 'Draw', 'Нічия', 'Empate', 'Empate', 'Unentschieden', 'Berabere', 'تعادل', '平局', '引き分け', '무승부', 'ड्रॉ', 'Seri', 'Hòa'],
    coopWin: ['Стол чист! Ударов: {k}', 'Table cleared! Shots: {k}', 'Стіл чистий! Ударів: {k}', '¡Mesa limpia! Tiros: {k}', 'Mesa limpa! Tacadas: {k}', 'Tisch leer! Stöße: {k}', 'Masa temiz! Vuruş: {k}', 'الطاولة نظيفة! الضربات: {k}', '清台！用了 {k} 杆', 'クリア！{k}打', '테이블 클리어! {k}타', 'टेबल साफ़! शॉट: {k}', 'Meja bersih! Pukulan: {k}', 'Sạch bàn! Số cú: {k}'],
    coopLose: ['Удары кончились. Ещё раз?', 'Out of shots. Again?', 'Удари скінчилися. Ще раз?', 'Sin tiros. ¿Otra vez?', 'Acabaram as tacadas. De novo?', 'Keine Stöße mehr. Nochmal?', 'Vuruş bitti. Bir daha?', 'نفدت الضربات. مرة أخرى؟', '杆数用完了，再来？', '打数切れ。もう一回？', '타수를 다 썼어요. 다시?', 'शॉट ख़त्म। फिर से?', 'Pukulan habis. Lagi?', 'Hết lượt đánh. Chơi lại?'],
    shots: ['Удары: {k} из {m}', 'Shots: {k} of {m}', 'Удари: {k} з {m}', 'Tiros: {k} de {m}', 'Tacadas: {k} de {m}', 'Stöße: {k} von {m}', 'Vuruş: {k}/{m}', 'الضربات: {k} من {m}', '杆数：{k}/{m}', '打数：{k}/{m}', '타수: {k}/{m}', 'शॉट: {k}/{m}', 'Pukulan: {k} dari {m}', 'Cú đánh: {k}/{m}'],
    best: ['Рекорд: {k}', 'Best: {k}', 'Рекорд: {k}', 'Récord: {k}', 'Recorde: {k}', 'Rekord: {k}', 'Rekor: {k}', 'الأفضل: {k}', '最佳：{k}', 'ベスト：{k}', '최고: {k}', 'रिकॉर्ड: {k}', 'Rekor: {k}', 'Kỷ lục: {k}'],
    again: ['Ещё партия', 'Play again', 'Ще партія', 'Otra partida', 'Mais uma', 'Noch eine Runde', 'Bir el daha', 'جولة أخرى', '再来一局', 'もう一局', '한 판 더', 'एक और', 'Main lagi', 'Ván nữa'],
    modes: ['Другой режим', 'Other mode', 'Інший режим', 'Otro modo', 'Outro modo', 'Anderer Modus', 'Başka mod', 'وضع آخر', '换模式', '別のモード', '다른 모드', 'दूसरा मोड', 'Mode lain', 'Chế độ khác'],
    quit: ['Завершить партию', 'End game', 'Завершити партію', 'Terminar partida', 'Encerrar partida', 'Spiel beenden', 'Oyunu bitir', 'إنهاء اللعبة', '结束对局', '対局を終了', '게임 종료', 'खेल ख़त्म करें', 'Akhiri permainan', 'Kết thúc ván'],
    sit: ['Сесть за стол', 'Join the table', 'Сісти за стіл', 'Sentarse a la mesa', 'Sentar à mesa', 'An den Tisch', 'Masaya otur', 'انضم إلى الطاولة', '入座', '参加する', '참가하기', 'टेबल पर बैठें', 'Ikut duduk', 'Vào bàn'],
    start: ['Начать', 'Start', 'Почати', 'Empezar', 'Começar', 'Los geht’s', 'Başla', 'ابدأ', '开始', 'スタート', '시작', 'शुरू करें', 'Mulai', 'Bắt đầu'],
    waitP: ['За столом: {k} · ждём игроков', 'At the table: {k} · waiting for players', 'За столом: {k} · чекаємо гравців', 'En la mesa: {k} · esperando jugadores', 'Na mesa: {k} · esperando jogadores', 'Am Tisch: {k} · warten auf Spieler', 'Masada: {k} · oyuncular bekleniyor', 'على الطاولة: {k} · بانتظار اللاعبين', '已入座：{k} · 等待玩家', '参加：{k}人 · 待機中', '참가: {k} · 플레이어 기다리는 중', 'टेबल पर: {k} · खिलाड़ियों का इंतज़ार', 'Di meja: {k} · menunggu pemain', 'Trong bàn: {k} · chờ người chơi'],
    need24: ['Нужно 2 или 4 игрока', 'Needs 2 or 4 players', 'Потрібно 2 або 4 гравці', 'Se necesitan 2 o 4 jugadores', 'Precisa de 2 ou 4 jogadores', '2 oder 4 Spieler nötig', '2 ya da 4 oyuncu gerekli', 'يلزم لاعبان أو 4 لاعبين', '需要 2 或 4 名玩家', '2人か4人が必要です', '2명 또는 4명이 필요해요', '2 या 4 खिलाड़ी चाहिए', 'Perlu 2 atau 4 pemain', 'Cần 2 hoặc 4 người'],
    early: ['Чёрный шар раньше времени', 'Black ball too early', 'Чорна куля зарано', 'Bola negra antes de tiempo', 'Bola preta antes da hora', 'Schwarze Kugel zu früh', 'Siyah top erken girdi', 'الكرة السوداء قبل وقتها', '黑球提前落袋', '黒球が早すぎた', '검은 공을 너무 일찍', 'काली गेंद समय से पहले', 'Bola hitam terlalu cepat', 'Bi đen vào quá sớm'],
    watch: ['Ты смотришь партию', 'You’re watching', 'Ти дивишся партію', 'Estás mirando', 'Você está assistindo', 'Du schaust zu', 'İzliyorsun', 'أنت تشاهد', '你在观战', '観戦中', '관전 중', 'आप देख रहे हैं', 'Kamu menonton', 'Bạn đang xem'],
    tttHint: ['Нажми на клетку', 'Tap a square', 'Натисни на клітинку', 'Toca una casilla', 'Toque numa casa', 'Tippe auf ein Feld', 'Bir kareye dokun', 'المس مربعًا', '点一个格子', 'マスをタップ', '칸을 탭하세요', 'किसी खाने पर टैप करें', 'Ketuk satu kotak', 'Chạm vào một ô'],
    pow: ['Сила', 'Power', 'Сила', 'Fuerza', 'Força', 'Kraft', 'Güç', 'القوة', '力度', 'パワー', '힘', 'ताक़त', 'Tenaga', 'Lực'],
    fine: ['Точнее', 'Fine aim', 'Точніше', 'Afinar', 'Ajuste fino', 'Feinzielen', 'İnce ayar', 'ضبط دقيق', '微调', '微調整', '미세 조준', 'बारीक निशाना', 'Bidik halus', 'Ngắm tinh'],
    spin: ['Винт', 'Spin', 'Гвинт', 'Efecto', 'Efeito', 'Effet', 'Falso', 'دوران', '旋转', '回転', '회전', 'स्पिन', 'Spin', 'Xoáy'],
    busy: ['Сначала доиграйте текущую партию', 'Finish the current game first', 'Спершу дограйте поточну партію', 'Primero terminen la partida actual', 'Terminem a partida atual primeiro', 'Erst das laufende Spiel beenden', 'Önce mevcut oyunu bitirin', 'أنهوا اللعبة الحالية أولًا', '先完成当前对局', 'まず今の対局を終えてください', '먼저 진행 중인 게임을 끝내세요', 'पहले मौजूदा खेल पूरा करें', 'Selesaikan dulu permainan ini', 'Hãy chơi xong ván hiện tại'],
    playing: ['Идёт партия', 'Game in progress', 'Триває партія', 'Partida en curso', 'Partida em andamento', 'Spiel läuft', 'Oyun sürüyor', 'لعبة جارية', '对局进行中', '対局中', '게임 진행 중', 'खेल जारी है', 'Permainan berlangsung', 'Đang chơi'],
    potted: ['В лузе!', 'Potted!', 'У лузі!', '¡Dentro!', 'Na caçapa!', 'Versenkt!', 'Girdi!', 'دخلت!', '进了！', 'イン！', '들어갔다!', 'पॉकेट में!', 'Masuk!', 'Vào lỗ!'],
    you: ['ты', 'you', 'ти', 'tú', 'você', 'du', 'sen', 'أنت', '你', 'あなた', '나', 'आप', 'kamu', 'bạn'],
    // TMH-GAMES2: счёт недели, партия на желание, реплики помощников, ролик удара для Сторис
    week: ['Счёт недели', 'This week', 'Рахунок тижня', 'Esta semana', 'Placar da semana', 'Diese Woche', 'Bu haftanın skoru', 'نتيجة الأسبوع', '本周比分', '今週のスコア', '이번 주 점수', 'इस हफ़्ते का स्कोर', 'Skor minggu ini', 'Tỉ số tuần này'],
    dateT: ['На желание', 'Play for a wish', 'На бажання', 'Por un deseo', 'Valendo um desejo', 'Um einen Wunsch', 'Dilek için', 'على أمنية', '赌一个愿望', '願いごとを賭けて', '소원 걸기', 'एक ख़्वाहिश पर', 'Taruhan permintaan', 'Cược một điều ước'],
    dateS: ['Победитель выбирает желание — оно спрячется под инеем у второго', 'The winner picks a wish — it hides under the frost on the other’s glass', 'Переможець обирає бажання — воно сховається під інеєм у другого', 'Quien gane elige un deseo: se esconde bajo la escarcha del otro', 'Quem vencer escolhe um desejo: ele fica sob a geada do outro', 'Wer gewinnt, wählt einen Wunsch – er versteckt sich unter dem Raureif beim anderen', 'Kazanan bir dilek seçer, diğerinin camında buzun altına saklanır', 'الفائز يختار أمنية تختبئ تحت الصقيع عند الآخر', '赢家选一个愿望，藏在对方玻璃的霜下', '勝った人が願いを選び、相手のガラスの霜の下に隠れます', '이긴 사람이 소원을 고르면 상대 유리의 성에 아래 숨겨져요', 'विजेता एक ख़्वाहिश चुने — वह दूसरे के शीशे पर पाले के नीचे छिप जाएगी', 'Pemenang memilih permintaan — tersembunyi di balik embun beku milik yang lain', 'Người thắng chọn một điều ước — nó ẩn dưới lớp sương giá bên kia'],
    wishPick: ['Выбери желание', 'Pick a wish', 'Обери бажання', 'Elige un deseo', 'Escolha um desejo', 'Wähle einen Wunsch', 'Bir dilek seç', 'اختر أمنية', '选一个愿望', '願いを選んで', '소원을 고르세요', 'एक ख़्वाहिश चुनें', 'Pilih permintaan', 'Chọn một điều ước'],
    wishOwn: ['Своё желание…', 'Your own wish…', 'Своє бажання…', 'Tu propio deseo…', 'Seu próprio desejo…', 'Eigener Wunsch…', 'Kendi dileğin…', 'أمنيتك الخاصة…', '自己写愿望…', '自分の願い…', '나만의 소원…', 'अपनी ख़्वाहिश…', 'Permintaan sendiri…', 'Điều ước của bạn…'],
    wishSend: ['Спрятать под иней', 'Hide under the frost', 'Сховати під іній', 'Esconder bajo la escarcha', 'Esconder sob a geada', 'Unter dem Raureif verstecken', 'Buzun altına sakla', 'أخفِها تحت الصقيع', '藏到霜下', '霜の下に隠す', '성에 아래 숨기기', 'पाले के नीचे छिपाएँ', 'Sembunyikan di balik embun', 'Giấu dưới sương giá'],
    wishWait: ['Победитель выбирает желание…', 'The winner is picking a wish…', 'Переможець обирає бажання…', 'Quien ganó está eligiendo un deseo…', 'Quem venceu está escolhendo um desejo…', 'Es wird ein Wunsch gewählt…', 'Kazanan dilek seçiyor…', 'الفائز يختار أمنية…', '赢家正在选愿望…', '勝者が願いを選んでいます…', '이긴 사람이 소원을 고르는 중…', 'विजेता ख़्वाहिश चुन रहे हैं…', 'Pemenang sedang memilih…', 'Người thắng đang chọn điều ước…'],
    wishDone: ['Желание ждёт под инеем — закрой игру и сотри иней', 'A wish is waiting under the frost — close the game and wipe the glass', 'Бажання чекає під інеєм — закрий гру й зітри іній', 'Un deseo te espera bajo la escarcha: cierra el juego y limpia el cristal', 'Um desejo espera sob a geada: feche o jogo e limpe o vidro', 'Ein Wunsch wartet unter dem Raureif – schließ das Spiel und wisch das Glas frei', 'Buzun altında bir dilek bekliyor: oyunu kapat ve camı sil', 'أمنية تنتظر تحت الصقيع: أغلق اللعبة وامسح الزجاج', '霜下有个愿望在等你：关闭游戏，擦开玻璃', '霜の下で願いが待っています。ゲームを閉じてガラスを拭いて', '성에 아래 소원이 기다려요. 게임을 닫고 유리를 닦아 보세요', 'पाले के नीचे एक ख़्वाहिश इंतज़ार कर रही है — खेल बंद करें और शीशा पोंछें', 'Ada permintaan di balik embun — tutup permainan dan usap kacanya', 'Một điều ước đang chờ dưới sương — đóng trò chơi và lau kính'],
    wishSent: ['Желание спрятано под иней', 'Wish hidden under the frost', 'Бажання сховано під іній', 'Deseo escondido bajo la escarcha', 'Desejo escondido sob a geada', 'Wunsch unter dem Raureif versteckt', 'Dilek buzun altına saklandı', 'أُخفيت الأمنية تحت الصقيع', '愿望已藏到霜下', '願いを霜の下に隠しました', '소원을 성에 아래 숨겼어요', 'ख़्वाहिश पाले के नीचे छिपा दी', 'Permintaan disembunyikan', 'Đã giấu điều ước dưới sương'],
    s_u_pot: ['Красиво! 👏', 'Beautiful shot! 👏', 'Гарно! 👏', '¡Qué tiro! 👏', 'Que tacada! 👏', 'Schöner Stoß! 👏', 'Harika vuruş! 👏', 'ضربة رائعة! 👏', '漂亮！👏', 'ナイスショット！👏', '멋진 샷! 👏', 'शानदार शॉट! 👏', 'Pukulan cantik! 👏', 'Cú đẹp đấy! 👏'],
    s_u_foul: ['Ой! Бывает 🙈', 'Oops! It happens 🙈', 'Ой! Буває 🙈', '¡Uy! Pasa 🙈', 'Ops! Acontece 🙈', 'Hoppla! Passiert 🙈', 'Hoppala! Olur böyle 🙈', 'أوه! يحدث ذلك 🙈', '哎呀！常有的事 🙈', 'おっと！よくあること 🙈', '앗! 그럴 수 있죠 🙈', 'उफ़! होता है 🙈', 'Ups! Biasa kok 🙈', 'Ối! Chuyện thường 🙈'],
    s_b_pot: ['Есть! 😎', 'Got it! 😎', 'Є! 😎', '¡Dentro! 😎', 'Foi! 😎', 'Drin! 😎', 'Girdi! 😎', 'دخلت! 😎', '进了！😎', '入った！😎', '들어갔다! 😎', 'गई! 😎', 'Masuk! 😎', 'Vào rồi! 😎'],
    s_b_miss: ['Эх, мимо 😅', 'Missed it 😅', 'Ех, повз 😅', 'Vaya, fallé 😅', 'Ih, errei 😅', 'Knapp daneben 😅', 'Of, kaçtı 😅', 'آه، أخطأت 😅', '哎，没进 😅', 'あー、外れた 😅', '아, 빗나갔다 😅', 'अरे, निशाना चूका 😅', 'Yah, meleset 😅', 'Ôi, trượt rồi 😅'],
    s_u_win: ['Победа твоя, поздравляю! 🎉', 'You win, congrats! 🎉', 'Перемога твоя, вітаю! 🎉', '¡Ganaste, felicidades! 🎉', 'Você venceu, parabéns! 🎉', 'Du hast gewonnen, Glückwunsch! 🎉', 'Kazandın, tebrikler! 🎉', 'فزت، مبروك! 🎉', '你赢了，恭喜！🎉', 'あなたの勝ち、おめでとう！🎉', '이겼어요, 축하해요! 🎉', 'जीत आपकी, बधाई! 🎉', 'Kamu menang, selamat! 🎉', 'Bạn thắng rồi, chúc mừng! 🎉'],
    s_b_win: ['Моя партия! Реванш? 😉', 'My game! Rematch? 😉', 'Моя партія! Реванш? 😉', '¡Gané yo! ¿Revancha? 😉', 'Essa foi minha! Revanche? 😉', 'Meine Runde! Revanche? 😉', 'Bu el benim! Rövanş? 😉', 'الجولة لي! مباراة ثأرية؟ 😉', '这局我赢！再来？😉', '私の勝ち！リベンジする？😉', '제가 이겼어요! 복수전? 😉', 'यह बाज़ी मेरी! फिर से? 😉', 'Aku menang! Balas dendam? 😉', 'Ván này của mình! Phục thù không? 😉'],
    s_draw: ['Ничья — красиво сыграли 🤝', 'A draw — nicely played 🤝', 'Нічия — гарно зіграли 🤝', 'Empate, ¡bien jugado! 🤝', 'Empate, bem jogado! 🤝', 'Unentschieden – schön gespielt 🤝', 'Berabere, güzel oyundu 🤝', 'تعادل، لعب جميل 🤝', '平局，下得漂亮 🤝', '引き分け、いい勝負 🤝', '무승부, 잘 했어요 🤝', 'ड्रॉ — बढ़िया खेल 🤝', 'Seri, main bagus 🤝', 'Hòa, chơi hay lắm 🤝'],
    clip: ['Удар в Сторис', 'Shot to Stories', 'Удар у Сторіс', 'Tiro a Historias', 'Tacada nos Stories', 'Stoß in die Story', 'Vuruşu Hikâyeye', 'الضربة إلى القصص', '把这杆发快拍', 'ショットをストーリーへ', '샷을 스토리로', 'शॉट स्टोरी में', 'Pukulan ke Story', 'Cú đánh lên Story'],
    making: ['Готовлю ролик…', 'Making the clip…', 'Готую ролик…', 'Preparando el video…', 'Preparando o vídeo…', 'Video wird erstellt…', 'Video hazırlanıyor…', 'جارٍ تجهيز المقطع…', '正在生成视频…', '動画を作成中…', '영상 만드는 중…', 'वीडियो बन रहा है…', 'Menyiapkan video…', 'Đang tạo video…'],
    post: ['Выложить в Сторис', 'Post to Stories', 'Викласти в Сторіс', 'Publicar en Historias', 'Postar nos Stories', 'In der Story posten', 'Hikâyede paylaş', 'انشر في القصص', '发到快拍', 'ストーリーに投稿', '스토리에 올리기', 'स्टोरी में डालें', 'Unggah ke Story', 'Đăng lên Story'],
    save: ['Сохранить видео', 'Save video', 'Зберегти відео', 'Guardar video', 'Salvar vídeo', 'Video speichern', 'Videoyu kaydet', 'حفظ الفيديو', '保存视频', '動画を保存', '영상 저장', 'वीडियो सेव करें', 'Simpan video', 'Lưu video'],
    clipCap: ['Сыграем в бильярд? 🎱', 'Up for a game of pool? 🎱', 'Зіграємо в більярд? 🎱', '¿Jugamos al billar? 🎱', 'Bora uma sinuca? 🎱', 'Lust auf Billard? 🎱', 'Bilardo oynayalım mı? 🎱', 'نلعب بلياردو؟ 🎱', '来打台球吗？🎱', 'ビリヤードしない？🎱', '당구 한 판 할래요? 🎱', 'बिलियर्ड्स खेलें? 🎱', 'Main biliar yuk? 🎱', 'Chơi bi-a không? 🎱'],
    clipFail: ['Не получилось, попробуй ещё раз', 'Didn’t work, try again', 'Не вийшло, спробуй ще раз', 'No salió, inténtalo otra vez', 'Não deu certo, tente de novo', 'Hat nicht geklappt, versuch’s nochmal', 'Olmadı, tekrar dene', 'لم ينجح، حاول مرة أخرى', '没成功，再试一次', 'うまくいきませんでした。もう一度', '실패했어요, 다시 해 보세요', 'नहीं हुआ, फिर कोशिश करें', 'Gagal, coba lagi', 'Không được, thử lại nhé'],
    saved: ['Видео сохранено', 'Video saved', 'Відео збережено', 'Video guardado', 'Vídeo salvo', 'Video gespeichert', 'Video kaydedildi', 'تم حفظ الفيديو', '视频已保存', '動画を保存しました', '영상을 저장했어요', 'वीडियो सेव हो गया', 'Video tersimpan', 'Đã lưu video'],
    // TMH-GAMES3: турнир недели «Мужчины против женщин»
    tour: ['Турнир недели', 'Tournament of the week', 'Турнір тижня', 'Torneo de la semana', 'Torneio da semana', 'Turnier der Woche', 'Haftanın turnuvası', 'بطولة الأسبوع', '本周锦标赛', '今週のトーナメント', '이번 주 토너먼트', 'हफ़्ते का टूर्नामेंट', 'Turnamen minggu ini', 'Giải đấu tuần này'],
    tourS: ['Мужчины против женщин', 'Men vs women', 'Чоловіки проти жінок', 'Hombres contra mujeres', 'Homens contra mulheres', 'Männer gegen Frauen', 'Erkekler kadınlara karşı', 'الرجال ضد النساء', '男生对女生', '男性 vs 女性', '남자 vs 여자', 'पुरुष बनाम महिलाएँ', 'Pria lawan wanita', 'Nam đấu nữ'],
    tm_m: ['Мужчины', 'Men', 'Чоловіки', 'Hombres', 'Homens', 'Männer', 'Erkekler', 'الرجال', '男生', '男性', '남자', 'पुरुष', 'Pria', 'Nam'],
    tm_f: ['Женщины', 'Women', 'Жінки', 'Mujeres', 'Mulheres', 'Frauen', 'Kadınlar', 'النساء', '女生', '女性', '여자', 'महिलाएँ', 'Wanita', 'Nữ'],
    pick: ['За кого играешь?', 'Which team are you on?', 'За кого граєш?', '¿En qué equipo juegas?', 'Em qual time você joga?', 'In welchem Team spielst du?', 'Hangi takımdasın?', 'في أي فريق تلعب؟', '你加入哪一队？', 'どちらのチーム？', '어느 팀으로 할래요?', 'आप किस टीम में हैं?', 'Kamu ikut tim mana?', 'Bạn chơi cho đội nào?'],
    pickNote: ['Команду выбираешь ты — приложение её не угадывает. С командой твоё имя появится в рейтинге.', 'You choose your team — the app never guesses it. With a team, your name appears in the rating.', 'Команду обираєш ти — застосунок її не вгадує. З командою твоє ім’я з’явиться в рейтингу.', 'El equipo lo eliges tú: la app nunca lo adivina. Con equipo, tu nombre aparece en el ranking.', 'Você escolhe o time — o app nunca adivinha. Com time, seu nome aparece no ranking.', 'Du wählst dein Team – die App rät nie. Mit Team erscheint dein Name in der Rangliste.', 'Takımını sen seçersin, uygulama tahmin etmez. Takım seçince adın sıralamada görünür.', 'أنت من يختار الفريق، والتطبيق لا يخمّنه. مع الفريق يظهر اسمك في الترتيب.', '队伍由你自己选，应用不会猜测。选队后你的名字会出现在排行榜上。', 'チームは自分で選びます。アプリが推測することはありません。チームを選ぶと名前がランキングに表示されます。', '팀은 직접 고르세요. 앱이 추측하지 않아요. 팀을 고르면 이름이 순위에 표시돼요.', 'टीम आप ख़ुद चुनें — ऐप अंदाज़ा नहीं लगाता। टीम चुनने पर आपका नाम रैंकिंग में दिखेगा।', 'Kamu yang memilih tim — aplikasi tidak menebak. Dengan tim, namamu muncul di peringkat.', 'Bạn tự chọn đội — ứng dụng không đoán. Có đội, tên bạn sẽ hiện trong bảng xếp hạng.'],
    myTeam: ['Ты в команде: {t}', 'Your team: {t}', 'Ти в команді: {t}', 'Tu equipo: {t}', 'Seu time: {t}', 'Dein Team: {t}', 'Takımın: {t}', 'فريقك: {t}', '你的队伍：{t}', 'あなたのチーム：{t}', '내 팀: {t}', 'आपकी टीम: {t}', 'Timmu: {t}', 'Đội của bạn: {t}'],
    leave: ['Выйти из турнира', 'Leave the tournament', 'Вийти з турніру', 'Salir del torneo', 'Sair do torneio', 'Turnier verlassen', 'Turnuvadan çık', 'الخروج من البطولة', '退出锦标赛', 'トーナメントをやめる', '토너먼트 나가기', 'टूर्नामेंट छोड़ें', 'Keluar dari turnamen', 'Rời giải đấu'],
    change: ['Сменить команду', 'Switch team', 'Змінити команду', 'Cambiar de equipo', 'Trocar de time', 'Team wechseln', 'Takım değiştir', 'تغيير الفريق', '换队', 'チームを変える', '팀 바꾸기', 'टीम बदलें', 'Ganti tim', 'Đổi đội'],
    locked: ['Команду можно сменить только до первых очков на неделе', 'You can only switch teams before scoring this week', 'Команду можна змінити лише до перших очок цього тижня', 'Solo puedes cambiar de equipo antes de sumar puntos esta semana', 'Só dá para trocar de time antes de pontuar nesta semana', 'Team wechseln geht nur vor den ersten Punkten der Woche', 'Takımı yalnızca bu hafta puan almadan önce değiştirebilirsin', 'يمكن تغيير الفريق فقط قبل أول نقاط هذا الأسبوع', '本周得分前才能换队', '今週ポイントを取る前だけチームを変えられます', '이번 주 점수를 얻기 전에만 팀을 바꿀 수 있어요', 'इस हफ़्ते पहले अंक से पहले ही टीम बदल सकते हैं', 'Tim hanya bisa diganti sebelum dapat poin minggu ini', 'Chỉ đổi đội được trước khi có điểm trong tuần'],
    myStats: ['Твои очки: {p} · побед: {w}', 'Your points: {p} · wins: {w}', 'Твої очки: {p} · перемог: {w}', 'Tus puntos: {p} · victorias: {w}', 'Seus pontos: {p} · vitórias: {w}', 'Deine Punkte: {p} · Siege: {w}', 'Puanın: {p} · galibiyet: {w}', 'نقاطك: {p} · انتصارات: {w}', '你的积分：{p} · 胜场：{w}', 'ポイント：{p} · 勝利：{w}', '내 점수: {p} · 승리: {w}', 'आपके अंक: {p} · जीत: {w}', 'Poinmu: {p} · menang: {w}', 'Điểm của bạn: {p} · thắng: {w}'],
    place: ['Место: {k}', 'Rank: {k}', 'Місце: {k}', 'Puesto: {k}', 'Posição: {k}', 'Platz: {k}', 'Sıra: {k}', 'المركز: {k}', '排名：{k}', '順位：{k}', '순위: {k}', 'स्थान: {k}', 'Peringkat: {k}', 'Hạng: {k}'],
    rules: ['Бильярд — 3 очка за победу, крестики-нолики — 1. Партии с помощниками не считаются; на пару — до 10 партий в день.', 'Pool: 3 points per win, tic-tac-toe: 1. Games with the assistants don’t count; up to 10 games a day per pair.', 'Більярд — 3 очки за перемогу, хрестики-нулики — 1. Партії з помічниками не рахуються; на пару — до 10 партій на день.', 'Billar: 3 puntos por victoria, tres en raya: 1. Las partidas con los asistentes no cuentan; hasta 10 partidas al día por pareja.', 'Sinuca: 3 pontos por vitória, jogo da velha: 1. Partidas com os assistentes não contam; até 10 partidas por dia por dupla.', 'Billard: 3 Punkte pro Sieg, Tic-Tac-Toe: 1. Spiele mit den Assistenten zählen nicht; bis zu 10 Spiele pro Tag und Paar.', 'Bilardo: galibiyet başına 3 puan, XOX: 1. Asistanlarla oyunlar sayılmaz; çift başına günde en fazla 10 oyun.', 'البلياردو: 3 نقاط للفوز، إكس أو: نقطة. لا تُحسب الألعاب مع المساعدين؛ حتى 10 ألعاب يوميًا لكل ثنائي.', '台球胜一局得 3 分，井字棋得 1 分。与助手的对局不计分；每对每天最多计 10 局。', 'ビリヤードは勝利で3点、三目並べは1点。アシスタントとの対局は数えません。1ペア1日10局まで。', '당구 승리 3점, 틱택토 1점. 도우미와의 게임은 제외, 한 쌍당 하루 최대 10판.', 'बिलियर्ड्स में जीत पर 3 अंक, टिक-टैक-टो में 1। सहायकों के साथ खेल नहीं गिने जाते; हर जोड़ी के दिन में 10 खेल तक।', 'Biliar: 3 poin per menang, tic-tac-toe: 1. Permainan dengan asisten tidak dihitung; maksimal 10 permainan per hari per pasangan.', 'Bi-a: thắng được 3 điểm, cờ caro: 1. Ván với trợ lý không tính; mỗi cặp tối đa 10 ván mỗi ngày.'],
    topP: ['Лучшие игроки', 'Top players', 'Найкращі гравці', 'Mejores jugadores', 'Melhores jogadores', 'Beste Spieler', 'En iyi oyuncular', 'أفضل اللاعبين', '最佳玩家', 'トッププレイヤー', '최고의 플레이어', 'टॉप खिलाड़ी', 'Pemain terbaik', 'Người chơi giỏi nhất'],
    topPairs: ['Самые игровые пары', 'Most playful couples', 'Найігровіші пари', 'Parejas más jugadoras', 'Casais que mais jogam', 'Die spielfreudigsten Paare', 'En çok oynayan çiftler', 'أكثر الثنائيات لعبًا', '最爱玩的情侣', 'よく遊ぶペア', '가장 많이 노는 커플', 'सबसे ज़्यादा खेलने वाली जोड़ियाँ', 'Pasangan paling rajin main', 'Cặp đôi chơi nhiều nhất'],
    gcount: ['партий: {g}', 'games: {g}', 'партій: {g}', 'partidas: {g}', 'partidas: {g}', 'Spiele: {g}', 'oyun: {g}', 'ألعاب: {g}', '对局：{g}', '対局：{g}', '게임: {g}', 'खेल: {g}', 'permainan: {g}', 'ván: {g}'],
    last: ['Прошлая неделя: {r}', 'Last week: {r}', 'Минулий тиждень: {r}', 'Semana pasada: {r}', 'Semana passada: {r}', 'Letzte Woche: {r}', 'Geçen hafta: {r}', 'الأسبوع الماضي: {r}', '上周：{r}', '先週：{r}', '지난주: {r}', 'पिछला हफ़्ता: {r}', 'Minggu lalu: {r}', 'Tuần trước: {r}'],
    lastM: ['победили мужчины', 'men won', 'перемогли чоловіки', 'ganaron los hombres', 'os homens venceram', 'Männer gewannen', 'erkekler kazandı', 'فاز الرجال', '男生赢了', '男性の勝ち', '남자 팀 승리', 'पुरुष जीते', 'pria menang', 'nam thắng'],
    lastF: ['победили женщины', 'women won', 'перемогли жінки', 'ganaron las mujeres', 'as mulheres venceram', 'Frauen gewannen', 'kadınlar kazandı', 'فازت النساء', '女生赢了', '女性の勝ち', '여자 팀 승리', 'महिलाएँ जीतीं', 'wanita menang', 'nữ thắng'],
    lastD: ['ничья', 'a draw', 'нічия', 'empate', 'empate', 'unentschieden', 'berabere', 'تعادل', '平局', '引き分け', '무승부', 'ड्रॉ', 'seri', 'hòa'],
    left: ['До конца недели: {d} д {h} ч', 'Ends in {d}d {h}h', 'До кінця тижня: {d} д {h} год', 'Termina en {d} d {h} h', 'Termina em {d} d {h} h', 'Endet in {d} T {h} Std', 'Bitişe {d} g {h} sa', 'ينتهي خلال {d} ي {h} س', '剩余 {d} 天 {h} 小时', '残り{d}日{h}時間', '{d}일 {h}시간 남음', 'ख़त्म होने में {d} दिन {h} घं', 'Berakhir {d} h {h} j', 'Còn {d} ngày {h} giờ'],
    empty: ['Пока пусто — сыграйте первую партию!', 'Nothing yet — play the first game!', 'Поки порожньо — зіграйте першу партію!', 'Aún nada: ¡jueguen la primera partida!', 'Ainda vazio — joguem a primeira partida!', 'Noch leer – spielt die erste Runde!', 'Henüz boş, ilk oyunu oynayın!', 'لا شيء بعد — العبوا أول لعبة!', '还没有记录——来下第一局吧！', 'まだ空です。最初の一局をどうぞ！', '아직 비어 있어요. 첫 게임을 해 보세요!', 'अभी खाली है — पहला खेल खेलें!', 'Masih kosong — mainkan permainan pertama!', 'Chưa có gì — chơi ván đầu tiên nào!'],
    plus: ['+{p} команде «{t}»', '+{p} for team {t}', '+{p} команді «{t}»', '+{p} para el equipo {t}', '+{p} para o time {t}', '+{p} für Team {t}', '{t} takımına +{p}', '+{p} لفريق {t}', '{t}队 +{p}', '{t}チームに+{p}', '{t} 팀 +{p}', 'टीम {t} को +{p}', '+{p} untuk tim {t}', '+{p} cho đội {t}'],
    // TMH-BOWL 16.12: боулинг (остальные тексты экрана — в bowl-ui.js)
    bowl: ['Боулинг', 'Bowling', 'Боулінг', 'Bolos', 'Boliche', 'Bowling', 'Bowling', 'البولينغ', '保龄球', 'ボウリング', '볼링', 'बॉलिंग', 'Boling', 'Bowling'],
    bowlS: ['Свайп по дорожке, подкрутка — изгибом пальца. От 1 до 4 игроков.', 'Swipe down the lane, curve your finger for hook. 1 to 4 players.', 'Свайп доріжкою, підкрутка — вигином пальця. Від 1 до 4 гравців.', 'Desliza por la pista y curva el dedo para dar efecto. De 1 a 4 jugadores.', 'Deslize pela pista e curve o dedo para dar efeito. De 1 a 4 jogadores.', 'Wische über die Bahn, ein Fingerbogen gibt Drall. 1 bis 4 Spieler.', 'Pistte kaydır, parmağını kıvırarak falso ver. 1–4 oyuncu.', 'اسحب على المسار، وانحناء الإصبع يمنح الدوران. من 1 إلى 4 لاعبين.', '在球道上滑动，手指画弧就能打出旋转。1–4 人。', 'レーンをスワイプ、指を曲げるとフック。1〜4人。', '레인을 스와이프, 손가락을 휘면 훅. 1–4명.', 'लेन पर स्वाइप करें, उँगली मोड़ें तो स्पिन। 1 से 4 खिलाड़ी।', 'Usap di lintasan, lengkungkan jari untuk efek. 1–4 pemain.', 'Vuốt dọc đường băng, uốn cong ngón tay để tạo xoáy. 1–4 người.'],
    rulesB: ['Боулинг — 2 очка за победу. Тренировка одному не считается.', 'Bowling: 2 points per win. Solo practice doesn’t count.', 'Боулінг — 2 очки за перемогу. Тренування наодинці не рахується.', 'Bolos: 2 puntos por victoria. La práctica en solitario no cuenta.', 'Boliche: 2 pontos por vitória. Treino individual não conta.', 'Bowling: 2 Punkte pro Sieg. Solo-Training zählt nicht.', 'Bowling: galibiyet başına 2 puan. Tek başına antrenman sayılmaz.', 'البولينغ: نقطتان للفوز. التدريب الفردي لا يُحتسب.', '保龄球胜一局得 2 分。单人练习不计分。', 'ボウリングは勝利で2点。ひとり練習は数えません。', '볼링 승리 2점. 혼자 연습은 제외.', 'बॉलिंग में जीत पर 2 अंक। अकेले अभ्यास नहीं गिना जाता।', 'Boling: 2 poin per menang. Latihan sendiri tidak dihitung.', 'Bowling: thắng được 2 điểm. Tập một mình không tính.'],
  };
  /* /ДИКТ */
  let C = null, LI = 1;
  const tx = (k, a) => { const r = DT[k]; let s = r ? r[LI] || r[1] : k; if (a) for (const n in a) s = s.split('{' + n + '}').join(a[n]); return s; };
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const svg = (d, w = 1.6) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const ICO = {
    pool: svg('<circle cx="12" cy="12" r="8.2"/><circle cx="12" cy="10.6" r="3.1"/><path d="M10.2 16.4h3.6"/>'),
    x: svg('<path d="M6 6l12 12M18 6L6 18"/>', 1.8),
    flag: svg('<path d="M6 21V4"/><path d="M6 4.5c3-1.6 5.4 1.6 8.4 0 1.4-.7 2.6-.7 3.6-.3v8.6c-1-.4-2.2-.4-3.6.3-3 1.6-5.4-1.6-8.4 0"/>'),
    smile: svg('<circle cx="12" cy="12" r="8.5"/><path d="M8.6 14.2c1.8 2.1 5 2.1 6.8 0"/><path d="M9.3 9.7h.01M14.7 9.7h.01"/>', 1.7),
    cup: svg('<path d="M8 4h8v4.5a4 4 0 0 1-8 0z"/><path d="M8 6H5.5a2.5 2.5 0 0 0 3 3.6M16 6h2.5a2.5 2.5 0 0 1-3 3.6"/><path d="M12 12.5V16M9 20h6M10 16h4v4h-4z"/>', 1.5),
    lock: svg('<rect x="5.5" y="10.5" width="13" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>', 1.6),
    snd: svg('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>', 1.6),
    sndOff: svg('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>', 1.6),
    story: svg('<circle cx="12" cy="12" r="8.5" stroke-dasharray="3.2 2.2"/><path d="M10.2 8.8v6.4l5-3.2z"/>', 1.6),
    chat: svg('<path d="M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H10l-4 3.5v-3.5h0a1.5 1.5 0 0 1-1.5-1.5z"/><path d="M8.5 9.5h7M8.5 12.5h4.5"/>', 1.6),
  };
  const REACT = ['❤️', '😂', '👏', '😮', '😎', '🙈'];
  ICO.bowl = svg('<circle cx="8.4" cy="14.6" r="5.6"/><path d="M7 12.6h.01M9.6 12.2h.01M8.6 14.6h.01"/><path d="M17 3.6c-1 0-1.5.9-1.3 2 .2.8-.5 1.4-.8 2.4-.5 1.6-.2 3.4.4 5 .4 1.2.6 2.6.5 4h2.4c-.1-1.4.1-2.8.5-4 .6-1.6.9-3.4.4-5-.3-1-1-1.6-.8-2.4.2-1.1-.3-2-1.3-2z"/><path d="M15.9 7.4h2.2"/>', 1.5);   // TMH-BOWL
  const SK = {
    classic: { f1: '#2a9465', f2: '#0e4a30', r1: '#7a4727', r2: '#2a1409', tr: '#dcb675' },
    wine: { f1: '#9b2c50', f2: '#470b22', r1: '#4b1730', r2: '#170510', tr: '#ecbfa8' },
    ice: { f1: '#4a97c4', f2: '#153f60', r1: '#eef7fd', r2: '#8db2cc', tr: '#ffffff' },
    night: { f1: '#26326a', f2: '#090d2a', r1: '#1d1e3a', r2: '#04050d', tr: '#e8c26a' },
    rose: { f1: '#d77ba0', f2: '#7a2a4d', r1: '#f6ddd2', r2: '#c48f7c', tr: '#fff5ee' },
  };
  // TMH-TABLE 16.12 (Олег «вычурный стол»): материалы дворцового стола. Старые поля f1/f2/r1/r2/tr не трогаем — по ним рисуется выбор стола;
  // сукно стола — c1/c2, рама — tex/mat/wg/wl, металл — mt, орнаменты — art, медальон — md (≤ 0.08).
  (function () {
    const GOLD = ['#fff4cc', '#d9b05a', '#7a5218'], OLD = ['#f6e2a8', '#b88a3a', '#4e3410'];   // тёплое и старое золото
    Object.assign(SK.classic, { tex: 'wood', mat: ['#93401e', '#5e2410', '#220906'], wg: '#140402', wl: '#c26a3e', mt: GOLD, art: 'gold', lt: '#3a2316', pl: '#e8f6ee', c1: '#22986a', c2: '#0c4c30', md: 0.07 });
    Object.assign(SK.wine, { tex: 'wood', mat: ['#4a1010', '#2a0808', '#0e0303'], wg: '#060101', wl: '#a8483a', mt: OLD, art: 'gold', lt: '#3a1620', pl: '#fbe8ee', c1: '#6e1a3a', c2: '#2a0614', md: 0.08 });
    Object.assign(SK.ice, { tex: 'ice', mat: ['#f7fbff', '#dbe7f2', '#a9bfd4'], wg: '#ffffff', wl: '#ffffff', mt: ['#f4f6f8', '#9aa6b4', '#2c3440'], art: 'silver', lt: '#18283a', pl: '#dcefff', c1: '#2a6aa8', c2: '#0c2a55', md: 0.05 });
    Object.assign(SK.night, { tex: 'lac', mat: ['#1c1c27', '#0b0b10', '#020203'], wg: '#000000', wl: '#ffffff', mt: GOLD, art: 'gold', lt: '#121838', pl: '#e6ecff', c1: '#2a3a7a', c2: '#0c1236', md: 0.07, stars: 1 });
    Object.assign(SK.rose, { tex: 'marble', mat: ['#f6e6d6', '#ead2bd', '#c9a58c'], wg: '#c47a8a', wl: '#ffffff', mt: ['#ffe4dc', '#e09a8a', '#8a4048'], art: 'rose', lt: '#4a2028', pl: '#ffe6ee', c1: '#6a2a5c', c2: '#2a0c26', md: 0.05 });
  })();
  const SKIN_ORDER = ['classic', 'wine', 'ice', 'night', 'rose'], SKIN_PREM = ['ice', 'night', 'rose'];
  const BALL = { c: ['#ffffff', '#f1e9d6', '#a99c80'], a: ['#ff9cc0', '#e0457b', '#6e0f30'], b: ['#ffe8a8', '#e3aa3c', '#6e4a0b'], k: ['#6a5a66', '#1b1219', '#000000'] };

  // ---------- состояние ----------
  let V = null;           // вид от сервера: { skin, prem, best, cur }
  let shown = '';         // открытая игра: 'pool' | 'ttt' | ''
  let lobby = false, lobbyAuto = false, pickMode = 'hearts', pickDate = false;   // lobbyAuto — меню показано только потому, что партия ещё не пришла
  let lastMine = null, clipBusy = false;
  let TV = null;   // TMH-GAMES3: вид турнира недели от сервера   // свой последний удар с шаром в лузе — для ролика в Сторис
  let lay = null, Q = [], anim = null, raf = 0, lastTurnMine = false, pend = 0;
  const A = { dx: 0, dy: -1, p: 0, sx: 0, sy: 0, cue: null, mode: '', s0: null, moved: false, sent: 0 };
  let RA = null;          // прицел соперника вживую
  let msgUntil = 0, msgTxt = '';

  const cur = () => (V && V.cur) || null;
  const myTurn = () => { const g = cur(); return !!g && g.st === 'play' && g.you === g.turn && !anim; };
  const room = () => (C && C.room()) || null;
  const send = (m) => C && C.send(m);
  const hap = (k) => { try { C.haptic(k); } catch {} };
  // TMH-GAMES-SND: звуки бильярда — синтез WebAudio, без файлов; вкл/выкл в localStorage tmh_gsnd
  const SND = (() => {
    let ac = null, nb = null, on = true, lastT = 0, cnt = 0;
    try { on = localStorage.getItem('tmh_gsnd') !== '0'; } catch {}
    const ctx = () => {
      if (!ac) { const A_ = window.AudioContext || window.webkitAudioContext; if (!A_) return null; ac = new A_(); }
      if (ac.state === 'suspended') ac.resume().catch(() => {});
      return ac;
    };
    const noise = (a) => { if (!nb) { nb = a.createBuffer(1, a.sampleRate * 0.3 | 0, a.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } const n = a.createBufferSource(); n.buffer = nb; return n; };
    const env = (a, g, t, v, d) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + d); };
    const tone = (a, out, t, f, f2, v, d, type) => { const o = a.createOscillator(), g = a.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d); env(a, g, t, v, d); o.connect(g).connect(out); o.start(t); o.stop(t + d + 0.02); };
    const hiss = (a, out, t, f, q, v, d, type) => { const n = noise(a), bf = a.createBiquadFilter(), g = a.createGain(); bf.type = type || 'bandpass'; bf.frequency.value = f; bf.Q.value = q; env(a, g, t, v, d); n.connect(bf).connect(g).connect(out); n.start(t); n.stop(t + d + 0.02); };
    function play(k, s) {
      if (!on || document.hidden) return;
      const a = ctx(); if (!a || a.state !== 'running') return;
      const now = a.currentTime; if (now - lastT > 0.05) { lastT = now; cnt = 0; } if (++cnt > 3) return;   // не больше 3 звуков за 50 мс
      const t = now + 0.005, out = a.destination;
      if (k === 'hit') {          // шар о шар: сухой стеклянный щелчок, громкость от скорости
        const v = Math.min(1, 0.12 + s / 3.2) * 0.55, f = 2300 + Math.random() * 500;
        tone(a, out, t, f, f * 0.93, v, 0.07); tone(a, out, t, f * 1.62, 0, v * 0.35, 0.04); hiss(a, out, t, 4200, 1.2, v * 0.5, 0.025);
      } else if (k === 'cue') {   // кий по битку
        const v = 0.18 + Math.min(1, s) * 0.4;
        tone(a, out, t, 900, 500, v * 0.7, 0.05, 'triangle'); hiss(a, out, t, 2600, 0.8, v * 0.6, 0.035);
      } else if (k === 'cush') {  // борт: глухой мягкий удар
        const v = Math.min(1, 0.1 + s / 4) * 0.5;
        tone(a, out, t, 150, 85, v, 0.12); hiss(a, out, t, 450, 1, v * 0.5, 0.06, 'lowpass');
      } else if (k === 'pot') {   // в лузу: стук и перекат
        tone(a, out, t, 320, 120, 0.45, 0.16, 'triangle'); hiss(a, out, t, 700, 0.7, 0.25, 0.09, 'lowpass');
        tone(a, out, t + 0.13, 210, 140, 0.22, 0.12); tone(a, out, t + 0.22, 180, 120, 0.12, 0.1);
      }
    }
    const wake = () => { if (on) ctx(); };
    return { play, wake, get on() { return on; }, set on(v) { on = !!v; try { localStorage.setItem('tmh_gsnd', on ? '1' : '0'); } catch {} if (on) ctx(); } };
  })();

  // ---------- стили ----------
  function css() {
    if (document.getElementById('gmCss')) return;
    const s = el('style'); s.id = 'gmCss';
    s.textContent = `
#gamesBtn{position:relative}#gamesBtn.gmTurn::after{content:'';position:absolute;top:4px;right:4px;width:9px;height:9px;border-radius:50%;background:#7dffb0;box-shadow:0 0 8px #7dffb0;animation:gmBl 1.6s infinite}
@keyframes gmBl{50%{opacity:.35}}
.gm{position:fixed;inset:0;bottom:auto;height:var(--tg-viewport-stable-height,100%);z-index:19;display:flex;flex-direction:column;background:radial-gradient(130% 90% at 50% 0%,#3a1428,#140a12 70%);color:#ffe9df;padding:calc(6px + var(--safe-t,0px)) 10px calc(8px + var(--safe-b,0px));user-select:none;-webkit-user-select:none;touch-action:none;animation:gmIn .28s ease}
@keyframes gmIn{from{opacity:0;transform:scale(.98)}}
.gm.hidden{display:none}
.gmTop{display:flex;align-items:center;gap:8px;min-height:44px}
.gmTop b{flex:1;font:700 19px/1.1 var(--serif,Georgia,serif);color:var(--rg,#ecbfa8);text-align:center;letter-spacing:.02em}
.gmB{width:40px;height:40px;border-radius:50%;display:grid;place-items:center;color:var(--rg,#ecbfa8);background:rgba(34,10,21,.6);border:1px solid rgba(211,154,130,.45);flex:none}
.gmB svg{width:20px;height:20px}
.gmChat{position:relative}.gmCbd{position:absolute;top:-3px;right:-3px;min-width:17px;height:17px;padding:0 4px;border-radius:9px;background:#ff5a8a;color:#fff;font:700 11px/17px sans-serif;font-style:normal;text-align:center;box-shadow:0 0 8px rgba(255,90,138,.7)}.gmCbd.hidden{display:none}
@media (max-width:360px){.gmTop{gap:5px}.gmB{width:36px;height:36px}}
.gmPl{display:flex;gap:6px;justify-content:center;flex-wrap:wrap;margin:4px 0 6px;min-height:34px}
.gmChip{display:flex;align-items:center;gap:6px;padding:5px 10px 5px 6px;border-radius:999px;background:rgba(40,16,28,.7);border:1px solid rgba(211,154,130,.3);font:14px/1 var(--serif,Georgia,serif);max-width:46%;transition:box-shadow .3s,border-color .3s;position:relative}
.gmChip .nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gmChip.on{border-color:var(--rg,#ecbfa8);box-shadow:0 0 12px rgba(240,160,125,.45)}
.gmChip.me .nm{color:#fff}
.gmChip .dot{width:14px;height:14px;border-radius:50%;flex:none;background:#8c7a80}
.gmChip .dot.a{background:radial-gradient(circle at 35% 30%,#ff9cc0,#e0457b 60%,#6e0f30)}
.gmChip .dot.b{background:radial-gradient(circle at 35% 30%,#ffe8a8,#e3aa3c 60%,#6e4a0b)}
.gmChip .dot.x,.gmChip .dot.o{background:none;color:#ff8fb4;font:700 13px/1 sans-serif;display:grid;place-items:center}
.gmChip .dot.o{color:#f0c15a}
.gmChip .w{display:flex;align-items:center;gap:2px;font-size:12px;color:var(--rg2,#d39a82)}.gmChip .w svg{width:13px;height:13px}
.gmChip .live{width:7px;height:7px;border-radius:50%;background:#7dffb0;flex:none}
.gmSt{flex:1;min-height:0;position:relative;display:flex;align-items:center;justify-content:center}
.gmTbl{display:flex;align-items:stretch;gap:6px;height:100%;width:100%;justify-content:center}
.gmSide{width:40px;flex:none;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:8px}
.gmCv{display:block;touch-action:none;border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,.55)}
.gmPow{position:relative;width:26px;flex:1;max-height:72%;border-radius:14px;background:rgba(20,8,14,.7);border:1px solid rgba(211,154,130,.45);overflow:hidden;touch-action:none}
.gmPow i{position:absolute;left:0;right:0;top:0;height:0;background:linear-gradient(180deg,#ffd29a,#ff6f91 60%,#c0164f);border-radius:0 0 12px 12px}
.gmLbl{font-size:10px;opacity:.75;text-align:center;line-height:1.1}
.gmSpin{width:36px;height:36px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff,#efe5cf 55%,#a99c80);position:relative;border:1.5px solid rgba(211,154,130,.6)}
.gmSpin i{position:absolute;width:8px;height:8px;border-radius:50%;background:#e0457b;left:50%;top:50%;transform:translate(-50%,-50%);box-shadow:0 0 0 2px rgba(255,255,255,.7)}
.gmSpinP{position:absolute;left:8px;bottom:58px;z-index:3;padding:10px;border-radius:18px;background:rgba(30,10,20,.92);border:1px solid rgba(211,154,130,.5)}
.gmSpinP div{width:130px;height:130px;border-radius:50%;background:radial-gradient(circle at 38% 32%,#fff,#efe5cf 55%,#a99c80);position:relative}
.gmSpinP i{position:absolute;width:14px;height:14px;border-radius:50%;background:#e0457b;transform:translate(-50%,-50%);box-shadow:0 0 0 2px #fff}
.gmFine{flex:1 1 100%;height:34px;margin:0 46px;border-radius:12px;border:1px solid rgba(211,154,130,.4);background-color:rgba(20,8,14,.6);background-image:repeating-linear-gradient(90deg,rgba(236,191,168,.55) 0 1px,transparent 1px 9px);display:grid;place-items:center;font-size:11px;color:rgba(255,233,223,.7);touch-action:none}
.gmMsg{min-height:22px;text-align:center;font:15px/1.3 var(--serif,Georgia,serif);color:#ffe2d4;margin-top:6px;transition:opacity .3s}
.gmMsg.hot{color:#ffd29a}
.gmPoolP .gmMsg{height:2.6em;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}
.gmPoolP .gmCt{height:44px;flex:none;align-content:flex-end;position:relative;z-index:3}
.gmCt{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:6px}
.gmCt .btn{flex:1;max-width:260px;margin:0}
.gmRx{position:absolute;right:10px;top:calc(50px + var(--safe-t,0px));z-index:4;display:flex;gap:4px;padding:6px;border-radius:999px;background:rgba(30,10,20,.9);border:1px solid rgba(211,154,130,.45)}
.gmRx button{font-size:24px;width:40px;height:40px;border-radius:50%;background:none}
.gmFly{position:fixed;z-index:21;font-size:40px;pointer-events:none;animation:gmFly 1.8s ease-out forwards}
@keyframes gmFly{0%{transform:translate(-50%,0) scale(.4);opacity:0}15%{transform:translate(-50%,-10px) scale(1.15);opacity:1}100%{transform:translate(-50%,-120px) scale(1);opacity:0}}
.gmLob{width:100%;max-width:420px;max-height:100%;overflow-y:auto;padding:4px 2px}
.gmMode{display:grid;grid-template-columns:44px 1fr;gap:10px;align-items:center;padding:12px;border-radius:16px;margin-bottom:8px;background:linear-gradient(180deg,var(--plum1,#43202f),var(--plum2,#22101a));border:1.5px solid rgba(211,154,130,.3);text-align:start;width:100%;color:inherit}
.gmMode.sel{border-color:var(--rg,#ecbfa8);box-shadow:0 0 14px rgba(240,160,125,.35)}
.gmMode h4{margin:0 0 3px;font:700 16px/1.2 var(--serif,Georgia,serif);color:var(--rg,#ecbfa8)}
.gmMode .muted{font-size:13px}
.gmMode .bl{display:flex;gap:2px;flex-wrap:wrap;width:44px;justify-content:center}
.gmMode .bl i{width:11px;height:11px;border-radius:50%}
.gmSk{display:flex;gap:10px;justify-content:center;margin:12px 0 4px}
.gmSk button{width:46px;height:46px;border-radius:12px;position:relative;border:2px solid transparent;box-shadow:inset 0 0 0 3px rgba(0,0,0,.35)}
.gmSk button.sel{border-color:var(--rg,#ecbfa8)}
.gmSk button svg{position:absolute;right:-6px;top:-6px;width:18px;height:18px;padding:2px;border-radius:50%;background:#2a0f1d;color:var(--rg,#ecbfa8)}
.gmH{font:700 13px/1 var(--serif,Georgia,serif);letter-spacing:.12em;text-transform:uppercase;color:var(--rg2,#d39a82);text-align:center;margin:10px 0 2px}
.gmNote{text-align:center;font-size:13px;opacity:.75;margin:6px 0}
.gmBan{position:absolute;inset:auto 0 auto 0;top:38%;margin:0 auto;width:max-content;max-width:86%;padding:14px 22px;border-radius:20px;text-align:center;background:linear-gradient(180deg,rgba(67,32,47,.92),rgba(34,16,26,.92));border:1.5px solid var(--rg,#ecbfa8);box-shadow:0 0 26px rgba(240,160,125,.45);font:700 22px/1.25 var(--serif,Georgia,serif);color:#ffe2d4;animation:gmPop .5s cubic-bezier(.2,1.4,.4,1);z-index:2}
.gmBan small{display:block;font:400 14px/1.3 var(--serif,Georgia,serif);opacity:.8;margin-top:4px}
@keyframes gmPop{from{opacity:0;transform:scale(.6)}}
.gmT3{position:relative;width:min(84vw,52vh,380px);aspect-ratio:1;display:grid;grid-template-columns:repeat(3,1fr);gap:0;border-radius:22px;padding:10px;background:linear-gradient(180deg,rgba(67,32,47,.5),rgba(34,16,26,.5));border:1.5px solid rgba(211,154,130,.5);box-shadow:0 0 20px rgba(240,160,125,.2)}
.gmT3 button{background:none;position:relative;border:0}
.gmT3 button:nth-child(-n+6){border-bottom:2px solid rgba(236,191,168,.55)}
.gmT3 button:not(:nth-child(3n)){border-right:2px solid rgba(236,191,168,.55)}
.gmT3 svg.mk{position:absolute;inset:18%;width:64%;height:64%}
.gmT3 svg.mk path,.gmT3 svg.mk circle{stroke-dasharray:100;stroke-dashoffset:0}
.gmT3 svg.mk.new path,.gmT3 svg.mk.new circle{animation:gmDraw .45s ease-out both}
@keyframes gmDraw{from{stroke-dashoffset:100}}
.gmT3 svg.ln{position:absolute;inset:10px;width:calc(100% - 20px);height:calc(100% - 20px);pointer-events:none}
.gmSay{position:absolute;top:calc(100% + 8px);left:50%;transform:translateX(-50%);z-index:6;white-space:nowrap;padding:7px 12px;border-radius:14px;background:#fff1ea;color:#3a1020;font:15px/1.2 var(--serif,Georgia,serif);box-shadow:0 6px 18px rgba(0,0,0,.45);animation:gmPop .4s cubic-bezier(.2,1.4,.4,1);pointer-events:none}
.gmSay::before{content:'';position:absolute;top:-6px;left:50%;margin-left:-6px;border:6px solid transparent;border-top:0;border-bottom-color:#fff1ea}
.gmDate{display:grid;grid-template-columns:30px 1fr;gap:10px;align-items:center;width:100%;padding:12px;margin-top:10px;border-radius:16px;text-align:start;color:inherit;background:rgba(40,16,28,.7);border:1.5px dashed rgba(211,154,130,.45)}
.gmDate i{width:26px;height:26px;border-radius:50%;border:2px solid rgba(236,191,168,.7);position:relative}
.gmDate.on{border-style:solid;border-color:var(--rg,#ecbfa8);box-shadow:0 0 14px rgba(240,160,125,.3)}
.gmDate.on i{background:radial-gradient(circle,#ff8fb4 45%,transparent 50%)}
.gmDate h4{margin:0 0 3px;font:700 15px/1.2 var(--serif,Georgia,serif);color:var(--rg,#ecbfa8)}
.gmDate .muted{font-size:12.5px}
.gmWeek{text-align:center;font:14px/1.3 var(--serif,Georgia,serif);color:var(--rg2,#d39a82);margin:10px 0 2px}
.gmBan .gmWeek{margin:6px 0 0;font-size:13px}
.gmWish{flex:1 1 100%;max-width:420px;padding:10px 12px;border-radius:16px;background:rgba(40,16,28,.75);border:1px solid rgba(211,154,130,.4)}
.gmWish h4{margin:0 0 2px;font:700 15px/1.2 var(--serif,Georgia,serif);color:var(--rg,#ecbfa8);text-align:center}
.gmWish .wIn{width:100%;margin-top:8px}.gmWish .btn{width:100%;margin-top:8px}
.gmClip{position:absolute;left:10px;right:10px;bottom:calc(10px + var(--safe-b,0px));z-index:8;padding:16px 14px 14px;border-radius:22px;background:rgba(30,10,20,.96);border:1px solid rgba(211,154,130,.5);box-shadow:0 -10px 30px rgba(0,0,0,.5);text-align:center;animation:gmIn .25s ease}
.gmClip .btn{width:100%;margin-top:8px}
.gmClipX{position:absolute;right:8px;top:8px;width:34px;height:34px}
.gmClipV{display:block;margin:0 auto;height:min(46vh,380px);aspect-ratio:9/16;border-radius:14px;background:#000}
.gmB.gmNew{animation:gmPulse 1.2s ease 3}
@keyframes gmPulse{50%{box-shadow:0 0 0 6px rgba(240,160,125,.35);color:#fff}}
.gmTour{padding-bottom:10px;align-self:flex-start;max-height:100%}
.gmTourS{text-align:center;font:700 17px/1.2 var(--serif,Georgia,serif);color:#ffe2d4;margin:2px 0 10px}
.gmBar{display:flex;height:64px;border-radius:18px;overflow:hidden;border:1.5px solid rgba(211,154,130,.5);box-shadow:0 0 18px rgba(240,160,125,.25)}
.gmBar>div{display:flex;flex-direction:column;justify-content:center;padding:0 14px;transition:flex-grow .6s}
.gmBar .m{background:linear-gradient(135deg,#4a7ee0,#1c3a80);align-items:flex-start}
.gmBar .f{background:linear-gradient(225deg,#ff7f9e,#a8244f);align-items:flex-end}
.gmBar b{font:700 26px/1 var(--serif,Georgia,serif);color:#fff}.gmBar span{font-size:12px;color:#fff;opacity:.85;margin-top:2px}
.gmTeamBox{margin-top:12px;padding:12px;border-radius:16px;background:rgba(40,16,28,.7);border:1px solid rgba(211,154,130,.35);text-align:center}
.gmTeamBox h4{margin:0 0 6px;font:700 16px/1.2 var(--serif,Georgia,serif);color:var(--rg,#ecbfa8)}
.gmTeamRow{display:flex;gap:8px;margin-top:8px}.gmTeamRow .btn{flex:1;margin:0;min-width:0;white-space:normal}
.gmT_m{background:linear-gradient(180deg,#4a7ee0,#22408c)!important;color:#fff!important}
.gmT_f{background:linear-gradient(180deg,#ff7f9e,#a8244f)!important;color:#fff!important}
.gmPickN{font-size:12.5px;margin-top:8px}
.gmRank{list-style:none;margin:6px 0 0;padding:0}
.gmRank li{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:12px;margin-top:4px;background:rgba(40,16,28,.55);font:15px/1.2 var(--serif,Georgia,serif)}
.gmRank li.me{border:1px solid var(--rg,#ecbfa8);box-shadow:0 0 10px rgba(240,160,125,.3)}
.gmRank li i{font-style:normal;width:22px;text-align:center;color:var(--rg2,#d39a82)}
.gmRank li:nth-child(-n+3) i{color:#ffd27a;font-weight:700}
.gmRank .nm{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gmRank .dot{width:10px;height:10px;border-radius:50%;flex:none}.gmRank .dot.m{background:#5b8ff0}.gmRank .dot.f{background:#ff6f91}
.gmRank b{color:#ffe2d4;font-weight:700}
.gmRules{font-size:12px;opacity:.6}
.gmBan small.gmPlus{color:#ffd29a;opacity:1}
.gmT3 svg.ln line{stroke:#fff3ea;stroke-width:5;stroke-linecap:round;filter:drop-shadow(0 0 6px #ff8fb4);stroke-dasharray:200;animation:gmDraw .5s ease-out both}
`;
    document.head.append(s);
    tbVelvet();   // TMH-TABLE: бархатный фон со свечами
  }

  // ---------- оверлей ----------
  function build() {
    if (lay) return;
    css();
    lay = el('div', 'gm hidden'); lay.id = 'gmLay';
    lay.innerHTML = '<div class="gmTop"><button class="gmB" data-a="x"></button><b></b><button class="gmB" data-a="clip"></button><button class="gmB" data-a="snd"></button><button class="gmB" data-a="rx"></button><button class="gmB gmChat" data-a="chat"></button><button class="gmB" data-a="quit"></button></div><div class="gmPl"></div><div class="gmSt"></div><div class="gmMsg"></div><div class="gmCt"></div>';
    const q = (s) => lay.querySelector(s);
    q('[data-a=x]').innerHTML = ICO.x; q('[data-a=rx]').innerHTML = ICO.smile; q('[data-a=quit]').innerHTML = ICO.flag; q('[data-a=clip]').innerHTML = ICO.story;
    q('[data-a=clip]').onclick = () => makeClip();
    // TMH-GAMES-CHAT 14.12 (Олег): чат комнаты прямо из игры — страница открывает общий чат поверх стола
    q('[data-a=chat]').innerHTML = ICO.chat + '<i class="gmCbd hidden"></i>'; q('[data-a=chat]').onclick = () => { hap('light'); if (C.chat) C.chat(); };
    const sndIc = () => { q('[data-a=snd]').innerHTML = SND.on ? ICO.snd : ICO.sndOff; };
    sndIc(); q('[data-a=snd]').onclick = () => { SND.on = !SND.on; sndIc(); hap('light'); if (SND.on) SND.play('hit', 1.2); };
    lay.addEventListener('pointerdown', () => SND.wake(), true);
    q('[data-a=x]').onclick = () => hide();
    q('[data-a=rx]').onclick = () => toggleRx();
    q('[data-a=quit]').onclick = () => {
      const g = cur(); if (!g) return;
      const go = () => { send({ t: 'game_quit' }); hap('medium'); };
      try { if (window.Telegram && Telegram.WebApp && Telegram.WebApp.showConfirm) return Telegram.WebApp.showConfirm(tx('quit') + '?', (ok) => ok && go()); } catch {}
      if (confirm(tx('quit') + '?')) go();
    };
    document.body.append(lay);
    // TMH-GAMES-STABLE 16.12 (Олег «стол прыгает, когда приложение не на весь экран»): высота слоя — устойчивая высота Telegram (--tg-viewport-stable-height),
    // поэтому промежуточные изменения окна (шторка, жест, анимация) стол не пересчитывают; пересчёт — только когда реально сменился размер слоя.
    // Плюс под пальцем на столе и ползунках страница не прокручивается и не «пружинит» (iOS в неполноэкранном режиме).
    let szK = '';
    const reSz = () => { if (shown !== 'pool' || lobby) return; const k = lay.clientWidth + 'x' + lay.clientHeight; if (k === szK) return; szK = k; sizeCanvas(); draw(); };
    addEventListener('resize', reSz);
    try { if (window.Telegram && Telegram.WebApp) Telegram.WebApp.onEvent('viewportChanged', (e) => { if (!e || e.isStateStable) reSz(); }); } catch {}
    lay.addEventListener('touchmove', (e) => { if (e.cancelable && e.target && e.target.closest && e.target.closest('.gmCv,.gmPow,.gmFine,.gmSide,canvas')) e.preventDefault(); }, { passive: false });
  }
  function toggleRx() {
    let r = lay.querySelector('.gmRx'); if (r) { r.remove(); return; }
    r = el('div', 'gmRx');
    for (const e of REACT) { const b = el('button', '', e); b.onclick = () => { send({ t: 'game_react', e }); hap('light'); r.remove(); }; r.append(b); }
    lay.append(r);
  }
  function fly(e, i) {
    const chips = lay ? lay.querySelectorAll('.gmChip') : [];
    const c = chips[i]; const rc = c ? c.getBoundingClientRect() : { left: innerWidth / 2 - 20, width: 40, bottom: innerHeight / 2 };
    const f = el('div', 'gmFly', e); f.style.left = rc.left + rc.width / 2 + 'px'; f.style.top = rc.bottom + 'px';
    document.body.append(f); setTimeout(() => f.remove(), 1900);
  }
  function show(kind) {
    build(); shown = kind; lay.classList.remove('hidden'); document.body.classList.add('gmOpen');
    try { C.layer && C.layer(true); } catch {}   // TMH-GAMES-CHAT: страница поднимает чат комнаты над столом
    const g = cur(); lobby = !g || g.kind !== kind; lobbyAuto = lobby;
    if (kind === 'tour') { lobby = lobbyAuto = false; send({ t: 'game_tour' }); }
    render();
    if (C.unreadN) window.TMHGames.unread(C.unreadN());   // TMH-GAMES-CHAT
    send({ t: 'game_get' });
  }
  function hide() {
    if (!lay) return; shown = ''; lay.classList.add('hidden'); document.body.classList.remove('gmOpen');
    try { C.layer && C.layer(false); } catch {}
    try { C.resume && C.resume(); } catch {}
    const r = lay.querySelector('.gmRx'); if (r) r.remove();
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (anim) finishAnim();
    if (BW) BW.stop();   // TMH-BOWL
  }

  // ---------- шапка, игроки, кнопки ----------
  function render() {
    if (!lay || !shown) return;
    const g = cur();
    lay.querySelector('.gmTop b').textContent = tx(shown);
    lay.classList.toggle('gmPoolP', shown === 'pool' && !lobby && !!g && g.kind === 'pool' && g.st !== 'wait');   // TMH-GAMES-STABLE2: под подсказку бильярда всегда две строки
    lay.classList.toggle('gmNoVel', shown === 'bowl');   // TMH-BOWL: у боулинга свой фон (бархат стола — только у других игр)
    if (shown === 'bowl') return bowlRender();   // TMH-BOWL: экран боулинга — в bowl-ui.js
    lay.querySelector('[data-a=chat]').style.display = shown !== 'tour' && C.chat ? '' : 'none';
    if (shown === 'tour') { for (const a of ['quit', 'rx']) lay.querySelector('[data-a=' + a + ']').style.visibility = 'hidden'; lay.querySelector('[data-a=clip]').style.display = 'none'; lay.querySelector('[data-a=snd]').style.display = 'none'; lay.querySelector('.gmPl').innerHTML = ''; lay.querySelector('.gmCt').innerHTML = ''; setMsg(''); const st = lay.querySelector('.gmSt'); st.innerHTML = ''; st.append(tourScreen()); return; }
    lay.querySelector('[data-a=quit]').style.visibility = g && !lobby && g.kind === shown && g.st !== 'over' && g.you >= 0 ? '' : 'hidden';
    lay.querySelector('[data-a=rx]').style.visibility = g && !lobby && g.kind === shown ? '' : 'hidden';
    lay.querySelector('[data-a=snd]').style.display = shown === 'pool' ? '' : 'none';
    const cb = lay.querySelector('[data-a=clip]'); cb.style.display = lastMine && canClip() && shown === 'pool' && !lobby ? '' : 'none';
    renderPlayers();
    const st = lay.querySelector('.gmSt'), ct = lay.querySelector('.gmCt');
    ct.innerHTML = '';
    if (lobby || !g || g.kind !== shown) { st.innerHTML = ''; st.append(lobbyView(g)); setMsg(''); return; }
    if (g.st === 'wait') { st.innerHTML = ''; st.append(waitView(g)); setMsg(tx('waitP', { k: g.seats.length })); return; }
    if (shown === 'pool') poolView(st, ct, g); else tttView(st, ct, g);
    if (g.st === 'over') overView(st, ct, g);
    status();
  }
  function renderPlayers() {
    const pl = lay.querySelector('.gmPl'); pl.innerHTML = '';
    const g = cur(); if (!g || lobby || g.kind !== shown) return;
    g.seats.forEach((s, i) => {
      const c = el('div', 'gmChip' + (g.st === 'play' && g.turn === i ? ' on' : '') + (g.you === i ? ' me' : ''));
      const d = el('span', 'dot');
      if (g.kind === 'pool' && g.grp && g.grp[s.tm]) d.classList.add(g.grp[s.tm]);
      if (g.kind === 'ttt' && g.st !== 'wait') { const xo = i === firstSeat(g) ? 'x' : 'o'; d.classList.add(xo); d.textContent = xo === 'x' ? '✕' : '○'; }
      c.append(d, el('span', 'nm', s.n + (g.you === i ? ' (' + tx('you') + ')' : '')));
      if (s.w) { const w = el('span', 'w'); w.innerHTML = ICO.cup; w.append(String(s.w)); c.append(w); }
      if (s.on && g.you !== i && !s.bot) c.append(el('span', 'live'));
      pl.append(c);
    });
  }
  const firstSeat = (g) => g.first || 0;
  function setMsg(t, hot) { const m = lay && lay.querySelector('.gmMsg'); if (!m) return; m.textContent = t || ''; m.classList.toggle('hot', !!hot); }
  function status() {
    const g = cur(); if (!g || !lay) return;
    if (Date.now() < msgUntil) return setMsg(msgTxt, true);
    if (g.st === 'over') return setMsg('');
    if (g.you < 0) return setMsg(tx('watch') + ' · ' + tx('turnOf', { n: g.seats[g.turn].n }));
    if (g.kind === 'ttt') return setMsg(g.you === g.turn ? tx('yourTurn') + ' · ' + tx('tttHint') : tx('turnOf', { n: g.seats[g.turn].n }));
    let t = g.you === g.turn ? (g.hand ? tx('hintHand') : tx('hint')) : tx('turnOf', { n: g.seats[g.turn].n });
    if (g.mode === 'coop') t = tx('shots', { k: g.shots, m: g.lim }) + ' · ' + t;
    else if (g.you >= 0) { const my = g.grp && g.grp[g.seats[g.you].tm]; t = (my ? tx(my === 'a' ? 'yoursA' : 'yoursB') : tx('open')) + ' · ' + t; }
    setMsg(t);
  }
  function flash(t) { msgTxt = t; msgUntil = Date.now() + 2600; status(); setTimeout(status, 2700); }

  // ---------- лобби и ожидание ----------
  function lobbyView(g) {
    const w = el('div', 'gmLob'), r = room() || {};
    if (g && g.st === 'play' && g.kind !== shown) {
      w.append(el('div', 'gmNote', tx('busy')));
      const b = el('button', 'btn', tx('cont') + ' · ' + tx(g.kind)); b.onclick = () => { shown = g.kind; lobby = false; render(); }; w.append(b);
      return w;
    }
    const bot = r.bot && r.partner ? r.partner.first_name || '' : '';
    if (shown === 'pool') {
      const modes = [['hearts', 'mHearts', 'mHeartsS', 'abaakbb'], ['eight', 'mEight', 'mEightS', 'abaakbbab'], ['coop', 'mCoop', 'mCoopS', 'aabbk']];
      for (const [m, t, s, bl] of modes) {
        const b = el('button', 'gmMode' + (pickMode === m ? ' sel' : ''));
        const ic = el('div', 'bl'); for (const c of bl) { const i = el('i'); const k = BALL[c]; i.style.background = `radial-gradient(circle at 35% 30%,${k[0]},${k[1]} 60%,${k[2]})`; ic.append(i); }
        const tt = el('div'); tt.append(el('h4', '', tx(t)), el('div', 'muted', tx(s)));
        b.append(ic, tt); b.onclick = () => { pickMode = m; hap('soft'); render(); };
        w.append(b);
      }
      w.append(el('div', 'gmH', tx('table')));
      const sk = el('div', 'gmSk');
      for (const k of SKIN_ORDER) {
        const b = el('button', (V && V.skin) === k ? 'sel' : ''), c = SK[k];
        b.style.background = `radial-gradient(circle at 50% 45%,${c.f1},${c.f2})`; b.style.boxShadow = `inset 0 0 0 5px ${c.r2}, inset 0 0 0 6px ${c.tr}`;
        const locked = SKIN_PREM.includes(k) && !(V && V.prem);
        if (locked) b.insertAdjacentHTML('beforeend', ICO.lock);
        b.onclick = () => {
          if (locked) { C.toast(tx('premT')); const rr = room(); if (rr && !rr.group && !rr.anon && C.openPremium) C.openPremium(rr.key); return; }
          send({ t: 'game_skin', skin: k }); if (V) V.skin = k; hap('soft'); render();
        };
        sk.append(b);
      }
      w.append(sk);
      if (V && V.best) w.append(el('div', 'gmNote', tx('mCoop') + ' · ' + tx('best', { k: V.best })));
    } else {
      w.append(el('div', 'gmNote', tx('tttS')));
    }
    if (bot) w.append(el('div', 'gmNote', tx('botWith', { n: bot })));
    // партия на желание — только у пары любимых; в «Вместе» победителя нет
    const canDate = V && V.dateOk && !(shown === 'pool' && pickMode === 'coop');
    if (canDate) {
      const d = el('button', 'gmDate' + (pickDate ? ' on' : ''));
      const tt = el('div'); tt.append(el('h4', '', tx('dateT')), el('div', 'muted', tx('dateS')));
      d.append(el('i'), tt); d.onclick = () => { pickDate = !pickDate; hap('soft'); render(); };
      w.append(d);
    }
    weekLine(w);
    const go = el('button', 'btn', tx('play')); go.style.marginTop = '12px'; go.style.width = '100%';
    go.onclick = () => { send({ t: 'game_new', kind: shown, mode: pickMode, date: !!(canDate && pickDate), force: !!(g && g.st === 'over') }); lobby = false; hap('medium'); };
    w.append(go);
    return w;
  }
  function weekLine(w) {   // счёт недели пары: «Аня 3 · Боря 2»
    if (!V || !V.week) return;
    w.append(el('div', 'gmWeek', tx('week') + ': ' + V.week.map((x) => x.n + ' ' + x.w).join(' · ')));
  }
  function waitView(g) {
    const w = el('div', 'gmLob');
    w.append(el('div', 'gmNote', g.kind === 'pool' ? tx({ hearts: 'mHearts', eight: 'mEight', coop: 'mCoop' }[g.mode]) : tx('ttt')));
    if (g.you < 0) { const b = el('button', 'btn', tx('sit')); b.style.width = '100%'; b.onclick = () => { send({ t: 'game_sit' }); hap('medium'); }; w.append(b); }
    if (g.host && g.kind === 'pool') {
      const b = el('button', 'btn', tx('start')); b.style.width = '100%'; b.style.marginTop = '8px';
      const k = g.seats.length; b.disabled = k < 2 || (g.mode !== 'coop' && k === 3);
      if (g.mode !== 'coop' && k === 3) w.append(el('div', 'gmNote', tx('need24')));
      b.onclick = () => { send({ t: 'game_start' }); hap('medium'); }; w.append(b);
    }
    return w;
  }
  function overView(st, ct, g) {
    const o = g.over || {}; let t = '', s = '';
    if (g.mode === 'coop') { t = o.win === 0 ? tx('coopWin', { k: g.shots }) : tx('coopLose'); if (o.why === 'black') s = tx('early'); if (V && V.best) s = (s ? s + ' · ' : '') + tx('best', { k: V.best }); }
    else if (o.win < 0) t = tx('draw');
    else {
      const winners = g.seats.filter((x) => x.tm === o.win);
      const me = g.you >= 0 && g.seats[g.you].tm === o.win;
      t = me ? tx('winMe') : g.you >= 0 ? tx('lose') : tx('winN', { n: winners.map((x) => x.n).join(', ') });
      if (!me && g.you >= 0) s = tx('winN', { n: winners.map((x) => x.n).join(', ') });
      if (o.why === 'early') s = (s ? s + ' · ' : '') + tx('early');
    }
    const b = el('div', 'gmBan', t); if (s) b.append(el('small', '', s));
    if (g.tour && g.tour.p) b.append(el('small', 'gmPlus', tx('plus', { p: g.tour.p, t: tx('tm_' + g.tour.t) })));   // TMH-GAMES3: очки команде
    if (V && V.week) { const wk = el('small'); weekLine(wk); b.append(wk); }
    st.append(b);
    if (g.date && o.win >= 0 && g.you >= 0) wishView(ct, g, g.seats[g.you].tm === o.win);
    const a = el('button', 'btn', tx('again')); a.onclick = () => { send({ t: 'game_new', kind: g.kind, mode: g.mode, date: !!g.date, force: true }); hap('medium'); };
    ct.append(a);
    if (g.kind === 'pool') { const m = el('button', 'btn ghost', tx('modes')); m.onclick = () => { lobby = true; lobbyAuto = false; pickMode = g.mode; render(); }; ct.append(m); }
  }

  // победитель партии «на желание» выбирает купон или пишет своё — оно уходит обычным тайным посланием под иней
  let wishDraft = '';
  function wishView(ct, g, iWon) {
    const w = el('div', 'gmWish');
    if (!iWon) { w.append(el('div', 'gmNote', g.wished ? tx('wishDone') : tx('wishWait'))); ct.append(w); return; }
    if (g.wished) { w.append(el('div', 'gmNote', tx('wishSent'))); ct.append(w); return; }
    w.append(el('h4', '', tx('wishPick')));
    const inp = el('input', 'wIn'); inp.maxLength = 60; inp.placeholder = tx('wishOwn'); inp.value = wishDraft; inp.autocomplete = 'off';
    const go = el('button', 'btn', tx('wishSend')); go.disabled = !wishDraft.trim();
    inp.oninput = () => { wishDraft = inp.value.slice(0, 60); go.disabled = !wishDraft.trim(); };
    const cp = el('div', 'cpns');
    for (const c of (C.coupons && C.coupons()) || []) { const b = el('button', '', c); b.onclick = () => { wishDraft = c.slice(0, 60); inp.value = wishDraft; inp.oninput(); hap('soft'); }; cp.append(b); }
    go.onclick = () => {
      const v = wishDraft.trim(); if (!v) return;
      send({ t: 'secret_note', text: v }); send({ t: 'game_wish' });
      wishDraft = ''; C.toast(tx('wishSent')); hap('medium');
    };
    w.append(cp, inp, go); ct.append(w);
  }

  // ---------- крестики-нолики ----------
  let tttPrev = '', tttId = '';
  function tttView(st, ct, g) {
    st.innerHTML = '';
    const b = el('div', 'gmT3');
    if (tttId !== g.id) { tttId = g.id; tttPrev = ''; }
    for (let i = 0; i < 9; i++) {
      const c = el('button'), v = g.c[i];
      if (v !== '.') {
        const isNew = tttPrev && tttPrev[i] === '.';
        c.innerHTML = v === 'x'
          ? `<svg class="mk${isNew ? ' new' : ''}" viewBox="0 0 24 24" fill="none" stroke="#ff8fb4" stroke-width="2.6" stroke-linecap="round" style="filter:drop-shadow(0 0 6px rgba(255,111,145,.7))"><path pathLength="100" d="M5 5l14 14"/><path pathLength="100" d="M19 5L5 19" style="animation-delay:.18s"/></svg>`
          : `<svg class="mk${isNew ? ' new' : ''}" viewBox="0 0 24 24" fill="none" stroke="#f0c15a" stroke-width="2.6" style="filter:drop-shadow(0 0 6px rgba(240,193,90,.7))"><circle pathLength="100" cx="12" cy="12" r="7.5"/></svg>`;
      } else if (g.st === 'play' && g.you === g.turn) {
        c.onclick = () => { if (!myTurn()) return; send({ t: 'game_move', i }); hap('light'); c.onclick = null; };
      }
      b.append(c);
    }
    if (g.line) {
      const cx = (i) => ((i % 3) + 0.5) / 3 * 100, cy = (i) => (Math.floor(i / 3) + 0.5) / 3 * 100;
      b.insertAdjacentHTML('beforeend', `<svg class="ln" viewBox="0 0 100 100"><line pathLength="200" x1="${cx(g.line[0])}" y1="${cy(g.line[0])}" x2="${cx(g.line[2])}" y2="${cy(g.line[2])}"/></svg>`);
    }
    tttPrev = g.c;
    st.append(b);
  }

  // ---------- бильярд: холст ----------
  let cv = null, cx = null, S = 100, M = 0.17 /* TMH-TABLE: было 0.075, борт вдвое шире */, DPR = 1, bg = null, spr = {}, powEl = null, spinEl = null, curSkin = '';
  function poolView(st, ct, g) {
    if (!cv || !st.contains(cv)) {
      st.innerHTML = '';
      const tb = el('div', 'gmTbl');
      const L = el('div', 'gmSide'), R = el('div', 'gmSide');
      // TMH-GAMES-SIMPLE 17.12 (Олег «убери винт и точный угол, оставь только силу удара»): кнопки винта нет, удар всегда без винта
      const pw = el('div', 'gmPow'); powEl = el('i'); pw.append(powEl);
      R.append(pw, el('div', 'gmLbl', tx('pow')));
      cv = el('canvas', 'gmCv'); cx = cv.getContext('2d');
      tb.append(L, cv, R); st.append(tb);
      inputs(cv, pw);
      requestAnimationFrame(() => { sizeCanvas(); draw(); });
    } else { sizeCanvas(); st.querySelectorAll('.gmBan,.gmSpinP').forEach((x) => x.remove()); }
    // TMH-GAMES-SIMPLE 17.12: полосы точной наводки нет; место под столом фиксировано (.gmPoolP .gmCt), стол не двигается
    if (!A.cue || !myTurn() || !g.hand) A.cue = null;
    draw();
  }
  function sizeCanvas() {
    if (!cv) return;
    const st = lay.querySelector('.gmSt'), W0 = st.clientWidth, w = W0 - 64, h = st.clientHeight;   // TMH-TABLE: раскладка — стол максимально крупный в свободной зоне
    if (w <= 0 || h <= 0) return;
    const sCol = Math.min(w / (1 + 2 * M), h / (2 + 2 * M)), sFull = Math.min((W0 - 4) / (1 + 2 * M), h / (2 + 2 * M)), ov = sFull > sCol * 1.04;   // узкие колонки сбоку или, если так стол заметно крупнее, винт и сила поверх рамы
    const tb = st.querySelector('.gmTbl'); if (tb) tb.classList.toggle('gmOv', ov);
    S = Math.max(60, ov ? sFull : sCol);
    DPR = Math.min(2, window.devicePixelRatio || 1);
    const cw = S * (1 + 2 * M), ch = S * (2 + 2 * M);
    cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
    const nw = Math.round(cw * DPR), nh = Math.round(ch * DPR);
    if (cv.width !== nw || cv.height !== nh) { cv.width = nw; cv.height = nh; bg = null; spr = {}; }   // TMH-TABLE: фон собирается один раз на размер
  }
  const X = (x) => (M + x) * S * DPR, Y = (y) => (M + y) * S * DPR;
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function heart(c, x, y, s) { c.beginPath(); c.moveTo(x, y + s * 0.35); c.bezierCurveTo(x - s * 1.1, y - s * 0.35, x - s * 0.45, y - s * 1.05, x, y - s * 0.45); c.bezierCurveTo(x + s * 0.45, y - s * 1.05, x + s * 1.1, y - s * 0.35, x, y + s * 0.35); c.fill(); }
  // TMH-TABLE 16.12 (Олег «вычурный стол»): дворцовый стол. Борт вдвое шире (M = 0.17, было 0.075): ступенчатый профиль с фаской, золотые канты,
  // рельефный фриз-«волна» из металла по всей длине бортов, перламутровые метки, бортик-подушка, литые накладки луз с «лапами»,
  // резные угловые накладки и картуши из Flow (если догрузились), ворс, свет лампы, тиснёное сердце.
  // Рисуется один раз в bg на размер и скин; на кадре только шары. Геометрия физики прежняя: шары в долях стола, на экран — через X()/Y(), касания — через toT().
  // Орнаменты (public/games/corner-*.webp, cartouche-*.webp) грузятся лениво при первом рисовании стола; пока их нет — всё кодом, догрузились — bg заново.
  const TB = { v: 0, im: {}, felt: null };
  const TB_SIDE = 0.53;   // TMH-TABLE-P3: было 0.5
  const TB_SIDE_IMG = 0.34, TB_RZ_IMG = 0.95, TB_IMG_K = 0.62, TB_FALL_IMG = 0.52;   // TMH-TABLE-P4: чашка-картинка: центр на 0.31 ширины борта от сукна (у линии бортика), радиус чаши = 0.95 радиуса лузы, шар падает на 0.5 ширины борта — в видимую кожаную чашу, чаша = 0.62 стороны картинки
  const tbSideImg = (sk) => TB.im['side-' + ((SK[sk] || SK.classic).art || 'gold')] || null;   // TMH-TABLE-P4: загружена ли картинка средней лузы для скина
  const TB_RZ = 0.72;   // TMH-TABLE-P3: радиус нарисованного зева средней лузы, доля радиуса лузы
  //   // TMH-TABLE: центр нарисованного зева средней лузы — на 0.5 ширины борта наружу от кромки сукна (физика не меняется)
  function tbArt(k) {
    if (k in TB.im) return TB.im[k];
    TB.im[k] = null;
    try { const im = new Image(); im.onload = () => { if (im.naturalWidth) { TB.im[k] = im; TB.v++; try { draw(); } catch {} } }; im.src = '/games/' + k + '.webp?v=1216'; } catch {}
    return null;
  }
  function tbVelvet() {   // TMH-TABLE: общий фон экранов игр (лобби, бильярд, крестики, турнир) — бархатный пол со свечами и лепестками; грузится, только когда слой игр показан. Свой фон экрана — класс gmNoVel на #gmLay
    if (document.getElementById('tmhVel')) return;
    const s = document.createElement('style'); s.id = 'tmhVel';
    s.textContent = '.gm:not(.gmNoVel){background:linear-gradient(rgba(12,4,8,.25),rgba(12,4,8,.25)),linear-gradient(rgba(10,3,7,.6),rgba(10,3,7,0) 14%,rgba(10,3,7,0) 70%,rgba(10,3,7,.65)),url(/games/pool-floor.webp?v=1217) 50% 75%/auto 104% no-repeat,radial-gradient(130% 90% at 50% 0%,#3a1428,#140a12 70%)}'
      + '.gm:not(.gmNoVel)::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;background:radial-gradient(38% 30% at 0% 50%,rgba(255,170,80,.18),transparent 70%),radial-gradient(38% 30% at 100% 50%,rgba(255,170,80,.18),transparent 70%),radial-gradient(60% 22% at 50% 100%,rgba(255,160,70,.12),transparent 70%);animation:tmhFl 2.6s ease-in-out infinite alternate}'
      + '@keyframes tmhFl{0%{opacity:.7}30%{opacity:1}55%{opacity:.82}80%{opacity:.97}100%{opacity:.88}}'
      + '.gmCv{box-shadow:0 18px 46px rgba(0,0,0,.85),0 0 22px rgba(255,170,90,.12)}'
      + '.gm:not(.gmNoVel) .gmPow{background:rgba(20,5,10,.72);border-color:rgba(217,176,90,.65)}'
      + '.gmTbl{gap:4px;align-items:center}.gmTbl>.gmSide{align-self:stretch}.gmTbl>.gmSide:first-child{width:34px}.gmTbl>.gmSide:last-child{width:22px}'
      + '.gmTbl .gmSpin{width:32px;height:32px}.gmTbl .gmPow{width:18px}.gmTbl .gmLbl{font-size:9px;white-space:nowrap}.gmFine{margin:0 26px 0 38px}'
      + '.gmTbl{position:relative}.gmTbl.gmOv>.gmSide{position:absolute;bottom:15%;height:28%;z-index:2;width:34px}.gmTbl.gmOv>.gmSide:first-child{left:5px}.gmTbl.gmOv>.gmSide:last-child{right:5px;width:26px}'
      + '.gmTbl.gmOv .gmLbl{background:rgba(10,3,7,.6);border-radius:6px;padding:1px 4px}.gmTbl.gmOv .gmPow{max-height:none}';   // TMH-TABLE: раскладка — стол крупнее и по центру свободной зоны; на узких высоких экранах винт и сила лежат на раме ниже средних луз   // полоса силы читается на бархате
    document.head.append(s);
  }  function tbRnd(s) { s = (s % 2147483646) + 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
  function tbMix(a, b, t) { const h = (x) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16)); const p = h(a), q = h(b); return 'rgb(' + p.map((v, i) => Math.round(v + (q[i] - v) * t)).join(',') + ')'; }
  function tbFelt() {   // ворс: стабильная мелкая текстура с вертикальным ворсом (без Math.random — одинаково у всех)
    if (TB.felt) return TB.felt;
    const n = 96, f = document.createElement('canvas'); f.width = f.height = n;
    const g = f.getContext('2d'), d = g.createImageData(n, n), R = tbRnd(1216), col = new Float32Array(n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      col[x] = col[x] * 0.6 + (R() - 0.5) * 0.8; const v = col[x], k = (y * n + x) * 4, w = v > 0 ? 255 : 0;
      d.data[k] = d.data[k + 1] = d.data[k + 2] = w; d.data[k + 3] = Math.min(40, Math.abs(v) * 52);
    }
    g.putImageData(d, 0, 0); return (TB.felt = f);
  }
  function tbHeart(c, x, y, s) { c.beginPath(); c.moveTo(x, y + s * 0.35); c.bezierCurveTo(x - s * 1.1, y - s * 0.35, x - s * 0.45, y - s * 1.05, x, y - s * 0.45); c.bezierCurveTo(x + s * 0.45, y - s * 1.05, x + s * 1.1, y - s * 0.35, x, y + s * 0.35); c.closePath(); }
  function tbFrieze(h, d, mt) {   // одно звено фриза «бегущая волна» с завитком и листиком: металл с объёмом (свет сверху-слева, тень снизу-справа)
    const Lu = Math.max(8, Math.round(h * 1.15)), t = document.createElement('canvas'); t.width = Lu; t.height = Math.ceil(h); const q = t.getContext('2d');
    const path = () => {
      q.beginPath(); q.moveTo(0, h * 0.78); q.bezierCurveTo(Lu * 0.28, h * 0.78, Lu * 0.3, h * 0.2, Lu * 0.55, h * 0.2);
      q.arc(Lu * 0.55, h * 0.44, h * 0.24, -Math.PI / 2, Math.PI * 0.75); q.moveTo(Lu * 0.55 + h * 0.12, h * 0.44); q.arc(Lu * 0.55, h * 0.44, h * 0.12, 0, Math.PI * 1.3);
      q.moveTo(Lu * 0.55, h * 0.2); q.bezierCurveTo(Lu * 0.85, h * 0.2, Lu * 0.8, h * 0.78, Lu, h * 0.78);
    };
    const leaf = () => { q.beginPath(); q.moveTo(Lu * 0.06, h * 0.78); q.quadraticCurveTo(Lu * 0.12, h * 0.42, Lu * 0.2, h * 0.5); q.quadraticCurveTo(Lu * 0.16, h * 0.72, Lu * 0.06, h * 0.78); q.closePath(); };
    q.lineCap = 'round'; q.lineJoin = 'round';
    q.translate(0.5 * d, 0.7 * d); q.strokeStyle = 'rgba(0,0,0,.6)'; q.lineWidth = Math.max(1.2, h * 0.14); path(); q.stroke(); q.fillStyle = 'rgba(0,0,0,.5)'; leaf(); q.fill(); q.setTransform(1, 0, 0, 1, 0, 0);
    const g = q.createLinearGradient(0, 0, 0, h); g.addColorStop(0, mt[0]); g.addColorStop(0.45, mt[1]); g.addColorStop(1, mt[2]);
    q.strokeStyle = g; q.lineWidth = Math.max(1, h * 0.11); path(); q.stroke(); q.fillStyle = g; leaf(); q.fill();
    q.translate(-0.3 * d, -0.35 * d); q.strokeStyle = 'rgba(255,255,255,.55)'; q.lineWidth = Math.max(0.5, h * 0.035); path(); q.stroke();
    return t;
  }
  function makeBg(name) {
    const skin = SK[name] || SK.classic; curSkin = name;
    bg = document.createElement('canvas'); bg.width = cv.width; bg.height = cv.height; bg._v = TB.v;
    const c = bg.getContext('2d'), u = S * DPR, W = bg.width, H = bg.height, m = X(0), d = DPR;
    const mt = skin.mt || ['#fff4cc', '#d9b05a', '#7a5218'], mat = skin.mat || [skin.r1, tbMix(skin.r1, skin.r2, 0.5), skin.r2];
    const c1 = skin.c1 || skin.f1, c2 = skin.c2 || skin.f2, R = tbRnd(97 + name.length * 131), art = skin.art || 'gold';
    const metal = (x0, y0, x1, y1) => { const g = c.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, '#fffdf6'); g.addColorStop(0.12, mt[0]); g.addColorStop(0.38, mt[1]); g.addColorStop(0.6, mt[2]); g.addColorStop(0.78, mt[1]); g.addColorStop(0.9, mt[0]); g.addColorStop(0.95, '#dfe7f0'); g.addColorStop(1, mt[2]); return g; };   // тёплый блик, золото, тень-бронза, холодный рефлекс
    const ring = (i) => rr(c, i, i, W - 2 * i, H - 2 * i, Math.max(1, m * 0.45 - i));
    const frameClip = (o, i) => { c.save(); ring(o); c.rect(X(0) - i, Y(0) - i, u + 2 * i, 2 * u + 2 * i); c.clip('evenodd'); };
    const poly = (p) => { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); };
    // полосы борта (доли m от наружного края): профиль 0…0.15, кант 0.17, фриз 0.21…0.5, кант 0.535, метки 0.64, подушка 0.76…1
    const k1 = 0.17 * m, f0 = 0.21 * m, f1 = 0.5 * m, k2 = 0.535 * m, dd = 0.645 * m, ci = 0.76 * m;
    const rails = [   // [трапеция с усовым стыком, градиент поперёк снаружи внутрь, начало полосы, горизонтальный?, матрица (вдоль, вглубь) -> холст]
      [[0, 0, W, 0, W - m, m, m, m], [0, 0, 0, m], 0, 1, [1, 0, 0, 1, 0, 0]],
      [[0, H, W, H, W - m, H - m, m, H - m], [0, H, 0, H - m], H - m, 1, [1, 0, 0, -1, 0, H]],
      [[0, 0, 0, H, m, H - m, m, m], [0, 0, m, 0], 0, 0, [0, 1, 1, 0, 0, 0]],
      [[W, 0, W, H, W - m, H - m, W - m, m], [W, 0, W - m, 0], W - m, 0, [0, 1, -1, 0, W, 0]],
    ];
    const hk = skin.tex === 'lac' ? 0.35 : 1;
    // 1. рама: материал и его фактура, профиль
    let g, cu, cn, ct;
    const steps = [], frameOnly = () => { c.save(); ring(0); c.rect(X(0), Y(0), u, 2 * u); c.clip('evenodd'); };   // сборка по шагам: не дольше ~8 мс за кадр, на слабом телефоне без рывка
    steps.push(() => { g = c.createLinearGradient(0, 0, W * 0.7, H); g.addColorStop(0, mat[0]); g.addColorStop(0.55, mat[1]); g.addColorStop(1, mat[2]); c.fillStyle = g; ring(0); c.rect(X(0), Y(0), u, 2 * u); c.fill('evenodd'); });

    for (const [pl, gd, a0, hor, T] of rails) steps.push(() => {   // каждый борт — отдельный шаг сборки
      frameOnly(); c.save(); poly(pl); c.clip();
      const L = hor ? W : H, pt = (s, q) => (hor ? [s, q] : [q, s]);
      c.save(); c.setTransform(...T);   // дальше рисуем в координатах борта: s — вдоль, t — вглубь от наружного края (0…m)
      if (skin.tex === 'wood') {
        for (let i = 0; i < 5; i++) {   // «пламя» дерева: широкие волнистые полосы
          const t0 = R() * m; c.beginPath();
          for (let s = 0; s <= L + 8 * d; s += 8 * d) { const t = t0 + Math.sin(s / (L * 0.07) + i * 2) * m * 0.08 + Math.sin(s / (L * 0.021) + i) * m * 0.04; s ? c.lineTo(s, t) : c.moveTo(s, t); }
          c.strokeStyle = i % 2 ? skin.wl : skin.wg; c.globalAlpha = 0.12; c.lineWidth = (2 + R() * 5) * d; c.stroke();
        }
        const nl = Math.ceil(m / (2.2 * d)) + 4;
        for (let i = 0; i < nl; i++) {   // волокна разной толщины
          const t0 = R() * m, amp = (0.3 + R()) * d * 1.3, ph = R() * 6.3, fr = (1.5 + R() * 3) / L; c.beginPath();
          for (let s = 0; s <= L + 14 * d; s += 14 * d) { const t = t0 + Math.sin(s * fr * 6.283 + ph) * amp + Math.sin(s * fr * 21 + ph * 2) * amp * 0.25; s ? c.lineTo(s, t) : c.moveTo(s, t); }
          c.strokeStyle = R() < 0.25 ? skin.wl : skin.wg; c.globalAlpha = 0.1 + R() * 0.2; c.lineWidth = (0.3 + R() * 1.1) * d; c.stroke();
        }
        c.beginPath();   // поры: короткие тёмные чёрточки вдоль волокна
        for (let i = 0; i < L / (2.5 * d); i++) { const s = R() * L, t = R() * m; c.moveTo(s, t); c.lineTo(s + (1 + R() * 2) * d, t); }
        c.strokeStyle = skin.wg; c.globalAlpha = 0.35; c.lineWidth = 0.5 * d; c.stroke();
        for (let i = 0; i < Math.ceil(L / (90 * d)); i++) {   // свили
          const s = R() * L, t = m * (0.25 + R() * 0.5), rx = (5 + R() * 7) * d, ry = (1.2 + R() * 1.3) * d;
          for (let j = 1; j <= 3; j++) { c.beginPath(); c.ellipse(s, t, rx * j * 0.6, ry * j, 0, 0, 7); c.strokeStyle = skin.wg; c.globalAlpha = 0.22; c.lineWidth = 0.5 * d; c.stroke(); }
        }
      } else if (skin.tex === 'marble') {
        for (let i = 0; i < 2 + Math.ceil(L / (90 * d)); i++) {   // прожилки: диагональные, с ответвлениями
          let s = R() * L, t = R() * m * 0.3; const dir = R() < 0.5 ? 1 : -1; c.beginPath(); c.moveTo(s, t);
          for (let j = 0; j < 12; j++) { s += dir * (2 + R() * 5) * d; t += (0.5 + R()) * m * 0.08; c.lineTo(s + (R() - 0.5) * 2 * d, t); }
          c.strokeStyle = skin.wg; c.globalAlpha = 0.08 + R() * 0.06; c.lineWidth = (2 + R() * 2.5) * d; c.stroke(); c.globalAlpha = 0.16; c.lineWidth = 0.6 * d; c.stroke();   // мягкая размытая прожилка с тонкой серединой
          c.strokeStyle = skin.wl; c.globalAlpha = 0.5; c.lineWidth = 0.4 * d; c.translate(-0.6 * d, -0.6 * d); c.stroke(); c.translate(0.6 * d, 0.6 * d);
        }
      } else if (skin.tex === 'ice') {
        g = c.createLinearGradient(0, 0, 0, m); g.addColorStop(0, 'rgba(255,255,255,.25)'); g.addColorStop(0.55, 'rgba(120,170,215,.12)'); g.addColorStop(1, 'rgba(40,90,150,.35)');   // глубина льда к сукну
        c.fillStyle = g; c.fillRect(0, 0, L, m);
        g = c.createLinearGradient(0, 0, L, 0); for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, ['rgba(255,180,230,.35)', 'rgba(150,215,255,.38)', 'rgba(195,255,230,.3)'][i % 3]);
        c.fillStyle = g; c.fillRect(0, 0.5 * m, L, 0.12 * m);   // перламутровый перелив — тонкой полосой вдоль блика
        c.beginPath();   // сколы и трещинки
        for (let i = 0; i < L / (25 * d); i++) { let s = R() * L, t = R() * m * 0.9; c.moveTo(s, t); for (let j = 0; j < 4; j++) { s += (R() - 0.5) * 6 * d; t += (R() - 0.3) * 3 * d; c.lineTo(s, t); } }
        c.strokeStyle = '#ffffff'; c.globalAlpha = 0.6; c.lineWidth = 0.45 * d; c.stroke();
      } else {   // чёрный лак: глубина, золотая пыль, одно длинное отражение
        g = c.createLinearGradient(0, 0, 0, m); g.addColorStop(0, 'rgba(60,60,90,.35)'); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.4)'); c.fillStyle = g; c.fillRect(0, 0, L, m);
        c.fillStyle = mt[0]; for (let i = 0; i < L / (6 * d); i++) { c.globalAlpha = 0.15 + R() * 0.35; c.fillRect(R() * L, R() * m, 0.6 * d, 0.6 * d); }
      }
      c.globalAlpha = 1;
      g = c.createLinearGradient(0, 0, L, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.3, 'rgba(255,255,255,.35)'); g.addColorStop(0.55, 'rgba(255,255,255,.1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.strokeStyle = g; c.lineWidth = 1.3 * d; c.beginPath(); c.moveTo(0, 0.58 * m); c.lineTo(L, 0.58 * m); c.stroke();   // длинный блик люстры на гребне у меток
      g = c.createLinearGradient(0, 0, 0, m);   // ступенчатый профиль: кромка, фаска, ступень, выкружка, тень к подушке
      g.addColorStop(0, 'rgba(0,0,0,.75)'); g.addColorStop(0.03, 'rgba(255,255,255,' + 0.3 * hk + ')'); g.addColorStop(0.06, 'rgba(0,0,0,.45)'); g.addColorStop(0.09, 'rgba(255,255,255,' + 0.2 * hk + ')');
      g.addColorStop(0.13, 'rgba(0,0,0,.4)'); g.addColorStop(0.17, 'rgba(0,0,0,.1)'); g.addColorStop(0.55, 'rgba(255,255,255,' + 0.08 * hk + ')'); g.addColorStop(0.7, 'rgba(0,0,0,.05)'); g.addColorStop(0.76, 'rgba(0,0,0,.35)'); g.addColorStop(1, 'rgba(0,0,0,.35)');
      c.fillStyle = g; c.fillRect(0, 0, L, m);
      c.restore(); c.restore(); c.restore();
    });
    steps.push(() => { frameOnly();
    g = c.createLinearGradient(0, 0, W, H * 0.5); g.addColorStop(0, 'rgba(255,255,255,' + 0.1 * hk + ')'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,.03)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.restore(); });
    // 2. наружный край: тонкий золотой кант по периметру и фаска (светлая сверху-слева, тёмная снизу-справа)
    steps.push(() => {
    c.lineWidth = Math.max(1.5, 0.03 * m); c.strokeStyle = metal(0, 0, W, H); ring(0.075 * m); c.stroke();
    c.lineWidth = Math.max(0.6, 0.012 * m); c.strokeStyle = 'rgba(255,255,255,.18)'; c.beginPath(); c.moveTo(m * 0.45, 0.6 * d); c.lineTo(W - m * 0.45, 0.6 * d); c.moveTo(0.6 * d, m * 0.45); c.lineTo(0.6 * d, H - m * 0.45); c.stroke();
    c.strokeStyle = 'rgba(0,0,0,.65)'; c.beginPath(); c.moveTo(m * 0.45, H - 0.6 * d); c.lineTo(W - m * 0.45, H - 0.6 * d); c.moveTo(W - 0.6 * d, m * 0.45); c.lineTo(W - 0.6 * d, H - m * 0.45); c.stroke();
    });
    // 3. канты и рельефный фриз по всей длине бортов
    steps.push(() => {
    for (const [i, w] of [[k1, 0.03], [k2, 0.03]]) {
      c.lineWidth = Math.max(1, w * m); c.strokeStyle = metal(0, 0, W * 0.5, H * 0.5); ring(i); c.stroke();
      c.lineWidth = Math.max(0.5, w * m * 0.35); c.strokeStyle = 'rgba(255,255,255,.6)'; ring(i - w * m * 0.3); c.stroke();
    }
    {
      const tile = tbFrieze(f1 - f0, d, mt);
      for (const [pl, , , hor, T] of rails) {
        c.save(); poly(pl); c.clip(); c.setTransform(T[0], T[1], T[2], T[3], T[4] + (T[2] * f0), T[5] + (T[3] * f0));
        const L = hor ? W : H; if (!hor) { c.restore(); continue; }   // длинные борта — чистое дерево/лак с метками, фриз только на коротких
        c.globalAlpha = 1; for (let s = m * 0.4; s < L - m * 0.4; s += tile.width) c.drawImage(tile, s, 0); c.globalAlpha = 1;   // на длинных бортах фриз тише — видно дерево
        c.restore();
      }
    }
    });
    // 4. бортик-подушка: тёмный паз, скат на ступень темнее сукна, светлая грань, узкая тень на поле
    steps.push(() => {
    cu = [tbMix(c2, '#000000', 0.6), tbMix(c2, '#000000', 0.2), tbMix(c1, c2, 0.45)];
    for (const [pl, gd] of [
      [[ci, ci, W - ci, ci, W - m, m, m, m], [0, ci, 0, m]], [[ci, H - ci, W - ci, H - ci, W - m, H - m, m, H - m], [0, H - ci, 0, H - m]],
      [[ci, ci, ci, H - ci, m, H - m, m, m], [ci, 0, m, 0]], [[W - ci, ci, W - ci, H - ci, W - m, H - m, W - m, m], [W - ci, 0, W - m, 0]],
    ]) { g = c.createLinearGradient(gd[0], gd[1], gd[2], gd[3]); g.addColorStop(0, cu[0]); g.addColorStop(0.5, cu[1]); g.addColorStop(0.82, cu[2]); g.addColorStop(1, cu[1]); c.fillStyle = g; poly(pl); c.fill(); }
    c.strokeStyle = 'rgba(0,0,0,.65)'; c.lineWidth = Math.max(1, 0.03 * m); c.strokeRect(ci, ci, W - 2 * ci, H - 2 * ci);
    c.strokeStyle = 'rgba(255,255,255,.28)'; c.lineWidth = Math.max(0.8, 0.02 * m); const nz = m - 0.045 * m; c.strokeRect(nz, nz, W - 2 * nz, H - 2 * nz);
    });
    // 5. сукно: цвет, свет лампы, виньетка (плавное — в холсте 1/4, растягивается), ворс
    steps.unshift(() => {   // сукно — первым шагом
    {
      const lo = document.createElement('canvas'); lo.width = Math.max(8, Math.ceil(u / 4)); lo.height = Math.max(16, Math.ceil(u / 2)); const q = lo.getContext('2d'), w = lo.width, h = lo.height;
      g = q.createRadialGradient(w / 2, h / 2, w * 0.1, w / 2, h / 2, w * 1.25); g.addColorStop(0, c1); g.addColorStop(0.6, tbMix(c1, c2, 0.3)); g.addColorStop(1, c2); q.fillStyle = g; q.fillRect(0, 0, w, h);
      q.translate(w / 2, h / 2); q.scale(1, 2.1);
      g = q.createRadialGradient(0, 0, 0, 0, 0, w * 0.58); g.addColorStop(0, 'rgba(255,214,160,.2)'); g.addColorStop(0.55, 'rgba(255,200,140,.08)'); g.addColorStop(1, 'rgba(255,200,140,0)');   // тёплый свет свечей q.fillStyle = g; q.fillRect(-w, -w, 2 * w, 2 * w);
      g = q.createRadialGradient(0, 0, w * 0.36, 0, 0, w * 0.82); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.12)'); q.fillStyle = g; q.fillRect(-w, -w, 2 * w, 2 * w);
      c.drawImage(lo, X(0), Y(0), u, 2 * u);
    }
    c.save(); c.beginPath(); c.rect(X(0), Y(0), u, 2 * u); c.clip();
    c.globalAlpha = skin.fa || 0.3; c.fillStyle = c.createPattern(tbFelt(), 'repeat'); c.fillRect(X(0), Y(0), u, 2 * u); c.globalAlpha = 1;
    if (skin.stars) {   // звёздная пыль: мелкая полоса «млечного пути» по диагонали, две звезды с бликом у бортов
      const Rs = tbRnd(4242);
      for (let i = 0; i < 45; i++) { const fx = Rs(), x = X(fx < 0.5 ? fx * 0.36 : 0.64 + (fx - 0.5) * 0.72), y = Y(Rs() * 2), rs = (0.5 + Rs() * 0.5) * d; c.globalAlpha = 0.35 + Rs() * 0.3; c.fillStyle = '#ffffff'; c.beginPath(); c.arc(x, y, rs, 0, 7); c.fill(); }
      if (0) for (const [fx, fy] of [[0.15, 0.3], [0.85, 0.95], [0.2, 1.75]]) { const x = X(fx), y = Y(fy); g = c.createRadialGradient(x, y, 0, x, y, 4 * d); g.addColorStop(0, 'rgba(255,255,255,.7)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.globalAlpha = 1; c.fillStyle = g; c.fillRect(x - 4 * d, y - 4 * d, 8 * d, 8 * d); }   // три мерцающие звезды у бортов   // разреженная пыль по всему полю
      for (let i = 0; i < 60; i++) { const t = Rs(), x = X(0.08 + t * 0.84 + (Rs() - 0.5) * 0.22), y = Y(0.1 + t * 1.8 + (Rs() - 0.5) * 0.3), r = (0.15 + Rs() * 0.3) * d; c.globalAlpha = 0.06 + Rs() * 0.25; c.fillStyle = Rs() < 0.3 ? mt[0] : '#ffffff'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
      c.strokeStyle = '#ffffff'; c.lineWidth = 0.5 * d;
      if (0) for (const [fx, fy] of [[0.1, 0.42], [0.9, 1.62]]) { const x = X(fx), y = Y(fy), s = 2.2 * d; c.globalAlpha = 0.3; c.beginPath(); c.moveTo(x - s, y); c.lineTo(x + s, y); c.moveTo(x, y - s); c.lineTo(x, y + s); c.stroke(); c.globalAlpha = 0.5; c.fillStyle = '#ffffff'; c.beginPath(); c.arc(x, y, 0.6 * d, 0, 7); c.fill(); }
      c.globalAlpha = 1;
    }
    const sd = 0.04 * u;
    for (const [x0, y0, x1, y1, rx, ry, rw, rh] of [[0, Y(0), 0, Y(0) + sd, X(0), Y(0), u, sd], [0, Y(2), 0, Y(2) - sd, X(0), Y(2) - sd, u, sd], [X(0), 0, X(0) + sd, 0, X(0), Y(0), sd, 2 * u], [X(1), 0, X(1) - sd, 0, X(1) - sd, Y(0), sd, 2 * u]]) {
      g = c.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, 'rgba(0,0,0,.4)'); g.addColorStop(0.35, 'rgba(0,0,0,.14)'); g.addColorStop(1, 'rgba(0,0,0,0)');   // мягкая тень от бортика c.fillStyle = g; c.fillRect(rx, ry, rw, rh);
    }
        c.restore();
    c.strokeStyle = 'rgba(255,255,255,.1)'; c.lineWidth = 0.8 * d; c.beginPath(); c.moveTo(X(0.03), Y(P.CUE0[1])); c.lineTo(X(0.97), Y(P.CUE0[1])); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.22)'; c.beginPath(); c.arc(X(0.5), Y(0.56), 1.6 * d, 0, 7); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.12)'; c.beginPath(); c.arc(X(0.5), Y(0.56), 3.6 * d, 0, 7); c.stroke();
    });
    // 6. медальон: тиснёное сердце (без колец — кольцо спорило с «призрачным шаром» прицела), 0.06
    steps.push(() => {
    {
      const mr = 0.15 * u, md = document.createElement('canvas'); md.width = md.height = Math.ceil(mr * 2.7); const q = md.getContext('2d'), o = md.width / 2;
      const pic = (col) => { q.clearRect(0, 0, md.width, md.height); q.fillStyle = col; tbHeart(q, o, o + mr * 0.18, mr * 0.7); q.fill(); };   // заполненный силуэт сердца
      pic(tbMix(c2, '#000000', 0.5)); c.globalAlpha = 0.075; c.drawImage(md, X(0.5) - o + 0.5 * d, Y(1) - o + 0.5 * d);
      pic(tbMix(c1, '#ffffff', 0.45)); c.drawImage(md, X(0.5) - o - 0.5 * d, Y(1) - o - 0.5 * d); c.globalAlpha = 1;
    }
    });
    // 8. резные угловые накладки и картуши по центру коротких бортов (картинки из Flow; пока не догрузились — картуш кодом)
    steps.push(() => {
    cn = tbArt('corner-' + art); ct = tbArt('cartouche-' + art);
    frameClip(0.05 * m, m - ci);
    if (cn) {
      const af = { gold: 0.22, silver: 0.19, rose: 0.13 }[art] || 0.2, cs = Math.min((0.7 * m) / af, 2.7 * m), sh = (cs * cn.naturalHeight) / cn.naturalWidth, o = 0.07 * m;
      const sil = document.createElement('canvas'); sil.width = Math.ceil(cs); sil.height = Math.ceil(sh); const sq = sil.getContext('2d'); sq.drawImage(cn, 0, 0, cs, sh); sq.globalCompositeOperation = 'source-in'; sq.fillStyle = '#000'; sq.fillRect(0, 0, sil.width, sil.height);   // тёмная подложка: рельеф отделяется от светлого борта
      for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { c.save(); c.translate(sx > 0 ? o : W - o, sy > 0 ? o : H - o); c.scale(sx, sy); c.globalAlpha = art === 'gold' ? 0.55 : 0.85; c.drawImage(sil, 0.9 * d, 1.1 * d); c.globalAlpha = 1; c.drawImage(cn, 0, 0, cs, sh); c.restore(); }
    }
    for (const top of [1, 0]) {
      const x = X(0.5), y = top ? (k1 + k2) / 2 : H - (k1 + k2) / 2;
      if (ct) {
        let cw = 0.62 * m, cl = (cw * ct.naturalHeight) / ct.naturalWidth; if (cl > 0.4 * u) { cl = 0.4 * u; cw = (cl * ct.naturalWidth) / ct.naturalHeight; }
        c.fillStyle = mat[1]; c.globalAlpha = 0.85; c.fillRect(x - cl / 2, y - cw * 0.42, cl, cw * 0.84); c.globalAlpha = 1;   // фриз под картушем закрыт подложкой из материала
        c.save(); c.translate(x, y); c.rotate(top ? Math.PI / 2 : -Math.PI / 2); c.drawImage(ct, -cw / 2, -cl / 2, cw, cl); c.restore();
        continue;
      }
      const hw = 0.12 * u, hh = 0.3 * m, sh = (k, ox, oy) => { c.beginPath(); c.moveTo(x - hw * k + ox, y + oy); c.lineTo(x + ox, y - hh * k + oy); c.lineTo(x + hw * k + ox, y + oy); c.lineTo(x + ox, y + hh * k + oy); c.closePath(); };
      c.fillStyle = 'rgba(0,0,0,.45)'; sh(1, 0.5 * d, 1 * d); c.fill();
      c.fillStyle = metal(x - hw, y - hh, x + hw, y + hh); sh(1, 0, 0); c.fill();
      c.lineWidth = Math.max(0.6, 0.5 * d); c.strokeStyle = 'rgba(0,0,0,.5)'; sh(1, 0, 0); c.stroke(); sh(0.72, 0, 0); c.stroke();
      g = c.createLinearGradient(x - hw * 0.6, y, x + hw * 0.6, y); g.addColorStop(0, '#e8e4e0'); g.addColorStop(0.5, skin.pl || '#f3e6f0'); g.addColorStop(1, '#ffffff');
      c.fillStyle = g; sh(0.55, 0, 0); c.fill(); c.fillStyle = mt[2]; heart(c, x, y + hh * 0.06, hh * 0.32);
    }
    c.restore();
    });
    // 7. перламутровые метки в металлической оправе
    steps.push(() => {
    const dmd = (x, y, hor, k) => {
      for (const [sc, fill] of [[1, 0], [0.62, 1]]) {
        const ax = (hor ? 0.17 : 0.085) * m * k * sc, ay = (hor ? 0.085 : 0.17) * m * k * sc;
        c.beginPath(); c.moveTo(x - ax, y); c.lineTo(x, y - ay); c.lineTo(x + ax, y); c.lineTo(x, y + ay); c.closePath();
        if (!fill) { c.fillStyle = metal(x - ax, y - ay, x + ax, y + ay); c.fill(); c.lineWidth = Math.max(0.5, 0.5 * d); c.strokeStyle = 'rgba(0,0,0,.55)'; c.stroke(); }
        else { g = c.createLinearGradient(x - ax, y - ay, x + ax, y + ay); g.addColorStop(0, mt[0]); g.addColorStop(0.45, tbMix(skin.pl || '#f3e6f0', mt[1], 0.45)); g.addColorStop(0.75, tbMix('#cfe0ea', mt[1], 0.5)); g.addColorStop(1, mt[0]); c.fillStyle = g; c.fill(); }   // перламутр в тон металла, не спорит с шарами
      }
    };
    for (const f of [0.25, 0.75]) { dmd(X(f), dd, 1, 1); dmd(X(f), H - dd, 1, 1); }
    for (const f of [0.25, 0.5, 0.75, 1.25, 1.5, 1.75]) { dmd(dd, Y(f), 0, 1); dmd(W - dd, Y(f), 0, 1); }
    });
    // 9. накладки луз — только на раме, снаружи от бортика: у средних — одна цельная литая подкова, у угловых — тонкий приглушённый полумесяц под резной накладкой
    steps.push(() => {
    frameClip(0.05 * m, m - ci);
    if (ct) for (const p of P.PK) if (p[1] === 1) {   // у средних луз — литой картуш из Flow во всю глубину рамы: обнимает вырез и заполняет длинный борт
      const x = p[0] ? W - (0.08 * m + ci) / 2 : (0.08 * m + ci) / 2, y = Y(1); let cw = ci - 0.1 * m, cl = (cw * ct.naturalHeight) / ct.naturalWidth; if (cl > 0.6 * u) { cl = 0.6 * u; cw = (cl * ct.naturalWidth) / ct.naturalHeight; }
      const sil = document.createElement('canvas'); sil.width = Math.ceil(cw); sil.height = Math.ceil(cl); const sq = sil.getContext('2d'); sq.drawImage(ct, 0, 0, cw, cl); sq.globalCompositeOperation = 'source-in'; sq.fillStyle = '#000'; sq.fillRect(0, 0, sil.width, sil.height);
      c.globalAlpha = 0.6; c.drawImage(sil, x - cw / 2 + 0.9 * d, y - cl / 2 + 1.1 * d); c.globalAlpha = 1; c.drawImage(ct, x - cw / 2, y - cl / 2, cw, cl);
    }
    for (const p of P.PK) {
      const r = p[2] * u * 0.92, px = X(p[0]), py = Y(p[1]), side = p[1] === 1, e = side ? r * 1.35 : r * 1.35;
      if (side) {   // TMH-TABLE: средняя — крупная почти полная круглая литая чашка вокруг утопленного зева: объём, бусины, гравировка, тень внутрь
        const si = tbArt('side-' + art);   // TMH-TABLE-P4: литая чашка из Flow; пока не загрузилась — рисунок кодом ниже
        if (si) continue;   // чашку рисуем позже, в шаге луз — поверх тёплого света, чтобы металл скина не желтел

        const hx = px + (p[0] ? 1 : -1) * TB_SIDE * m, E = 0.33 * m, rz = r * TB_RZ, PL = E + 0.13 * m;   // TMH-TABLE-P3: чашка + заметная гладкая площадка, всё внутри рамы   // чашка целиком в раме, без среза по внешней кромке
        c.fillStyle = 'rgba(0,0,0,.55)'; c.beginPath(); c.arc(hx + 0.6 * d, py + 1.2 * d, E + 2.2 * d, 0, 7); c.fill();   // выборка в дереве: тёмный паз вокруг оправы
        g = c.createRadialGradient(hx - E * 0.3, py - E * 0.3, 0, hx, py, PL); g.addColorStop(0, tbMix(mat[1], '#000000', 0.1)); g.addColorStop(1, tbMix(mat[2], '#000000', 0.25));   // TMH-TABLE-P3: площадка темнее рамы: гладкая площадка из материала рамы под чашкой — орнамент упирается в неё
        c.fillStyle = g; c.beginPath(); c.arc(hx, py, PL, 0, 7); c.fill();
        c.lineWidth = Math.max(0.8, 0.8 * d); c.strokeStyle = 'rgba(0,0,0,.45)'; c.stroke(); c.strokeStyle = 'rgba(255,255,255,.22)'; c.beginPath(); c.arc(hx, py, PL - 1.2 * d, Math.PI * 0.95, Math.PI * 1.55); c.stroke();
        c.fillStyle = 'rgba(0,0,0,.45)'; c.beginPath(); c.arc(hx, py, E + 1.6 * d, 0, 7); c.fill();   // посадочная щель
        c.fillStyle = metal(hx - E, py - E, hx + E, py + E); c.beginPath(); c.arc(hx, py, E, 0, 7); c.fill();
        if (art === 'rose') { c.fillStyle = 'rgba(214,120,96,.3)'; c.fill(); }   // TMH-TABLE-P2: rose — тёплое розовое золото, а не сталь
        g = c.createRadialGradient(hx - E * 0.35, py - E * 0.4, 0, hx, py, E); g.addColorStop(0, 'rgba(255,255,255,.28)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.3)'); c.fillStyle = g; c.fill();   // объём чашки
        c.lineWidth = Math.max(1.2, 1.2 * d); c.strokeStyle = 'rgba(0,0,0,.65)'; c.beginPath(); c.arc(hx, py, E - 0.5 * d, 0, 7); c.stroke();   // тонкая тёмная щель — чашка сидит в выборке
        if (skin.tex === 'ice' || skin.tex === 'marble') { c.lineWidth = Math.max(2, 2.6 * d); c.strokeStyle = 'rgba(25,15,20,.85)';   // TMH-TABLE-P3: чёткий тёмный зазор
          c.beginPath(); c.arc(hx, py, E + 0.9 * d, 0, 7); c.stroke(); }   // на светлой раме металл отделён тёмным ободком
        c.strokeStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.arc(hx, py, E - 1.4 * d, Math.PI * 0.9, Math.PI * 1.6); c.stroke();
        for (const [k, a] of [[0.86, 0.45], [0.58, 0.4]]) { c.strokeStyle = 'rgba(0,0,0,' + a + ')'; c.beginPath(); c.arc(hx, py, E * k, 0, 7); c.stroke(); c.strokeStyle = 'rgba(255,255,255,.45)'; c.beginPath(); c.arc(hx + 0.4 * d, py + 0.5 * d, E * k, 0, 7); c.stroke(); }
        c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); for (let i = 0; i < 28; i++) { const t = (i / 28) * 6.283, x = hx + Math.cos(t) * E * 0.72, y = py + Math.sin(t) * E * 0.72; c.moveTo(x + 0.6 * d, y); c.arc(x, y, 0.6 * d, 0, 7); } c.fill();   // бусины
        c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); for (let i = 0; i < 28; i++) { const t = (i / 28) * 6.283, x = hx + Math.cos(t) * E * 0.72 - 0.3 * d, y = py + Math.sin(t) * E * 0.72 - 0.3 * d; c.moveTo(x + 0.3 * d, y); c.arc(x, y, 0.3 * d, 0, 7); } c.fill();
        g = c.createRadialGradient(hx, py, rz, hx, py, rz * 1.35); g.addColorStop(0, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.beginPath(); c.arc(hx, py, rz * 1.35, 0, 7); c.fill();   // тень внутрь к зеву
        continue;
      }
      c.fillStyle = 'rgba(0,0,0,.45)'; c.beginPath(); c.arc(px + 0.6 * d, py + 1.3 * d, e + 0.5 * d, 0, 7); c.fill();
      c.fillStyle = metal(px - e, py - e, px + e, py + e); c.beginPath(); c.arc(px, py, e, 0, 7); c.fill();
      c.lineWidth = Math.max(0.6, 0.6 * d); c.strokeStyle = 'rgba(0,0,0,.45)'; c.beginPath(); c.arc(px, py, e - 0.4 * d, 0, 7); c.stroke();
      c.strokeStyle = 'rgba(0,0,0,.38)'; c.beginPath(); c.arc(px, py, r * 1.12, 0, 7); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.arc(px + 0.4 * d, py + 0.5 * d, r * 1.12, 0, 7); c.stroke();
      if (side) {   // гравировка подковы: второе кольцо, бусины, косая насечка
        c.strokeStyle = 'rgba(0,0,0,.38)'; c.beginPath(); c.arc(px, py, r * 1.5, 0, 7); c.stroke(); c.strokeStyle = 'rgba(255,255,255,.45)'; c.beginPath(); c.arc(px + 0.4 * d, py + 0.5 * d, r * 1.5, 0, 7); c.stroke();
        if (0) c.fillStyle = 'rgba(0,0,0,.32)'; if (0) for (let i = 0; i < 30; i++) { const t = (i / 30) * 6.283, x = px + Math.cos(t) * r * 1.65, y = py + Math.sin(t) * r * 1.65; c.moveTo(x + 0.55 * d, y); c.arc(x, y, 0.55 * d, 0, 7); } c.fill();
        c.beginPath(); for (let i = 0; i < 24; i++) { const t = (i / 24) * 6.283; c.moveTo(px + Math.cos(t) * r * 1.16, py + Math.sin(t) * r * 1.16); c.lineTo(px + Math.cos(t + 0.12) * r * 1.45, py + Math.sin(t + 0.12) * r * 1.45); }
        c.strokeStyle = 'rgba(0,0,0,.28)'; c.stroke();
      }
    }
    c.restore();
    });
    steps.push(() => {   // тёплый свет свечей по краям стола (только на нарисованном)
      c.save(); c.globalCompositeOperation = 'source-atop'; g = c.createLinearGradient(0, 0, W, 0); g.addColorStop(0, 'rgba(255,165,80,.16)'); g.addColorStop(0.22, 'rgba(255,165,80,0)'); g.addColorStop(0.78, 'rgba(255,165,80,0)'); g.addColorStop(1, 'rgba(255,165,80,.16)'); c.fillStyle = g; c.fillRect(0, 0, W, H); c.restore();
    });
    steps.push(() => {   // сами лузы: зев за кромкой сукна, губки бортика к полю, мягкий провал на сукне — без металла и колец на поле
    const D = m - ci, cloth = () => { c.beginPath(); c.rect(0, 0, W, H); c.rect(X(0), Y(0), u, 2 * u); };
    for (const p of P.PK) {
      const r = p[2] * u * 0.92, px = X(p[0]), py = Y(p[1]), side = p[1] === 1, sx = p[0] ? -1 : 1, sy = p[1] === 0 ? 1 : -1;
      if (side) {   // TMH-TABLE: средняя луза утоплена в раму
        const X0 = px, hx = tbSideImg(curSkin) ? px - sx * D : px - sx * TB_SIDE * m,   // при картинке проход только сквозь бортик, дальше — чаша картинки
          rz = r * (tbSideImg(curSkin) ? TB_RZ_IMG : TB_RZ), hw = rz * 1.05, jr = 0.08 * m;   // TMH-TABLE-P4   // TMH-TABLE-P3: зев по TB_RZ   // на сукне ничего не рисуем — кромка сукна прямая, к полю только вырез в бортике
        const hp = P.R * u * 1.25, hwM = hp + 0.2 * m, rb = hp + 0.08 * m;   // TMH-TABLE-P3: узкий проход (шар + запас), широкие губки у сукна, к чашке уже
        g = c.createLinearGradient(X0, 0, hx, 0); g.addColorStop(0, tbMix(c2, '#000000', 0.35)); g.addColorStop(0.5, tbMix(c2, '#000000', 0.75)); g.addColorStop(1, tbSideImg(curSkin) ? '#24100e' : '#000');   // пол прохода темнеет к зеву; при картинке — в тон кожаной чаши (TMH-TABLE-P4)
        c.fillStyle = g; c.fillRect(Math.min(X0, hx), py - hp, Math.abs(X0 - hx), 2 * hp);
        for (const q of [-1, 1]) {
          g = c.createLinearGradient(0, py + q * hp, 0, py + q * (hp - 0.09 * m)); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(Math.min(X0, hx), Math.min(py + q * hp, py + q * (hp - 0.09 * m)), Math.abs(X0 - hx), 0.09 * m);   // тень от губок в проходе
        }
        for (const q of [-1, 1]) {   // губка бортика: скошенный торец цветом сукна, скруглённый нос, свет на верхней грани, тень у прохода
          const A = [X0, py + q * hwM], Bk = [X0 - sx * D, py + q * rb], Ci = [X0 - sx * D, py + q * hp], Di = [X0 - sx * 0.04 * m, py + q * hp];
          g = c.createLinearGradient(0, py + q * hwM, 0, py + q * hp); g.addColorStop(0, cu[2]); g.addColorStop(0.5, cu[1]); g.addColorStop(1, cu[0]);   // TMH-TABLE-P4: губки тоном бортика
          c.fillStyle = g; c.beginPath(); c.moveTo(...A); c.lineTo(...Bk); c.lineTo(...Ci); c.lineTo(...Di); c.quadraticCurveTo(X0, py + q * hp, X0, py + q * (hp + 0.05 * m)); c.closePath(); c.fill();
          c.lineCap = 'round'; c.lineWidth = Math.max(1, 1.1 * d); c.strokeStyle = tbSideImg(curSkin) ? 'rgba(255,255,255,.1)' : 'rgba(255,255,255,.26)'; c.beginPath(); c.moveTo(...A); c.lineTo(...Bk); c.stroke();   // свет по верхней грани (TMH-TABLE-P4: мягче, при картинке почти без канта)
          c.lineWidth = Math.max(0.8, 0.8 * d); c.strokeStyle = 'rgba(0,0,0,.5)'; c.beginPath(); c.moveTo(...Di); c.lineTo(...Ci); c.stroke(); c.lineCap = 'butt';   // тень у прохода
          c.strokeStyle = tbSideImg(curSkin) ? 'rgba(255,255,255,0)' : 'rgba(255,255,255,.22)'; c.beginPath(); c.moveTo(X0 - sx * 0.04 * m, py + q * (hp - 1.2 * d)); c.lineTo(hx, py + q * (hp - 1.2 * d)); c.stroke();   // тонкий блик на кромке прохода
        }        if (tbSideImg(curSkin)) {   // TMH-TABLE-P4: чаша и зев — картинкой (обрезана по раме, сердце наружу); бортик отбрасывает тень на срез — кольцо уходит под него
          const si = tbSideImg(curSkin), cx0 = px - sx * TB_SIDE_IMG * m, R0 = (r * TB_RZ_IMG) / TB_IMG_K; frameClip(0.05 * m, D); c.save(); c.translate(cx0, py); c.rotate(p[0] ? Math.PI / 2 : -Math.PI / 2);
          c.fillStyle = 'rgba(0,0,0,.5)'; c.beginPath(); c.arc(0.8 * d, -1.2 * d, R0 * 0.97, 0, 7); c.fill(); c.drawImage(si, -R0, -R0, 2 * R0, 2 * R0);
          const rc = R0 * TB_IMG_K; g = c.createRadialGradient(0, 0, 0, 0, 0, rc); g.addColorStop(0, 'rgba(8,3,3,.78)'); g.addColorStop(0.7, 'rgba(8,3,3,.45)'); g.addColorStop(1, 'rgba(8,3,3,0)'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, rc, 0, 7); c.fill();   // глубина чаши: блик-«шар» в центре гасим
          c.restore(); c.restore();
          const xb = X0 - sx * D, R1 = R0; g = c.createLinearGradient(xb, 0, xb - sx * 0.09 * m, 0); g.addColorStop(0, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,0)');
          c.fillStyle = g; c.fillRect(Math.min(xb, xb - sx * 0.09 * m), py - R1, 0.09 * m, 2 * R1); continue;
        }
        c.save(); cloth(); c.clip('evenodd');   // зев глубоко в раме внутри чашки: кожа, сетка, тень
        g = c.createRadialGradient(hx + sx * rz * 0.25, py, rz * 0.1, hx, py, rz); g.addColorStop(0, '#1a0f0a'); g.addColorStop(0.5, '#060302'); g.addColorStop(1, '#000');   // колодец: самое тёмное — у дальней стенки в раме
        c.fillStyle = g; c.beginPath(); c.arc(hx, py, rz, 0, 7); c.fill();
        c.beginPath(); c.arc(hx, py, rz, 0, 7); c.clip();
        c.strokeStyle = 'rgba(170,125,90,.1)'; c.lineWidth = Math.max(0.5, 0.5 * d); c.beginPath();
        for (let k = -4; k <= 4; k++) { const o = k * rz * 0.32; c.moveTo(hx + o - rz, py - rz); c.lineTo(hx + o + rz, py + rz); c.moveTo(hx + o + rz, py - rz); c.lineTo(hx + o - rz, py + rz); }
        c.stroke();
        g = c.createRadialGradient(hx, py + rz * 0.1, 0, hx, py, rz * 0.95); g.addColorStop(0, 'rgba(0,0,0,.92)'); g.addColorStop(0.55, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(hx - rz, py - rz, 2 * rz, 2 * rz);
        g = c.createLinearGradient(0, py - rz, 0, py); g.addColorStop(0, 'rgba(0,0,0,.65)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(hx - rz, py - rz, 2 * rz, rz);
        g = c.createRadialGradient(hx, py, rz * 0.6, hx, py, rz); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.7, 'rgba(0,0,0,.5)'); g.addColorStop(1, tbMix(mt[2], '#000000', 0.3));   // внутренняя стенка чашки: из металла в темноту c.fillStyle = g; c.fillRect(hx - rz, py - rz, 2 * rz, 2 * rz);   // TMH-TABLE-P3: тень от края чашки на внутреннюю стенку
        c.lineWidth = Math.max(1.2, 1.4 * d); c.strokeStyle = 'rgba(255,225,190,.32)'; c.beginPath(); c.arc(hx, py, rz * 0.84, p[0] ? -Math.PI * 0.4 : Math.PI * 0.6, p[0] ? Math.PI * 0.4 : Math.PI * 1.4); c.stroke();   // отражение на дальней стенке
        c.restore();
        frameClip(0.05 * m, D);   // литая кромка зева
        const fa2 = p[0] ? Math.PI : 0;   // литая кромка — подковой, со стороны поля открыта
        c.lineWidth = Math.max(1.2, 1.6 * d); c.strokeStyle = metal(hx - rz, py - rz, hx + rz, py + rz); c.beginPath(); c.arc(hx, py, rz + 0.9 * d, fa2 + 1.4, fa2 + Math.PI * 2 - 1.4); c.stroke();
        c.lineWidth = Math.max(1, 1.2 * d); c.strokeStyle = 'rgba(0,0,0,.75)'; c.beginPath(); c.arc(hx, py, rz, fa2 + 1.4, fa2 + Math.PI * 2 - 1.4); c.stroke();
        c.restore();
        continue;
      }
      const jaws = side ? [[0, -1, -sx, 0], [0, 1, -sx, 0]] : [];   // у угловых бортики просто срезаны кругом зева   // [вдоль бортика от лузы, наружу от поля]
      for (const [ax, ay, nx, ny] of jaws) {   // губки: вырез в бортике расширяется к полю под ~40°
        const P2 = (a, t) => [px + ax * a + nx * t, py + ay * a + ny * t], a1 = r * 1.12, a2 = r * 0.8;
        c.fillStyle = '#080504'; c.beginPath(); c.moveTo(...P2(0, 0)); c.lineTo(...P2(a1, 0)); c.lineTo(...P2(a2, D)); c.lineTo(...P2(0, D)); c.closePath(); c.fill();
        c.lineCap = 'round'; c.lineWidth = Math.max(1.2, 0.05 * m); c.strokeStyle = cu[2]; c.beginPath(); c.moveTo(...P2(a1 + 0.02 * m, 0)); c.lineTo(...P2(a2 + 0.02 * m, D)); c.stroke();
        c.lineWidth = Math.max(0.5, 0.5 * d); c.strokeStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.moveTo(...P2(a1 + 0.045 * m, 0)); c.lineTo(...P2(a2 + 0.045 * m, D)); c.stroke(); c.lineCap = 'butt';
      }
      {   // срез плиты у лузы: чёткий полукруглый край на поле (внутрь не дальше ~0.45 радиуса), тонкий светлый кант сукна — шар ныряет за кромку
        const k = side ? 1 : Math.SQRT1_2, off = r * 0.55, ox = -sx * off * k, oy = side ? 0 : -sy * off * k;
        c.save(); c.beginPath(); c.rect(X(0), Y(0), u, 2 * u); c.clip();
        g = c.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, r); g.addColorStop(0, '#000'); g.addColorStop(0.8, '#070403'); g.addColorStop(1, '#1c100a');
        c.fillStyle = g; c.beginPath(); c.arc(px + ox, py + oy, r, 0, 7); c.fill();
        c.lineWidth = Math.max(0.8, 0.8 * d); c.strokeStyle = tbMix(c1, '#ffffff', 0.35); c.globalAlpha = 0.55; c.beginPath(); c.arc(px + ox, py + oy, r + 0.5 * d, 0, 7); c.stroke(); c.globalAlpha = 1;
        c.restore();
      }
      c.save(); cloth(); c.clip('evenodd');   // зев — только за кромкой сукна
      g = c.createRadialGradient(px, py - r * 0.15, r * 0.1, px, py, r); g.addColorStop(0, '#000'); g.addColorStop(0.62, '#0c0604'); g.addColorStop(1, skin.lt || '#3a2316');
      c.fillStyle = g; c.beginPath(); c.arc(px, py, r, 0, 7); c.fill();
      c.beginPath(); c.arc(px, py, r, 0, 7); c.clip();
      g = c.createRadialGradient(px, py, 0, px, py, r * 0.95); g.addColorStop(0, 'rgba(0,0,0,.9)'); g.addColorStop(0.6, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(px - r, py - r, 2 * r, 2 * r);
      c.lineWidth = Math.max(1, 1.2 * d); c.strokeStyle = '#2a1810'; c.beginPath(); c.arc(px, py, r - 0.6 * d, 0, 7); c.stroke();   // чёткий край зева: кожаная окантовка
      c.restore();
      frameClip(0.05 * m, D);   // кромка зева на раме: тёмная фаска и тонкий металл
      c.lineWidth = Math.max(1, 1.4 * d); c.strokeStyle = metal(px - r, py - r, px + r, py + r); c.beginPath(); c.arc(px, py, r + 0.8 * d, 0, 7); c.stroke();
      c.lineWidth = Math.max(0.8, 0.9 * d); c.strokeStyle = 'rgba(0,0,0,.7)'; c.beginPath(); c.arc(px, py, r, 0, 7); c.stroke();
      c.restore();
    }
    });
    const sync = !cv.isConnected;   // ролик для Сторис рисует в свой холст вне страницы — там сразу целиком
    const run = (first) => {
      const t0 = performance.now();
      while (steps.length && (sync || first || performance.now() - t0 < 8)) { steps.shift()(); if (first && performance.now() - t0 > 8) first = false; }
      if (steps.length) requestAnimationFrame(() => run(false));
      if (!first && !sync) { try { draw(); } catch {} }
    };
    run(true);
  }
  function sprite(t) {
    if (spr[t]) return spr[t];
    const r = P.R * S * DPR, c = document.createElement('canvas');
    if (t === 'sh') {   // TMH-TABLE: мягкая тень шара на сукне — одна готовая картинка на все шары
      const n = Math.ceil(r * 3.4); c.width = c.height = n; const g = c.getContext('2d'), m = n / 2;
      g.translate(m, m); g.scale(1, 0.9); const gr = g.createRadialGradient(0, 0, 0, 0, 0, r * 1.6);
      gr.addColorStop(0, 'rgba(0,0,0,.5)'); gr.addColorStop(0.5, 'rgba(0,0,0,.32)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r * 1.6, 0, 7); g.fill();
      return (spr[t] = c);
    }
    const n = Math.ceil(r * 2 + 4); c.width = c.height = n;
    const g = c.getContext('2d'), m = n / 2, col = BALL[t];
    let gr = g.createRadialGradient(m - r * 0.35, m - r * 0.4, r * 0.05, m, m, r * 1.02); gr.addColorStop(0, col[0]); gr.addColorStop(0.5, col[1]); gr.addColorStop(0.92, col[2]); gr.addColorStop(1, col[2]);
    g.fillStyle = gr; g.beginPath(); g.arc(m, m, r, 0, 7); g.fill();
    g.save(); g.beginPath(); g.arc(m, m, r, 0, 7); g.clip();
    if (t !== 'c') {
      const mk = (fs, dx, dy) => {
        g.fillStyle = fs;
        if (t === 'b') { g.beginPath(); g.moveTo(m + dx, m + dy - r * 0.42); g.lineTo(m + dx + r * 0.32, m + dy); g.lineTo(m + dx, m + dy + r * 0.42); g.lineTo(m + dx - r * 0.32, m + dy); g.closePath(); g.fill(); }
        else heart(g, m + dx, m + dy + r * 0.08, r * 0.42);
      };
      mk('rgba(0,0,0,.22)', r * 0.04, r * 0.05);
      mk(t === 'k' ? '#ecbfa8' : 'rgba(255,255,255,.95)', 0, 0);
    }
    gr = g.createRadialGradient(m, m, r * 0.7, m, m, r); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.3)');   // глубина у края
    g.fillStyle = gr; g.fillRect(0, 0, n, n);
    gr = g.createRadialGradient(m + r * 0.15, m + r * 0.7, 0, m + r * 0.15, m + r * 0.7, r * 0.6); gr.addColorStop(0, 'rgba(255,255,255,.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');   // отсвет сукна снизу
    g.fillStyle = gr; g.fillRect(0, 0, n, n);
    gr = g.createRadialGradient(m - r * 0.38, m - r * 0.44, 0, m - r * 0.38, m - r * 0.44, r * 0.55); gr.addColorStop(0, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, n, n);
    g.restore();
    if (t === 'k') { g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = Math.max(0.8, r * 0.06); g.beginPath(); g.arc(m, m, r - g.lineWidth * 0.5, -2.6, 0.9); g.stroke(); }   // светлый рефлекс по краю чёрного шара
    g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = Math.max(0.8, r * 0.07); g.beginPath(); g.arc(m, m, r - g.lineWidth / 2, 0, 7); g.stroke();   // тонкий контур — шар не сливается с сукном
    g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.ellipse(m - r * 0.4, m - r * 0.46, r * 0.16, r * 0.09, -0.7, 0, 7); g.fill();   // острый блик лампы
    g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.ellipse(m + r * 0.42, m - r * 0.38, r * 0.06, r * 0.035, 0.8, 0, 7); g.fill();   // отражение второго света
    return (spr[t] = c);
  }
  function ballsNow() {
    const g = cur(); if (!g || !g.b) return [];
    if (anim) return anim.sim.q.map((a) => (a.on ? [a.x, a.y] : null));
    const b = g.b.map((q) => q && q.slice());
    if (A.cue && myTurn() && g.hand) b[0] = A.cue.slice();
    else if (RA && RA.cx != null && !myTurn() && g.hand && Date.now() - RA.t < 4000) b[0] = [RA.cx, RA.cy];
    return b;
  }
  // стол, шары и уходящие в лузу шары — общий рисунок для экрана и для ролика в Сторис
  function scene(skin, b, ty, fx) {
    if (!bg || curSkin !== skin || bg._v !== TB.v) makeBg(skin);   // TMH-TABLE: орнаменты догрузились — фон заново
    const c = cx; c.clearRect(0, 0, cv.width, cv.height); c.drawImage(bg, 0, 0);
    const u = S * DPR, r = P.R * u;
    const sh = sprite('sh');   // TMH-TABLE: мягкая тень шара — готовая картинка, кадр не дороже прежнего
    for (const q of b) if (q) c.drawImage(sh, X(q[0]) + r * 0.25 - sh.width / 2, Y(q[1]) + r * 0.4 - sh.height / 2);
    for (const f of fx) {   // шар уходит в лузу
      const k = Math.min(1, (performance.now() - f.t0) / 240); if (k >= 1) continue;
      const sideP = f.py === 1 && (f.px === 0 || f.px === 1), tpx = f.px + (sideP ? (f.px < 0.5 ? -1 : 1) * (tbSideImg(curSkin) ? TB_FALL_IMG : TB_SIDE) * M : 0);   // TMH-TABLE-P4: в видимую часть чаши   // TMH-TABLE: средняя луза утоплена — шар проходит проём и уходит в зев в раме
      const s = sprite(ty[f.i]), sc = sideP ? (k < 0.45 ? 1 : 1 - ((k - 0.45) / 0.55) * 0.7) : 1 - k * 0.8, px = X(f.x + (tpx - f.x) * k), py = Y(f.y + (f.py - f.y) * k);   // TMH-TABLE-P3: в среднюю — шар не тает на сукне, уходит под кромку
      if (sideP) {   // TMH-TABLE: шар уходит под край чашки — видно его только на сукне, в проёме и в круге зева
        const pk = P.PK.find((q) => q[0] === f.px && q[1] === 1), rz = pk[2] * u * 0.92 * (tbSideImg(curSkin) ? TB_RZ_IMG : TB_RZ), hp = P.R * u * 1.25, X0 = X(f.px), hx = X(tpx), yy = Y(1);   // TMH-TABLE-P3
        c.save(); c.beginPath(); c.rect(X(0), Y(0), u, 2 * u); const hc = tbSideImg(curSkin) ? X(f.px + (f.px < 0.5 ? -1 : 1) * TB_SIDE_IMG * M) : hx;   // TMH-TABLE-P4
        c.rect(Math.min(X0, hx), yy - hp, Math.abs(X0 - hx), hp * 2); c.arc(hc, yy, rz, 0, 7); c.clip();
      }
      c.globalAlpha = 1 - k * 0.6; c.drawImage(s, px - (s.width * sc) / 2, py - (s.height * sc) / 2, s.width * sc, s.height * sc); c.globalAlpha = 1;
      if (sideP) c.restore();   // TMH-TABLE: снять маску зева
    }
    for (let i = b.length - 1; i >= 0; i--) { const q = b[i]; if (!q) continue; const s = sprite(ty[i]); c.drawImage(s, X(q[0]) - s.width / 2, Y(q[1]) - s.height / 2); }
  }
  function draw() {
    if (!cv || shown !== 'pool' || lobby) return;
    const g = cur(); if (!g || !g.b) return;
    const b = ballsNow(), c = cx, r = P.R * S * DPR;
    scene((V && V.skin) || 'classic', b, g.ty, anim ? anim.fx : []);
    // кий и прицел
    if (!anim && g.st === 'play' && b[0]) {
      if (myTurn()) {
        if (g.hand && A.mode === 'place') { c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 1.5 * DPR; c.setLineDash([4 * DPR, 4 * DPR]); c.beginPath(); c.arc(X(b[0][0]), Y(b[0][1]), r * 1.9, 0, 7); c.stroke(); c.setLineDash([]); }
        else { aimLines(c, b, A.dx, A.dy, 1); stick(c, b[0], A.dx, A.dy, A.p, 1); }
      } else if (RA && Date.now() - RA.t < 4000) { aimLines(c, b, RA.dx, RA.dy, 0.45); stick(c, b[0], RA.dx, RA.dy, RA.p, 0.6); }
    }
    if (powEl) powEl.style.height = Math.round((myTurn() ? A.p : RA && Date.now() - RA.t < 4000 ? RA.p : 0) * 100) + '%';
  }
  function aimLines(c, b, dx, dy, al) {
    const a = P.aim(b, b[0][0], b[0][1], dx, dy), u = S * DPR, r = P.R * u;
    c.save(); c.globalAlpha = al; c.lineWidth = 1.4 * DPR; c.strokeStyle = 'rgba(255,255,255,.75)'; c.setLineDash([5 * DPR, 5 * DPR]);
    c.beginPath(); c.moveTo(X(b[0][0]), Y(b[0][1])); c.lineTo(X(a.gx), Y(a.gy)); c.stroke(); c.setLineDash([]);
    c.beginPath(); c.arc(X(a.gx), Y(a.gy), r, 0, 7); c.stroke();
    if (a.hit > 0) {
      const q = b[a.hit], ol = Math.sqrt(a.ox * a.ox + a.oy * a.oy) || 1, cl = Math.sqrt(a.cx * a.cx + a.cy * a.cy) || 1;
      c.strokeStyle = 'rgba(255,255,255,.6)'; c.beginPath(); c.moveTo(X(q[0]), Y(q[1])); c.lineTo(X(q[0] + (a.ox / ol) * 0.22), Y(q[1] + (a.oy / ol) * 0.22)); c.stroke();
      if (cl > 0.05) { c.strokeStyle = 'rgba(255,255,255,.3)'; c.beginPath(); c.moveTo(X(a.gx), Y(a.gy)); c.lineTo(X(a.gx + (a.cx / cl) * 0.12), Y(a.gy + (a.cy / cl) * 0.12)); c.stroke(); }
    }
    c.restore();
  }
  function stick(c, q, dx, dy, p, al) {
    const u = S * DPR, off = P.R * 1.35 + p * 0.22, x0 = q[0] - dx * off, y0 = q[1] - dy * off, x1 = x0 - dx * 1.05, y1 = y0 - dy * 1.05;
    c.save(); c.globalAlpha = al; c.lineCap = 'round';
    c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 0.022 * u; c.beginPath(); c.moveTo(X(x0) + 4 * DPR, Y(y0) + 6 * DPR); c.lineTo(X(x1) + 4 * DPR, Y(y1) + 6 * DPR); c.stroke();
    const g = c.createLinearGradient(X(x0), Y(y0), X(x1), Y(y1));
    g.addColorStop(0, '#7fb2d9'); g.addColorStop(0.02, '#7fb2d9'); g.addColorStop(0.025, '#fbf5ea'); g.addColorStop(0.06, '#fbf5ea'); g.addColorStop(0.065, '#e8c99a');
    g.addColorStop(0.62, '#c9925a'); g.addColorStop(0.63, '#ecbfa8'); g.addColorStop(0.66, '#ecbfa8'); g.addColorStop(0.665, '#5a1d2e'); g.addColorStop(1, '#2a0b16');
    c.strokeStyle = g; c.lineWidth = 0.016 * u; c.beginPath(); c.moveTo(X(x0), Y(y0)); c.lineTo(X(x1), Y(y1)); c.stroke();
    c.restore();
  }
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }
  function frame(ts) {
    raf = 0;
    if (anim) {
      const t = performance.now(), n = Math.min(48, Math.floor((t - anim.last) / (P.DT * 1000)));
      for (let i = 0; i < n && !anim.sim.done; i++) { anim.sim.step(); onEv(anim.sim.ev); }
      anim.last += n * P.DT * 1000;
      if (anim.sim.done && !anim.fx.some((f) => performance.now() - f.t0 < 250)) { finishAnim(); }
    }
    draw();
    if (anim || (RA && Date.now() - RA.t < 4000)) kick();
    void ts;
  }
  let lastHap = 0;
  function onEv(ev) {
    for (const e of ev) {
      if (e.t === 'pot') { const pk = P.PK[e.k]; anim.fx.push({ i: e.i, x: e.x, y: e.y, px: pk[0], py: pk[1], t0: performance.now() }); hap(e.i === 0 ? 'heavy' : 'medium'); SND.play('pot'); if (e.i > 0) anim.pots++; }
      else if (e.t === 'hit' && e.s > 0.05) SND.play('hit', e.s);
      else if (e.t === 'cush' && e.s > 0.15) SND.play('cush', e.s);
      if (e.t === 'hit' && e.s > 0.4 && performance.now() - lastHap > 70) { lastHap = performance.now(); hap(e.s > 2.2 ? 'medium' : 'light'); }
    }
  }
  function startAnim(sh, next) {
    anim = { sim: new P.Sim(sh.before, sh), last: performance.now(), fx: [], next, pots: 0 };
    SND.play('cue', +sh.p || 0);
    RA = null; A.p = 0; A.mode = ''; A.cue = null;
    kick();
  }
  function finishAnim() {
    const a = anim; anim = null;
    if (a && a.next) apply(a.next, true);
    pump();
  }
  function pump() { while (!anim && !(BW && BW.busy()) && Q.length) { const m = Q.shift(); handle(m); } }

  // ---------- управление пальцем ----------
  const capt = (n, e) => { try { n.setPointerCapture(e.pointerId); } catch {} };
  const toT = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / S - M, (e.clientY - r.top) / S - M]; };
  function aimSend() {
    const g = cur(); if (!myTurn() || Date.now() - A.sent < 70) return; A.sent = Date.now();
    const m = { t: 'game_aim', dx: A.dx, dy: A.dy, p: A.p }; if (g.hand && A.cue) { m.cx = A.cue[0]; m.cy = A.cue[1]; }
    send(m);
  }
  function shoot() {
    const g = cur(); if (!myTurn() || pend) return;
    A.sx = A.sy = 0;   // TMH-GAMES-SIMPLE: без винта
    const m = { t: 'game_shot', dx: A.dx, dy: A.dy, p: A.p, sx: 0, sy: 0 };
    if (g.hand && A.cue) { m.cx = A.cue[0]; m.cy = A.cue[1]; }
    pend = Date.now(); send(m); hap('heavy');
    setTimeout(() => { if (pend && Date.now() - pend >= 3900) { pend = 0; draw(); } }, 4000);
  }
  function inputs(c, pw) {
    c.addEventListener('pointerdown', (e) => {
      const g = cur(); if (!myTurn() || pend) return;
      capt(c, e);
      const p = toT(e), b = ballsNow(), q = b[0];
      if (g.hand && q && Math.hypot(p[0] - q[0], p[1] - q[1]) < P.R * 2.6) { A.mode = 'place'; A.cue = q.slice(); }
      else { A.mode = 'sling'; A.s0 = p; A.moved = false; }
      draw();
    });
    c.addEventListener('pointermove', (e) => {
      if (!A.mode || !myTurn()) return;
      const p = toT(e);
      if (A.mode === 'place') {
        const g = cur(), x = Math.min(1 - P.R, Math.max(P.R, p[0])), y = Math.min(2 - P.R, Math.max(P.R, p[1]));
        if (P.free(g.b.map((q, i) => (i === 0 ? null : q)), x, y)) A.cue = [x, y];
      } else {
        const vx = p[0] - A.s0[0], vy = p[1] - A.s0[1], l = Math.hypot(vx, vy);
        if (l > 0.025) A.moved = true;
        if (A.moved && l > 0.001) { A.dx = -vx / l; A.dy = -vy / l; A.p = Math.min(1, Math.max(0, (l - 0.02) / 0.5)); }
      }
      aimSend(); draw();
    });
    const up = (e) => {
      if (!A.mode) return;
      const mode = A.mode; A.mode = '';
      if (mode === 'sling') {
        if (!A.moved) {   // тап — прицел в эту точку
          const p = toT(e), q = ballsNow()[0];
          if (q) { const vx = p[0] - q[0], vy = p[1] - q[1], l = Math.hypot(vx, vy); if (l > P.R) { A.dx = vx / l; A.dy = vy / l; hap('soft'); } }
          A.p = 0;
        } else if (A.p >= 0.04) shoot();
        else A.p = 0;
      }
      aimSend(); draw();
    };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', () => { A.mode = ''; A.p = 0; draw(); });
    // полоса силы: тяни вниз и отпусти
    let y0 = 0, on = false;
    pw.addEventListener('pointerdown', (e) => { if (!myTurn() || pend) return; on = true; y0 = e.clientY; capt(pw, e); });
    pw.addEventListener('pointermove', (e) => { if (!on) return; A.p = Math.min(1, Math.max(0, (e.clientY - y0) / (pw.clientHeight * 0.85))); aimSend(); draw(); });
    pw.addEventListener('pointerup', () => { if (!on) return; on = false; if (A.p >= 0.04) shoot(); else A.p = 0; draw(); });
    pw.addEventListener('pointercancel', () => { on = false; A.p = 0; draw(); });
  }
  function fineInput(f) {
    let x0 = 0, on = false, off = 0;
    f.addEventListener('pointerdown', (e) => { if (!myTurn()) return; on = true; x0 = e.clientX; capt(f, e); });
    f.addEventListener('pointermove', (e) => {
      if (!on) return; const d = (e.clientX - x0) * 0.0022; x0 = e.clientX; off += d * 400;
      const c = Math.cos(d), s = Math.sin(d), nx = A.dx * c - A.dy * s, ny = A.dx * s + A.dy * c, l = Math.hypot(nx, ny) || 1;
      A.dx = nx / l; A.dy = ny / l; f.style.backgroundPosition = off + 'px 0';
      if (Math.abs(off) % 24 < 3) hap('soft');
      aimSend(); draw();
    });
    f.addEventListener('pointerup', () => { on = false; }); f.addEventListener('pointercancel', () => { on = false; });
  }
  function spinPick() {
    if (!myTurn()) return;
    let p = lay.querySelector('.gmSpinP'); if (p) { p.remove(); return; }
    p = el('div', 'gmSpinP'); const d = el('div'), dot = el('i'); d.append(dot); p.append(d);
    const put = () => { dot.style.left = 50 + A.sx * 40 + '%'; dot.style.top = 50 - A.sy * 40 + '%'; const s = spinEl.querySelector('i'); s.style.left = 50 + A.sx * 36 + '%'; s.style.top = 50 - A.sy * 36 + '%'; };
    d.onpointerdown = (e) => {
      const r = d.getBoundingClientRect(); let x = ((e.clientX - r.left) / r.width - 0.5) / 0.4, y = -((e.clientY - r.top) / r.height - 0.5) / 0.4;
      const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } if (l < 0.15) x = y = 0;
      A.sx = +x.toFixed(2); A.sy = +y.toFixed(2); put(); hap('soft'); setTimeout(() => p.remove(), 250);
    };
    put(); lay.querySelector('.gmSt').append(p);
  }

  // ---------- сообщения сервера ----------
  function apply(v, afterAnim) {
    const before = cur();
    V = v;
    const g = cur();
    if (g && g.res && afterAnim) {
      const me = g.res.by === (before ? before.you : -1);
      if (g.res.foul) flash(tx('foul') + ': ' + tx({ scratch: 'fScratch', nohit: 'fNoHit', wrong: 'fWrong' }[g.res.foul] || 'foul'));
      else if (g.res.pots && g.st === 'play') flash(tx('potted'));
      void me;
    }
    if (g && g.st === 'over' && before && before.st === 'play') hap('heavy');
    if (!g || !before || before.id !== g.id) { A.sx = A.sy = 0; A.p = 0; A.cue = null; if (spinEl) { const s = spinEl.querySelector('i'); s.style.left = s.style.top = '50%'; } }
    if (g && !myTurn()) { A.sx = A.sy = 0; if (spinEl) { const s = spinEl.querySelector('i'); s.style.left = s.style.top = '50%'; } }
    badge();
    if (shown) { if (g && g.kind === shown && lobby && ((before && before.id !== g.id && g.st !== 'wait') || (lobbyAuto && g.st !== 'over'))) lobby = lobbyAuto = false; render(); }
  }
  function badge() {
    const g = cur(), mine = !!g && g.st === 'play' && g.you === g.turn;
    const b = document.getElementById('gamesBtn'); if (b) b.classList.toggle('gmTurn', mine);
    if (mine && !lastTurnMine && !shown && g.n > 0) { C.toast(tx('yourTurn') + ' · ' + tx(g.kind)); hap('medium'); }
    lastTurnMine = mine;
  }
  function handle(m) {
    if (m.t === 'game') {
      pend = 0;
      if (m.err === 'busy') C.toast(tx('busy'));
      if (m.err === 'need24') C.toast(tx('need24'));
      const gc = m.g && m.g.cur, rs = gc && gc.res;
      if (m.shot && rs && !rs.bot && rs.by === gc.you && !rs.foul && /[abk]/.test(rs.pots || '')) {   // свой удар с шаром в лузе — можно в Сторис
        const fresh = !lastMine;
        lastMine = { before: m.shot.before, shot: { dx: m.shot.dx, dy: m.shot.dy, p: m.shot.p, sx: m.shot.sx, sy: m.shot.sy }, ty: gc.ty, skin: (m.g && m.g.skin) || 'classic' };
        if (fresh && lay) setTimeout(() => { const b = lay.querySelector('[data-a=clip]'); if (b) { b.classList.remove('gmNew'); void b.offsetWidth; b.classList.add('gmNew'); } }, 3000);
      }
      if (m.roll && m.g && m.g.cur && m.g.cur.kind === 'bowl' && shown === 'bowl' && !lobby && BW) { BW.roll(m); return; }   // TMH-BOWL: все в комнате видят бросок
      if (m.shot && m.g && m.g.cur && m.g.cur.kind === 'pool' && shown === 'pool' && !lobby) { V = { ...V, cur: { ...(V && V.cur), ...m.g.cur, b: (V && V.cur && V.cur.b) || m.shot.before, st: 'play', over: null } }; render(); startAnim(m.shot, m.g); return; }
      apply(m.g, !!m.shot);
    } else if (m.t === 'game_aim') {
      const g = cur(); if (!g || g.id !== m.id || myTurn()) return;
      RA = { dx: m.dx, dy: m.dy, p: m.p, cx: m.cx, cy: m.cy, t: Date.now() }; kick();
    } else if (m.t === 'game_react') { if (shown) fly(m.e, m.i); else if (C.toast) C.toast(m.e); }
    else if (m.t === 'game_tour') { TV = m.v; if (m.err === 'locked') C.toast(tx('locked')); if (shown === 'tour') render(); }
    else if (m.t === 'game_say') {   // Ингрид / Эрик говорят пару слов — пузырь у их места за столом
      if (shown === 'bowl' && BW) return BW.say(m);   // TMH-BOWL
      const g = cur(); if (!g || g.id !== m.id || !shown || !DT['s_' + m.k]) return;
      const c = lay.querySelectorAll('.gmChip')[m.i]; if (!c) return;
      const old = c.querySelector('.gmSay'); if (old) old.remove();
      const b = el('div', 'gmSay', tx('s_' + m.k)); c.append(b); hap('soft');
      setTimeout(() => b.remove(), 3400);
    }
  }

  // ---------- турнир недели «Мужчины против женщин» ----------
  function tourScreen() {
    const w = el('div', 'gmLob gmTour');
    w.append(el('div', 'gmTourS', tx('tourS')));
    if (!TV) { w.append(el('div', 'gmNote', '…')); return w; }
    const m = TV.team.m, f = TV.team.f, tot = m + f;
    const bar = el('div', 'gmBar'), bm = el('div', 'm'), bf = el('div', 'f');
    bm.style.flexGrow = tot ? m + tot * 0.25 : 1; bf.style.flexGrow = tot ? f + tot * 0.25 : 1;
    bm.append(el('b', '', String(m)), el('span', '', tx('tm_m'))); bf.append(el('b', '', String(f)), el('span', '', tx('tm_f')));
    bar.append(bm, bf); w.append(bar);
    const left = Math.max(0, TV.ends - Date.now());
    w.append(el('div', 'gmNote', tx('left', { d: Math.floor(left / 864e5), h: Math.floor((left % 864e5) / 3600e3) })));
    const box = el('div', 'gmTeamBox');
    if (!TV.my) {
      box.append(el('h4', '', tx('pick')));
      const row = el('div', 'gmTeamRow');
      for (const t of ['m', 'f']) { const b = el('button', 'btn gmT_' + t, tx('tm_' + t)); b.onclick = () => { send({ t: 'game_team', team: t }); hap('medium'); }; row.append(b); }
      box.append(row, el('div', 'muted gmPickN', tx('pickNote')));
    } else {
      box.append(el('h4', '', tx('myTeam', { t: tx('tm_' + TV.my) })));
      box.append(el('div', 'gmNote', tx('myStats', { p: TV.me.pts, w: TV.me.w }) + (TV.me.place ? ' · ' + tx('place', { k: TV.me.place }) : '')));
      const row = el('div', 'gmTeamRow');
      const ch = el('button', 'btn ghost', tx('change')); ch.onclick = () => { if (!TV.canSwitch) return C.toast(tx('locked')); send({ t: 'game_team', team: TV.my === 'm' ? 'f' : 'm' }); hap('soft'); };
      const lv = el('button', 'btn ghost', tx('leave')); lv.onclick = () => { if (!TV.canSwitch) return C.toast(tx('locked')); send({ t: 'game_team', team: '' }); hap('soft'); };
      row.append(ch, lv); box.append(row);
    }
    w.append(box);
    const list = (title, items, fmt) => {
      w.append(el('div', 'gmH', title));
      if (!items.length) { w.append(el('div', 'gmNote', tx('empty'))); return; }
      const ol = el('ol', 'gmRank');
      items.forEach((x, i) => { const li = el('li', x.me ? 'me' : ''); li.append(el('i', '', String(i + 1)), ...fmt(x)); ol.append(li); });
      w.append(ol);
    };
    list(tx('topP'), TV.top, (x) => [el('span', 'dot ' + x.t), el('span', 'nm', x.n), el('b', '', String(x.pts))]);
    list(tx('topPairs'), TV.pairs, (x) => [el('span', 'nm', x.n), el('b', '', tx('gcount', { g: x.g }))]);
    if (TV.last) w.append(el('div', 'gmNote', tx('last', { r: (TV.last.m > TV.last.f ? tx('lastM') : TV.last.f > TV.last.m ? tx('lastF') : tx('lastD')) + ' ' + TV.last.m + ' : ' + TV.last.f })));
    w.append(el('div', 'gmNote gmRules', tx('rules')));
    w.append(el('div', 'gmNote gmRules', tx('rulesB')));   // TMH-BOWL
    const row = el('div', 'gmTeamRow'); row.style.marginTop = '12px';
    for (const k of ['pool', 'bowl', 'ttt']) { const b = el('button', 'btn', tx(k)); b.onclick = () => show(k); row.append(b); }   // TMH-BOWL
    w.append(row);
    return w;
  }

  // ---------- ролик удара для Сторис: повтор своего удара пишется с холста, сервер делает mp4 ----------
  const canClip = () => !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream && C && C.hdr);
  function clipPanel(html) {
    let p = lay.querySelector('.gmClip'); if (p) p.remove();
    p = el('div', 'gmClip'); if (html) p.append(html);
    const x = el('button', 'gmB gmClipX'); x.innerHTML = ICO.x; x.onclick = () => p.remove(); p.append(x);
    lay.append(p); return p;
  }
  async function makeClip() {
    if (!lastMine || clipBusy || anim || !canClip()) return;
    clipBusy = true; hap('medium');
    const L = lastMine, prog = el('div', 'gmNote', tx('making')); const pan = clipPanel(prog);
    try {
      const F = document.createElement('canvas'); F.width = 720; F.height = 1280; const f = F.getContext('2d');
      const s = Math.min(620 / (1 + 2 * M), 1000 / (2 + 2 * M));
      const T = document.createElement('canvas'); T.width = Math.round(s * (1 + 2 * M)); T.height = Math.round(s * (2 + 2 * M));
      // фон кадра: винный градиент, название сверху, приглашение снизу
      const B = document.createElement('canvas'); B.width = 720; B.height = 1280; const bg2 = B.getContext('2d');
      const gr = bg2.createRadialGradient(360, 300, 60, 360, 640, 900); gr.addColorStop(0, '#4a1530'); gr.addColorStop(1, '#140a12');
      bg2.fillStyle = gr; bg2.fillRect(0, 0, 720, 1280);
      bg2.textAlign = 'center'; bg2.fillStyle = '#ecbfa8'; bg2.font = '700 54px "PT Serif", Georgia, serif'; bg2.fillText('Touch My Heart', 360, 92);
      bg2.fillStyle = '#ffe2d4'; bg2.font = '400 40px "PT Serif", Georgia, serif'; bg2.fillText(tx('clipCap'), 360, 1238);
      const top = 120 + Math.max(0, (1080 - T.height) / 2);
      const sim = new P.Sim(L.before, L.shot), fx = [];
      const sv = () => [cv, cx, S, DPR, bg, spr, curSkin];
      let mine = { bg: null, spr: {}, skin: '' };
      const paint = (pull) => {   // рисуем стол в свой холст тем же кодом, что и экран
        const keep = sv();
        cv = T; cx = T.getContext('2d'); S = s; DPR = 1; bg = mine.bg; spr = mine.spr; curSkin = mine.skin;
        try {
          scene(L.skin, sim.q.map((a) => (a.on ? [a.x, a.y] : null)), L.ty, fx);
          if (pull != null) stick(cx, L.before[0], L.shot.dx, L.shot.dy, pull, 1);
          mine = { bg, spr, skin: curSkin };
        } finally { [cv, cx, S, DPR, bg, spr, curSkin] = keep; }
        f.drawImage(B, 0, 0); f.drawImage(T, (720 - T.width) / 2, top);
      };
      paint(0);
      const mime = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((t) => { try { return MediaRecorder.isTypeSupported(t); } catch { return false; } });
      const rec = new MediaRecorder(F.captureStream(30), mime ? { mimeType: mime, videoBitsPerSecond: 4000000 } : undefined);
      const parts = []; rec.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); };
      const stopped = new Promise((ok) => { rec.onstop = ok; });
      rec.start(250);
      await new Promise((done) => {
        const t0 = performance.now(); let last = t0, tail = 0;
        const fr = () => {
          const now = performance.now(), el2 = now - t0;
          if (el2 < 900) { paint(Math.min(1, el2 / 700) * L.shot.p); last = now; }   // кий оттягивается
          else {
            if (!sim.done) {
              const n = Math.min(60, Math.floor((now - last) / (P.DT * 1000)));
              for (let i = 0; i < n && !sim.done; i++) { sim.step(); for (const e of sim.ev) if (e.t === 'pot') { const pk = P.PK[e.k]; fx.push({ i: e.i, x: e.x, y: e.y, px: pk[0], py: pk[1], t0: now }); } }
              last += n * P.DT * 1000;
            } else if (!tail) tail = now;
            paint(null);
          }
          if ((tail && now - tail > 1400) || el2 > 11500) return done();
          requestAnimationFrame(fr);
        };
        requestAnimationFrame(fr);
      });
      rec.stop(); await stopped;
      const type = (rec.mimeType || mime || 'video/webm').split(';')[0];
      const blob = new Blob(parts, { type });
      const r = await fetch('/gclip/up', { method: 'POST', headers: { ...C.hdr(), 'content-type': type }, body: blob });
      const j = await r.json().catch(() => ({}));
      if (!j.url) throw new Error(j.error || 'up');
      const url = location.origin + j.url;
      const box = el('div');
      const v = el('video', 'gmClipV'); v.src = url; v.muted = true; v.loop = true; v.autoplay = true; v.setAttribute('playsinline', ''); box.append(v); v.play().catch(() => {});
      const TG = window.Telegram && Telegram.WebApp, st = C.story || {};
      const post = () => { try { TG.shareToStory(url, st.prem ? { text: tx('clipCap'), widget_link: { url: st.link(), name: 'Touch My Heart' } } : { text: tx('clipCap') }); hap('medium'); } catch { C.toast(tx('clipFail')); } };
      const saveV = () => {
        try { if (TG && TG.downloadFile && TG.platform !== 'unknown') return TG.downloadFile({ url, file_name: 'touchmyheart-pool.mp4' }, (ok) => { if (ok) C.toast(tx('saved')); }); } catch {}
        const a = document.createElement('a'); a.href = url; a.download = 'touchmyheart-pool.mp4'; document.body.append(a); a.click(); a.remove();
      };
      const bt = (cls, t, fn) => { const b = el('button', cls, t); b.onclick = fn; box.append(b); };
      if (st.ok && st.prem) { bt('btn', tx('post'), post); bt('btn ghost', tx('save'), saveV); }
      else { bt('btn', tx('save'), saveV); if (st.ok) bt('btn ghost', tx('post'), post); }
      if (pan.isConnected) clipPanel(box);
    } catch (e) {
      if (pan.isConnected) pan.remove();
      C.toast(tx('clipFail'));
    } finally { clipBusy = false; }
  }

  // ---------- TMH-BOWL 16.12 (Олег «добавь ещё боулинг»): экран — bowl-ui.js (= bowl.js + экран), грузится при первом открытии ----------
  let BW = null, bwP = null;
  function bowlLoad() {
    if (window.TMHBowlUI) return Promise.resolve(true);
    if (!bwP) bwP = new Promise((ok) => { const s = document.createElement('script'); s.src = 'bowl-ui.js?v=12161443'; s.onload = () => ok(!!window.TMHBowlUI); s.onerror = () => { bwP = null; ok(false); }; document.head.append(s); });
    return bwP;
  }
  function bowlRender() {
    if (BW) return BW.render();
    const s = lay.querySelector('.gmSt'); s.innerHTML = ''; s.append(el('div', 'gmNote', '…')); lay.querySelector('.gmPl').innerHTML = ''; lay.querySelector('.gmCt').innerHTML = ''; setMsg('');
    bowlLoad().then((ok) => {
      if (ok && !BW) BW = window.TMHBowlUI.init({ lay: () => lay, tx, has: (k) => !!DT[k], LI: () => LI, cur, V: () => V, send, hap, C: () => C, SND, setMsg, apply, pump, wishView, weekLine, show,
        lobby: (v) => { if (v !== undefined) { lobby = !!v; lobbyAuto = false; } return lobby; } });
      if (shown === 'bowl') { if (BW) render(); else C.toast(tx('clipFail')); }
    });
  }

  // ---------- для страницы ----------
  window.TMHGames = {
    init(ctx) { C = ctx; LI = Math.max(0, LG.indexOf(ctx.lang)); if (LI < 0) LI = 1; css(); },
    msg(m) { if ((anim || (BW && BW.busy())) && m.t !== 'game_aim') { Q.push(m); return; } handle(m); },   // TMH-BOWL: пока катится шар — очередь
    view() { return V; },
    unread(n) { const b = lay && lay.querySelector('.gmCbd'); if (b) { b.textContent = n > 9 ? '9+' : n; b.classList.toggle('hidden', !n); } },   // TMH-GAMES-CHAT   // только чтение: то же, что уже нарисовано на экране
    open(kind) { show(kind === 'ttt' || kind === 'tour' || kind === 'bowl' ? kind : 'pool'); },   // TMH-BOWL
    close() { hide(); V = null; Q = []; anim = null; RA = null; lastTurnMine = false; lastMine = null; pickDate = false; wishDraft = ''; const cp = lay && lay.querySelector('.gmClip'); if (cp) cp.remove(); const b = document.getElementById('gamesBtn'); if (b) b.classList.remove('gmTurn'); },
    // пункты в листе «Игры и послания на стекле»
    sheet(s, gItem, IC, close) {
      if (!TV) send({ t: 'game_tour' });   // счёт турнира подтянется к следующему открытию листа
      const g = cur();
      for (const k of ['pool', 'bowl', 'ttt']) {   // TMH-BOWL: боулинг рядом с бильярдом
        const live = g && g.kind === k && g.st !== 'over';
        let d = tx(k + 'S');
        if (live) d = tx('playing') + ' · ' + (g.st === 'play' ? (g.you === g.turn ? tx('yourTurn') : tx('turnOf', { n: g.seats[g.turn].n })) : tx('waitP', { k: g.seats.length }));
        const [n, b] = gItem(k === 'pool' ? ICO.pool : k === 'bowl' ? ICO.bowl : IC.grid, tx(k), d);
        const bt = el('button', 'btn', live ? tx('cont') : tx('play'));
        bt.onclick = () => { close(); show(k); };
        b.append(bt); s.append(n);
      }
      // TMH-GAMES3: турнир недели «Мужчины против женщин»
      const [n3, b3] = gItem(ICO.cup, tx('tour'), tx('tourS') + (TV ? ' · ' + TV.team.m + ' : ' + TV.team.f : ''));
      const b3b = el('button', 'btn', tx('tour')); b3b.onclick = () => { close(); show('tour'); }; b3.append(b3b); s.append(n3);
    },
  };
})();
