// Touch My Heart — NFT-открытки за огоньки и подарок Telegram за всю коллекцию (правила Олега 26.11–01.12.2026).
// Огонёк = синхронное касание, не чаще раза в сутки (по Москве), только пара с Премиумом. 10 огоньков закрывают
// десяток → открытка № N. 13.12 Олег: огоньки не сгорают — пропущенные дни ничего не сбрасывают, десяток копится сколько
// угодно долго. Закрытая открытка остаётся, минт в любой момент.
// NFT № N на кошельке (куплен) → сразу собирается N+1. Минт 0.1×N Грам или CROWN по курсу. Все 12 NFT на кошельках пары
// → «Подарок Telegram»: случайный подарок из закупленных; один набор NFT даёт подарок один раз.
// Деньги включаются только настройками data/nft-config.json (кошелёк приёма, минт, подарки) — без них кнопки «скоро».
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Address, beginCell, toNano } from '@ton/core';
import { collectionInit, mintBody } from './nft-lib.mjs';

const DIR = path.dirname(new URL(import.meta.url).pathname);
const CARDS = 12, RUN = 10, DAY = 864e5;
const CAPTIONS = ['warming her hands in yours', 'sharing morning coffee', 'giving her your jacket', 'not letting go on the ice',
  'eating dinner even if it burned', 'watching the northern lights together', 'texting good morning first', 'listening to that story again',
  'tucking her in when she dozes off', 'making up before bedtime', 'missing you after just an hour', 'touching hearts through the screen'];
const priceOf = (n) => Math.round(n) / 10;   // Грам: 1-я 0.1 … 12-я 1.2

// уведомления бота на 14 языках
const NOTE = {
  ru: [(n) => `🎉 Десять огоньков! Открытка № ${n} из 12 ваша. Откройте и посмотрите.`, (n) => `✨ NFT-открытка № ${n} заминчена и уже на кошельке.`, '🎁 Ваш подарок Telegram:', 'Подарок скоро придёт.'],
  uk: [(n) => `🎉 Десять вогників! Листівка № ${n} з 12 ваша. Відкрийте й подивіться.`, (n) => `✨ NFT-листівку № ${n} викарбувано, вона вже на гаманці.`, '🎁 Ваш подарунок Telegram:', 'Подарунок скоро прийде.'],
  en: [(n) => `🎉 Ten sparks! Card #${n} of 12 is yours. Open it and see.`, (n) => `✨ NFT card #${n} is minted and already in the wallet.`, '🎁 Your Telegram gift:', 'The gift is on its way.'],
  es: [(n) => `🎉 ¡Diez chispas! La postal n.º ${n} de 12 es vuestra. Abridla.`, (n) => `✨ La postal NFT n.º ${n} ya está acuñada en la cartera.`, '🎁 Tu regalo de Telegram:', 'El regalo está en camino.'],
  pt: [(n) => `🎉 Dez faíscas! O cartão n.º ${n} de 12 é de vocês. Abram e vejam.`, (n) => `✨ O cartão NFT n.º ${n} foi cunhado e já está na carteira.`, '🎁 Seu presente do Telegram:', 'O presente está a caminho.'],
  de: [(n) => `🎉 Zehn Funken! Karte ${n} von 12 gehört euch. Schaut sie euch an.`, (n) => `✨ NFT-Karte ${n} ist geprägt und schon im Wallet.`, '🎁 Dein Telegram-Geschenk:', 'Das Geschenk ist unterwegs.'],
  tr: [(n) => `🎉 On kıvılcım! 12 karttan ${n}. kart sizin. Açıp bakın.`, (n) => `✨ ${n}. NFT kart basıldı ve cüzdanda.`, '🎁 Telegram hediyen:', 'Hediye yolda.'],
  ar: [(n) => `🎉 عشر شرارات! البطاقة رقم ${n} من 12 أصبحت لكما. افتحاها.`, (n) => `✨ تم سك بطاقة NFT رقم ${n} وهي الآن في المحفظة.`, '🎁 هديتك على تيليجرام:', 'الهدية في الطريق.'],
  zh: [(n) => `🎉 集满十颗火花！12 张中的第 ${n} 张卡片是你们的了，快打开看看。`, (n) => `✨ 第 ${n} 张 NFT 卡片已铸造并进入钱包。`, '🎁 你的 Telegram 礼物：', '礼物马上送达。'],
  ja: [(n) => `🎉 火花が10個たまりました！12枚中${n}枚目のカードはお二人のものです。開いて見てください。`, (n) => `✨ NFTカード${n}番がミントされ、ウォレットに届きました。`, '🎁 あなたの Telegram ギフト：', 'ギフトはまもなく届きます。'],
  ko: [(n) => `🎉 불꽃 10개를 모았어요! 12장 중 ${n}번 카드는 두 분의 것입니다. 열어 보세요.`, (n) => `✨ NFT 카드 ${n}번이 민팅되어 지갑에 들어왔습니다.`, '🎁 Telegram 선물:', '선물이 곧 도착합니다.'],
  hi: [(n) => `🎉 दस चिंगारियाँ! 12 में से कार्ड ${n} आपका है। खोलकर देखें।`, (n) => `✨ NFT कार्ड ${n} मिंट होकर वॉलेट में पहुँच गया।`, '🎁 आपका Telegram उपहार:', 'उपहार रास्ते में है।'],
  id: [(n) => `🎉 Sepuluh percikan! Kartu ${n} dari 12 milik kalian. Buka dan lihat.`, (n) => `✨ Kartu NFT ${n} sudah dicetak dan ada di dompet.`, '🎁 Hadiah Telegram kamu:', 'Hadiah sedang dikirim.'],
  vi: [(n) => `🎉 Mười tia lửa! Thiệp số ${n} trên 12 là của hai bạn. Mở ra xem nhé.`, (n) => `✨ Thiệp NFT số ${n} đã được đúc và nằm trong ví.`, '🎁 Quà Telegram của bạn:', 'Quà đang được gửi.'],
};

export function initNft(ctx) {
  const { db, save, send, tg, openBtn, langOf, pairPremium, dayOf, toUser, isMob, OWNER, APP_URL, JETTON, DEV_KEY } = ctx;
  const TEAM = ['<ADMIN_TG_ID>', '<ADMIN_TG_ID>', '446223925'];   // RIGHTS-20261204
  const sendTeam = (text, extra) => { for (const id of TEAM) { try { send(id, text, extra); } catch (e) {} } };
  const now = () => Date.now();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const NO_BOT = !!ctx.NO_BOT;
  const HDR = process.env.TONAPI_KEY ? { Authorization: 'Bearer ' + process.env.TONAPI_KEY } : {};
  const CFG_FILE = process.env.NFT_CONFIG || path.join(DIR, 'data', 'nft-config.json');
  const KEY_FILE = process.env.NFT_KEY_FILE || '/root/.secrets/touchheart-mint.env';
  const MINT_DRY = !!process.env.NFT_MINT_DRY && !!DEV_KEY;   // только песочница
  const NFT_BASE = process.env.NFT_BASE || 'https://touch.crownville.online/nft/';

  db.nftPairs = db.nftPairs || {};     // ключ пары → { run, day, earned:{n:{at}}, minted:{n:{index,uid,at}} }
  db.nftWallets = db.nftWallets || {}; // uid → { addr (raw), at, held:[{n,index}], checked }
  db.nftItems = db.nftItems || {};     // index в коллекции → { n, key, uid, at }
  db.nftOrders = db.nftOrders || {};   // код TMN…… → заказ на минт
  db.nftClaims = db.nftClaims || [];   // розыгрыши подарков
  db.nftGiftUsed = db.nftGiftUsed || {}; // index NFT → номер розыгрыша (набор уже использован)
  db.nftSeen = db.nftSeen || [];

  // настройки читаются на лету: включить деньги можно без перезапуска
  function cfg() {
    let c = {};
    try { c = JSON.parse(fs.readFileSync(CFG_FILE, 'utf8')); } catch {}
    return { wallet: '', owner: '', mintOn: false, giftOn: false, giftAuto: false, crownPerGram: 0, prizes: [], domains: [], ...c };
  }
  let mintKeyCache = null;
  const hasMintKey = () => MINT_DRY || fs.existsSync(KEY_FILE);
  const collectionAddr = () => { const c = cfg(); if (!c.owner) return null; try { return collectionInit(Address.parse(c.owner), NFT_BASE).address; } catch { return null; } };
  // продаём минт только когда он действительно возможен: адреса верны, байткод на месте, кошелёк минта проверен
  let healthy = false, healthAt = 0;
  const goodAddr = (a) => { try { Address.parse(a); return true; } catch { return false; } };
  const mintSet = () => { const c = cfg(); return !!(c.mintOn && goodAddr(c.wallet) && goodAddr(c.owner) && hasMintKey() && collectionAddr()); };
  const stuck = () => Object.values(db.nftOrders).some((x) => x.status === 'check');
  const mintReady = () => mintSet() && (MINT_DRY || healthy) && !stuck();
  async function checkHealth() {
    if (MINT_DRY || !mintSet() || now() - healthAt < 300000) return;
    healthAt = now();
    try {
      const c = await mintCtx();
      const bal = Number(await c.client.getBalance(c.wallet.address)) / 1e9;
      const live = (await c.client.getContractState(collectionAddr())).state === 'active';
      healthy = live && bal >= 0.12;
      if (!healthy) warn('health', `⚠️ Touch My Heart NFT: минт закрыт — ${live ? 'на кошельке минта ' + bal + ' Грам, пополните' : 'коллекция ещё не выпущена в сеть'}.`);
    } catch (e) { healthy = false; console.error('nft health', e.message); warn('health', `⚠️ Touch My Heart NFT: минт закрыт — ${e.message}`); }
  }

  const T = (u) => NOTE[langOf(u)] || NOTE.en;
  const st = (key) => (db.nftPairs[key] = db.nftPairs[key] || { run: 0, day: '', earned: {}, minted: {} });
  const members = (p) => [p.a, p.b];
  const eligible = (p) => {
    if (!p || p.kid || p.bot || p.status !== 'active' || isMob(p.a) || isMob(p.b)) return false;
    const pr = pairPremium(p.key);
    return !!pr && !['trial', 'gift'].includes(pr.by);
  };
  const heldOf = (p) => members(p).flatMap((x) => (db.nftWallets[x] && db.nftWallets[x].held) || []);
  const haveSet = (p) => new Set([...Object.keys(st(p.key).earned).map(Number), ...heldOf(p).map((h) => h.n)]);
  // какой десяток собирается сейчас: следующий после старшей открытки; после 12-й — недостающие
  function targetOf(p) {
    const have = haveSet(p), top = have.size ? Math.max(...have) : 0;
    if (top < CARDS) return top + 1;
    for (let n = 1; n <= CARDS; n++) if (!have.has(n)) return n;
    return 0;
  }
  const runNow = (s) => s.run || 0;   // 13.12 Олег: огоньки не сгорают — счёт показываем и после пропущенных дней

  // вызывается на каждом синхронном касании; считает не чаще раза в сутки
  function onSpark(p) {
    if (!eligible(p)) return null;
    const s = st(p.key), day = dayOf(now());
    if (s.day === day) return null;
    // первый день касания — обычная открытка «Премиум-пара» (Олег 01.12): без минта и вне двенадцати
    const welcome = !s.welcome;
    if (welcome) s.welcome = { at: now() };
    const card = targetOf(p);
    if (!card) { if (!welcome) return null; save(); return { run: 0, card: 0, earned: 0, welcome }; }
    s.run = s.run + 1;   // 13.12 Олег: огоньки копятся, пропущенный день ничего не сбрасывает
    s.day = day;
    const full = s.run >= RUN;
    let earned = 0;
    if (full) {
      s.run = 0; s.due = (s.due || 0) + 1;
      // есть кошельки — сначала спросить сеть, не продан ли NFT, который открывает номер; нет — выдаём сразу
      if (members(p).some((x) => db.nftWallets[x] && !db.nftWallets[x].dev) && collectionAddr()) settle(p);
      else earned = award(p);
    }
    save();
    return { run: full ? RUN : s.run, card, earned, welcome };
  }
  function award(p) {
    const s = st(p.key), card = targetOf(p);
    if (!s.due || !card) return 0;
    s.due--; s.earned[card] = { at: now() }; save();
    for (const uid of members(p)) {
      const u = db.users[uid];
      if (u) send(uid, T(u)[0](card), { reply_markup: { inline_keyboard: [[openBtn(u, p.key)]] } });
      toUser(uid, { t: 'nft' });
    }
    return card;
  }
  const settling = new Set();
  async function settle(p) {   // сеть не ответила — открытка не сгорает, повторим позже
    if (settling.has(p.key)) return;
    settling.add(p.key);
    try { for (const x of members(p)) await refreshHeld(x, true); award(p); }
    catch (e) { console.error('nft settle', e.message); }
    finally { settling.delete(p.key); }
  }

  // ---------- кошелёк: привязка с подписью ton_proof, чтобы нельзя было назвать чужой адрес ----------
  const SECRET = crypto.createHash('sha256').update('tmh-nft:' + (process.env.BOT_TOKEN || 'dev')).digest();
  const mac = (s) => crypto.createHmac('sha256', SECRET).update(s).digest('hex').slice(0, 24);
  const proofPayload = (uid) => { const exp = now() + 15 * 60000; return `${exp}.${mac(uid + '.' + exp)}`; };
  const payloadOk = (uid, pl) => { const [exp, m] = String(pl).split('.'); return +exp > now() && m === mac(uid + '.' + exp); };
  const domains = () => [new URL(APP_URL).host, 'touch.crownville.online', ...cfg().domains];

  async function tonapi(url) {
    const r = await fetch('https://tonapi.io' + url, { headers: HDR, signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error('tonapi ' + r.status);
    return r.json();
  }
  async function verifyProof(uid, address, proof) {
    const addr = Address.parse(String(address));
    const domain = String((proof.domain || {}).value || '');
    if (!payloadOk(uid, proof.payload) || !domains().includes(domain)) return false;
    if (Math.abs(now() / 1000 - Number(proof.timestamp)) > 15 * 60) return false;
    const pk = (await tonapi(`/v2/accounts/${addr.toRawString()}/publickey`)).public_key;
    if (!/^[0-9a-f]{64}$/i.test(pk || '')) return false;
    const wc = Buffer.alloc(4); wc.writeInt32BE(addr.workChain);
    const dl = Buffer.alloc(4); dl.writeUInt32LE(Buffer.byteLength(domain));
    const ts = Buffer.alloc(8); ts.writeBigUInt64LE(BigInt(proof.timestamp));
    const msg = Buffer.concat([Buffer.from('ton-proof-item-v2/'), wc, addr.hash, dl, Buffer.from(domain), ts, Buffer.from(String(proof.payload))]);
    const full = crypto.createHash('sha256').update(Buffer.concat([Buffer.from([0xff, 0xff]), Buffer.from('ton-connect'), crypto.createHash('sha256').update(msg).digest()])).digest();
    const key = crypto.createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(pk, 'hex')]), format: 'der', type: 'spki' });
    return crypto.verify(null, full, key, Buffer.from(String(proof.signature), 'base64'));
  }
  function linkWallet(uid, raw) {
    for (const [x, w] of Object.entries(db.nftWallets)) if (x !== uid && w.addr === raw) delete db.nftWallets[x];
    db.nftWallets[uid] = { addr: raw, at: now(), held: [], checked: 0 };
    save();
  }
  // какие наши NFT сейчас на кошельке (выставленные на продажу не считаются)
  async function refreshHeld(uid, force) {
    const w = db.nftWallets[uid], coll = collectionAddr();
    if (!w || !coll || w.dev) return;
    if (!force && now() - w.checked < 120000) return;
    const j = await tonapi(`/v2/accounts/${w.addr}/nfts?collection=${coll.toRawString()}&limit=1000&indirect_ownership=false`);
    w.held = (j.nft_items || []).filter((it) => !it.sale && db.nftItems[it.index]).map((it) => ({ n: db.nftItems[it.index].n, index: it.index }));
    w.checked = now(); save();
  }
  // набор для подарка: по одному ещё не использованному NFT каждого номера
  function fullSet(p) {
    const pick = new Map();
    for (const h of heldOf(p)) if (!db.nftGiftUsed[h.index] && !pick.has(h.n)) pick.set(h.n, h.index);
    return pick.size === CARDS ? [...pick.values()] : null;
  }

  // ---------- курс CROWN ----------
  let rate = { v: 0, at: 0 };
  async function crownPerGram() {
    const c = cfg();
    if (c.crownPerGram > 0) return c.crownPerGram;
    if (!JETTON) return 0;
    if (now() - rate.at < 600000) return rate.v;
    try {
      const j = await tonapi(`/v2/rates?tokens=${JETTON}&currencies=ton`);
      const ton = Object.values(j.rates || {})[0]?.prices?.TON;
      rate = { v: ton > 0 ? 1 / ton : 0, at: now() };
    } catch { rate = { v: 0, at: now() - 540000 }; }
    return rate.v;
  }

  // ---------- картинки и метаданные ----------
  const imgName = (n) => crypto.createHash('sha256').update('tmh-card-' + n).digest('hex').slice(0, 20) + '.jpg';
  const imgUrl = (n) => '/nft/img/' + imgName(n);

  async function view(uid, p) {
    const s = st(p.key);
    const c = cfg(), cr = mintReady() ? await crownPerGram() : 0;
    const have = haveSet(p), held = heldOf(p);
    const cards = Array.from({ length: CARDS }, (_, i) => {
      const n = i + 1, earned = !!s.earned[n], mine = held.some((h) => h.n === n), minted = !!s.minted[n];
      const order = Object.values(db.nftOrders).find((o) => o.key === p.key && o.n === n && ['paid', 'minting', 'check'].includes(o.status));
      return { n, earned, held: mine, minted, pending: !!order, price: priceOf(n), crown: cr ? Math.ceil(priceOf(n) * cr) : 0, img: earned || mine || minted ? imgUrl(n) : '' };
    });
    const last = db.nftClaims.filter((x) => x.key === p.key).slice(-1)[0];
    return {
      premium: eligible(p), run: runNow(s), today: s.day === dayOf(now()), target: targetOf(p), need: RUN, cards,
      count: have.size, onWallet: new Set(held.map((h) => h.n)).size,
      wallet: db.nftWallets[uid] ? Address.parse(db.nftWallets[uid].addr).toString({ bounceable: false }) : '',
      walletRaw: db.nftWallets[uid] ? db.nftWallets[uid].addr : '', welcome: s.welcome ? imgUrl('welcome') : '',
      mintOn: mintReady(), giftOn: !!(c.giftOn && prizesLeft().length), giftReady: !!fullSet(p),
      gift: last ? { title: last.title, emoji: last.emoji, status: last.status, at: last.at } : null,
    };
  }

  // ---------- минт: заказ → оплата с кодом в комментарии → минт сервером на кошелёк человека ----------
  async function order(uid, p, body) {
    const n = Number(body.card), s = st(p.key), w = db.nftWallets[uid];
    if (!mintReady()) return [400, { error: 'mint_off' }];
    if (!s.earned[n]) return [400, { error: 'not_earned' }];
    if (!w) return [400, { error: 'need_wallet' }];
    const busy = Object.values(db.nftOrders).some((o) => o.key === p.key && o.n === n && ['paid', 'minting', 'check', 'minted'].includes(o.status));
    if (s.minted[n] || busy) return [400, { error: 'minted' }];
    const c = cfg(), cur = body.currency === 'crown' ? 'crown' : 'ton';
    let amount = priceOf(n);
    if (cur === 'crown') {
      const r = await crownPerGram();
      if (!r || !JETTON) return [400, { error: 'no_rate' }];
      amount = Math.ceil(amount * r);
    }
    const code = 'TMN' + crypto.randomBytes(4).toString('hex').toUpperCase();
    const o = { code, uid, key: p.key, n, cur, amount, to: w.addr, pay: c.wallet, status: 'new', created: now(), expires: now() + 30 * 60000 };
    const comment = `Touch My Heart NFT ${n}, order ${code}`;
    const text = beginCell().storeUint(0, 32).storeStringTail(comment).endCell();
    const dest = Address.parse(c.wallet);
    let msg;
    if (cur === 'ton') {
      msg = { address: dest.toString({ bounceable: false }), amount: toNano(amount.toFixed(1)).toString(), payload: text.toBoc().toString('base64') };
    } else {
      const owner = Address.parse(w.addr);
      const j = await tonapi(`/v2/accounts/${w.addr}/jettons/${JETTON}`).catch(() => null);
      const jw = j && j.wallet_address && j.wallet_address.address;
      if (!jw || Number(j.balance || 0) / 1e9 + 1e-6 < amount) return [400, { error: 'low_crown' }];
      const payload = beginCell().storeUint(0xf8a7ea5, 32).storeUint(BigInt(o.created), 64).storeCoins(toNano(String(amount))).storeAddress(dest).storeAddress(owner)
        .storeBit(0).storeCoins(1n).storeBit(1).storeRef(text).endCell();
      msg = { address: Address.parse(jw).toString(), amount: toNano('0.07').toString(), payload: payload.toBoc().toString('base64') };
    }
    db.nftOrders[code] = o; save();
    return [200, { order: { code, amount, cur }, tx: { validUntil: Math.floor(o.expires / 1000), from: w.addr, messages: [msg] } }];
  }
  function markPaid(code, amount, cur, id) {
    const o = db.nftOrders[code];
    const odd = (why) => { console.log('nft:', why, code, amount, cur, id); sendTeam(`⚠️ Touch My Heart NFT: ${why}. Код ${code}, пришло ${amount} ${cur}, операция ${id}. Проверьте, возможно нужен возврат.`); return false; };
    if (!o || o.status !== 'new' || o.cur !== cur) return odd('платёж без открытого заказа');
    if (amount + 1e-6 < o.amount) { o.short = amount; save(); return odd(`пришло меньше цены ${o.amount}`); }
    // пока человек платил, эту открытку могли оплатить вторым заказом
    const twin = Object.values(db.nftOrders).some((x) => x !== o && x.key === o.key && x.n === o.n && ['paid', 'minting', 'check', 'minted'].includes(x.status));
    o.status = twin ? 'refund' : 'paid'; o.paidAt = now(); o.tx = id; save();
    if (twin) sendTeam(`⚠️ Touch My Heart NFT: вторая оплата за открытку № ${o.n} (${code}, ${amount} ${cur}). Нужен ручной возврат.`);
    return true;
  }
  let scanning = false;
  async function scanPayments() {
    if (scanning) return;
    scanning = true;
    try { await scanOnce(); } finally { scanning = false; }
  }
  async function scanOnce() {
    const open = Object.values(db.nftOrders).filter((o) => o.status === 'new' && o.expires > now() - 7 * DAY);
    if (!open.length) return;
    for (const pay of new Set(open.map((o) => o.pay))) {
      const seen = (id) => db.nftSeen.includes(id);
      const mark = (id) => { db.nftSeen.push(id); if (db.nftSeen.length > 3000) db.nftSeen.splice(0, 1000); save(); };
      const codeIn = (t) => (String(t || '').toUpperCase().match(/\bTMN[0-9A-F]{8}\b/) || [''])[0];
      try {
        const raw = Address.parse(pay).toRawString().toLowerCase();
        const d = await tonapi(`/v2/blockchain/accounts/${raw}/transactions?limit=100`);
        for (const x of (d.transactions || []).slice().reverse()) {
          const m = x.in_msg || {}, code = codeIn(m.decoded_body && m.decoded_body.text), id = 't:' + x.hash;
          if (!code || !x.success || m.bounced || seen(id)) continue;
          mark(id); markPaid(code, Number(m.value || 0) / 1e9, 'ton', id);
        }
        if (JETTON && open.some((o) => o.cur === 'crown')) {
          const h = await tonapi(`/v2/accounts/${raw}/jettons/${JETTON}/history?limit=100`);
          for (const e of (h.events || []).slice().reverse()) {
            if (!e.event_id || e.in_progress) continue;
            (e.actions || []).forEach((a, i) => {
              const j = a.type === 'JettonTransfer' && a.status === 'ok' ? a.JettonTransfer : null;
              if (!j || String((j.recipient || {}).address || '').toLowerCase() !== raw) return;
              const code = codeIn(j.comment), id = 'j:' + e.event_id + ':' + i;
              if (!code || seen(id)) return;
              mark(id); markPaid(code, Number(j.amount || 0) / 1e9, 'crown', id);
            });
          }
        }
      } catch (e) { console.error('nft scan', e.message); }
    }
  }

  async function mintCtx() {
    if (mintKeyCache) return mintKeyCache;
    const { TonClient, WalletContractV5R1 } = await import('@ton/ton');
    const { mnemonicToPrivateKey } = await import('@ton/crypto');
    const env = Object.fromEntries(fs.readFileSync(KEY_FILE, 'utf8').split(/\r?\n/).filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]));
    const kp = await mnemonicToPrivateKey(String(env.MNEMONIC || '').split(/\s+/));
    const wallet = WalletContractV5R1.create({ workchain: 0, publicKey: kp.publicKey });
    const client = new TonClient({ endpoint: 'https://toncenter.com/api/v2/jsonRPC', apiKey: env.TONCENTER_API_KEY || undefined, timeout: 20000 });
    if (!wallet.address.equals(Address.parse(cfg().owner))) throw new Error('ключ минта не от кошелька owner из настроек');
    return (mintKeyCache = { client, wallet, kp, opened: client.open(wallet) });
  }
  async function itemOwner(c, coll, index) {
    const a = (await c.client.runMethod(coll, 'get_nft_address_by_index', [{ type: 'int', value: BigInt(index) }])).stack.readAddress();
    await sleep(1200);
    const d = (await c.client.runMethod(a, 'get_nft_data')).stack;
    d.readNumber(); d.readNumber(); d.readAddress();
    return d.readAddress();
  }
  function done(o) {
    const s = st(o.key);
    o.status = 'minted'; o.mintedAt = now();
    s.minted[o.n] = { index: o.index, uid: o.uid, at: now() };
    const w = db.nftWallets[o.uid];
    if (w && w.addr === o.to && !w.held.some((h) => h.index === o.index)) w.held.push({ n: o.n, index: o.index });
    save();
    const u = db.users[o.uid];
    if (u) send(o.uid, T(u)[1](o.n), { reply_markup: { inline_keyboard: [[openBtn(u, o.key)]] } });
    toUser(o.uid, { t: 'nft' });
  }
  let minting = false;
  async function mintNext() {
    if (minting || !mintReady()) return;
    const o = Object.values(db.nftOrders).filter((x) => x.status === 'paid').sort((a, b) => a.paidAt - b.paidAt)[0];
    if (!o || stuck()) return;   // неясный исход прошлого минта — сначала ручная проверка
    minting = true;
    try {
      if (MINT_DRY) {
        o.index = Object.keys(db.nftItems).length; db.nftItems[o.index] = { n: o.n, key: o.key, uid: o.uid, at: now() };
        done(o); return;
      }
      const { internal, SendMode } = await import('@ton/ton');
      const c = await mintCtx(), coll = collectionAddr();
      const bal = Number(await c.client.getBalance(c.wallet.address)) / 1e9;
      if (bal < 0.12) { warn('low', `⚠️ Touch My Heart NFT: на кошельке минта ${bal} Грам, минт стоит. Пополните.`); return; }
      const index = (await c.client.runMethod(coll, 'get_collection_data')).stack.readNumber();
      if (db.nftItems[index] && db.nftItems[index].code !== o.code) { console.log('nft: номер ещё занят прошлым минтом, ждём', index); return; }
      const to = Address.parse(o.to), seqno = await c.opened.getSeqno();
      o.index = index; o.status = 'minting';
      db.nftItems[index] = { n: o.n, key: o.key, uid: o.uid, code: o.code, at: now() };
      save(); await sleep(700);   // сначала записать на диск, потом отправлять в сеть
      await c.opened.sendTransfer({ seqno, secretKey: c.kp.secretKey, sendMode: SendMode.PAY_GAS_SEPARATELY,
        messages: [internal({ to: coll, value: toNano('0.07'), bounce: true, body: mintBody(index, to, seqno) })] });
      for (let i = 0; i < 30; i++) {
        await sleep(5000);
        try { if ((await itemOwner(c, coll, index)).equals(to)) { done(o); return; } } catch {}
      }
      o.status = 'check'; save();
      sendTeam(`⚠️ Touch My Heart NFT: минт ${o.code} (№ ${o.n}, индекс ${index}) не подтвердился. Посмотрите в обозревателе и напишите боту: /nftmint ok ${o.code} (NFT есть) или /nftmint retry ${o.code} (NFT нет).`);
    } catch (e) {
      console.error('nft mint', e.message);
      if (o.status === 'minting') { o.status = 'check'; save(); sendTeam(`⚠️ Touch My Heart NFT: минт ${o.code} оборвался (${e.message}). После проверки: /nftmint ok ${o.code} или /nftmint retry ${o.code}`); }
    } finally { minting = false; }
  }
  const warned = {};
  function warn(k, text) { if (now() - (warned[k] || 0) > 6 * 3600000) { warned[k] = now(); sendTeam(text); } }

  // ---------- подарок Telegram ----------
  // приз: { id, title, emoji, weight, type:'stars', giftId } или { id, title, emoji, weight, type:'nft', stock }
  const wonOf = (id) => db.nftClaims.filter((x) => x.prize === id).length;
  function prizesLeft() {
    return cfg().prizes.filter((x) => x.weight > 0 && (x.type === 'stars' ? x.giftId : x.type === 'nft' && (x.stock || 0) > wonOf(x.id)));
  }
  function draw() {
    const list = prizesLeft(), W = list.reduce((a, x) => a + Math.round(x.weight * 100), 0);
    if (!W) return null;
    let r = crypto.randomInt(W);
    for (const x of list) { r -= Math.round(x.weight * 100); if (r < 0) return x; }
    return list[list.length - 1];
  }
  const busyGift = new Set();
  async function openGift(uid, p) {
    const c = cfg();
    if (!c.giftOn || !prizesLeft().length) return [400, { error: 'gift_off' }];
    if (!eligible(p)) return [400, { error: 'need_premium' }];
    if (busyGift.has(p.key)) return [429, { error: 'busy' }];
    busyGift.add(p.key);
    try {
      for (const x of members(p)) await refreshHeld(x, true);   // владение проверяется заново прямо перед розыгрышем
      const set = fullSet(p);
      if (!set) return [400, { error: 'no_set' }];
      const prize = draw();
      if (!prize) return [400, { error: 'gift_off' }];
      const claim = { id: db.nftClaims.length + 1, uid, key: p.key, prize: prize.id, title: prize.title, emoji: prize.emoji || '🎁', type: prize.type, set, at: now(), status: 'wait' };
      db.nftClaims.push(claim);
      for (const i of set) db.nftGiftUsed[i] = claim.id;
      save(); await sleep(700);
      if (prize.type === 'stars' && c.giftAuto && !NO_BOT) {
        const r = await tg('sendGift', { user_id: +uid, gift_id: String(prize.giftId) });
        claim.status = r && r.ok ? 'sent' : 'wait';
        if (!r || !r.ok) claim.error = String((r && r.description) || 'нет ответа').slice(0, 160);
        save();
      }
      const u = db.users[uid];
      send(uid, `${T(u)[2]} ${claim.emoji} ${claim.title}` + (claim.status === 'sent' ? '' : `\n${T(u)[3]}`), { reply_markup: { inline_keyboard: [[openBtn(u, p.key)]] } });
      sendTeam(`🎁 Touch My Heart: подарок № ${claim.id} — ${claim.title} (${claim.type}) для ${u.first_name || ''} ${u.username ? '@' + u.username : ''} id ${uid}. ` +
        (claim.status === 'sent' ? 'Отправлен автоматически.' : `Нужно отправить вручную${claim.error ? ' (' + claim.error + ')' : ''}, потом напишите боту /nftgift ${claim.id}`));
      return [200, { won: { title: claim.title, emoji: claim.emoji, status: claim.status } }];
    } finally { busyGift.delete(p.key); }
  }
  // /nftgift N — владелец отметил ручную отправку
  function onCmd(m) {
    if (!TEAM.includes(String(m.from.id))) return false;
    const mm = String(m.text || '').match(/^\/nftmint\s+(ok|retry)\s+(TMN[0-9A-F]{8})/i);
    if (/^\/nftmint\b/.test(m.text || '')) {
      const o = mm && db.nftOrders[mm[2].toUpperCase()];
      if (!o || o.status !== 'check') { sendTeam('Нет такого заказа на проверке. Формат: /nftmint ok КОД или /nftmint retry КОД'); return true; }
      if (mm[1].toLowerCase() === 'ok') done(o);
      else { if (db.nftItems[o.index] && db.nftItems[o.index].code === o.code) delete db.nftItems[o.index]; delete o.index; o.status = 'paid'; save(); }
      sendTeam(`Отметил: ${o.code} → ${o.status}.`);
      return true;
    }
    const n = Number((String(m.text || '').match(/^\/nftgift\s+(\d+)/) || [])[1]);
    const claim = db.nftClaims.find((x) => x.id === n);
    if (claim) { claim.status = 'sent'; claim.sentAt = now(); save(); }
    sendTeam(claim ? `Отметил: подарок № ${n} отправлен.` : 'Не нашёл такой номер. Формат: /nftgift 3');
    return true;
  }

  async function api(route, body, uid) {
    const p = db.pairs[body.key];
    const mine = p && [p.a, p.b].includes(uid) && p.status === 'active' && !p.kid && !p.bot;
    if (route === 'nft/proof') return [200, { payload: proofPayload(uid) }];
    if (route === 'nft/wallet') {
      try { if (!body.proof || !(await verifyProof(uid, body.address, body.proof))) return [400, { error: 'bad_proof' }]; }
      catch (e) { console.error('nft proof', e.message); return [400, { error: 'bad_proof' }]; }
      linkWallet(uid, Address.parse(String(body.address)).toRawString());
      await refreshHeld(uid, true).catch(() => {});
      return [200, mine ? await view(uid, p) : { ok: true }];
    }
    if (route === 'nft/unlink') { delete db.nftWallets[uid]; save(); return [200, mine ? await view(uid, p) : { ok: true }]; }
    if (!mine) return [400, { error: 'bad_pair' }];
    if (route === 'nft/state') {
      for (const x of members(p)) await refreshHeld(x).catch((e) => console.error('nft held', e.message));
      return [200, await view(uid, p)];
    }
    if (route === 'nft/order') return order(uid, p, body);
    if (route === 'nft/order/status') {
      scanPayments().then(mintNext).catch((e) => console.error('nft', e.message));   // не ждём: минт идёт минуты
      const o = db.nftOrders[body.code];
      return [200, { status: o && o.uid === uid ? o.status : '', short: o && o.short, state: await view(uid, p) }];
    }
    if (route === 'nft/gift') {
      const r = await openGift(uid, p).catch((e) => { console.error('nft gift', e.message); return [500, { error: 'server' }]; });
      if (r[0] === 200) r[1].state = await view(uid, p);
      return r;
    }
    // ---- только песочница ----
    if (DEV_KEY && route === 'nft/dev') {
      const s = st(p.key);
      if (body.run != null) { s.run = +body.run; s.day = dayOf(now() - (body.ago == null ? 1 : +body.ago) * DAY); }
      if (body.earn) for (const n of [].concat(body.earn)) s.earned[n] = { at: now() };
      if (body.wallet) db.nftWallets[uid] = { addr: Address.parse(body.wallet).toRawString(), at: now(), held: [], checked: 0, dev: true };
      if (body.held && db.nftWallets[uid]) { db.nftWallets[uid].dev = true; db.nftWallets[uid].held = body.held; }
      if (body.paid) markPaid(body.paid.code, +body.paid.amount, body.paid.cur || 'ton', 'dev:' + body.paid.code);
      if (body.spark) { const r = onSpark(p); await mintNext(); save(); return [200, { spark: r, state: await view(uid, p) }]; }
      await mintNext(); save();
      return [200, { state: await view(uid, p), orders: Object.values(db.nftOrders).filter((o) => o.key === p.key) }];
    }
    return [404, { error: 'no route' }];
  }

  // /nft/collection.json, /nft/meta/<index>.json, /nft/img/<hash>.jpg
  function http(url, res) {
    const reply = (obj) => { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'max-age=3600', 'access-control-allow-origin': '*' }); res.end(JSON.stringify(obj)); return true; };
    const no = () => { res.writeHead(404); res.end(); return true; };
    if (url.pathname === '/nft/collection.json') return reply({ name: 'Touch My Heart', description: 'Love means… Twelve cards earned by couples in the Touch My Heart app, one for every ten days of touch, skipped days do not reset the count.', image: new URL(imgName(12), NFT_BASE + 'img/').href, social_links: ['https://t.me/touchmyheart_app'] });
    let m = url.pathname.match(/^\/nft\/meta\/(\d{1,9})\.json$/);
    if (m) {
      const it = db.nftItems[m[1]];
      if (!it) return no();
      return reply({ name: `Touch My Heart #${it.n}`, description: `Love means… ${CAPTIONS[it.n - 1]}`, image: NFT_BASE + 'img/' + imgName(it.n), attributes: [{ trait_type: 'Card', value: it.n }, { trait_type: 'Love means', value: CAPTIONS[it.n - 1] }] });
    }
    m = url.pathname.match(/^\/nft\/img\/([0-9a-f]{20}\.jpg)$/);
    if (m) {
      const n = [...Array.from({ length: CARDS }, (_, i) => i + 1), 'welcome'].find((x) => imgName(x) === m[1]);
      const f = n && path.join(DIR, 'nft-art', n + '.jpg');
      if (!f || !fs.existsSync(f)) return no();
      res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'max-age=2592000', 'access-control-allow-origin': '*' });
      fs.createReadStream(f).pipe(res);
      return true;
    }
    return no();
  }

  // перезапуск посреди минта: исход неизвестен, разбирает владелец
  for (const o of Object.values(db.nftOrders)) if (o.status === 'minting') {
    o.status = 'check'; save();
    setTimeout(() => sendTeam(`⚠️ Touch My Heart NFT: перезапуск во время минта ${o.code} (№ ${o.n}). Проверьте и напишите /nftmint ok ${o.code} или /nftmint retry ${o.code}`), 5000);
  }
  if (!NO_BOT || DEV_KEY) setInterval(() => {
    for (const p of Object.values(db.pairs)) if (db.nftPairs[p.key] && db.nftPairs[p.key].due) settle(p);
    checkHealth();
    if (Object.keys(db.nftOrders).length) scanPayments().then(mintNext).catch((e) => console.error('nft', e.message));
  }, 20000).unref();

  return { onSpark, api, http, onCmd, view };
}
