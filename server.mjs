// Touch My Heart — сервер мини-аппы: бот (long polling), API, WebSocket-комнаты пар.
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { WebSocketServer } from 'ws';
import { Address, beginCell, toNano } from '@ton/core';
import { makeIntake } from './autopilot-intake.mjs';
import { t, langOf, fmtDay, LANGS } from './bot-i18n.mjs';
import { sendPayout, payoutAddress } from './payout.mjs';
import { initNft } from './tmh-nft.mjs';   // TMH-NFT
import { initTips } from './tmh-tips.mjs';   // TMH-TIPS
import { initPrice } from './tmh-price.mjs';   // TMH-PRICE
import { initNews } from './tmh-news.mjs';
import { initHoro } from './tmh-horo.mjs';   // TMH-HORO 15.12: гороскопы и совместимость знаков
import { initGames } from './tmh-games.mjs';   // TMH-GAMES 07.12 (Олег): бильярд и крестики-нолики для всех   // TMH-NEWS 23.11 (Олег): Ингрид и Эрик пишут о новостях Crownville

const DIR = path.dirname(new URL(import.meta.url).pathname);
// RIGHTS-20261204: слово Алексея, Олега или Дрона = слово владельца; запросы подтверждения уходят всем троим, подтверждает первый ответивший
const TEAM = ['<ADMIN_TG_ID>', '<ADMIN_TG_ID>', '446223925'];
const FIN_JOURNAL = path.join(DIR, 'data', 'fin-journal.jsonl');
function finLog(o) { try { fs.appendFileSync(FIN_JOURNAL, JSON.stringify({ ts: new Date().toISOString(), project: 'touchheart', ...o }) + '\n'); } catch (e) { console.error('fin-journal', e.message); } }
function sendTeam(text, extra) { for (const id of TEAM) { try { send(id, text, extra); } catch (e) {} } }
const TOKEN = process.env.BOT_TOKEN;
const PORT = +(process.env.PORT || 3240);
const HOST = process.env.HOST || '127.0.0.1';
const APP_URL = process.env.APP_URL || 'https://touch.crownville.online/';
const NO_BOT = process.env.NO_BOT === '1';     // песочница: без опроса бота
const DEV_KEY = process.env.DEV_KEY || '';      // песочница: вход без Telegram
const SANDBOX = process.env.SANDBOX === '1' && !!DEV_KEY;   // TMH-SAFE: команды dev/* только здесь
const DATA_DIR = path.join(DIR, 'data');
const DB_FILE = path.join(DATA_DIR, process.env.DB_NAME || 'db.json');
// Премиум за CROWN: кошелёк приёма, жетон и цена — из .env. Пока чего-то нет, кнопка оплаты показывает «скоро».
const PREMIUM_WALLET = process.env.PREMIUM_WALLET || '';
const JETTON = process.env.JETTON || '';
const PRICE = +(process.env.PREMIUM_PRICE || 0);   // CROWN за PREMIUM_DAYS дней
const PREMIUM_DAYS = +(process.env.PREMIUM_DAYS || 30);
const PAY = PREMIUM_WALLET ? Address.parse(PREMIUM_WALLET) : null;
const PAY_RAW = PAY ? PAY.toRawString().toLowerCase() : '';
const payOn = () => !!(PAY && JETTON && PRICE > 0);
const STARS = +(process.env.PREMIUM_STARS || 0);   // ⭐ за 30 дней, подписка Telegram Stars (продлевается сама)
// Сроки: месяц — базовая цена; полгода и год чуть дешевле в пересчёте на месяц (Олег 09.11: −10% и −15%)
const D6 = +(process.env.DISC_6M || 10), D12 = +(process.env.DISC_12M || 15);
const PLANS = {
  m1: { days: 30, crown: PRICE, stars: STARS },
  m6: { days: 182, crown: Math.round(PRICE * 6 * (1 - D6 / 100)), stars: Math.round(STARS * 6 * (1 - D6 / 100)), disc: D6 },
  m12: { days: 365, crown: Math.round(PRICE * 12 * (1 - D12 / 100)), stars: Math.round(STARS * 12 * (1 - D12 / 100)), disc: D12 },
};
const planOf = (id) => PLANS[id] || PLANS.m1;
if (!TOKEN) { console.error('BOT_TOKEN не задан'); process.exit(1); }
fs.mkdirSync(DATA_DIR, { recursive: true });

// ---------- хранилище ----------
let db = { users: {}, pairs: {}, groups: {}, wanted: {}, subs: {}, orders: {}, payments: [], seen: [] };
try { db = { ...db, ...JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) }; } catch {}
let saveT = null;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    fs.writeFileSync(DB_FILE + '.tmp', JSON.stringify(db));
    fs.renameSync(DB_FILE + '.tmp', DB_FILE);
  }, 400);
}
const unameIdx = new Map();
for (const u of Object.values(db.users)) if (u.username) unameIdx.set(u.username.toLowerCase(), u.id);

const pairKey = (a, b) => [String(a), String(b)].sort().join('_');
const other = (p, uid) => (String(p.a) === String(uid) ? p.b : p.a);
const nameOf = (u) => (u ? (u.first_name || '') + (u.username ? ` (@${u.username})` : '') : '?');
// аватарка из Телеграма (20.11, Олег): подписанная ссылка /ava/<id>.jpg?s=…, чужие id без подписи не отдаём
// новое фото пришло при входе — сбросить «фото нет» и суточный кэш (функция ниже, файлы в data/ava)
function avaFresh(id) { try { avaMiss.delete(id); fs.unlinkSync(path.join(DATA_DIR, 'ava', id + '.jpg')); } catch {} }
const avaSig = (id) => crypto.createHmac('sha256', String(TOKEN || 'x')).update('ava:' + id).digest('hex').slice(0, 16);
const pub = (u) => (u ? { id: u.id, ...(Number.isInteger(u.zodiac) ? { zodiac: u.zodiac } : {}), /* TMH-HORO */ first_name: u.first_name || '', last_name: u.last_name || '', username: u.username || '', ava: u.mob ? ({ '-1001': '/ingrid-ava.jpg', '-1002': '/erik-ava.jpg' }[String(u.id)] || '') : /^\d+$/.test(String(u.id)) ? `/ava/${u.id}.jpg?s=${avaSig(u.id)}&v=${u.avaOwn || 0}` : '' } : null);   // Ингрид — лицо с эталона амбассадорки
const now = () => Date.now();

let BOT_USERNAME = 'touchmyheart_app';

// ---------- Telegram ----------
async function tg(method, body) {
  try {
    const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}),
    });
    const j = await r.json();
    if (!j.ok && method !== 'getUpdates') console.error('tg', method, j.description);
    return j;
  } catch (e) { console.error('tg', method, e.message); return { ok: false }; }
}
const openBtn = (u, key) => ({
  text: t(u, 'open'),
  web_app: { url: APP_URL + (key ? `?pair=${key}` : '') },
});
function send(uid, text, extra = {}) {
  const u = db.users[uid];
  if (!NO_BOT && u && u.started) return tg('sendMessage', { chat_id: uid, text, ...extra });
}
// сообщение с обложкой (руки у запотевшего стекла); после первой отправки берём file_id из Telegram
// обложка сменилась (20.11: 16:9 из Gemini) — старый file_id Телеграма больше не годится
const COVER_V = (() => { try { const st = fs.statSync(path.join(DIR, 'public', 'cover.jpg')); return st.size + ':' + Math.round(st.mtimeMs); } catch { return ''; } })();
if (db.coverV !== COVER_V) { db.coverV = COVER_V; delete db.coverId; }
let coverId = db.coverId || '';
async function sendPic(uid, caption, extra = {}, force) {
  const u = db.users[uid];
  if (NO_BOT || !u || (!u.started && !force)) return;
  const r = await tg('sendPhoto', { chat_id: uid, photo: coverId || APP_URL + 'cover.jpg?v=' + encodeURIComponent(COVER_V), caption: caption.slice(0, 1024), ...extra });
  if (r && r.ok && !coverId) { const ph = r.result.photo; coverId = db.coverId = ph[ph.length - 1].file_id; save(); }
  if (!r || !r.ok) return tg('sendMessage', { chat_id: uid, text: caption, ...extra });
  return r;
}

// START-ART 04.12 (Олег): приветствие /start со своей картинкой (cover.jpg остаётся для остальных сообщений).
// Подпись над картинкой, кнопка под ней. Не вышло — обычный sendMessage.
// START-ART-14 04.12: главная кнопка /start — как на картинке этого языка.
const START_OPEN = { ru: 'ОТКРЫТЬ', en: 'OPEN', uk: 'ВІДКРИТИ', es: 'ABRIR', pt: 'ABRIR', de: 'ÖFFNEN', tr: 'AÇ', id: 'BUKA', vi: 'MỞ', zh: '打开', ja: '開く', ko: '열기', hi: 'खोलें', ar: 'افتح' };
async function sendWelcome(u) {
  if (NO_BOT || !u || !u.started) return;
  const l = langOf(u), art = l === 'ru' || l === 'uk' ? 'ru' : 'en', btn = openBtn(u);   // START-ART: две картинки, кнопка на языке человека
  btn.text = '▶️ ' + START_OPEN[l];
  const caption = t(u, 'welcome'), extra = { reply_markup: { inline_keyboard: [[btn]] } };
  try {
    const file = path.join(DIR, 'start-art', art + '.jpg'), st = fs.statSync(file), ver = st.size + ':' + Math.round(st.mtimeMs);
    const saved = db.startArt && db.startArt[art];
    const fields = { chat_id: u.id, caption: caption.slice(0, 1024), show_caption_above_media: true, ...extra };
    let r;
    if (saved && saved.ver === ver) r = await tg('sendPhoto', { ...fields, photo: saved.id });
    else {
      const fd = new FormData();
      for (const [k, v] of Object.entries(fields)) fd.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
      fd.append('photo', new Blob([fs.readFileSync(file)], { type: 'image/jpeg' }), art + '.jpg');
      r = await (await fetch(`https://api.telegram.org/bot${TOKEN}/sendPhoto`, { method: 'POST', body: fd, signal: AbortSignal.timeout(20000) })).json();
      if (!r.ok) console.error('tg sendPhoto (start)', r.description);
    }
    if (r && r.ok) {
      const ph = r.result && r.result.photo;
      if (ph && ph.length) { db.startArt = db.startArt || {}; db.startArt[art] = { ver, id: ph[ph.length - 1].file_id }; save(); }
      return r;
    }
    if (/file/i.test((r && r.description) || '') && db.startArt) { delete db.startArt[art]; save(); }
  } catch (e) { console.error('start-art', e.message); }
  return tg('sendMessage', { chat_id: u.id, text: caption, ...extra });
}

function upsertUser(from, opts = {}) {
  const id = String(from.id);
  const old = db.users[id] || {};
  const isNew = !old.id;
  if (old.username && old.username.toLowerCase() !== (from.username || '').toLowerCase()) unameIdx.delete(old.username.toLowerCase());
  const u = db.users[id] = {
    ...old, id, first_name: from.first_name || '', last_name: from.last_name || '',
    username: from.username || '', lang: from.language_code || old.lang || '',
    started: old.started || !!opts.started || !!from.allows_write_to_pm, seen: now(),
  };
  // фото профиля, которое Телеграм сам передаёт мини-апке при входе: у многих оно скрыто от ботов настройками приватности
  if (/^https:\/\/t\.me\/i\/userpic\/[^\s]+\.(jpe?g|png|webp)$/i.test(from.photo_url || '') && from.photo_url !== old.photoUrl) {
    u.photoUrl = from.photo_url; avaFresh(id);
  }
  if (u.username) unameIdx.set(u.username.toLowerCase(), id);
  markVisit(id, isNew);
  // 02.12 Олег: новым людям — премиум на 3 дня бесплатно (один раз)
  if (isNew && !u.mob) { db.newTrial = db.newTrial || {}; if (!db.newTrial[id]) db.newTrial[id] = now() + NEW_TRIAL_DAYS * 86400000; setTimeout(ensureBotPairs, 500); }
  // реферал: человек закрепляется за тем, чья ссылка привела его ПЕРВЫЙ раз, навсегда
  const w = !opts.anon && u.username && db.wanted[u.username.toLowerCase()];   // АНОНИМ: кто пришёл по ссылке an_ — того чужой прошлый поиск не превращает в именованный запрос
  if (isNew) {
    const ref = opts.ref && db.users[opts.ref] && opts.ref !== id ? opts.ref : (w && w.find((x) => x !== id && db.users[x])) || '';
    if (ref) {
      u.ref = ref; u.refAt = now();
      const ru = db.users[ref];
      send(ref, t(ru, 'refJoined'));   // 07.12 Олег: приглашённые анонимны — без имени и @ника
    }
  }
  // кто-то искал этого человека до его прихода — превращаем в запросы
  if (w) {
    delete db.wanted[u.username.toLowerCase()];
    for (const fromId of w) if (fromId !== id && db.users[fromId]) createRequest(fromId, id);
  }
  save();
  return u;
}

// ---------- посещения по дням (Олег 10.11): кто заходил в бота/приложение, по Москве; /stats — только админам ----------
db.days = db.days || {};
const dayOf = (ms) => new Date(ms + 3 * 3600e3).toISOString().slice(0, 10);
if (!Object.keys(db.days).length) for (const u of Object.values(db.users)) if (!u.mob && u.seen) {   // первый запуск: заполняем по последнему заходу
  const d = db.days[dayOf(u.seen)] ||= { u: [], n: 0 }; d.u.push(String(u.id));
}
function markVisit(id, isNew) {
  if (db.users[id] && db.users[id].mob) return;
  const d = db.days[dayOf(now())] ||= { u: [], n: 0 };
  if (!d.u.includes(id)) d.u.push(id);
  if (isNew) d.n++;
  const keys = Object.keys(db.days).sort();
  while (keys.length > 120) delete db.days[keys.shift()];
}
// ---------- PULSE 20.11 (Олег): счётчик посещаемости на виду — касания и люди за 24 ч (описание бота + шапка апки) ----------
db.pulse = db.pulse || { h: {} };   // h: 'YYYY-MM-DDTHH' (UTC) -> касаний за час
const PULSE_MIN = 20;               // меньше — не показываем (маленькая цифра отпугивает)
function pulseTouch() {
  const k = new Date().toISOString().slice(0, 13); db.pulse.h[k] = (db.pulse.h[k] || 0) + 1;
  const ks = Object.keys(db.pulse.h).sort(); while (ks.length > 72) delete db.pulse.h[ks.shift()];
}
function pulseStats() {
  const cut = new Date(now() - 864e5).toISOString().slice(0, 13);
  let touches = 0; for (const [k, v] of Object.entries(db.pulse.h)) if (k > cut) touches += v;
  const people = Object.values(db.users).filter((u) => !u.mob && u.seen > now() - 864e5).length;
  const mset = new Set(); for (let i = 0; i < 30; i++) for (const id of (db.days[dayOf(now() - i * 864e5)] || {}).u || []) mset.add(id);
  return { touches, people, month: mset.size, show: mset.size > 0 };   // Олег 20.11: на виду — люди за месяц
}
const PULSE_T = { ru: (n) => ` · 👥 ${n.toLocaleString('ru')} за месяц`, en: (n) => ` · 👥 ${n.toLocaleString('en')} this month` };
async function pulseDesc(force) {
  const st = pulseStats();
  for (const l of ['ru', 'en']) {
    const txt = (t(l, 'short') + (st.show ? PULSE_T[l](st.month) : '')).slice(0, 120);
    if (!force && db.pulse['d_' + l] === txt) continue;
    const r = await tg('setMyShortDescription', { short_description: txt, ...(l === 'ru' ? {} : { language_code: l }) });
    if (r && r.ok) db.pulse['d_' + l] = txt;
  }
}
if (!NO_BOT) setInterval(() => pulseDesc().catch((e) => console.error('pulse', e.message)), 1200e3);

function statsText() {
  const today = now(), uniq = (n) => { const s = new Set(); for (let i = 0; i < n; i++) for (const id of (db.days[dayOf(today - i * 864e5)] || {}).u || []) s.add(id); return s.size; };
  const newN = (n) => { let c = 0; for (let i = 0; i < n; i++) c += (db.days[dayOf(today - i * 864e5)] || {}).n || 0; return c; };
  const day24 = Object.values(db.users).filter((u) => !u.mob && u.seen > today - 864e5).length;
  const lines = [];
  for (let i = 0; i < 30; i++) { const k = dayOf(today - i * 864e5), d = db.days[k]; if (d) lines.push(`${k.slice(8)}.${k.slice(5, 7)} — ${d.u.length}${d.n ? ` (+${d.n} нов.)` : ''}`); }
  return `📊 <b>Посещения</b>\n\nЗа 24 часа: <b>${day24}</b>\nСегодня: <b>${uniq(1)}</b>\nЗа 7 дней: <b>${uniq(7)}</b>\nЗа 30 дней: <b>${uniq(30)}</b>\nНовых за 30 дней: <b>${newN(30)}</b>\nВсего людей: <b>${Object.values(db.users).filter((u) => !u.mob).length}</b>\nПар: <b>${Object.values(db.pairs).filter((p) => p.status === 'active').length}</b>\n\n<b>По дням (уникальные):</b>\n${lines.join('\n') || '—'}`;
}

// inv_<id> — приглашение любимого человека и реферал; kid_<id> — то же, но в друзья (без премиума и интимного); ref_<id> — только реферал
const refFromStart = (s) => (/^(inv|kid|ref)_\d+$/.test(s || '') ? s.split('_')[1] : '');
// ---------- АНОНИМ 06.12 (Олег): анонимные знакомства по ссылке an_<код> — без имён, фото и id, пока оба не нажмут «Снять анонимность» ----------
// пара с anon = { by: <автор ссылки>, <uid>: { nick, alias, rk, deanon }, done }. alias — вместо id в сообщениях второму,
// rk — личный токен комнаты (настоящий ключ пары содержит id обоих); kid: у анонимной комнаты нет премиума, интимного и геопозиции
const anonLive = (p) => !!(p && p.anon && !p.anon.done);
const anonAlias = (p, x) => ((p.anon || {})[x] || {}).alias || x;
const anonNick = (p, uid) => (anonLive(p) && p.anon[uid] && p.anon[uid].nick) || '';
const anonPub = (p, uid) => { const me = p.anon[uid] || {}; return { id: me.alias || 'an', first_name: me.nick || '', last_name: '', username: '', ava: '' }; };   // как человек виден второму
const anonInfo = (p, uid) => { const o = other(p, uid); return { me: anonNick(p, uid), peer: anonNick(p, o), dm: !!((p.anon[uid] || {}).deanon), dp: !!((p.anon[o] || {}).deanon) }; };
const whoName = (p, uid) => (anonLive(p) ? anonNick(p, uid) || '…' : (db.users[uid] || {}).first_name || '');   // имя в уведомлениях бота: в анонимной комнате — только псевдоним
const msgView = (p, x, viewer) => (anonLive(p) && x.from !== viewer ? { ...x, from: anonAlias(p, x.from) } : x);   // чужой id заменён псевдонимом
const roomKey = (p, uid) => (anonLive(p) && p.anon[uid] && p.anon[uid].rk) || p.key;   // ключ комнаты, который знает этот человек
const anonByToken = (uid, key) => (typeof key === 'string' && /^a[0-9a-f]{14}$/.test(key) ? Object.values(db.pairs).find((x) => anonLive(x) && x.anon[uid] && x.anon[uid].rk === key) : null);
const anonSide = () => ({ alias: 'an' + crypto.randomBytes(5).toString('hex'), rk: 'a' + crypto.randomBytes(7).toString('hex'), nick: '', deanon: false });
// код ссылки анонимного знакомства — случайный: в ссылке нет id автора, по ссылке человека не вычислить
const anonIdx = new Map();
for (const u of Object.values(db.users)) if (u.anonCode) anonIdx.set(u.anonCode, u.id);
function anonCode(uid) {
  const u = db.users[uid]; if (!u) return '';
  if (!u.anonCode || (anonIdx.get(u.anonCode) || uid) !== uid) { u.anonCode = crypto.randomBytes(6).toString('hex'); save(); }
  anonIdx.set(u.anonCode, uid); return u.anonCode;
}
// ---------- ОНЛАЙН-АНОНИМЫ 06.12 (Олег): все, кто сейчас в приложении, — на главной масками с зелёной меткой; нажал — разговор без имён ----------
// метка маски — подпись от «суток по Москве, кто смотрит, кто показан»: у разных людей один и тот же человек обозначен по-разному, id по метке не узнать;
// сутки меняются — нельзя неделями узнавать «тот же незнакомец снова онлайн», а больше 50 онлайн приходятся по очереди
const onlHmac = (day, viewer, x) => 'o' + crypto.createHmac('sha256', TOKEN).update(`onl|${day}|${viewer}|${x}`).digest('hex').slice(0, 12);
let onlDay = '', onlTags = new Map();   // сутки → кэш меток («кто смотрит|кто показан»): подпись считается один раз, а не на каждый ряд
function onlTag(viewer, x) {
  const day = dayOf(now());
  if (day !== onlDay) { onlDay = day; onlTags = new Map(); }
  const k = viewer + '|' + x;
  let t = onlTags.get(k);
  if (!t) { t = onlHmac(day, viewer, x); if (onlTags.size < 100000) onlTags.set(k, t); }
  return t;
}
// кому выдана метка: она необратима — перебираем людей; вчерашняя тоже годится (ряд мог прийти до полуночи)
function onlFind(viewer, tag) {
  const day = dayOf(now());
  for (const d of [day, dayOf(now() - 864e5)]) {
    for (const id of Object.keys(db.users)) {
      if (id === viewer || isMob(id) || db.users[id].mob) continue;
      if (onlHmac(d, viewer, id) === tag) return id;
    }
  }
  return '';
}
const onlSeen = new Map();        // uid → когда оборвался последний сокет: ряд не мигает при обрыве связи
const onlOpens = new Map();       // uid → когда открывал разговоры с масками (не больше 10 новых за 10 минут)
const onlNotified = new Map();    // uid → когда бот говорил о новом онлайн-разговоре (не чаще раза в 3 минуты)
const ONL_GRACE = 8000, ONL_MAX = 50;
const onlUids = () => {
  const set = new Set();
  for (const c of sockets) if (c.uid) { set.add(c.uid); onlSeen.delete(c.uid); }
  for (const [x, t] of onlSeen) if (now() - t < ONL_GRACE) set.add(x); else onlSeen.delete(x);
  return set;
};
// кто показан этому человеку: онлайн, не он сам, не помощник и без всякой пары с ним (любимой, дружеской, анонимной, запроса, отвязанной)
function onlList(viewer) {
  const out = [];
  for (const x of onlUids()) {
    if (x === viewer || isMob(x) || !db.users[x] || db.users[x].mob || db.pairs[pairKey(viewer, x)] || (db.anonGone || {})[pairKey(viewer, x)]) continue;
    out.push({ t: onlTag(viewer, x) });
  }
  return out.sort((a, b) => (a.t < b.t ? -1 : 1)).slice(0, ONL_MAX);   // по метке, а не по времени входа: маски не прыгают
}
let onlTimer = 0;
function onlSync() {   // кто-то пришёл или ушёл: всем, кто на главной, — свежий ряд масок (с отступом, чтобы при обрыве связи не мигало); шлём, только если ряд изменился
  if (onlTimer) return;
  onlTimer = setTimeout(() => {
    onlTimer = 0;
    for (const c of sockets) {
      if (!c.uid) continue;
      if (c.pair) { c.onl = ''; continue; }   // в комнате ряд не нужен; выйдет — получит целиком
      const l = onlList(c.uid), j = JSON.stringify(l);
      if (j === c.onl) continue;
      c.onl = j; sendWs(c, { t: 'online', l });
    }
  }, 1500);
}
// пара по приглашению; детская метка ставится только новой паре. an_<код> — анонимный разговор с автором ссылки;
// отвязанную анонимную пару ссылка молча не возвращает (автор мог убрать человека) — только запрос «связаться снова»
function joinByInvite(start, uid) {
  if (!/^(inv|kid|an)_/.test(start || '')) return false;
  const anon = start.startsWith('an_'), inv = anon ? (anonIdx.get(start.slice(3)) || '') : start.slice(4);   // an_ — 3 знака, inv_/kid_ — 4
  if (!inv || !db.users[inv] || inv === uid) return false;
  const key = pairKey(inv, uid), ex = db.pairs[key], st = ex ? ex.status : '';
  if (!ex) {
    db.pairs[key] = { key, a: inv, b: uid, from: inv, status: 'pending', created: now(), color: '#e0457b', msgs: [],
      ...(anon ? { kid: true, anon: { by: inv, [inv]: anonSide(), [uid]: anonSide() } } : start.startsWith('kid_') ? { kid: true } : {}) };
    activate(key);
  // повторно активировать по анонимной ссылке можно только живую анонимную пару: чужой запрос или старую обычную пара ссылка не раскрывает
  } else if (st !== 'active' && !(anon && (st === 'off' || !anonLive(ex)))) activate(key);
  return anon && ex && st !== 'active' ? false : key;   // обычная активная пара (уже знакомы) — открывается как есть
}

function createRequest(fromId, toId) {
  const key = pairKey(fromId, toId);
  const ex = db.pairs[key];
  if (ex && ex.status !== 'off') {
    // встречный запрос = согласие
    if (ex.status === 'pending' && String(ex.from) !== String(fromId)) return activate(key);
    return ex;
  }
  // отвязанная пара: снова запрос, переписка остаётся
  const p = ex ? Object.assign(ex, { from: String(fromId), status: 'pending', created: now(), offBy: undefined, offAt: undefined })
    : db.pairs[key] = { key, a: String(fromId), b: String(toId), from: String(fromId), status: 'pending', created: now(), color: '#e0457b', msgs: [] };
  save();
  const fu = db.users[fromId], tu = db.users[toId];
  const ak = anonLive(p) && p.anon[toId] ? roomKey(p, toId) : key;   // АНОНИМ: кнопки анонимного запроса — с личным токеном того, кто отвечает, без настоящих id
  sendPic(toId, anonLive(p) ? t(tu, 'anonAgain') : t(tu, 'wants', nameOf(fu)), {
    reply_markup: { inline_keyboard: [[
      { text: t(tu, 'accept'), callback_data: 'acc:' + ak },
      { text: t(tu, 'decline'), callback_data: 'rej:' + ak },
    ]] },
  });
  pushRefresh(toId); pushRefresh(fromId);
  return p;
}

function activate(key) {
  const p = db.pairs[key];
  if (!p) return null;
  p.status = 'active'; p.accepted = now(); if (!p.kid) startTrial(key); save();
  for (const uid of [p.a, p.b]) {
    const u = db.users[uid], o = db.users[other(p, uid)];
    sendPic(uid, anonLive(p) ? t(u, uid === p.anon.by ? 'anonNew' : 'anonIn') : t(u, 'connected', nameOf(o)) + (TRIAL_DAYS && !p.kid ? t(u, 'trial', TRIAL_DAYS) : ''),
      { reply_markup: { inline_keyboard: [[openBtn(u, roomKey(p, uid))]] } });   // АНОНИМ: без имён; кнопка — на личный токен комнаты
    pushRefresh(uid);
  }
  return p;
}

function removePair(key, byId, soft) {
  const p = db.pairs[key];
  if (!p) return;
  if (p.bot) { db.botGone = db.botGone || {}; db.botGone[key] = now(); }   // убрал помощника — сам не возвращается
  // 27.11 Олег: отвязанный не пропадает, а уходит в конец ленты (status 'off'); второй раз «убрать» — насовсем
  if (soft && p.status === 'active') { p.status = 'off'; p.offBy = String(byId || ''); p.offAt = now(); save(); }
  else { (db.anonGone = db.anonGone || {})[key] = now(); dropBg(p); delete db.pairs[key]; save(); }   // ОНЛАЙН-АНОНИМ: убранное насовсем (любая пара, отклонённый запрос) снова маской не навязывается
  for (const uid of [p.a, p.b]) pushRefresh(uid);
  for (const s of sockets) if (s.pair === key) { s.pair = null; sendWs(s, { t: 'closed' }); }
}

// бот: апдейты
let offset = 0;
async function poll() {
  await tg('deleteWebhook', {});
  const me = await tg('getMe');
  if (me.ok) BOT_USERNAME = me.result.username;
  await tg('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Touch ❤', web_app: { url: APP_URL } } });
  // аватар бота — та же обложка (метод есть не во всех версиях Bot API; не вышло — ставится в @BotFather)
  if (!db.avatarSet) {
    try {
      const fd = new FormData();
      fd.append('photo', JSON.stringify({ type: 'static', photo: 'attach://pic' }));
      fd.append('pic', new Blob([fs.readFileSync(path.join(DIR, 'public', 'avatar.jpg'))], { type: 'image/jpeg' }), 'avatar.jpg');
      const r = await (await fetch(`https://api.telegram.org/bot${TOKEN}/setMyProfilePhoto`, { method: 'POST', body: fd })).json();
      console.log('аватар бота:', r.ok ? 'поставлен' : r.description);
      if (r.ok) { db.avatarSet = now(); save(); }
    } catch (e) { console.log('аватар бота:', e.message); }
  }
  // команды и описание на каждом языке: Телеграм сам покажет нужное по языку человека (без кода языка — русский по умолчанию)
  for (const l of LANGS) {
    const lc = l === 'ru' ? {} : { language_code: l };
    await tg('setMyCommands', { commands: [{ command: 'start', description: t(l, 'cmdStart') }], ...lc });
    await tg('setMyDescription', { description: t(l, 'desc'), ...lc });
    await tg('setMyShortDescription', { short_description: t(l, 'short'), ...lc });
  }
  pulseDesc(true).catch(() => {});
  for (const id of STAT_ADMINS) await tg('setMyCommands', { commands: [{ command: 'start', description: t('ru', 'cmdStart') }, { command: 'stats', description: 'Посещения за день и месяц' }], scope: { type: 'chat', chat_id: +id } });
  for (;;) {
    const r = await tg('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'callback_query', 'pre_checkout_query', 'inline_query'] });
    if (!r.ok) { await new Promise((ok) => setTimeout(ok, 3000)); continue; }
    for (const up of r.result) {
      offset = up.update_id + 1;
      try { await onUpdate(up); } catch (e) { console.error('update', e); }
    }
  }
}

// автопилот: любое сообщение Олега боту (кроме команд) — задача для Claude на сервере
const AP_ADMINS = [...new Set([...(process.env.AP_ADMINS || '').split(',').map((s) => s.trim()).filter(Boolean), ...TEAM])];   // RIGHTS-20261204: Алексей, Олег и Дрон — админы автопилота
const STAT_ADMINS = [...new Set(['<ADMIN_TG_ID>', ...AP_ADMINS])];   // кому /stats
const AP = AP_ADMINS.length && !NO_BOT ? makeIntake({ tgApi: tg, botToken: TOKEN, tasksDir: path.join(DIR, 'bot-tasks'), adminIds: AP_ADMINS, openaiKey: process.env.AP_OPENAI || '' }) : null;
if (AP) setInterval(() => AP.flushOutbox().catch((e) => console.error('автопилот, ответ:', e.message)), 3000);

// Моб «Ингрид» — тестовый собеседник разработчика. Без юзернейма (в поиске не найти), пара только с админами.
// Отвечает сама (Gemini), пока разработчик не зашёл «от её лица» (?as=ingrid — только для админов).
// После отвязки пара с админом появляется снова при перезапуске сервера.
// 20.11 Олег: Ингрид и Эрик — помощники у ВСЕХ с премиумом (без эротики): рассказывают про игру, концепцию, развитие,
// показывают функции апки; отвечают через тот же мозг, что их боты в Telegram (сервер 136, общая память лички, по SSH).
const MOBS = {
  '-1001': { id: '-1001', bot: 'ingrid', first_name: 'Ингрид' },
  '-1002': { id: '-1002', bot: 'erik', first_name: 'Эрик' },
};
const MOB = MOBS['-1001'];   // ?as=ingrid — разработчик от лица Ингрид
const MOB_OWNERS = (process.env.MOB_OWNERS || AP_ADMINS.join(',')).split(',').map((s) => s.trim()).filter(Boolean);
for (const m of Object.values(MOBS)) db.users[m.id] = { ...(db.users[m.id] || {}), id: m.id, first_name: m.first_name, last_name: '', username: '', lang: 'ru', mob: true, seen: now() };
// для тестов рефералов Ингрид числится приглашённой Олегом
if (!db.users[MOB.id].ref && db.users['<ADMIN_TG_ID>']) { db.users[MOB.id].ref = '<ADMIN_TG_ID>'; db.users[MOB.id].refAt = now(); }
const isMob = (uid) => !!MOBS[String(uid)];
const mobOf = (p) => (isMob(p.a) ? p.a : isMob(p.b) ? p.b : null);
const mobLive = (id = MOB.id) => [...sockets].some((s) => s.uid === String(id));
// у кого есть помощники: разработчики и все, у кого сейчас премиум (купленный или подарок)
function wantsBots(uid) {
  const u = db.users[uid]; if (!u || u.mob) return false;
  return MOB_OWNERS.includes(uid) || !!(db.subs[uid] && db.subs[uid].until > now()) || !!trialOf(uid) || !!(db.gift && db.gift.until > now() && db.gift.uids.includes(uid));
}
// 27.11: помощники, убранные до того, как отвязанные стали уходить в конец ленты, — вернуть туда же (один раз)
if (!db.offMig2711) {
  for (const key of Object.keys(db.botGone || {})) {
    if (db.pairs[key]) continue;
    const [x, y] = key.split('_'), m = isMob(x) ? x : isMob(y) ? y : null, uid = m === x ? y : x;
    if (!m || !db.users[uid]) continue;
    db.pairs[key] = { key, a: m, b: uid, from: m, status: 'off', created: now(), accepted: now(), color: '#e0457b', msgs: [], bot: true, offBy: uid, offAt: db.botGone[key] };
  }
  db.offMig2711 = now(); save();
}
function ensureBotPairs() {
  db.botGone = db.botGone || {};
  let n = 0;
  for (const p of Object.values(db.pairs)) if (mobOf(p) && !p.bot) { p.bot = true; delete p.kid; n++; }
  for (const uid of Object.keys(db.users)) {
    if (!wantsBots(uid)) continue;
    for (const m of Object.values(MOBS)) {
      const key = pairKey(uid, m.id);
      if (db.pairs[key] || db.botGone[key]) continue;
      db.pairs[key] = { key, a: m.id, b: uid, from: m.id, status: 'active', created: now(), accepted: now(), color: '#e0457b', msgs: [], bot: true };
      n++; pushRefresh(uid);
    }
  }
  if (n) save();
  return n;
}
setTimeout(() => { const n = ensureBotPairs(); if (n) console.log('помощники: добавлено пар', n); }, 1500);
setInterval(ensureBotPairs, 10 * 60000);
// TMH-TIPS 01.12 (Олег): подсказки Ингрид и Эрика о том, чего ждёт близкий человек
const TIPS = initTips({ db, save, send, tg, brain, toUser, isOnline, notifyOnce, openBtn, MOBS, pairKey, dir: DIR, noBot: NO_BOT });
const NEWS = initNews({ db, save, send, tg, brain, toUser, isOnline, notifyOnce, openBtn, MOBS, pairKey, dir: DIR, noBot: NO_BOT });   // TMH-NEWS 23.11
// мозг помощников: python3 brain_cli.py на 136 по SSH (ключ root 46 → 136), ответ — JSON {out}
function brain(bot, uid, name, text) {
  return new Promise((done) => {
    let out = '', fin = false; const end = (v) => { if (!fin) { fin = true; done(v); } };
    const ch = spawn('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', 'root@<SERVER_IP>', 'python3 /root/work/influ/bots/brain_cli.py']);
    const kill = setTimeout(() => { ch.kill('SIGKILL'); end(''); }, 45000);
    ch.stdout.on('data', (d) => { out += d; });
    ch.on('close', () => { clearTimeout(kill); try { end((JSON.parse(out.trim().split('\n').pop()) || {}).out || ''); } catch { end(''); } });
    ch.on('error', () => { clearTimeout(kill); end(''); });
    ch.stdin.end(JSON.stringify({ bot, uid, name, text }));
  });
}
let GEMINI_KEY = ''; try { GEMINI_KEY = fs.readFileSync('/root/.secrets/gemini-owner.key', 'utf8').trim(); } catch {}
const MOB_MODEL = process.env.MOB_MODEL || 'gemini-3.5-flash-lite';
import { createRequire as __gcr } from 'node:module'; const __G = __gcr(import.meta.url)('/root/projects/_shared/gemini_guard.cjs');
const MOB_PROMPT = 'Ты — Ингрид, виртуальный ИИ-персонаж проектов Crownville. Переписываешься в мессенджере с близким человеком внутри приложения для пар, где можно рисовать пальцем друг другу на экране. ' +
  'Пиши коротко и живо, как в чате: 1–2 предложения, без списков и markdown, иногда эмодзи. Ты ИИ-персонаж: если спрашивают, бот ли ты, ИИ или живой человек, честно отвечай, что ты ИИ-персонаж. ' +
  'Не угадывай пол собеседника: не используй родовые окончания по отношению к нему (никаких «рад/рада», «устал/устала» о нём), пиши нейтрально. Отвечай на языке собеседника.';
const MOB_FALLBACK = ['Ой, отвлеклась на секунду 🙈 Что ты говоришь?', 'Мм, интересно. Расскажи подробнее', 'Ха, понимаю 😊', 'Сижу рисую, но тебя читаю ✨', 'Слушай, хороший вопрос'];
const mobTimers = new Map();   // key -> { chat, draw }
async function mobReply(p) {
  const hist = p.msgs.filter((m) => m.text).slice(-20).map((m) => ({ role: isMob(m.from) ? 'model' : 'user', parts: [{ text: m.text }] }));   // голосовые (без текста) Ингрид пропускает
  while (hist.length && hist[0].role === 'model') hist.shift();
  if (!GEMINI_KEY || !hist.length) return '';
  if (!__G.allow('touchheart-mob')) return await mobReplyGlm(hist);
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MOB_MODEL}:generateContent?key=${GEMINI_KEY}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(25000),
      body: JSON.stringify({ systemInstruction: { parts: [{ text: MOB_PROMPT }] }, contents: hist, generationConfig: { temperature: 1, maxOutputTokens: 2048 } }),
    });
    const j = await r.json(); __G.record('touchheart-mob', MOB_MODEL, j);
    const out = ((j.candidates || [])[0]?.content?.parts || []).filter((x) => !x.thought).map((x) => x.text || '').join('').trim().slice(0, 1000);
    if (out) return out;
    throw new Error('Gemini: ' + (r.status) + ' ' + String(j.error && j.error.message || 'пусто').slice(0, 80));
  } catch (e) { console.error('Ингрид, Gemini:', e.message); return await mobReplyGlm(hist); }
}
// LLMCHAIN 02.12.2026: резерв для Ингрид — GLM (Z.ai), если Gemini недоступен (402/лимит/пусто)
async function mobReplyGlm(hist) {
  try {
    const zk = fs.readFileSync('/root/.secrets/zai.key', 'utf8').split(String.fromCharCode(10))[0].trim();
    if (!zk) return await mobReplyDs(hist);
    const messages = [{ role: 'system', content: MOB_PROMPT }, ...hist.map((h) => ({ role: h.role === 'model' ? 'assistant' : 'user', content: h.parts[0].text }))];
    const r = await fetch('https://api.z.ai/api/coding/paas/v4/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + zk }, signal: AbortSignal.timeout(40000),
      body: JSON.stringify({ model: 'glm-5.4', thinking: { type: 'disabled' }, temperature: 1, max_tokens: 1500, messages }) });
    const j = await r.json();
    const t = String(j.choices?.[0]?.message?.content || '').trim().slice(0, 1000);
    if (t) console.log('Ингрид: ответ через GLM');
    return t || await mobReplyDs(hist);
  } catch (e) { console.error('Ингрид, GLM:', e.message); return await mobReplyDs(hist); }
}
// 18.12.2026 глобально: сервис не падает из-за одной нейросети. Третье звено после Gemini и GLM — DeepSeek flash (GLM остаётся вторым). Откат: server.mjs.bak-dsfb-20261218
async function mobReplyDs(hist) {
  try {
    const m = /^DEEPSEEK_API_KEY=(.*)$/m.exec(fs.readFileSync('/etc/ap-fallback/keys.env', 'utf8'));
    const dk = m ? m[1].trim().replace(/^["']|["']$/g, '') : '';
    if (!dk) return '';
    const messages = [{ role: 'system', content: MOB_PROMPT }, ...hist.map((h) => ({ role: h.role === 'model' ? 'assistant' : 'user', content: h.parts[0].text }))];
    const r = await fetch('https://api.deepseek.com/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + dk }, signal: AbortSignal.timeout(30000),
      body: JSON.stringify({ model: 'deepseek-chat', temperature: 1, max_tokens: 1500, messages }) });
    const j = await r.json();
    const t = String(j.choices?.[0]?.message?.content || '').trim().slice(0, 1000);
    if (t) console.log('Ингрид: ответ через DeepSeek');
    return t;
  } catch (e) { console.error('Ингрид, DeepSeek:', e.message); return ''; }
}
// фигуры в единичном квадрате (-1..1); каждая — список линий
const circ = (cx, cy, r, a0 = 0, a1 = 2 * Math.PI, n = 28) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
const curve = (f, n = 48) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
const MOB_SHAPES = {
  heart: () => [curve((u) => { const a = u * 2 * Math.PI; return [16 * Math.sin(a) ** 3 / 17, -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 17]; })],
  star: () => [Array.from({ length: 11 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.4 : 1; return [r * Math.cos(a), r * Math.sin(a)]; })],
  sun: () => [circ(0, 0, 0.45), ...Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4; return [[0.6 * Math.cos(a), 0.6 * Math.sin(a)], [Math.cos(a), Math.sin(a)]]; })],
  smile: () => [circ(0, 0, 1), circ(-0.35, -0.3, 0.1, 0, 2 * Math.PI, 10), circ(0.35, -0.3, 0.1, 0, 2 * Math.PI, 10), circ(0, 0.05, 0.55, 0.2 * Math.PI, 0.8 * Math.PI, 16)],
  flower: () => [curve((u) => { const a = u * 2 * Math.PI, r = 0.35 + 0.65 * Math.abs(Math.cos(2.5 * a)); return [r * Math.cos(a), r * Math.sin(a)]; }, 90), circ(0, 0, 0.18, 0, 2 * Math.PI, 12)],
  spiral: () => [curve((u) => { const a = u * 6 * Math.PI; return [u * Math.cos(a), u * Math.sin(a)]; }, 90)],
  waves: () => [-0.5, 0, 0.5].map((y) => curve((u) => [u * 2 - 1, y + 0.18 * Math.sin(u * 4 * Math.PI)], 40)),
  house: () => [[[-0.7, 1], [-0.7, 0], [0.7, 0], [0.7, 1], [-0.7, 1]], [[-0.9, 0.05], [0, -0.9], [0.9, 0.05]], [[-0.15, 1], [-0.15, 0.5], [0.15, 0.5], [0.15, 1]]],
  cloud: () => [[...circ(-0.5, 0.15, 0.35, 0.5 * Math.PI, 1.5 * Math.PI, 12), ...circ(-0.05, -0.15, 0.45, Math.PI, 2 * Math.PI, 14), ...circ(0.5, 0.1, 0.4, 1.4 * Math.PI, 2.5 * Math.PI, 12), [-0.5, 0.5]]],
  infinity: () => [curve((u) => { const a = u * 2 * Math.PI, d = 1 + Math.sin(a) ** 2; return [Math.cos(a) / d, Math.sin(a) * Math.cos(a) / d]; }, 60)],
  cat: () => [circ(0, 0.1, 0.75), [[-0.65, -0.25], [-0.55, -0.95], [-0.15, -0.6]], [[0.65, -0.25], [0.55, -0.95], [0.15, -0.6]], circ(-0.28, 0, 0.08, 0, 2 * Math.PI, 8), circ(0.28, 0, 0.08, 0, 2 * Math.PI, 8),
    [[-0.1, 0.25], [0, 0.35], [0.1, 0.25]], [[-0.2, 0.3], [-0.95, 0.2]], [[-0.2, 0.38], [-0.95, 0.45]], [[0.2, 0.3], [0.95, 0.2]], [[0.2, 0.38], [0.95, 0.45]]],
};
let mobLastShape = '';
function mobDraw(p) {
  const mid = mobOf(p) || MOB.id, o = other(p, mid), names = Object.keys(MOB_SHAPES).filter((n) => n !== mobLastShape);
  const name = mobLastShape = names[Math.floor(Math.random() * names.length)];
  const r = 0.15 + Math.random() * 0.15, cx = 0.25 + Math.random() * 0.5, cy = 0.25 + Math.random() * 0.5;   // экран узкий — по y сжимаем
  const lines = MOB_SHAPES[name]().map((l) => l.map(([x, y]) => [+(cx + x * r).toFixed(4), +(cy + y * r * 0.55).toFixed(4)]));
  let delay = 0;
  lines.forEach((l, li) => {
    const id = 'mob' + crypto.randomBytes(4).toString('hex');
    for (let i = 0; i < l.length; i += 4) {
      const pts = l.slice(i, i + 4), end = i + 4 >= l.length;
      setTimeout(() => { if (db.pairs[p.key] && !mobLive(mid)) toUser(o, { t: 'stroke', id, pts, end, w: 1, b: 'breath' }, p.key); }, delay);
      delay += 35;
    }
    delay += 250;
  });
}
const MOB_FALLBACK_ERIK = ['Секунду, отвлёкся — повтори, пожалуйста?', 'Хороший вопрос, дай подумать 🙂', 'Слушаю тебя внимательно', 'Интересно! Расскажи подробнее'];
// метки показа функций в ответе мозга: [beat] [draw] [grid] [touch] [note: текст] — выполняем и вырезаем из текста
function mobDemo(p, mid, uid, text) {
  const acts = [];
  text = text.replace(/\[(beat|draw|grid|touch|note:([^\]]{1,80}))\]/gi, (m0, k, note) => { acts.push([k.toLowerCase().split(':')[0], (note || '').trim()]); return ''; }).replace(/\s{2,}/g, ' ').trim();
  for (const [k, note] of acts.slice(0, 1)) setTimeout(() => {
    if (!db.pairs[p.key]) return;
    if (k === 'beat') toUser(uid, { t: 'beat' }, p.key);
    else if (k === 'draw') mobDraw(p);
    else if (k === 'grid') toUser(uid, { t: 'grid_toggle', on: true, from: mid }, p.key);
    else if (k === 'note' && note) toUser(uid, { t: 'secret_note', text: note.slice(0, 60), from: mid }, p.key);
  }, 1200);
  return text;
}
function mobAct(p, m) {
  const mid = mobOf(p) || MOB.id;
  if (mobLive(mid)) return;   // разработчик сам ведёт помощника
  const tm = mobTimers.get(p.key) || {}; mobTimers.set(p.key, tm);
  if (m.t === 'chat') {
    // ждёт, пока допишут, и отвечает сразу на всё — тем же мозгом, что в Telegram (общая память)
    clearTimeout(tm.chat);
    tm.chat = setTimeout(async () => {
      const uid = other(p, mid), u = db.users[uid] || {};
      const lastMob = p.msgs.map((x) => x.from).lastIndexOf(mid);
      const said = p.msgs.slice(lastMob + 1).filter((x) => x.from === uid && x.text).map((x) => x.text).join('\n').slice(-1000);
      if (!said) return;
      toUser(uid, { t: 'typing', from: mid }, p.key);
      let text = await brain(MOBS[mid].bot, uid, u.first_name || '', said);
      if (!text) { const fb = MOBS[mid].bot === 'erik' ? MOB_FALLBACK_ERIK : MOB_FALLBACK; text = fb[Math.floor(Math.random() * fb.length)]; }
      text = mobDemo(p, mid, uid, text) || '🙂';
      setTimeout(() => {
        if (!db.pairs[p.key] || mobLive(mid)) return;
        const msg = { id: crypto.randomBytes(5).toString('hex'), from: mid, text, t: now() };
        p.msgs.push(msg); if (p.msgs.length > 500) p.msgs.splice(0, p.msgs.length - 500); save();
        toUser(uid, { t: 'chat', msg }, p.key);
        if (!isOnline(uid, p.key)) notifyOnce('chat', p.key, uid, 3 * 60000, () => `💬 ${MOBS[mid].first_name}: ${text.slice(0, 200)}`);
      }, Math.min(3000, 400 + text.length * 15));
    }, 1800);
  }
  if (m.t === 'stroke' || m.t === 'sticker') {
    // через 5 с после последнего касания рисует своё
    clearTimeout(tm.draw);
    tm.draw = setTimeout(() => mobDraw(p), 5000);
  }
}

async function onUpdate(up) {
  // оплата звёздами: подтверждаем счёт, после списания включаем премиум (и при каждом автопродлении)
  if (up.pre_checkout_query) {
    const q = up.pre_checkout_query;
    const [tag, quid, , qplan] = String(q.invoice_payload || '').split(':');
    const ok = q.currency === 'XTR' && tag === 'tmh' && quid === String(q.from.id) && STARS > 0 && q.total_amount >= planOf(qplan).stars;
    return tg('answerPreCheckoutQuery', ok ? { pre_checkout_query_id: q.id, ok: true } : { pre_checkout_query_id: q.id, ok: false, error_message: t(db.users[String(q.from.id)] || { lang: q.from.language_code }, 'staleInvoice') });
  }
  if (up.message && up.message.successful_payment) {
    const m = up.message, sp = m.successful_payment;
    const [, uid, key, pid] = String(sp.invoice_payload || '').split(':');
    const plan = planOf(pid);
    if (sp.currency !== 'XTR' || uid !== String(m.from.id)) return console.error('звёзды: странный платёж', sp);
    const u = upsertUser(m.from, { started: true });
    db.payments.push({ uid, stars: sp.total_amount, plan: pid || 'm1', at: now(), ref: u.ref || '', charge: sp.telegram_payment_charge_id, recurring: !!sp.is_recurring, first: !!sp.is_first_recurring, until: sp.subscription_expiration_date || 0 });
    accrueRef(uid, plan.crown, 'stars:' + sp.telegram_payment_charge_id);   // 10% рефереру — от цены того же срока в CROWN
    const s = grant(uid, plan.days, key && db.pairs[key] ? key : '', 'stars');
    const date = fmtDay(u, s.until);
    if (!sp.is_recurring || sp.is_first_recurring) {
      const renew = sp.is_recurring;
      await sendPic(uid, t(u, 'premUntil', date) + (renew ? t(u, 'premRenew') : ''), { reply_markup: { inline_keyboard: [[openBtn(u, s.pair)]] } });
      const p = db.pairs[s.pair];
      if (p) { const ou = db.users[other(p, uid)]; send(ou.id, t(ou, 'premForTwo', u.first_name), { reply_markup: { inline_keyboard: [[openBtn(ou, p.key)]] } }); }
    }
    return;
  }
  if (up.inline_query) {   // INLINE 20.11 (Олег): позвать в Touch My Heart из любого чата — @touchmyheart_app в строке сообщения
    const q = up.inline_query, fn = (q.from.first_name || '').slice(0, 40);
    const ru = /^(ru|uk|be|kk)/.test(q.from.language_code || 'ru');
    const link = (p) => `https://t.me/${BOT_USERNAME}?start=${p}_${q.from.id}`;
    const card = (id, title, description, text, url, btn) => ({ type: 'article', id, title, description, thumbnail_url: APP_URL + 'avatar.jpg',
      input_message_content: { message_text: text }, reply_markup: { inline_keyboard: [[{ text: btn, url }]] } });
    const ac = db.users[String(q.from.id)] ? anonCode(String(q.from.id)) : '';   // АНОНИМ 06.12: карточка анонимного знакомства
    const anonCards = () => (ac ? [ru
      ? card('anon', '🎭 Анонимное знакомство', 'Без имён: они откроются, только если оба захотят', 'Кто-то зовёт тебя на анонимное знакомство в Touch My Heart 🎭\nПока вы видите только выбранные имена. Пишите друг другу и рисуйте на стекле.', `https://t.me/${BOT_USERNAME}?start=an_${ac}&startapp=an_${ac}`, 'Открыть 🎭')
      : card('anon', '🎭 Anonymous dating', 'No names: they open only if both of you want it', 'Someone invites you to an anonymous conversation in Touch My Heart 🎭\nFor now you only see chosen names. Chat and draw on the glass.', `https://t.me/${BOT_USERNAME}?start=an_${ac}&startapp=an_${ac}`, 'Open 🎭')] : []);
    const results = [...(ru ? [
      card('love', '💗 Позвать любимого человека', 'Касайтесь друг друга через экран', `${fn} зовёт тебя в Touch My Heart 💗\nПроведи пальцем по экрану — и я почувствую твоё касание в ту же секунду.`, link('inv'), 'Открыть 💗'),
      card('friend', '🤝 Позвать друга', 'Рисовать пальцем друг у друга на экране', `${fn} зовёт тебя в Touch My Heart 🎨\nДавай рисовать пальцем друг у друга на экране и переписываться.`, link('kid'), 'Открыть 🤝'),
    ] : [
      card('love', '💗 Invite your loved one', 'Touch each other through the screen', `${fn} invites you to Touch My Heart 💗\nTrace your finger across the screen and I will feel your touch the very same second.`, link('inv'), 'Open 💗'),
      card('friend', '🤝 Invite a friend', 'Draw on each other’s screens', `${fn} invites you to Touch My Heart 🎨\nLet’s draw with our fingers on each other’s screens and chat.`, link('kid'), 'Open 🤝'),
    ]), ...anonCards()];
    return tg('answerInlineQuery', { inline_query_id: q.id, results, cache_time: 300, is_personal: true });
  }
  if (up.message && up.message.from && up.message.chat.type === 'private') {
    const m = up.message;
    // стикер от владельца — это задача автопилоту (например, добавить пак в премиум), а не свой пак
    if (m.sticker && AP && AP.isAdmin(m.from.id)) { upsertUser(m.from, { started: true }); return AP.handleAdminTask(m); }
    // прислал стикер — добавляем его пак в свои (премиум, до 3); /resetpin — сброс пароля на вход
    if (m.sticker || /^\/resetpin\b/.test(m.text || '')) {
      const u = upsertUser(m.from, { started: true });
      if (m.sticker) {
        const r = m.sticker.set_name ? await addHot(u, m.sticker.set_name) : { error: 'pack_bad' };   // 26.11 Олег: все присланные наборы — в «🔒 Горячие стикеры»
        if (r.error) return send(u.id, r.error === 'pack_has' ? hotT(u, 'has', r.title) : r.error === 'pack_full' ? hotT(u, 'full') : t(u, r.error === 'pack_prem' ? 'packNoPrem' : 'packBad', r.title), { reply_markup: { inline_keyboard: [[openBtn(u)]] } });
        for (const x of r.mates) send(x.id, hotT(x, 'mate', u.first_name, r.title), { reply_markup: { inline_keyboard: [[openBtn(x)]] } });
        return send(u.id, hotT(u, 'added', r.title, r.mates.map((x) => x.first_name).join(', ')), { reply_markup: { inline_keyboard: [[openBtn(u)]] } });
      }
      if (!u.pin) return send(u.id, t(u, 'pinNone'));
      delete u.pin; delete u.bio; dropUnlocks(u.id); save();   // /resetpin — сброс и биометрии
      return send(u.id, t(u, 'pinReset'), { reply_markup: { inline_keyboard: [[openBtn(u)]] } });
    }
    if (/^\/nft(gift|mint)\b/.test(m.text || '') && NFT.onCmd(m)) return;   // TMH-NFT
    if (TIPS.isCmd(m.text)) { upsertUser(m.from, { started: true }); return TIPS.onCmd(m); }   // TMH-TIPS
    if (NEWS.isCmd(m.text)) { upsertUser(m.from, { started: true }); return NEWS.onCmd(m); }   // TMH-NEWS 23.11: /news (Олег), /news_off, /news_on
    if (/^\/stats\b/.test(m.text || '') && STAT_ADMINS.includes(String(m.from.id))) return send(m.from.id, statsText(), { parse_mode: 'HTML' });
    if (AP && AP.isAdmin(m.from.id) && (!(m.text || '').startsWith('/') || /^\/status(@\w+)?\s*$/i.test(m.text || ''))  /* BOT-STATUS 11.12.2026 */) { upsertUser(m.from, { started: true }); return AP.handleAdminTask(m); }
    const arg = (m.text || '').startsWith('/start') ? (m.text.split(' ')[1] || '') : '';
    const u = upsertUser(m.from, { started: true, ref: refFromStart(arg), anon: /^an_/.test(arg) });
    if (joinByInvite(arg, u.id)) return;
    await sendWelcome(u);   // START-ART
  }
  if (up.callback_query) {
    const q = up.callback_query;
    if (String(q.data || '').startsWith('tips:')) return TIPS.onCb(q);   // TMH-TIPS
    if (String(q.data || '').startsWith('nw:')) return NEWS.onCb(q);   // TMH-NEWS 23.11
    if (String(q.data || '').startsWith('pov:')) {   // RIGHTS-20261204: выплата сверх суточного потолка — подтверждает любой из троих, первый ответивший
      const wid = String(q.data).slice(4);
      let note = 'Это кнопка только для команды';
      if (TEAM.includes(String(q.from.id))) {
        const w = db.withdrawals.find((x) => String(x.id) === wid);
        if (!w) note = 'Заявка не найдена';
        else if (w.override || w.status !== 'queued') note = 'Уже обработано' + (w.override ? ' (' + w.override.by + ')' : '');
        else { w.override = { by: String(q.from.id), at: now() }; save(); finLog({ event: 'approve_over_day_limit', by: String(q.from.id), withdrawalId: w.id, amount: w.amount, currency: 'CROWN', wallet: w.wallet }); note = 'Подтверждено, выплата уйдёт в ближайшую минуту'; }
      }
      if (q.message) tg('editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
      return tg('answerCallbackQuery', { callback_query_id: q.id, text: note });
    }
    if (String(q.data || '').startsWith('ttre:')) {   // TT-RESEND 28.11: Олег «не пришло» — повтор черновика TikTok (заявку забирает 136)
      const id = String(q.data).slice(5).replace(/[^0-9a-zA-Z_-]/g, '');
      let note = 'Это кнопка только для команды';
      if (TEAM.includes(String(q.from.id)) && id) {
        try { const d = path.join(DIR, 'bot-tasks', 'ttresend'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, id + '.req'), String(Date.now())); note = 'Отправляю ещё раз, через минуту придёт 💛'; }
        catch (e) { note = 'Не вышло: ' + e.message; }
      }
      return tg('answerCallbackQuery', { callback_query_id: q.id, text: note });
    }
    const u = upsertUser(q.from, { started: true });
    const [act, key] = (q.data || '').split(':');
    const p = db.pairs[key] || anonByToken(u.id, key);   // АНОНИМ: кнопки анонимного запроса несут личный токен получателя
    let note = '';
    if (!p || ![p.a, p.b].includes(u.id) || p.from === u.id) note = t(u, 'stale');
    else if (p.status === 'active') note = t(u, 'already');
    else if (p.status !== 'pending') note = t(u, 'stale');
    else if (act === 'acc') { activate(p.key); note = '💗'; }
    else if (act === 'rej') { removePair(p.key); note = t(u, 'declined'); }
    await tg('answerCallbackQuery', { callback_query_id: q.id, text: note });
    if (q.message) tg('editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } });
  }
}

// ---------- проверка initData ----------
const SECRET = crypto.createHmac('sha256', 'WebAppData').update(TOKEN).digest();
function verify(initData) {
  if (!initData) return null;
  const p = new URLSearchParams(initData);
  const hash = p.get('hash');
  if (!hash) return null;
  p.delete('hash');
  const dcs = [...p.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join('\n');
  const h = crypto.createHmac('sha256', SECRET).update(dcs).digest('hex');
  if (h.length !== hash.length || !crypto.timingSafeEqual(Buffer.from(h), Buffer.from(hash))) return null;
  if (now() / 1000 - +p.get('auth_date') > 7 * 86400) return null;
  try { const r = { user: JSON.parse(p.get('user')), start: p.get('start_param') || '' }; if (now() / 1000 - +p.get('auth_date') <= 3 * 86400) rtSeen(r.user && r.user.id); return r; } catch { return null; }
}
function auth(initData, dev, as) {
  const a = authReal(initData, dev);
  // доступ разработчика: админ заходит от лица моба
  if (a && a.user && as === 'ingrid' && MOB_OWNERS.includes(String(a.user.id))) return { user: { id: +MOB.id, first_name: MOB.first_name, language_code: 'ru' }, start: '' };
  return a;
}
function authReal(initData, dev) {
  if (DEV_KEY && dev) {
    let d = String(dev); try { d = decodeURIComponent(d); } catch {}
    const [k, id, username, name, start] = d.split(':');
    if (k === DEV_KEY && id) return { user: { id: +id, username, first_name: name || username, language_code: 'ru' }, start: start || '' };
  }
  return verify(initData);
}

// ---------- RT-OPEN-1213: «открывал ли мини-приложение после T» ----------
const RT_FILE = path.join(DATA_DIR, 'rt-seen.json');
const rtLast = new Map();
let rtDirty = false, rtSaved = 0;
try { for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(RT_FILE, 'utf8')))) if (/^\d{3,20}$/.test(k) && Number.isFinite(+v)) rtLast.set(k, +v); } catch {}
function rtSave() {
  rtSaved = Date.now(); rtDirty = false;
  try {
    const lim = Date.now() / 1000 - 40 * 86400, o = {};
    for (const [k, v] of rtLast) { if (v < lim) rtLast.delete(k); else o[k] = v; }
    const tmp = RT_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(o), { mode: 0o600 });
    fs.renameSync(tmp, RT_FILE);
  } catch {}
}
function rtSeen(uid) {
  const k = String(uid || '');
  if (!/^\d{3,20}$/.test(k)) return;
  const n = Math.floor(Date.now() / 1000);
  if (n - (rtLast.get(k) || 0) < 20) return;
  rtLast.set(k, n); rtDirty = true;
  if (Date.now() - rtSaved >= 15000) rtSave();
}
setInterval(() => { if (rtDirty && Date.now() - rtSaved >= 15000) rtSave(); }, 15000).unref();
let RT_KEY = null;
try { RT_KEY = Buffer.from(fs.readFileSync('/root/.secrets/rt-open.key', 'utf8').trim()); if (!RT_KEY.length) RT_KEY = null; } catch {}
let rtWin = 0, rtCnt = 0;
function rtOpen(req, res, url) {
  const send = (c, o) => { res.writeHead(c, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
  if (req.method !== 'GET') return send(405, { ok: false });
  if (!RT_KEY) return send(503, { ok: false });
  const m = Math.floor(Date.now() / 60000);
  if (m !== rtWin) { rtWin = m; rtCnt = 0; }
  if (++rtCnt > 120) return send(429, { ok: false });
  const got = Buffer.from(String(req.headers['x-rt-key'] || ''));
  if (got.length !== RT_KEY.length || !crypto.timingSafeEqual(got, RT_KEY)) return send(401, { ok: false });
  const tg = url.searchParams.get('tg') || '', since = url.searchParams.get('since') || '';
  if (!/^\d{3,20}$/.test(tg) || !/^\d{1,12}$/.test(since)) return send(400, { ok: false });
  const at = rtLast.get(tg);
  send(200, { ok: true, opened: at !== undefined && at >= +since, at: at === undefined ? null : at });
}

// ---------- API ----------
function pairView(p, uid) {
  const o = db.users[other(p, uid)];
  const last = p.msgs[p.msgs.length - 1];
  return {
    key: roomKey(p, uid), status: p.status, incoming: p.status === 'pending' && p.from !== uid,
    partner: anonLive(p) ? anonPub(p, o.id) : pub(o), anon: anonLive(p) ? anonInfo(p, uid) : undefined, kid: !!p.kid, bot: !!p.bot, color: p.color, bg: p.bg || '', premium: !!pairPremium(p.key), trial: ['trial', 'gift'].includes((pairPremium(p.key) || {}).by) ? pairPremium(p.key).until : 0, last: last ? msgView(p, { from: last.from, text: last.text, t: last.t }, uid) : null,
    online: isOnline(o && o.id, p.key) || isOnline(o && o.id), streak: streakOf(p),
  };
}
// ---------- стрик близости (20.11): день засчитывается первым синхронным касанием; пропущен день — счёт с 1 ----------
const streakOf = (p) => p.streak || 0;   // 15.12 Олег: огонёк стрика не сгорает при пропусках дней
// ---------- мягкий пейволл (20.11): без премиума раз в сутки (по Москве) — одно сердцебиение или один штрих премиум-кистью ----------
const freeAvail = (u) => !!u && u.lastFreePremUse !== dayOf(now());
function freeTry(u) { if (!freeAvail(u)) return false; u.lastFreePremUse = dayOf(now()); save(); return true; }
const freeStrokes = new Map();   // uid -> id штриха, который идёт бесплатной пробой (все его кусочки пропускаем)
function listFor(uid) {
  const pairs = Object.values(db.pairs).filter((p) => p.a === uid || p.b === uid).map((p) => pairView(p, uid));
  const wanted = Object.entries(db.wanted).filter(([, ids]) => ids.includes(uid)).map(([name]) => name);
  const groups = Object.values(db.groups).filter((g) => g.members.includes(uid)).map((g) => groupView(g, uid));
  return { pairs, wanted, groups };
}
// ---------- дружеские группы (Олег 09.11): из чата с другом добавляешь своих людей — рисуют и пишут все вместе, без премиума ----------
const GROUP_MAX = 10;
const membersPub = (g) => g.members.map((x) => pub(db.users[x])).filter(Boolean);
const onlineIds = (g) => g.members.filter((x) => isOnline(x, g.key));
function groupView(g, uid) {
  const last = g.msgs[g.msgs.length - 1];
  return { key: g.key, group: true, status: 'active', kid: true, members: membersPub(g).filter((x) => x.id !== uid), color: g.color, last: last ? { from: last.from, text: last.text, t: last.t } : null, online: g.members.some((x) => x !== uid && isOnline(x)) };
}
function membersUpd(g) { for (const x of g.members) toUser(x, { t: 'members', members: membersPub(g), on: onlineIds(g) }, g.key); }
function leaveGroup(g, uid) {
  g.members = g.members.filter((x) => x !== uid);
  const gone = g.members.length < 2;
  if (gone) delete db.groups[g.key];
  save();
  for (const s of sockets) if (s.pair === g.key && (gone || s.uid === uid)) { s.pair = null; sendWs(s, { t: 'closed' }); }
  for (const x of [uid, ...g.members]) pushRefresh(x);
  if (!gone) membersUpd(g);
}
const hits = new Map();
function rate(uid, n = 40) {
  const t = Math.floor(now() / 60000), k = uid + ':' + t;
  const c = (hits.get(k) || 0) + 1; hits.set(k, c);
  if (hits.size > 5000) hits.clear();
  return c <= n;
}

// ---------- премиум ----------
const subOf = (uid) => { const s = db.subs[uid]; return s && s.until > now() ? s : null; };
// 02.12 Олег: пробный премиум новым людям (db.newTrial: uid → до когда) — работает в их парах любимых и с помощниками;
// «Горячие стикеры» и секретная папка — только после оплаты (paidPair / paidPrem)
const NEW_TRIAL_DAYS = 3;
db.newTrial = db.newTrial || {};
const trialOf = (uid) => (db.newTrial[uid] > now() ? db.newTrial[uid] : 0);
function pairPremium(key) {
  const p = db.pairs[key]; if (!p || p.kid) return null;   // у друзей премиума нет
  if (p.bot) {   // комната с помощником: премиум — если он есть у человека (любой: купленный, привязанный к другой паре, или подарок)
    const uid = other(p, mobOf(p)), s = subOf(uid);
    if (s) return { by: uid, until: s.until };
    if (trialOf(uid)) return { by: 'trial', until: trialOf(uid) };
    if (db.gift && db.gift.until > now() && db.gift.uids.includes(uid)) return { by: 'gift', until: db.gift.until };
    return null;
  }
  for (const uid of [p.a, p.b]) { const s = subOf(uid); if (s && s.pair === key) return { by: uid, until: s.until }; }
  if (TRIAL_DAYS > 0 && db.trials[key] > now()) return { by: 'trial', until: db.trials[key] };
  const tr = Math.max(trialOf(p.a), trialOf(p.b));
  if (tr) return { by: 'trial', until: tr };
  // подарок (20.11, Олег): всем, кто был в боте, премиум на 3 дня — работает в их паре любимых; пароль не требует (это не покупка)
  if (db.gift && db.gift.until > now() && (db.gift.uids.includes(p.a) || db.gift.uids.includes(p.b))) return { by: 'gift', until: db.gift.until };
  return null;
}
// пробный премиум: первые TRIAL_DAYS дней каждая пара пользуется премиумом бесплатно (один раз на пару)
// 2026-11-10 Олег: пробный премиум отменён всем — 0 выключает и выдачу, и уже начатые пробные
const TRIAL_DAYS = 0;
db.trials = db.trials || {};
function startTrial(key) { if (TRIAL_DAYS > 0 && !db.trials[key]) { db.trials[key] = now() + TRIAL_DAYS * 86400000; save(); } }
for (const p of Object.values(db.pairs)) if (p.status === 'active' && !p.kid) startTrial(p.key);   // уже существующим парам — с момента выкладки
function premiumView(uid) {
  const s = subOf(uid);
  return { enabled: payOn(), price: PLANS.m1.crown, stars: STARS, days: PREMIUM_DAYS, plans: PLANS, active: !!s, until: s ? s.until : 0, pair: s ? s.pair || '' : '' };
}
const commentCell = (t) => beginCell().storeUint(0, 32).storeStringTail(String(t)).endCell();
const TONAPI_HDR = process.env.TONAPI_KEY ? { Authorization: 'Bearer ' + process.env.TONAPI_KEY } : {};
async function jettonWalletOf(owner) {
  const r = await fetch(`https://tonapi.io/v2/accounts/${encodeURIComponent(owner)}/jettons/${JETTON}`, { headers: TONAPI_HDR, signal: AbortSignal.timeout(12000) });
  if (!r.ok) return null;
  const j = await r.json();
  return j && j.wallet_address && j.wallet_address.address ? { addr: Address.parse(j.wallet_address.address), balance: Number(j.balance || 0) / 1e9 } : null;
}
function grant(uid, days, key, why) {
  const old = db.subs[uid];
  const from = old && old.until > now() ? old.until : now();
  db.subs[uid] = { ...(old || {}), until: from + days * 86400000, pair: key || (old && old.pair) || '', boundAt: key ? now() : (old && old.boundAt) || 0, why };
  save();
  const p = db.pairs[db.subs[uid].pair];
  pushRefresh(uid);
  if (p) { const o = other(p, uid); pushRefresh(o); toUser(o, { t: 'premium', on: true }, p.key); toUser(uid, { t: 'premium', on: true }, p.key); }
  setTimeout(ensureBotPairs, 500);   // премиум появился — к человеку приходят Ингрид и Эрик
  return db.subs[uid];
}
// сверка оплат: история жетона на кошельке приёма, код заказа в комментарии
async function scanChain() {
  if (!payOn()) return;
  if (!Object.values(db.orders).some((o) => !o.paid && o.expires > now() - 6 * 3600000)) return;
  try {
    const r = await fetch(`https://tonapi.io/v2/accounts/${PAY_RAW}/jettons/${JETTON}/history?limit=50`, { headers: TONAPI_HDR, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return console.error('scan', r.status);
    const d = await r.json();
    for (const e of (d.events || []).slice().reverse()) {
      if (!e.event_id || e.in_progress) continue;
      (e.actions || []).forEach((a, i) => {
        const j = a.type === 'JettonTransfer' && a.status === 'ok' ? a.JettonTransfer : null;
        if (!j || String((j.recipient || {}).address || '').toLowerCase() !== PAY_RAW) return;
        const id = 'j:' + e.event_id + ':' + i;
        if (db.seen.includes(id)) return;
        const code = (String(j.comment || '').toUpperCase().match(/\bTMH[0-9A-F]{6}\b/) || [''])[0];
        if (!code) return;
        db.seen.push(id); if (db.seen.length > 3000) db.seen.splice(0, 1000);
        const o = db.orders[code], amount = Number(j.amount || 0) / 1e9;
        if (!o || o.paid || o.cur === 'ton') { console.log('платёж без заказа', code, amount); save(); return; }
        if (amount + 1e-6 < o.amount) { console.log('мало', code, amount, '<', o.amount); o.short = amount; save(); return; }
        o.paid = now(); o.tx = id;
        const u = db.users[o.uid];
        db.payments.push({ uid: o.uid, code, amount, at: now(), ref: (u && u.ref) || '', from: String((j.sender || {}).address || '') });
        accrueRef(o.uid, o.amount, 'crown:' + code);
        const s = grant(o.uid, o.days, o.key, 'crown');
        const p = db.pairs[s.pair];
        send(o.uid, t(u, 'paid', fmtDay(u, s.until)),
          { reply_markup: { inline_keyboard: [[openBtn(u, s.pair)]] } });
        if (p) { const ou = db.users[other(p, o.uid)]; send(ou.id, t(ou, 'premForTwo', u.first_name), { reply_markup: { inline_keyboard: [[openBtn(ou, p.key)]] } }); }
      });
    }
  } catch (e) { console.error('scan', e.message); }
}
if (!NO_BOT) setInterval(scanChain, 20000);

// ---------- рефералам 10% с оплат премиума, вывод CROWN на кошелёк (Олег 09.11.2026) ----------
// Со звёзд — 10% от цены того же срока в CROWN. Вывод сам, от REF_MIN, с отдельного кошелька выплат (payout.mjs).
// payout.mjs, балансы db.refb и статусы db.withdrawals автопилоту не трогать (см. CLAUDE.md).
const REF_PCT = +(process.env.REF_PCT || 10), REF_MIN = +(process.env.REF_MIN || 100);
const PAYOUT_DAY_MAX = +(process.env.PAYOUT_DAY_MAX || 20000);   // потолок всех выплат за сутки — защита кошелька
const OWNER = String(process.env.OWNER_ID || '<ADMIN_TG_ID>');
const refRu = (u) => ['ru', 'uk'].includes(langOf(u));
db.refb = db.refb || {}; db.withdrawals = db.withdrawals || [];
const r2 = (x) => Math.round(x * 100) / 100;
const refAcc = (uid) => (db.refb[uid] = db.refb[uid] || { earned: 0, withdrawn: 0, hold: 0, hist: [] });
const refAvail = (uid) => { const a = refAcc(uid); return Math.max(0, Math.floor((a.earned - a.withdrawn - a.hold) * 100) / 100); };
function accrueRef(payerUid, crownBase, src) {
  const u = db.users[payerUid];
  if (!u || !u.ref || u.ref === payerUid || !db.users[u.ref] || db.users[u.ref].mob) return;
  const amt = r2(crownBase * REF_PCT / 100);
  if (!(amt > 0)) return;
  const a = refAcc(u.ref);
  if (a.hist.some((h) => h.src === src)) return;   // одна оплата — одно начисление
  a.earned = r2(a.earned + amt); a.hist.push({ t: now(), from: payerUid, amount: amt, src });
  if (a.hist.length > 500) a.hist.splice(0, a.hist.length - 500);
  save();
  const r = db.users[u.ref];
  send(u.ref, refRu(r) ? `💰 +${amt} CROWN: приглашённый тобой человек оформляет премиум. Доступно к выводу: ${refAvail(u.ref)} CROWN.` : `💰 +${amt} CROWN: a person you invited bought Premium. Available to withdraw: ${refAvail(u.ref)} CROWN.`,
    { reply_markup: { inline_keyboard: [[openBtn(r)]] } });
  pushRefresh(u.ref);
}
// после перезапуска «отправляется» = неизвестно, ушло ли: не повторяем, ждём ручной проверки
for (const w of db.withdrawals) if (w.status === 'sending') { w.status = 'check'; w.note = 'служба перезапустилась во время отправки'; }
let paying = false, lowWarnAt = 0;
async function processPayouts() {
  if (paying || NO_BOT && !process.env.PAYOUT_DRY) return;
  const w = db.withdrawals.find((x) => x.status === 'queued' && (!x.retryAt || x.retryAt < now()));
  if (!w) return;
  const day = db.withdrawals.filter((x) => x.status === 'sent' && now() - x.doneAt < 86400000).reduce((s, x) => s + x.amount, 0);
  if (!w.override && day + w.amount > PAYOUT_DAY_MAX) {
    w.retryAt = now() + 3600000; save();
    if (now() - lowWarnAt > 3600000) { lowWarnAt = now(); sendTeam(`⚠️ Touch My Heart: выплаты за сутки упёрлись в потолок ${PAYOUT_DAY_MAX} CROWN. Заявка ${w.id} на ${w.amount} CROWN ждёт. Подтвердить может любой из троих (Алексей, Олег, Дрон), первый ответивший. Постоянно поднять потолок — PAYOUT_DAY_MAX в .env.`, { reply_markup: { inline_keyboard: [[{ text: '✅ Выплатить сверх потолка', callback_data: 'pov:' + w.id }]] } }); }
    return;
  }
  paying = true;
  w.status = 'sending'; w.tries = (w.tries || 0) + 1; save();
  let r;
  try { r = await sendPayout(w.wallet, w.amount, `Touch My Heart referral payout ${w.id}`); } catch (e) { r = { ok: false, stage: 'sent', error: e.message }; }
  paying = false;
  const a = refAcc(w.uid), u = db.users[w.uid];
  if (r.ok) {
    w.status = 'sent'; w.doneAt = now(); a.hold = r2(a.hold - w.amount); a.withdrawn = r2(a.withdrawn + w.amount); save();
    send(w.uid, refRu(u) ? `✅ Выплачено ${w.amount} CROWN на кошелёк ${w.wallet.slice(0, 6)}…${w.wallet.slice(-4)}. Спасибо, что приглашаешь близких 💗` : `✅ Paid ${w.amount} CROWN to ${w.wallet.slice(0, 6)}…${w.wallet.slice(-4)}. Thank you for inviting 💗`);
    finLog({ event: 'payout_sent', by: w.override ? w.override.by : 'auto: заявка пользователя ' + w.uid, requestedBy: String(w.uid), withdrawalId: w.id, amount: w.amount, currency: 'CROWN', wallet: w.wallet, seqno: r.seqno != null ? r.seqno : null, dry: !!r.dry });
    sendTeam(`💸 Touch My Heart: выплата рефералу ${nameOf(u)} — ${w.amount} CROWN на ${w.wallet}${r.dry ? ' (песочница, без перевода)' : ''}. Остаток на кошельке выплат: ${r.after != null ? r2(r.after) : '?'} CROWN.`);
  } else if (r.stage === 'pre') {
    // ничего не ушло — заявка ждёт пополнения кошелька, повтор через 10 минут
    w.status = 'queued'; w.retryAt = now() + 600000; w.note = r.error; save();
    if (now() - lowWarnAt > 3600000) { lowWarnAt = now(); sendTeam(`⚠️ Touch My Heart: выплата ${w.amount} CROWN рефералу ${nameOf(u)} ждёт — ${r.error}. Кошелёк выплат: ${payoutAddress()}`); }
  } else {
    w.status = 'check'; w.note = r.error; save();
    finLog({ event: 'payout_check', by: w.override ? w.override.by : 'auto: заявка пользователя ' + w.uid, requestedBy: String(w.uid), withdrawalId: w.id, amount: w.amount, currency: 'CROWN', wallet: w.wallet, seqno: r.seqno != null ? r.seqno : null, error: r.error });
    sendTeam(`🛑 Touch My Heart: выплата ${w.amount} CROWN рефералу ${nameOf(u)} на ${w.wallet} — не подтвердилась (${r.error}). Повторять не буду, чтобы не заплатить дважды. Проверь кошелёк выплат ${payoutAddress()} в обозревателе; сумма пока заморожена.`);
  }
  pushRefresh(w.uid);
  setTimeout(processPayouts, 2000);
}
setInterval(() => processPayouts().catch((e) => { paying = false; console.error('выплаты', e.message); }), 30000);
function refView(uid) {
  const a = refAcc(uid);
  const ws = db.withdrawals.filter((w) => w.uid === uid).slice(-5).reverse().map((w) => ({ id: w.id, amount: w.amount, status: w.status, at: w.at, wallet: w.wallet.slice(0, 6) + '…' + w.wallet.slice(-4) }));
  return { pct: REF_PCT, min: REF_MIN, earned: a.earned, withdrawn: a.withdrawn, hold: a.hold, available: refAvail(uid), recent: a.hist.slice(-5).reverse().map((h) => ({ t: h.t, amount: h.amount, from: '' })), withdrawals: ws };
}

// ---------- пароль на вход (Олег 09.11: купивший премиум обязан задать — интимное не для детей) ----------
const pinHash = (pin, salt) => crypto.scryptSync(String(pin), salt, 32).toString('hex');
const pinOk = (u, pin) => !!(u.pin && pinHash(pin, u.pin.salt) === u.pin.hash);
const unlocks = new Map();   // токен -> { uid, until }; живёт в памяти, после перезапуска — ввести пароль снова
const pinFails = new Map();  // uid -> { n, until }: 5 ошибок — пауза 10 минут
function newUnlock(uid) {
  const tok = crypto.randomBytes(16).toString('hex');
  unlocks.set(tok, { uid, until: now() + 12 * 3600000 });
  if (unlocks.size > 20000) for (const [k, v] of unlocks) if (v.until < now()) unlocks.delete(k);
  return tok;
}
function unlocked(u, tok) { if (!u || !u.pin) return true; const x = unlocks.get(String(tok || '')); return !!(x && x.uid === u.id && x.until > now()); }
function dropUnlocks(uid) { for (const [k, v] of unlocks) if (v.uid === uid) unlocks.delete(k); }
// хеши ключей биометрии всех телефонов человека (до 8; старая запись { hash } тоже читается) — один ключ на человека затирался со второго телефона (07.12, Олег)
const bioKeys = (u) => u.bio ? [...(u.bio.hash ? [u.bio.hash] : []), ...(Array.isArray(u.bio.keys) ? u.bio.keys : [])] : [];

// ---------- свои паки стикеров из Telegram (премиум, до 3 на человека) ----------
const MAX_PACKS = 3;
const tgSt = new Map();   // file_unique_id -> { id, f, t, k }
const indexPacks = (u) => { for (const pk of [...(u.packs || []), ...(u.hot || [])]) for (const x of pk.items) tgSt.set(x.id, x); };
for (const u of Object.values(db.users)) indexPacks(u);
const hasPrem = (uid) => !!subOf(uid) || Object.values(db.pairs).some((p) => (p.a === uid || p.b === uid) && pairPremium(p.key));
// оплаченный премиум (без пробного и подарка): только с ним открываются «Горячие стикеры», секретная папка и свои паки
const paidPair = (key) => { const x = pairPremium(key); return !!x && !['trial', 'gift'].includes(x.by); };
const paidPrem = (uid) => !!subOf(uid) || Object.values(db.pairs).some((p) => (p.a === uid || p.b === uid) && paidPair(p.key));
const packsView = (u) => (u.packs || []).map((pk) => ({ name: pk.name, title: pk.title, items: pk.items.map((x) => ({ id: x.id, k: x.k })) }));
const packItems = (r) => r.result.stickers.slice(0, 120).map((x) => ({ id: x.file_unique_id, f: x.file_id, t: (x.thumbnail || x.thumb || {}).file_id || '', k: x.is_animated ? 'tgs' : x.is_video ? 'webm' : 'webp' }))
  .filter((x) => x.k === 'webp' || x.t);
// встроенные паки Telegram в премиуме — для всех пар с премиумом (db.premPacks, грузим один раз)
const PREM_PACK_NAMES = ['JessicaRabbit'];
db.premPacks = db.premPacks || [];
const premSt = new Set();
const indexPrem = () => { for (const pk of db.premPacks) for (const x of pk.items) { tgSt.set(x.id, x); premSt.add(x.id); } };
const premPacksView = () => db.premPacks.map((pk) => ({ name: pk.name, title: pk.title, items: pk.items.map((x) => ({ id: x.id, k: x.k })) }));
async function loadPremPacks() {
  for (const name of PREM_PACK_NAMES) {
    if (db.premPacks.some((pk) => pk.name.toLowerCase() === name.toLowerCase())) continue;
    const r = await tg('getStickerSet', { name });
    if (!r || !r.ok) continue;
    db.premPacks.push({ name: r.result.name, title: String(r.result.title || r.result.name).slice(0, 64), items: packItems(r), at: now() });
    indexPrem(); save();
  }
}
indexPrem(); if (TOKEN) loadPremPacks();
// 2026-11-10 Олег: скрытая премиум-папка — паки из SECRET_PACK_NAMES (db.secretPacks) видны и шлются только тем, у кого премиум
const SECRET_PACK_NAMES = ['LadyCat', 'PornVulgarKissNsfwXXX', 'FapPornSexVulgarKissLoveNsfwXXX', 'Man_dreams', 'sticked_803336154_2_by_StickedApp_bot'];   // 11.12 Олег прислал стикеры — откровенные, в секретную папку
db.secretPacks = db.secretPacks || [];
const secretSt = new Set();
const indexSecret = () => { for (const pk of db.secretPacks) for (const x of pk.items) { tgSt.set(x.id, x); secretSt.add(x.id); } };
const secretPacksView = (uid) => paidPrem(uid) ? db.secretPacks.map((pk) => ({ name: pk.name, title: pk.title, items: pk.items.map((x) => ({ id: x.id, k: x.k })) })) : [];
async function loadSecretPacks() {
  for (const name of SECRET_PACK_NAMES) {
    if (db.secretPacks.some((pk) => pk.name.toLowerCase() === name.toLowerCase())) continue;
    const r = await tg('getStickerSet', { name });
    if (!r || !r.ok) { console.error('скрытый пак не найден', name); continue; }
    db.secretPacks.push({ name: r.result.name, title: String(r.result.title || r.result.name).slice(0, 64), items: packItems(r), at: now() });
    indexSecret(); save();
  }
}
indexSecret(); if (TOKEN) loadSecretPacks();
// 26.11 Олег: «🔒 Горячие стикеры» — купил премиум, прислал боту стикер → весь набор в закрытую папку у человека и у партнёра по паре с премиумом
const MAX_HOT = 30;
const hotView = (u) => paidPrem(u.id) ? (u.hot || []).map((pk) => ({ name: pk.name, title: pk.title, items: pk.items.map((x) => ({ id: x.id, k: x.k })) })) : [];
const hotMates = (uid) => [...new Set(Object.values(db.pairs).filter((p) => p.status === 'active' && !p.kid && !p.bot && !p.g && (p.a === uid || p.b === uid) && pairPremium(p.key)).map((p) => other(p, uid)))].map((id) => db.users[id]).filter(Boolean);
const HOT_TXT = {
  ru: { added: (n, m) => `🔥 Набор «${n}» теперь в твоих Горячих стикерах 🔒${m ? ` — и у ${m} тоже` : ''}.\n\nОткрой комнату → стикеры → в самом низу «🔒 Горячие стикеры».`, mate: (w, n) => `🔥 ${w} добавляет в ваши Горячие стикеры набор «${n}».\n\nОткрой комнату → стикеры → «🔒 Горячие стикеры».`, has: (n) => `🔥 Набор «${n}» уже лежит в Горячих стикерах.`, full: 'В Горячих стикерах уже 30 наборов — убери один в приложении (✕ рядом с набором) и пришли стикер снова.', ask: '🔥 Пришли сюда, в этот чат, любой стикер из горячего набора — весь набор ляжет в твои «🔒 Горячие стикеры» и сразу появится у партнёра.\n\nСамые горячие наборы — здесь: https://t.me/skachajtyt' },
  uk: { added: (n, m) => `🔥 Набір «${n}» тепер у твоїх Гарячих стікерах 🔒${m ? ` — і в ${m} теж` : ''}.\n\nВідкрий кімнату → стікери → в самому низу «🔒 Гарячі стікери».`, mate: (w, n) => `🔥 ${w} додає у ваші Гарячі стікери набір «${n}».\n\nВідкрий кімнату → стікери → «🔒 Гарячі стікери».`, has: (n) => `🔥 Набір «${n}» уже лежить у Гарячих стікерах.`, full: 'У Гарячих стікерах уже 30 наборів — прибери один у застосунку (✕ біля набору) і надішли стікер знову.', ask: '🔥 Надішли сюди, в цей чат, будь-який стікер із гарячого набору — весь набір ляже у твої «🔒 Гарячі стікери» й одразу з’явиться в партнера.\n\nНайгарячіші набори — тут: https://t.me/skachajtyt' },
  en: { added: (n, m) => `🔥 The “${n}” set is now in your Hot stickers 🔒${m ? ` — and ${m} has it too` : ''}.\n\nOpen a room → stickers → at the very bottom “🔒 Hot stickers”.`, mate: (w, n) => `🔥 ${w} adds the “${n}” set to your Hot stickers.\n\nOpen a room → stickers → “🔒 Hot stickers”.`, has: (n) => `🔥 The “${n}” set is already in Hot stickers.`, full: 'Hot stickers already hold 30 sets — remove one in the app (✕ next to the set) and send the sticker again.', ask: '🔥 Send any sticker from a hot set right here in this chat — the whole set goes into your “🔒 Hot stickers” and shows up for your partner at once.\n\nThe hottest sets are here: https://t.me/skachajtyt' },
};
const hotT = (u, k, ...a) => { const l = langOf(u), x = (HOT_TXT[l] || HOT_TXT.en)[k]; return typeof x === 'function' ? x(...a) : x; };
async function addHot(u, raw) {
  const name = String(raw || '').trim().replace(/^(https?:\/\/)?(www\.)?t(elegram)?\.me\/(addstickers|addemoji)\//i, '').split(/[?#/]/)[0];
  if (!/^[A-Za-z0-9_]{1,64}$/.test(name)) return { error: 'pack_bad' };
  if (!paidPrem(u.id)) return { error: 'pack_prem' };
  u.hot = u.hot || [];
  const has = u.hot.find((pk) => pk.name.toLowerCase() === name.toLowerCase()) || db.secretPacks.find((pk) => pk.name.toLowerCase() === name.toLowerCase());
  if (has) return { error: 'pack_has', title: has.title };
  if (u.hot.length >= MAX_HOT) return { error: 'pack_full' };
  const r = await tg('getStickerSet', { name });
  if (!r || !r.ok) return { error: 'pack_bad' };
  const items = packItems(r);
  if (!items.length) return { error: 'pack_bad' };
  const pk = { name: r.result.name, title: String(r.result.title || r.result.name).slice(0, 64), items, at: now(), by: u.id };
  const mates = [];
  for (const x of [u, ...hotMates(u.id)]) {
    x.hot = x.hot || [];
    if (x.hot.some((q) => q.name.toLowerCase() === pk.name.toLowerCase()) || x.hot.length >= MAX_HOT) continue;
    x.hot.push({ ...pk }); indexPacks(x);
    if (x !== u) mates.push(x);
  }
  save(); pushRefresh(u.id); for (const x of mates) pushRefresh(x.id);
  return { ok: true, title: pk.title, mates };
}
async function addPack(u, raw) {
  const name = String(raw || '').trim().replace(/^(https?:\/\/)?(www\.)?t(elegram)?\.me\/(addstickers|addemoji)\//i, '').split(/[?#/]/)[0];
  if (!/^[A-Za-z0-9_]{1,64}$/.test(name)) return { error: 'pack_bad' };
  if (!paidPrem(u.id)) return { error: 'pack_prem' };
  u.packs = u.packs || [];
  const has = u.packs.find((pk) => pk.name.toLowerCase() === name.toLowerCase());
  if (has) return { error: 'pack_has', title: has.title };
  if (u.packs.length >= MAX_PACKS) return { error: 'pack_full' };
  const r = await tg('getStickerSet', { name });
  if (!r || !r.ok) return { error: 'pack_bad' };
  // анимированные (.tgs) играем через Lottie, превью — запасной вариант; без превью не берём
  const items = packItems(r);
  if (!items.length) return { error: 'pack_bad' };
  if (u.packs.length >= MAX_PACKS) return { error: 'pack_full' };
  u.packs.push({ name: r.result.name, title: String(r.result.title || r.result.name).slice(0, 64), items, at: now() });
  indexPacks(u); save(); pushRefresh(u.id);
  return { ok: true, title: String(r.result.title || r.result.name).slice(0, 64) };
}
// файл стикера: берём у Telegram один раз и храним в data/tgst (токен бота наружу не уходит)
const ST_DIR = path.join(DATA_DIR, 'tgst');
const stJobs = new Map();
function stFile(id, th, anim) {
  const x = tgSt.get(id); if (!x) return Promise.resolve(null);
  anim = anim && x.k === 'tgs' && !th;   // анимированный .tgs отдаём распакованным Lottie-JSON, рисует lottie.min.js
  const fid = anim ? x.f : th ? x.t || x.f : x.k === 'tgs' ? x.t : x.f;
  const base = path.join(ST_DIR, id + (fid === x.f ? '' : '_t'));
  for (const ext of anim ? ['.json'] : ['.webp', '.webm', '.jpg']) if (fs.existsSync(base + ext)) return Promise.resolve(base + ext);
  if (stJobs.has(base + (anim ? '.a' : ''))) return stJobs.get(base + (anim ? '.a' : ''));
  const job = (async () => {
    const r = await tg('getFile', { file_id: fid });
    if (!r || !r.ok || !r.result.file_path) return null;
    let ext = (path.extname(r.result.file_path) || '.webp').toLowerCase();
    if (!(anim ? ['.tgs'] : ['.webp', '.webm', '.jpg']).includes(ext)) return null;
    const res = await fetch(`https://api.telegram.org/file/bot${TOKEN}/${r.result.file_path}`, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    let buf = Buffer.from(await res.arrayBuffer());
    if (anim) { buf = zlib.gunzipSync(buf); ext = '.json'; }
    fs.mkdirSync(ST_DIR, { recursive: true });
    fs.writeFileSync(base + ext, buf);
    return base + ext;
  })().catch((e) => { console.error('стикер', e.message); return null; }).finally(() => stJobs.delete(base + (anim ? '.a' : '')));
  stJobs.set(base + (anim ? '.a' : ''), job);
  return job;
}

// ---------- свой фон пары: фото (премиум); выбор цвета фото убирает ----------
const BG_DIR = path.join(DATA_DIR, 'bg');
function dropBg(p) { if (p && p.bg) { try { fs.unlinkSync(path.join(BG_DIR, p.bg)); } catch {} p.bg = ''; } }

async function api(route, body, a, pinTok) {
  const u = upsertUser(a.user, { ref: refFromStart(a.start), anon: /^an_/.test(a.start || '') });
  const uid = u.id;
  if (!rate(uid)) return [429, { error: 'slow down' }];
  if (route === 'lang') {   // язык, выбранный в приложении, — им же пишет бот
    if (LANGS.includes(body.lang) && u.ui !== body.lang) { u.ui = body.lang; save(); }
    return [200, { ok: true }];
  }
  if (route === 'pin/check') {
    const f = pinFails.get(uid) || { n: 0, until: 0 };
    if (f.until > now()) return [429, { error: 'pin_wait', at: f.until }];
    if (!pinOk(u, body.pin)) {
      if (++f.n >= 5) { f.n = 0; f.until = now() + 10 * 60000; }
      pinFails.set(uid, f);
      return [400, { error: f.until > now() ? 'pin_wait' : 'pin_wrong', at: f.until }];
    }
    pinFails.delete(uid);
    return [200, { token: newUnlock(uid) }];
  }
  // вход по Face ID / отпечатку (20.11, Олег): Телеграм хранит наш ключ в защищённом хранилище телефона и отдаёт его только после биометрии
  if (route === 'pin/bio') {
    const f = pinFails.get(uid) || { n: 0, until: 0 };
    if (f.until > now()) return [429, { error: 'pin_wait', at: f.until }];
    const k = String(body.key || '');
    if (!u.pin || !/^[0-9a-f]{64}$/.test(k) || !bioKeys(u).includes(crypto.createHash('sha256').update(k).digest('hex'))) {
      if (++f.n >= 5) { f.n = 0; f.until = now() + 10 * 60000; }
      pinFails.set(uid, f);
      return [400, { error: 'bio_bad' }];
    }
    pinFails.delete(uid);
    return [200, { token: newUnlock(uid) }];
  }
  if (!unlocked(u, pinTok)) return [403, { error: 'locked' }];
  if (route === 'pin/bio/set') {   // только после входа по паролю: новый ключ для биометрии этого телефона, ключи остальных телефонов остаются
    if (!u.pin) return [400, { error: 'pin_need' }];
    const k = crypto.randomBytes(32).toString('hex');
    const ks = bioKeys(u); ks.push(crypto.createHash('sha256').update(k).digest('hex'));
    u.bio = { keys: ks.slice(-8), at: now() }; save();
    return [200, { key: k }];
  }
  if (route === 'pin/set') {   // новый пароль; смена и снятие — со старым
    const pin = String(body.pin || '');
    if (u.pin && !pinOk(u, body.old)) return [400, { error: 'pin_wrong' }];
    if (!pin) {
      if (subOf(uid)) return [400, { error: 'pin_need' }];
      delete u.pin; delete u.bio; dropUnlocks(uid); save();
      return [200, { token: '' }];
    }
    if (!/^\d{4,8}$/.test(pin)) return [400, { error: 'pin_bad' }];
    const salt = crypto.randomBytes(8).toString('hex');
    u.pin = { salt, hash: pinHash(pin, salt), at: now() }; dropUnlocks(uid); save();
    return [200, { token: newUnlock(uid) }];
  }
  if (route === 'pack/add') {
    const r = await addPack(u, body.name);
    return [r.error ? 400 : 200, { ...r, packs: packsView(u) }];
  }
  if (route === 'pack/ask') {   // «Прислать стикер боту»: бот сам пишет в чат, что прислать
    await send(uid, t(u, 'packAsk'));
    return [200, { ok: true }];
  }
  if (route === 'hot/ask') {   // «+» в Горячих стикерах: бот пишет в чат, что прислать
    await send(uid, hotT(u, 'ask'), { disable_web_page_preview: true });
    return [200, { ok: true }];
  }
  if (route === 'hot/del') {
    u.hot = (u.hot || []).filter((pk) => pk.name !== body.name);
    // 27.11 Олег: встроенные наборы тоже можно убрать — скрываем только у этого человека
    const nm = String(body.name || '');
    if ([...db.premPacks.slice(1), ...db.secretPacks].some((pk) => pk.name === nm) && !(u.hotHide || []).includes(nm)) u.hotHide = [...(u.hotHide || []), nm].slice(-100);
    save();
    return [200, { hot: hotView(u), hotHide: u.hotHide || [] }];
  }
  if (route === 'pack/del') {
    u.packs = (u.packs || []).filter((pk) => pk.name !== body.name); save();
    return [200, { packs: packsView(u) }];
  }
  if (route === 'bg') {
    const p = db.pairs[body.key];
    if (!p || ![p.a, p.b].includes(uid) || p.status !== 'active') return [400, { error: 'bad_pair' }];
    if (!pairPremium(p.key)) return [400, { error: 'need_premium' }];
    const buf = Buffer.from(String(body.data || '').replace(/^data:image\/jpeg;base64,/, ''), 'base64');
    if (buf.length < 500 || buf.length > 2600000 || buf[0] !== 0xff || buf[1] !== 0xd8) return [400, { error: 'bad_image' }];
    fs.mkdirSync(BG_DIR, { recursive: true });
    const name = crypto.randomBytes(12).toString('hex') + '.jpg';
    fs.writeFileSync(path.join(BG_DIR, name), buf);
    dropBg(p); p.bg = name; save();
    for (const x of [p.a, p.b]) toUser(x, { t: 'bg', bg: name }, p.key);
    pushRefresh(other(p, uid));
    return [200, { bg: name }];
  }
  if (route === 'me') {
    if ([...sockets].some((c) => c.uid === uid)) onlSync();   // ОНЛАЙН-АНОНИМ: связь установилась раньше входа — маска этого человека появится у остальных
    const joined = joinByInvite(a.start, uid);   // вошёл по ссылке-приглашению (inv_ / kid_ / an_): комнату открыть сразу
    const refs = Object.values(db.users).filter((x) => x.ref === uid).sort((x, y) => (y.refAt || 0) - (x.refAt || 0));   // список приглашённых не зависит от анонимных разговоров: иначе по исчезнувшей записи узнают, кто за маской
    return [200, { me: pub(u), bot: BOT_USERNAME, anCode: anonCode(uid), onl: onlList(uid), joined: joined && anonLive(db.pairs[joined]) ? roomKey(db.pairs[joined], uid) : joined || '', ...listFor(uid), refs: { count: refs.length, list: [] }, refb: refView(uid), premium: premiumView(uid), freeTry: freeAvail(u), guideSeen: !!u.guideSeen, nftVidSeen: !!u.nftVidSeen, pin: !!u.pin, needPin: !!subOf(uid) && !u.pin, packs: packsView(u), premPacks: premPacksView(), secretPacks: secretPacksView(uid), hot: hotView(u), hotHide: u.hotHide || [] }];
  }
  if (route === 'premium/bind') {
    const s = subOf(uid), p = db.pairs[body.key];
    if (!s) return [400, { error: 'no_premium' }];
    if (!p || ![p.a, p.b].includes(uid) || p.status !== 'active' || p.kid) return [400, { error: 'bad_pair' }];
    // сменить человека можно раз в 7 дней, если прежняя пара ещё существует
    if (s.pair && s.pair !== p.key && db.pairs[s.pair] && now() - (s.boundAt || 0) < 7 * 86400000) return [400, { error: 'cooldown', at: s.boundAt + 7 * 86400000 }];
    const oldPair = s.pair;
    s.pair = p.key; s.boundAt = now(); save();
    if (oldPair && db.pairs[oldPair]) { toUser(other(db.pairs[oldPair], uid), { t: 'premium', on: false }, oldPair); pushRefresh(other(db.pairs[oldPair], uid)); }
    toUser(other(p, uid), { t: 'premium', on: true }, p.key); pushRefresh(other(p, uid));
    return [200, { premium: premiumView(uid) }];
  }
  if (route === 'premium/order') {
    if (!payOn()) return [400, { error: 'pay_off' }];
    let owner;
    try { owner = Address.parse(String(body.wallet || '')); } catch { return [400, { error: 'bad_wallet' }]; }
    const key = body.key && db.pairs[body.key] && !db.pairs[body.key].kid && [db.pairs[body.key].a, db.pairs[body.key].b].includes(uid) ? body.key : '';
    const plan = planOf(body.plan), amount = plan.crown;
    if (!plan.crown || (body.currency === 'ton' && !plan.ton)) return [400, { error: 'pay_off' }];   // TMH-PRICE: курс ещё не получен
    if (body.currency === 'ton') return PRICING.tonOrder({ uid, key, planId: body.plan in PLANS ? body.plan : 'm1', plan, wallet: owner.toString() });
    const jw = await jettonWalletOf(owner.toString());
    if (!jw) return [400, { error: 'no_crown' }];
    if (jw.balance + 1e-6 < amount) return [400, { error: 'low_crown', balance: jw.balance }];
    const code = 'TMH' + crypto.randomBytes(3).toString('hex').toUpperCase();
    const o = db.orders[code] = { code, uid, key, plan: body.plan in PLANS ? body.plan : 'm1', amount, days: plan.days, wallet: owner.toString(), created: now(), expires: now() + 30 * 60000 };
    save();
    // пометка «Touch My Heart» в начале комментария: по ней бот пресейла (тот же кошелёк) пропускает платёж молча
    const comment = `Touch My Heart Premium ${plan.days}d, order ${code}`;
    const payload = beginCell().storeUint(0xf8a7ea5, 32).storeUint(BigInt(o.created), 64).storeCoins(toNano(String(amount))).storeAddress(PAY).storeAddress(owner)
      .storeBit(0).storeCoins(1n).storeBit(1).storeRef(commentCell(comment)).endCell();
    return [200, { order: { code, amount }, tx: { validUntil: Math.floor(o.expires / 1000), messages: [{ address: jw.addr.toString(), amount: toNano('0.07').toString(), payload: payload.toBoc().toString('base64') }] } }];
  }
  if (route === 'premium/stars') {
    if (!STARS) return [400, { error: 'pay_off' }];
    const key = body.key && db.pairs[body.key] && !db.pairs[body.key].kid && [db.pairs[body.key].a, db.pairs[body.key].b].includes(uid) ? body.key : '';
    const pid = body.plan in PLANS ? body.plan : 'm1', plan = PLANS[pid], sub = pid === 'm1';
    const term = t(u, 'term')[pid];
    const r = await tg('createInvoiceLink', {
      title: t(u, 'invTitle') + term,
      description: t(u, 'invDesc') + t(u, sub ? 'invRenew' : 'invOnce'),
      payload: `tmh:${uid}:${key}:${pid}`, currency: 'XTR', prices: [{ label: t(u, 'invPrice') + term, amount: plan.stars }],
      ...(sub ? { subscription_period: 2592000 } : {}), photo_url: APP_URL + 'cover.jpg', photo_width: 1024, photo_height: 572,
    });
    if (!r || !r.ok) return [500, { error: 'stars_fail' }];
    return [200, { link: r.result }];
  }
  if (route === 'dev/tonpay' && SANDBOX) return [200, { ok: PRICING.take(String(body.code), +body.amount, 'dev', 'dev:' + body.code + ':' + body.amount), premium: premiumView(uid) }];   // только песочница
  if (route === 'premium/status') {
    const o = db.orders[body.code];
    return [200, { paid: !!(o && o.uid === uid && o.paid), short: o && o.short, premium: premiumView(uid) }];
  }
  if (route === 'ref/withdraw') {
    let dest;
    try { dest = Address.parse(String(body.wallet || '').trim()); } catch { return [400, { error: 'bad_wallet' }]; }
    const addr = dest.toString({ bounceable: false });
    if (addr === payoutAddress()) return [400, { error: 'bad_wallet' }];
    if (db.withdrawals.some((w) => w.uid === uid && ['queued', 'sending', 'check'].includes(w.status))) return [400, { error: 'busy' }];
    const amount = refAvail(uid);
    if (amount < REF_MIN) return [400, { error: 'min', min: REF_MIN, available: amount }];
    const w = { id: 'W' + crypto.randomBytes(3).toString('hex').toUpperCase(), uid, amount, wallet: addr, status: 'queued', at: now() };
    db.withdrawals.push(w); refAcc(uid).hold = r2(refAcc(uid).hold + amount); save();
    setTimeout(() => processPayouts().catch(() => {}), 500);
    return [200, { withdrawal: { id: w.id, amount }, refb: refView(uid) }];
  }
  if (route === 'dev/pay' && SANDBOX) {   // только песочница: изображает оплату премиума, чтобы проверить 10% пригласившему
    const pid = body.plan in PLANS ? body.plan : 'm1';
    accrueRef(uid, PLANS[pid].crown, 'dev:' + pid + ':' + now());
    grant(uid, PLANS[pid].days, body.key || '', 'dev');
    return [200, { ok: true }];
  }
  // открытка-приглашение любимому человеку: картинка на языке человека + ссылка inv_; делимся через WebApp.shareMessage,
  // а если Телеграм не дал подготовить сообщение — бот присылает открытку самому человеку, чтобы переслать
  // видео-гид смотрят один раз (20.11, Олег): после первого просмотра карточка на главной больше не показывается
  if (route === 'nftvid/seen') { if (!u.nftVidSeen) { u.nftVidSeen = now(); save(); } return [200, { ok: true }]; }   // 02.12 Олег: видео про NFT один раз при входе с премиумом
  if (route === 'guide/seen') { if (!u.guideSeen) { u.guideSeen = now(); save(); } return [200, { ok: true }]; }
  // голосовое в чат (20.11, Олег): запись с телефона (webm/mp4) → ffmpeg в m4a (играет и на iPhone, и на Android), до 2 минут
  if (route === 'voice') {
    const key = String(body.key || ''), pr = db.pairs[key], gr = db.groups[key];
    const room = pr && pr.status === 'active' && [pr.a, pr.b].includes(uid) ? pr : gr && gr.members.includes(uid) ? gr : null;
    if (!room || anonLive(room)) return [400, { error: 'bad_pair' }];   // АНОНИМ: голосовые закрыты, пока не снята анонимность
    const mm = /^data:audio\/[\w.+-]+(?:;[\w=.+-]+)*;base64,([A-Za-z0-9+/=]+)$/.exec(String(body.data || ''));
    if (!mm) return [400, { error: 'bad_audio' }];
    const buf = Buffer.from(mm[1], 'base64');
    if (buf.length < 800 || buf.length > 4e6) return [400, { error: 'bad_audio' }];
    const name = crypto.randomBytes(10).toString('hex'), tmp = path.join(VOICE_DIR, name + '.in'), out = path.join(VOICE_DIR, name + '.m4a');
    fs.writeFileSync(tmp, buf);
    const ok = await new Promise((done) => {
      const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-t', '120', '-vn', '-ac', '1', '-c:a', 'aac', '-b:a', '48k', out]);
      const kill = setTimeout(() => ff.kill('SIGKILL'), 30000);
      ff.on('close', (c) => { clearTimeout(kill); done(c === 0); }); ff.on('error', () => { clearTimeout(kill); done(false); });
    });
    try { fs.unlinkSync(tmp); } catch {}
    if (!ok || !fs.existsSync(out)) return [500, { error: 'bad_audio' }];
    const d = Math.max(1, Math.min(120, Math.round(+body.dur || 0)));
    const msg = { id: crypto.randomBytes(5).toString('hex'), from: uid, text: '', voice: { url: `/voice/${name}.m4a?s=${avaSig('voice:' + name)}`, d }, t: now() };
    room.msgs.push(msg); if (room.msgs.length > 500) room.msgs.splice(0, room.msgs.length - 500);
    save();
    const members = room.members || [room.a, room.b];
    for (const x of members) toUser(x, { t: 'chat', msg }, room.key);
    for (const x of members) if (x !== uid && !isMob(x) && !isOnline(x, room.key)) notifyOnce('chat', room.key, x, 3 * 60000, () => `🎤 ${u.first_name}`);
    return [200, { msg }];
  }
  // своё фото (20.11): у многих Телеграм прячет аватарку от ботов — человек ставит её сам, видят все его близкие
  if (route === 'ava/set') {
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(body.data || ''));
    if (!m) return [400, { error: 'bad_image' }];
    const buf = Buffer.from(m[1], 'base64');
    if (buf.length < 2000 || buf.length > 700000 || buf[0] !== 0xff || buf[1] !== 0xd8) return [400, { error: 'bad_image' }];
    fs.writeFileSync(path.join(AVA_DIR, uid + '.jpg'), buf);
    u.avaOwn = now(); save();
    for (const p of Object.values(db.pairs)) if (p.a === uid || p.b === uid) pushRefresh(other(p, uid));
    return [200, { ava: pub(u).ava }];
  }
  if (route === 'invite/card') {
    const lg = langOf(u), lang = fs.existsSync(path.join(DIR, 'public', 'invite', lg + '.jpg')) ? lg : 'en';
    const tx = (I18N_X.extra || {})[lang] || (I18N_X.extra || {}).en || { cardL1: 'Touch me through the screen' };
    const link = `https://t.me/${BOT_USERNAME}?start=inv_${uid}`;
    const caption = `${tx.cardL1} 💗\n${link}`;
    const photo = `${APP_URL}invite/${lang}.jpg?v=2011`;
    if (NO_BOT) return [200, { dev: true, photo, caption }];
    const r = await tg('savePreparedInlineMessage', { user_id: +uid, result: { type: 'photo', id: 'inv' + uid + '_' + lang, photo_url: photo, thumbnail_url: photo, caption, reply_markup: { inline_keyboard: [[{ text: 'Touch My Heart 💗', url: link }]] } }, allow_user_chats: true, allow_group_chats: true });
    if (r && r.ok) return [200, { id: r.result.id }];
    console.log('открытка: prepared не вышел —', r && r.description);
    await tg('sendPhoto', { chat_id: uid, photo, caption, reply_markup: { inline_keyboard: [[{ text: 'Touch My Heart 💗', url: link }]] } });
    return [200, { sent: true }];
  }
  if (route === 'dev/premium' && SANDBOX) {   // только песочница
    grant(uid, PREMIUM_DAYS, body.key || '', 'dev');
    return [200, { premium: premiumView(uid) }];
  }
  if (route === 'find') {
    const q = String(body.q || '').trim().replace(/^@/, '').replace(/^https?:\/\/t\.me\//, '').toLowerCase();
    if (!/^[a-z0-9_]{3,32}$/.test(q)) return [200, { bad: true }];
    const id = unameIdx.get(q);
    if (!id) return [200, { found: false, username: q }];
    if (id === uid) return [200, { self: true }];
    const p = db.pairs[pairKey(uid, id)];
    return [200, { found: true, user: pub(db.users[id]), pair: p && !anonLive(p) ? pairView(p, uid) : null }];   // АНОНИМ: анонимная пара в поиске не видна
  }
  if (route === 'request') {
    if (body.id) {
      const to = String(body.id);
      if (!db.users[to] || to === uid) return [400, { error: 'no user' }];
      if (isMob(to)) return [400, { error: 'no user' }];   // помощников не ищут по имени — они приходят с премиумом
      const out = Object.values(db.pairs).filter((p) => p.from === uid && p.status === 'pending').length;
      if (out >= 30) return [429, { error: 'too many' }];
      const p = createRequest(uid, to);
      return [200, { pair: anonLive(p) ? null : pairView(p, uid) }];   // АНОНИМ: «подключиться» по юзернейму ничего не подтверждает
    }
    const name = String(body.username || '').toLowerCase().replace(/^@/, '');
    if (!/^[a-z0-9_]{3,32}$/.test(name)) return [400, { error: 'bad' }];
    const list = db.wanted[name] = db.wanted[name] || [];
    if (!list.includes(uid) && list.length < 50) list.push(uid);
    save();
    return [200, { wanted: name }];
  }
  if (route === 'group/add') {   // в чат с другом или в группу — своих людей (друзей и любимых)
    const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map(String))]
      .filter((id) => id !== uid && db.users[id] && (db.pairs[pairKey(uid, id)] || {}).status === 'active' && !anonLive(db.pairs[pairKey(uid, id)]));   // АНОНИМ: анонимного собеседника не зовут в общий чат
    if (!ids.length) return [400, { error: 'no_people' }];
    let g = db.groups[body.key];
    if (g ? !g.members.includes(uid) : true) {
      const p = !g && db.pairs[body.key];
      if (!p || ![p.a, p.b].includes(uid) || p.status !== 'active' || !p.kid || anonLive(p)) return [400, { error: 'bad_room' }];
      const key = 'g' + crypto.randomBytes(5).toString('hex');
      g = db.groups[key] = { key, members: [p.a, p.b], owner: uid, created: now(), color: p.color || '#e0457b', msgs: [] };
    }
    const fresh = ids.filter((id) => !g.members.includes(id));
    if (g.members.length + fresh.length > GROUP_MAX) return [400, { error: 'group_full' }];
    g.members.push(...fresh); save();
    const all = g.members.map((x) => (db.users[x] || {}).first_name).filter(Boolean).join(', ');
    for (const id of fresh) { const fu = db.users[id]; send(id, t(fu, 'groupAdded', u.first_name, all), { reply_markup: { inline_keyboard: [[openBtn(fu, g.key)]] } }); }
    for (const x of g.members) pushRefresh(x);
    membersUpd(g);
    return [200, { group: groupView(g, uid) }];
  }
  if (route === 'group/leave') {
    const g = db.groups[body.key];
    if (g && g.members.includes(uid)) leaveGroup(g, uid);
    return [200, listFor(uid)];
  }
  if (route === 'respond') {
    const p = db.pairs[body.key] || anonByToken(uid, body.key);
    if (!p || ![p.a, p.b].includes(uid) || p.status !== 'pending' || p.from === uid) return [400, { error: 'bad' }];
    if (body.accept) activate(p.key); else removePair(p.key);
    return [200, listFor(uid)];
  }
  if (route === 'remove') {
    if (body.wanted) {
      const l = db.wanted[body.wanted];
      if (l) { db.wanted[body.wanted] = l.filter((x) => x !== uid); if (!db.wanted[body.wanted].length) delete db.wanted[body.wanted]; save(); }
    } else {
      const p = db.pairs[body.key] || anonByToken(uid, body.key);
      if (p && [p.a, p.b].includes(uid)) removePair(p.key, uid, true);
    }
    return [200, listFor(uid)];
  }
  if (route === 'relink') {   // отвязанный в конце ленты: помощник возвращается сразу, человеку уходит новый запрос
    const p = db.pairs[body.key] || anonByToken(uid, body.key);
    if (!p || ![p.a, p.b].includes(uid) || p.status !== 'off') return [400, { error: 'bad' }];
    if (p.bot) {
      p.status = 'active'; delete p.offBy; delete p.offAt;
      if (db.botGone) delete db.botGone[p.key];
      save(); pushRefresh(uid);
    } else createRequest(uid, other(p, uid));
    return [200, listFor(uid)];
  }
  // ОНЛАЙН-АНОНИМЫ 06.12 (Олег): нажал на маску — сразу анонимный разговор с этим человеком, без подтверждения (оба онлайн)
  if (route === 'anon/open') {
    const tag = String(body.t || '');
    if (!/^o[0-9a-f]{12}$/.test(tag)) return [400, { error: 'bad' }];
    const x = onlFind(uid, tag);   // метка необратима: ищем, кому она выдана
    if (!x) return [400, { error: 'gone' }];
    const key = pairKey(uid, x);
    let p = db.pairs[key];
    // запрос, отвязанная или убранная насовсем пара — маской их не обходим
    if ((db.anonGone || {})[key] || (p && p.status !== 'active')) return [400, { error: 'gone' }];
    if (!p) {
      if (!onlUids().has(x)) return [400, { error: 'gone' }];   // человек уже ушёл: ряд у нажавшего обновляется с задержкой до ~10 с
      // не больше 10 новых разговоров за 10 минут: ряд масок — не способ обойти всех подряд
      const t0 = now() - 600000, opens = (onlOpens.get(uid) || []).filter((t) => t > t0);
      if (opens.length >= 10) return [429, { error: 'slow' }];
      opens.push(now()); onlOpens.set(uid, opens);
      p = db.pairs[key] = { key, a: uid, b: x, from: uid, status: 'active', created: now(), accepted: now(), color: '#e0457b', msgs: [],
        kid: true, anon: { by: uid, onl: true, [uid]: anonSide(), [x]: anonSide() } };   // onl: никто никого не приглашал — реферала после снятия анонимности нет
      save();
      const ou = db.users[x], rk = roomKey(p, x);
      toUser(x, { t: 'anon_opened', key: rk }); pushRefresh(x);   // этому человеку — тост на главной; refresh — и закэшированная старая страница обновит «Твоих близких»
      pushRefresh(uid);   // другие вкладки и устройства нажавшего — тоже с новым кружком
      // в бот — о новом разговоре не чаще раза в 3 минуты на человека, остальные видны в приложении
      if (now() - (onlNotified.get(x) || 0) > 180000) { onlNotified.set(x, now()); sendPic(x, t(ou, 'anonOnIn'), { reply_markup: { inline_keyboard: [[openBtn(ou, rk)]] } }); }
    }
    return [200, { key: roomKey(p, uid), pair: pairView(p, uid) }];
  }
  // АНОНИМ 06.12: имя в анонимной комнате и «Снять анонимность» — имена открываются, только когда оба нажали
  if (route === 'anon/nick' || route === 'anon/deanon') {
    const p = db.pairs[body.key] || anonByToken(uid, body.key);
    if (!p || ![p.a, p.b].includes(uid) || p.status !== 'active' || !anonLive(p) || !p.anon[uid]) return [400, { error: 'bad_pair' }];
    const o = other(p, uid);
    if (route === 'anon/nick') {
      const nick = String(body.nick || '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
      if (!nick) return [400, { error: 'bad' }];
      if (p.anon[uid].nick !== nick) {
        p.anon[uid].nick = nick; save();
        toUser(o, { t: 'anon', key: roomKey(p, o), a: anonInfo(p, o), partner: anonPub(p, uid) }, p.key);   // второму — новое имя первого
        for (const s of sockets) if (s.uid === o && s.pair !== p.key) sendWs(s, { t: 'refresh' });
      }
      return [200, { a: anonInfo(p, uid) }];
    }
    p.anon[uid].deanon = body.on === undefined ? true : !!body.on; save();
    if (!p.anon[uid].deanon || !p.anon[o].deanon) {   // нажал один — второй видит готовность; нажал ещё раз — отменил
      toUser(o, { t: 'anon', key: roomKey(p, o), a: anonInfo(p, o) }, p.key);
      return [200, { a: anonInfo(p, uid) }];
    }
    // оба согласились: анонимность снята, комната становится обычной парой любимых
    p.anon.done = now(); delete p.kid; save();
    const guest = other(p, p.anon.by), gu = guest && db.users[guest], au = db.users[p.anon.by];
    if (gu && !gu.ref && au && !isMob(guest) && !p.anon.onl) {   // ОНЛАЙН-АНОНИМ: по маске никто никого не приглашал — реферала нет   // пришёл по ссылке автора — после деанона это его приглашённый (10%); раньше нельзя: выдало бы имя
      gu.ref = p.anon.by; gu.refAt = now(); save();
      send(p.anon.by, t(au, 'refJoined'));
    }
    for (const x of [uid, o]) {
      toUser(x, { t: 'anon', key: p.key, done: true, partner: pub(db.users[other(p, x)]) }, p.key);
      for (const s of sockets) if (s.uid === x && s.pair !== p.key) sendWs(s, { t: 'refresh' });
      const xu = db.users[x];
      send(x, t(xu, 'anonOpen'), { reply_markup: { inline_keyboard: [[openBtn(xu, p.key)]] } });
    }
    return [200, { a: null, done: true, key: p.key, partner: pub(db.users[o]) }];
  }
  if (route.startsWith('horo/') || route === 'dev/horo') return HORO.api(route, body, u, uid);   // TMH-HORO
  if (route.startsWith('nft/')) return NFT.api(route, body, uid);   // TMH-NFT
  return [404, { error: 'no route' }];
}

// TMH-NFT 01.12 (Олег): открытки за огоньки, минт NFT, подарок Telegram за все 12 — модуль tmh-nft.mjs
const NFT = initNft({ db, save, send, tg, openBtn, langOf, pairPremium, dayOf, toUser, isMob, OWNER, APP_URL, JETTON, DEV_KEY: SANDBOX ? DEV_KEY : '', NO_BOT });

// TMH-PRICE 01.12 (Олег): 50/140/250/500 звёзд; CROWN и Gram по курсу
const HORO = initHoro({ db, save, langOf, tg, bot: () => BOT_USERNAME, APP_URL, NO_BOT, SANDBOX, dir: DIR, geminiKey: GEMINI_KEY, model: MOB_MODEL, toUser, sendWs, notifyOnce, whoName, anonNick, anonLive, anonByToken, other, msgView, isOnline, pushRefresh });   // TMH-HORO
const GAMES = initGames({ db, dir: DIR, toUser, isOnline, isMob, mobLive, whoName, pairPremium, notifyOnce, langOf });   // TMH-GAMES; TMH-GAMES2: auth — для ролика удара (вход проверяется в GAMES.http)
const PRICING = initPrice({ PLANS, JETTON, db, save, send, t, fmtDay, openBtn, other, grant, accrueRef, PAY, PAY_RAW, NO_BOT });

// ---------- HTTP ----------
// аватарки: берём у Телеграма самое маленькое фото ≥160px, храним в data/ava на сутки; нет фото — помним 6 часов
const AVA_DIR = path.join(DATA_DIR, 'ava'); fs.mkdirSync(AVA_DIR, { recursive: true });
const avaMiss = new Map(), avaJobs = new Map();
function avaFile(id) {
  const f = path.join(AVA_DIR, id + '.jpg'), have = () => (fs.existsSync(f) ? f : null);
  if ((db.users[id] || {}).avaOwn) return Promise.resolve(have());   // своё фото, поставленное в апке, Телеграмом не перезаписываем
  try { if (now() - fs.statSync(f).mtimeMs < 864e5) return Promise.resolve(f); } catch {}
  if (NO_BOT || avaMiss.get(id) > now()) return Promise.resolve(have());
  if (avaJobs.has(id)) return avaJobs.get(id);
  const job = (async () => {
    try {
      const r = await tg('getUserProfilePhotos', { user_id: +id, limit: 1 });
      const sizes = r && r.ok && r.result.photos && r.result.photos[0];
      if (!sizes) {
        // бот фото не видит — берём то, что Телеграм передал самой апке при входе человека
        const pu = (db.users[id] || {}).photoUrl;
        const pr = pu ? await fetch(pu).catch(() => null) : null;
        if (pr && pr.ok && /image\/(jpe?g|png|webp)/.test(pr.headers.get('content-type') || '')) { fs.writeFileSync(f, Buffer.from(await pr.arrayBuffer())); return f; }
        avaMiss.set(id, now() + 6 * 3600e3); try { fs.unlinkSync(f); } catch {} return null;
      }
      const ph = sizes.find((x) => x.width >= 160) || sizes[sizes.length - 1];
      const g = await tg('getFile', { file_id: ph.file_id });
      if (!g || !g.ok) return have();
      const rr = await fetch(`https://api.telegram.org/file/bot${TOKEN}/${g.result.file_path}`);
      if (!rr.ok) return have();
      fs.writeFileSync(f, Buffer.from(await rr.arrayBuffer()));
      return f;
    } catch (e) { return have(); } finally { avaJobs.delete(id); }
  })();
  avaJobs.set(id, job);
  return job;
}
const VOICE_DIR = path.join(DATA_DIR, 'voice'); fs.mkdirSync(VOICE_DIR, { recursive: true });   // голосовые чата (m4a)
const PUBLIC = path.join(DIR, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };
// TMH-RADIO 16.12.2026 (Олег): радиола играет всю живую Радиолу (crown-video), а не копию от 07.12.
// Раз в час (и при старте, если кэшу больше часа) — полный обход: /api/air?decade=mix|xm|calm|med (там все опубликованные песни, без лимита).
// Станции: Микс (все песни, кроме тонов calm/med), десятилетия (d70, d80…), жанры (где ≥ 3 песни), Рождество, 111 Гц, Медитация.
// Порядок песен стабильный: общий порядок «как впервые увидели» (новые — в конец, между собой по id), хранится в кэше,
// чтобы индекс ti в общей комнате не прыгал. Кэш data/radio-live.json; библиотека упала — последний кэш, нет кэша — public/radio.json.
// v — версия списка: идёт в radio.json и в WS radio, телефон со старым списком перезапрашивает radio.json?v=<v>.
const RADIO_SRC = process.env.RADIO_SRC || 'https://test.crownville.online/crown-video/api/air?decade=';
const RADIO_CACHE = path.join(DATA_DIR, 'radio-live.json');
const RADIO_EVERY = 3600e3;
const RADIO_GENRES = ['disco', 'synth', 'rock', 'jazz', 'chill', 'dance', 'reggae', 'country', 'hiphop', 'latin', 'soul', 'sea'];
const RADIO_SPECIAL = ['xm', 'calm', 'med'];   // не десятилетия и не жанры: Рождество, тон 111 Гц, медитация
const RADIO_RU = { mix: 'Микс', disco: 'Диско', synth: 'Синти-поп', rock: 'Рок', jazz: 'Джаз', chill: 'Чилл', dance: 'Танцевальная', reggae: 'Регги', country: 'Кантри', hiphop: 'Хип-хоп', latin: 'Латино', soul: 'Соул', sea: 'Море', xm: 'Рождество', calm: '111 Гц', med: 'Медитация' };
let radioLive = { v: 'none', at: 0, order: [], stations: [] }, radioBody = '{"stations":[]}', radioGz = zlib.gzipSync(radioBody), radioFrom = 'none';
const radioYear = (d) => (+d >= 30 ? 1900 : 2000) + +d;
function radioPut(o, from) {
  radioLive = o; radioFrom = from;
  radioBody = JSON.stringify({ v: o.v, at: o.at, from, stations: o.stations.map((x) => ({ id: x.id, name: x.name, items: x.items })) });
  radioGz = zlib.gzipSync(radioBody);
}
function radioBuild(tracks, prevOrder) {
  const by = new Map();
  for (const x of tracks) if (x && /^[A-Za-z0-9_-]{3,32}$/.test(String(x.id || '')) && /^https:\/\//.test(String(x.src || '')) && !by.has(String(x.id))) by.set(String(x.id), x);
  const order = (prevOrder || []).filter((id) => by.has(id));
  const seen = new Set(order);
  order.push(...[...by.keys()].filter((id) => !seen.has(id)).sort());
  const all = order.map((id) => by.get(id));
  const it = (x) => ({ id: String(x.id), title: String(x.title || '').slice(0, 120), src: String(x.src) });
  const st = [];
  const add = (id, name, arr, min) => { if (arr.length >= min) st.push({ id, name, items: arr.map(it) }); };
  const music = all.filter((x) => !['calm', 'med'].includes(String(x.decade)));
  add('mix', RADIO_RU.mix, music, 1);
  const dec = [...new Set(music.map((x) => String(x.decade)).filter((d) => /^\d\d$/.test(d)))].sort((a, b) => radioYear(a) - radioYear(b));
  for (const d of dec) add('d' + d, d + '-е', music.filter((x) => String(x.decade) === d), 3);
  const gs = [...new Set(music.map((x) => String(x.genre || '')).filter((g) => /^[a-z]{2,16}$/.test(g) && !RADIO_SPECIAL.includes(g)))];
  gs.sort((a, b) => ((RADIO_GENRES.indexOf(a) + 1 || 99) - (RADIO_GENRES.indexOf(b) + 1 || 99)) || a.localeCompare(b));
  for (const g of gs) add(g, RADIO_RU[g] || g[0].toUpperCase() + g.slice(1), music.filter((x) => x.genre === g), 3);
  for (const d of RADIO_SPECIAL) add(d, RADIO_RU[d], all.filter((x) => String(x.decade) === d), 1);
  const v = crypto.createHash('sha1').update(st.map((x) => x.id + ':' + x.items.map((i) => i.id).join(',')).join('|')).digest('hex').slice(0, 10);
  return { v, at: now(), songs: all.length, order, stations: st };
}
async function radioPull() {
  try {
    const tr = [];
    for (const d of ['mix', ...RADIO_SPECIAL]) {
      const r = await fetch(RADIO_SRC + d, { signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'touchheart-radio/1' } });
      if (!r.ok) throw new Error(d + ': ' + r.status);
      const j = await r.json();
      if (!j || !Array.isArray(j.items)) throw new Error(d + ': нет items');
      tr.push(...j.items);
    }
    const o = radioBuild(tr, radioFrom === 'static' ? null : radioLive.order);
    if (o.songs < 10 || !o.stations.length) throw new Error('мало песен: ' + o.songs);
    fs.writeFileSync(RADIO_CACHE + '.tmp', JSON.stringify(o)); fs.renameSync(RADIO_CACHE + '.tmp', RADIO_CACHE);
    const was = radioLive.v; radioPut(o, 'live');
    console.log('TMH-RADIO: песен ' + o.songs + ', станций ' + o.stations.length + ', версия ' + o.v + (was !== o.v ? ' (новая)' : ''));
  } catch (e) { radioLive.at = now(); console.error('TMH-RADIO: библиотека недоступна — ' + e.message + '; играет ' + radioFrom); }
}
function radioLen(id) { const x = radioLive.stations.find((s) => s.id === id); return x ? x.items.length : 0; }
function radioIdx(id, sid) { const x = radioLive.stations.find((s) => s.id === id); return x ? x.items.findIndex((i) => i.id === sid) : -1; }
(function radioInit() {
  let c = null, at = 0;
  try { c = JSON.parse(fs.readFileSync(RADIO_CACHE, 'utf8')); at = +c.at || 0; } catch {}
  if (c && Array.isArray(c.stations) && c.stations.length) radioPut(c, 'cache');
  else try {
    const j = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'radio.json'), 'utf8'));
    const st = (j.stations || []).map((x) => ({ id: x.id, name: x.name, items: (x.items || []).filter((i) => i && i.src) })).filter((x) => x.items.length);
    radioPut({ v: 's' + crypto.createHash('sha1').update(JSON.stringify(st)).digest('hex').slice(0, 9), at: 0, order: [], stations: st }, 'static');
  } catch (e) { console.error('TMH-RADIO: нет и public/radio.json —', e.message); }
  // не чаще одного обхода в час: свежий кэш (рестарт) — ждём, пока ему не исполнится час
  setTimeout(() => { radioPull(); setInterval(radioPull, RADIO_EVERY); }, Math.max(0, at + RADIO_EVERY - now()));
})();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/rt-open') return void rtOpen(req, res, url);   // RT-OPEN-1213
  if (url.pathname.startsWith('/gclip/')) return void GAMES.http(req, res, url, () => auth(req.headers['x-init-data'], req.headers['x-dev'], req.headers['x-as']));   // TMH-GAMES2: ролик удара для Сторис
  if (url.pathname.startsWith('/api/') && req.method === 'POST') {
    let raw = '';
    // фото фона — до ~2,5 МБ; своё фото — до ~500 КБ; голосовое — до ~4 МБ; остальное — 20 КБ
    const lim = { '/api/bg': 3600000, '/api/ava/set': 1000000, '/api/voice': 5600000 }[url.pathname] || 20000;
    req.on('data', (c) => { raw += c; if (raw.length > lim) req.destroy(); });
    req.on('end', async () => {
      let body = {};
      try { body = JSON.parse(raw || '{}'); } catch {}
      const a = auth(req.headers['x-init-data'], req.headers['x-dev'], req.headers['x-as']);
      let code = 401, out = { error: 'auth' };
      if (a && a.user && a.user.id) { try { [code, out] = await api(url.pathname.slice(5), body, a, req.headers['x-pin']); } catch (e) { console.error(e); code = 500; out = { error: 'server' }; } }
      res.writeHead(code, { 'content-type': 'application/json' });
      res.end(JSON.stringify(out));
    });
    return;
  }
  if (/^\/bg\/[0-9a-f]{24}\.jpg$/.test(url.pathname)) {   // фото-фоны пар: имя случайное, не угадать
    const f = path.join(BG_DIR, url.pathname.slice(4));
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'max-age=31536000, immutable' });
    return fs.createReadStream(f).pipe(res);
  }
  const stm = url.pathname.match(/^\/tgst\/([A-Za-z0-9_-]{4,64})$/);
  if (stm) {
    const f = await stFile(stm[1], url.searchParams.has('th'), url.searchParams.has('a'));
    if (!f) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': { '.webp': 'image/webp', '.webm': 'video/webm', '.jpg': 'image/jpeg', '.json': 'application/json' }[path.extname(f)], 'cache-control': 'max-age=2592000' });
    return fs.createReadStream(f).pipe(res);
  }
  const vm = url.pathname.match(/^\/voice\/([0-9a-f]{20})\.m4a$/);
  if (vm) {
    const f = path.join(VOICE_DIR, vm[1] + '.m4a');
    if (url.searchParams.get('s') !== avaSig('voice:' + vm[1]) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    const size = fs.statSync(f).size, rg = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    if (rg) {   // iPhone без Range голосовое не проиграет
      const a = rg[1] ? +rg[1] : 0, b = rg[2] ? Math.min(+rg[2], size - 1) : size - 1;
      res.writeHead(206, { 'content-type': 'audio/mp4', 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${b}/${size}`, 'content-length': b - a + 1, 'cache-control': 'private, max-age=86400' });
      return fs.createReadStream(f, { start: a, end: b }).pipe(res);
    }
    res.writeHead(200, { 'content-type': 'audio/mp4', 'accept-ranges': 'bytes', 'content-length': size, 'cache-control': 'private, max-age=86400' });
    return fs.createReadStream(f).pipe(res);
  }
  const am = url.pathname.match(/^\/ava\/(\d+)\.jpg$/);
  if (am) {
    if (url.searchParams.get('s') !== avaSig(am[1]) || !db.users[am[1]]) { res.writeHead(404); return res.end(); }
    const f = await avaFile(am[1]);
    if (!f) { res.writeHead(404, { 'cache-control': 'max-age=3600' }); return res.end(); }
    res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=21600' });
    return fs.createReadStream(f).pipe(res);
  }
  if (url.pathname.startsWith('/nft/')) return void NFT.http(url, res);   // TMH-NFT
  if (url.pathname === '/radio.json') {   // TMH-RADIO: живой список станций вместо статического файла
    const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=600', vary: 'Accept-Encoding', 'x-radio': radioFrom + ' ' + radioLive.v, ...(gz ? { 'content-encoding': 'gzip' } : {}) });
    return res.end(gz ? radioGz : radioBody);
  }
  if (url.pathname === '/pulse.json') { const ps = pulseStats(); res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'max-age=60' }); return res.end(JSON.stringify(ps)); }
  let f = path.normalize(path.join(PUBLIC, url.pathname === '/' ? 'index.html' : url.pathname));
  if (!f.startsWith(PUBLIC) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(PUBLIC, 'index.html');
  if (f.endsWith('.mp4')) {   // видео-гид: по кускам (Range) — без этого iPhone видео не проиграет
    const size = fs.statSync(f).size, rg = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    if (rg) {
      const a = rg[1] ? +rg[1] : 0, b = rg[2] ? Math.min(+rg[2], size - 1) : size - 1;
      if (a >= size || a > b) { res.writeHead(416, { 'content-range': `bytes */${size}` }); return res.end(); }
      res.writeHead(206, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${b}/${size}`, 'content-length': b - a + 1, 'cache-control': 'max-age=86400' });
      return fs.createReadStream(f, { start: a, end: b }).pipe(res);
    }
    res.writeHead(200, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': size, 'cache-control': 'max-age=86400' });
    return fs.createReadStream(f).pipe(res);
  }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': f.endsWith('.html') ? 'no-store' : 'max-age=3600' });
  fs.createReadStream(f).pipe(res);
});

// ---------- WebSocket ----------
const sockets = new Set();
// знаки: простые — всем, интимные — паре с премиумом (список должен совпадать с клиентом)
const FREE_STICKERS = ['❤️', '🤗', '👋', '😊', '🥰', '🌸'];
// дружеские, детские, весёлые — везде, в том числе у друзей и в группах
const FUN_STICKERS = ['😂', '🤪', '😜', '🥳', '🤩', '😎', '👍', '🙌', '👏', '✌️', '🎉', '🎈', '🎁', '🌈', '⭐', '☀️', '🦄', '🐶', '🐱', '🐰', '🐻', '🐼', '🦊', '🐸', '🐵', '🦖', '🐙', '🦋', '🍦', '🍭', '🍕', '🍩', '🎨', '⚽', '🚀', '👻', '🤖', '🎮'];
const PREM_STICKERS = ['💋', '😘', '😏', '😈', '🔥', '🥵', '🫦', '🍒', '🍓', '🌹', '🍷', '🕯️', '🛁', '🙈', '💞', '🌙', '🍑', '🍆', '💦', '👅', '🤤', '😍', '👙', '🛏️', '💏', '🫶', '💘', '💌', '🩷', '🌶️', '🥂', '🍾'];
// картинки-стикеры public/st/01..60.webp, код 'st01'..'st60' — тоже премиум
const PIC_STICKERS = Array.from({ length: 74 }, (_, i) => 'st' + String(i + 1).padStart(2, '0'));   // 61–74 — винно-золотой пак из Gemini (20.11)
PREM_STICKERS.push(...PIC_STICKERS);
const BRUSHES = ['breath', 'fire', 'gold', 'rose', 'ice'];
const geo = new Map(); // key -> { uid: {lat,lon,acc,t} }
let I18N_X = {}; try { I18N_X = JSON.parse(fs.readFileSync(path.join(DIR, 'i18n-2011.json'), 'utf8')); } catch {}   // переводы 20.11 (открытка)
const touches = new Map(); // key -> { uid: {x,y,active,t}, last } — для синхронного касания, только в памяти
const lastNotify = new Map();
function sendWs(s, m) { if (s.readyState === 1) s.send(JSON.stringify(m)); }
function isOnline(uid, key) {
  if (!uid) return false;
  if (isMob(uid)) return true;
  for (const s of sockets) if (s.uid === String(uid) && (!key || s.pair === key)) return true;
  return false;
}
function toUser(uid, m, key) { for (const s of sockets) if (s.uid === String(uid) && (!key || s.pair === key)) sendWs(s, m); }
function pushRefresh(uid) { toUser(uid, { t: 'refresh' }); }
function presence(key, uid) {
  const g = db.groups[key];
  if (g) { const on = onlineIds(g); for (const x of g.members) if (x !== uid) toUser(x, { t: 'presence', on }, key); return; }
  const p = db.pairs[key]; if (!p) return;
  toUser(other(p, uid), { t: 'presence', online: isOnline(uid, key) }, key);
}
function notifyOnce(kind, key, uid, ms, text) {
  const k = kind + key + uid;
  if (now() - (lastNotify.get(k) || 0) < ms) return;
  lastNotify.set(k, now());
  const u = db.users[uid];
  const np = db.pairs[key];
  send(uid, text(u), { reply_markup: { inline_keyboard: [[openBtn(u, anonLive(np) ? roomKey(np, uid) : key)]] } });   // АНОНИМ: кнопка — на личный токен комнаты
}

// РАДИОЛА-ПАРА (07.12.2026, Олег): одна и та же музыка у всех в комнате — станция, песня и место в песне.
// Только в памяти: после рестарта комната начинает заново. Без id и имён — анонимам безопасно.
const radios = new Map();
function radioOut(key) { const r = radios.get(key); return r ? { t: 'radio', on: r.on, st: r.st, ti: r.ti, t0: r.t0, now: now(), rv: radioLive.v } : { t: 'radio', none: true, rv: radioLive.v }; }   // TMH-RADIO: rv — версия списка

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });
wss.on('connection', (s) => {
  s.uid = null; s.pair = null; s.alive = true;
  s.on('pong', () => { s.alive = true; });
  s.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'auth') {
      const a = auth(m.init, m.dev, m.as);
      if (!a || !a.user) return sendWs(s, { t: 'error', error: 'auth' });
      if (!unlocked(db.users[String(a.user.id)], m.pin)) return sendWs(s, { t: 'error', error: 'locked' });
      s.uid = String(a.user.id); sockets.add(s); onlSync();   // ОНЛАЙН-АНОНИМ: у всех на главной ряд масок обновляется
      return sendWs(s, { t: 'ok' });
    }
    if (!s.uid) return;
    const uid = s.uid;
    if (m.t === 'join') {
      let p = db.pairs[m.key] || anonByToken(uid, m.key);   // АНОНИМ: свою анонимную комнату человек знает по личному токену, не по ключу с id
      const gr = db.groups[m.key];
      const prev = s.pair;
      if (gr) {
        if (!gr.members.includes(uid)) return sendWs(s, { t: 'closed' });
        s.pair = gr.key;
        if (prev && prev !== gr.key) presence(prev, uid);
        sendWs(s, { t: 'state', key: gr.key, group: true, color: gr.color, bg: '', msgs: gr.msgs.slice(-100), members: membersPub(gr), on: onlineIds(gr), premium: false, trial: 0 });
        GAMES.onJoin(gr, true, uid);   // TMH-GAMES: партия группы
        sendWs(s, radioOut(gr.key));   // РАДИОЛА-ПАРА
        return presence(gr.key, uid);
      }
      if (!p || ![p.a, p.b].includes(uid) || p.status !== 'active') return sendWs(s, { t: 'closed' });
      s.pair = p.key;
      if (prev && prev !== p.key) presence(prev, uid);
      const o = other(p, uid), an = anonLive(p);
      const g = an ? {} : geo.get(p.key) || {};   // АНОНИМ: геопозиция закрыта
      sendWs(s, { t: 'state', key: roomKey(p, uid), color: p.color, bg: p.bg || '', msgs: p.msgs.slice(-100).map((x) => msgView(p, x, uid)), partner: an ? anonPub(p, o) : pub(db.users[o]), anon: an ? anonInfo(p, uid) : undefined, online: isOnline(o, p.key), geo: g[o] || null, premium: !!pairPremium(p.key), paid: paidPair(p.key), trial: ['trial', 'gift'].includes((pairPremium(p.key) || {}).by) ? pairPremium(p.key).until : 0, streak: streakOf(p), freeTry: !p.kid && freeAvail(db.users[uid]) });
      // тайное послание лежит под инеем, пока получатель не сотрёт его пальцем (Олег 26.11: без срока)
      if (p.note && p.note.to === uid) sendWs(s, { t: 'secret_note', text: p.note.text || '', s: p.note.s, k: p.note.k, from: anonLive(p) ? anonAlias(p, p.note.from) : p.note.from });
      GAMES.onJoin(p, false, uid);   // TMH-GAMES: партия пары
      sendWs(s, radioOut(p.key));   // РАДИОЛА-ПАРА
      return presence(p.key, uid);
    }
    if (m.t === 'leave') { const k = s.pair; s.pair = null; if (k) presence(k, uid); return; }
    // комната — пара или дружеская группа; peers — все, кроме себя
    const g = s.pair && db.groups[s.pair];
    const p = s.pair && (db.pairs[s.pair] || g);
    if (!p || (g && !g.members.includes(uid))) return;
    const peers = g ? g.members.filter((x) => x !== uid) : [other(p, uid)];
    const o = peers[0];
    const toPeers = (msg) => { for (const x of peers) toUser(x, msg, p.key); };
    const an = !g && anonLive(p), alias = (x) => (an ? anonAlias(p, x) : x);   // АНОНИМ: второй не видит настоящий id
    const me = db.users[uid];
    if (m.t === 'stroke') {
      if (!Array.isArray(m.pts) || m.pts.length > 400) return;
      const pts = m.pts.map((q) => [+(+q[0]).toFixed(4), +(+q[1]).toFixed(4)]).filter((q) => isFinite(q[0]) && isFinite(q[1]));
      let b = BRUSHES.includes(m.b) ? m.b : 'breath';
      if (b !== 'breath' && !pairPremium(p.key)) {
        // без премиума: один штрих премиум-кистью в сутки (бесплатная проба), остальное — обычным «дыханием»
        const sid = String(m.id).slice(0, 20);
        if (g || p.kid) b = 'breath';
        else if (freeStrokes.get(uid) === sid) { if (m.end) freeStrokes.delete(uid); }
        else if (freeTry(me)) { freeStrokes.set(uid, sid); sendWs(s, { t: 'free_used' }); if (m.end) freeStrokes.delete(uid); }
        else b = 'breath';
      }
      toPeers({ t: 'stroke', id: (g ? uid.slice(-4) : '') + String(m.id).slice(0, 20), pts, end: !!m.end, w: Math.min(3, Math.max(0.3, +m.w || 1)), b });
      if (m.end) pulseTouch();
      if (g) return;
      if (isMob(o) && m.end) mobAct(p, { t: 'stroke' });
      if (m.end && !isOnline(o, p.key)) {
        notifyOnce('touch', p.key, o, 15 * 60000, (u) => t(u, 'touch', whoName(p, uid)));
      }
      return;
    }
    if (m.t === 'sticker' && /^tg:/.test(m.s)) {   // из своего пака Telegram
      const id = m.s.slice(3), it = tgSt.get(id);
      if (g || p.kid || p.bot || !it || !(premSt.has(id) || secretSt.has(id) || (me.packs || []).some((pk) => pk.items.some((x) => x.id === id)) || (me.hot || []).some((pk) => pk.items.some((x) => x.id === id)))) return;
      if (!pairPremium(p.key)) return sendWs(s, { t: 'need_premium' });
      if (!premSt.has(id) && !paidPair(p.key)) return sendWs(s, { t: 'need_premium' });   // 02.12: горячие — только после оплаты
      const x = Math.min(1, Math.max(0, +m.x || 0.5)), y = Math.min(1, Math.max(0, +m.y || 0.5));
      toUser(o, { t: 'sticker', s: m.s, k: it.k, x, y }, p.key);
      if (isMob(o)) mobAct(p, { t: 'sticker' });
      if (!isOnline(o, p.key)) notifyOnce('st', p.key, o, 10 * 60000, (u) => `💝 ${whoName(p, uid)}` + t(u, 'sign'));
      return;
    }
    if (m.t === 'sticker') {
      const free = FREE_STICKERS.includes(m.s) || FUN_STICKERS.includes(m.s), prem = PREM_STICKERS.includes(m.s);
      if (!free && !(prem && !p.kid && !p.bot && !g)) return;   // помощникам — без интимных стикеров
      if (prem && !pairPremium(p.key)) return sendWs(s, { t: 'need_premium' });
      const x = Math.min(1, Math.max(0, +m.x || 0.5)), y = Math.min(1, Math.max(0, +m.y || 0.5));
      toPeers({ t: 'sticker', s: m.s, x, y });
      if (g) return;
      if (isMob(o)) mobAct(p, { t: 'sticker' });
      if (!isOnline(o, p.key)) notifyOnce('st', p.key, o, 10 * 60000, (u) => `${PIC_STICKERS.includes(m.s) ? '💝' : m.s} ${whoName(p, uid)}` + t(u, 'sign'));
      return;
    }
    if (m.t === 'beat') {
      if (g || p.kid) return;
      if (!pairPremium(p.key)) {   // бесплатная проба раз в сутки
        if (!freeTry(me)) return sendWs(s, { t: 'need_premium' });
        sendWs(s, { t: 'free_used' });
      }
      toUser(o, { t: 'beat' }, p.key);
      // Ингрид отвечает своим сердцебиением через 2 с — чтобы почувствовать его в ладони
      if (isMob(o) && !mobLive(o)) { setTimeout(() => { if (db.pairs[p.key]) toUser(uid, { t: 'beat' }, p.key); }, 2000); return; }
      if (!isOnline(o, p.key)) notifyOnce('beat', p.key, o, 10 * 60000, (u) => t(u, 'beat', me.first_name));
      return;
    }
    // правка своего сообщения (20.11, Олег): только текст, только автор; у всех в комнате текст меняется на месте
    if (m.t === 'horo_send') return HORO.ws(s, m, { uid, p, g, peers, an, me });   // TMH-HORO: гороскоп в чат (получатель читает текст на своём языке через horo/get)
    if (m.t === 'chat_edit') {
      const text = String(m.text || '').trim().slice(0, 1000);
      const msg = p.msgs.find((x) => x.id === String(m.id || '') && x.from === uid && !x.voice && !x.horo /* TMH-HORO */);
      if (!text || !msg || msg.text === text) return;
      msg.text = text; msg.edited = now(); save();
      const out = { t: 'chat_edit', id: msg.id, text, edited: msg.edited };
      toUser(uid, out, p.key); toPeers(out);
      return;
    }
    if (m.t === 'chat') {
      const text = String(m.text || '').trim().slice(0, 1000);
      if (!text) return;
      if (an && !anonNick(p, uid)) return sendWs(s, { t: 'anon_need' });   // АНОНИМ: пишет только под выбранным именем
      const msg = { id: crypto.randomBytes(5).toString('hex'), from: uid, text, t: now() };
      p.msgs.push(msg); if (p.msgs.length > 500) p.msgs.splice(0, p.msgs.length - 500);
      save();
      toUser(uid, { t: 'chat', msg }, p.key); toPeers({ t: 'chat', msg: an ? msgView(p, msg, o) : msg });
      if (g) { for (const x of peers) if (!isOnline(x, p.key)) notifyOnce('chat', p.key, x, 3 * 60000, () => `💬 ${me.first_name}: ${text.slice(0, 200)}`); return; }
      if (isMob(o)) mobAct(p, { t: 'chat' });
      if (!isOnline(o, p.key)) notifyOnce('chat', p.key, o, 3 * 60000, () => `💬 ${whoName(p, uid)}: ${text.slice(0, 200)}`);
      return;
    }
    if (m.t === 'color') {
      if (!/^#[0-9a-fA-F]{6}$/.test(m.c)) return;
      p.color = m.c; dropBg(p); save();
      toUser(uid, { t: 'color', c: m.c, from: uid }, p.key); toPeers({ t: 'color', c: m.c, from: alias(uid) });
      return;
    }
    // РАДИОЛА-ПАРА: вкл/пауза/станция — у всех в комнате; песня кончилась — следующая одна на всех (дубль от второго телефона не считается)
    if (m.t === 'radio_set' || m.t === 'radio_end') {
      const st = String(m.st || '').replace(/[^\w-]/g, '').slice(0, 24), ti = Math.max(0, Math.min(9999, m.ti | 0));
      const r = radios.get(p.key);
      const L = radioLen(st), si = typeof m.sid === 'string' ? radioIdx(st, m.sid) : -1;   // TMH-RADIO: у телефона мог быть старый список — песню узнаём по id
      if (m.t === 'radio_end') { if (!r || !r.on || r.st !== st || r.ti !== ti) return; r.ti = L ? (ti + 1) % L : ti + 1; r.t0 = now(); }
      else radios.set(p.key, { on: !!m.on, st, ti: si >= 0 ? si : (L ? ti % L : ti), t0: now() - Math.max(0, Math.min(36000, +m.pos || 0)) * 1000 });
      const out = radioOut(p.key); toUser(uid, out, p.key); toPeers(out);
      return;
    }
    if (typeof m.t === 'string' && m.t.startsWith('game_')) return GAMES.ws(s, m, { uid, p, g });   // TMH-GAMES: игры — во всех комнатах (любимые, друзья, анонимы, группы, помощники)
    // крестики-нолики: сетка 3×3 на 45 с у всех в комнате (пары, друзья, группы)
    if (m.t === 'grid_toggle') {
      const msg = { t: 'grid_toggle', on: !!m.on, from: uid };
      toUser(uid, msg, p.key); toPeers({ ...msg, from: alias(uid) });
      return;
    }
    if (g) {
      if (/^geo|^touch$|^secret_note$|^note_open$|^card_show$/.test(m.t)) return;   // дальше — только вдвоём
    }
    if (an && /^geo/.test(m.t)) return;   // АНОНИМ: геопозиция закрыта, пока не снята анонимность
    // синхронное касание: оба держат палец, точки ближе 0.08 — вспышка у обоих; первая за сутки двигает стрик
    if (m.t === 'touch') {
      const x = Math.min(1.5, Math.max(-0.5, +m.x || 0)), y = Math.min(1.5, Math.max(-0.5, +m.y || 0)), active = !!m.active;
      const tc = touches.get(p.key) || {}; touches.set(p.key, tc);
      tc[uid] = { x, y, active, t: now() };
      toUser(o, { t: 'touch', x, y, active }, p.key);
      // Ингрид (тест в одиночку, Олег 20.11): держишь палец — она кладёт свой почти в ту же точку
      if (isMob(o) && !mobLive(o)) {
        tc[o] = { x: +(x + 0.015).toFixed(4), y: +(y + 0.01).toFixed(4), active, t: now() };
        sendWs(s, { t: 'touch', x: tc[o].x, y: tc[o].y, active });
      }
      const ot = tc[o];
      if (active && ot && ot.active && now() - ot.t < 1500 && Math.hypot(x - ot.x, y - ot.y) < 0.08 && now() - (tc.last || 0) > 1500) {
        tc.last = now();
        const day = dayOf(now());
        let first = false;
        if (p.streakDay !== day) {
          p.streak = (p.streak || 0) + 1;   // 15.12 Олег: копится, пропущенный день не сбрасывает
          p.streakDay = day; first = true; save();
        }
        const msg = { t: 'cotouch', x: +((x + ot.x) / 2).toFixed(4), y: +((y + ot.y) / 2).toFixed(4), streak: p.streak, first, nft: NFT.onSpark(p) };
        toUser(uid, msg, p.key); toUser(o, msg, p.key);
      }
      return;
    }
    // тайное послание под инеем: до 60 символов или любой стикер (Олег 26.11); лежит, пока получатель не сотрёт иней
    if (m.t === 'note_open') {
      if (p.note && p.note.to === uid) { delete p.note; save(); }
      return;
    }
    if (m.t === 'secret_note') {
      const text = String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      let st = null, k;
      if (m.s && /^tg:/.test(m.s)) {   // стикер из Telegram-пака — те же правила, что у обычной отправки
        const id = String(m.s).slice(3), it = tgSt.get(id);
        if (p.kid || p.bot || !it || !(premSt.has(id) || secretSt.has(id) || (me.packs || []).some((pk) => pk.items.some((x) => x.id === id)) || (me.hot || []).some((pk) => pk.items.some((x) => x.id === id)))) return;
        if (!pairPremium(p.key)) return sendWs(s, { t: 'need_premium' });
        if (!premSt.has(id) && !paidPair(p.key)) return sendWs(s, { t: 'need_premium' });
        st = String(m.s); k = it.k;
      } else if (m.s) {
        const free = FREE_STICKERS.includes(m.s) || FUN_STICKERS.includes(m.s), prem = PREM_STICKERS.includes(m.s);
        if (!free && !(prem && !p.kid && !p.bot)) return;
        if (prem && !pairPremium(p.key)) return sendWs(s, { t: 'need_premium' });
        st = m.s;
      }
      if (!text && !st) return;
      p.note = { to: o, text: st ? '' : text, s: st || undefined, k, from: uid, t: now() }; save();
      const live = isOnline(o, p.key);
      if (live) toUser(o, { t: 'secret_note', text: p.note.text, s: p.note.s, k, from: alias(uid) }, p.key);
      sendWs(s, { t: 'note_sent', live });
      if (live) return;
      notifyOnce('note', p.key, o, 10 * 60000, (u) => ({ ru: `🔐 ${whoName(p, uid)} оставляет тебе тайное послание под инеем. Открой вашу комнату и сотри иней пальцем.`, uk: `🔐 ${whoName(p, uid)} залишає тобі таємне послання під інеєм. Відкрий вашу кімнату й зітри іній пальцем.` })[langOf(u)] || `🔐 ${whoName(p, uid)} left you a secret note under the frost. Open your room and wipe the glass to read it.`);
      return;
    }
    // «Правда или действие 18+»: только пара любимых с премиумом; номер карточки, текст — на языке каждого
    if (m.t === 'card_show') {
      if (p.kid || p.bot) return;   // «Правда или действие 18+» — только у пары любимых, не с помощниками
      if (!pairPremium(p.key)) return sendWs(s, { t: 'need_premium' });
      const msg = { t: 'card_show', i: Math.max(0, Math.min(99, m.i | 0)), from: uid };
      toUser(uid, msg, p.key); toUser(o, msg, p.key);
      return;
    }
    if (m.t === 'geo') {
      const lat = +m.lat, lon = +m.lon;
      if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return;
      const g = geo.get(p.key) || {}; geo.set(p.key, g);
      g[uid] = { lat, lon, acc: Math.round(+m.acc || 0), t: now() };
      if (g[o]) sendWs(s, { t: 'geo', geo: g[o] });   // вдруг точку второго не получили при входе
      return toUser(o, { t: 'geo', geo: g[uid] }, p.key);
    }
    if (m.t === 'geo_off') {
      const g = geo.get(p.key); if (g) delete g[uid];
      return toUser(o, { t: 'geo', geo: null }, p.key);
    }
  });
  s.on('close', () => { sockets.delete(s); if (s.uid) { onlSeen.set(s.uid, now()); onlSync(); setTimeout(onlSync, ONL_GRACE + 50); } if (s.uid && s.pair) presence(s.pair, s.uid); });   // ОНЛАЙН-АНОНИМ: ряд обновится и когда отсрочка ушедшего истечёт
});
setInterval(() => {
  for (const s of wss.clients) { if (!s.alive) { s.terminate(); continue; } s.alive = false; s.ping(); }
  // старые координаты не храним дольше часа
  for (const [k, g] of geo) for (const uid of Object.keys(g)) if (now() - g[uid].t > 3600000) delete g[uid];
  for (const [k, tc] of touches) if (now() - Math.max(0, ...Object.values(tc).map((v) => (v && v.t) || 0)) > 600000) touches.delete(k);
}, 30000);

// ---------- подарок 20.11 (Олег): всем, кто сейчас есть, премиум бесплатно на 3 дня + уведомление в бот, один раз ----------
const GIFT_TXT = {
  ru: '🎁 Подарок от Touch My Heart: премиум бесплатно на 3 дня — интимные стикеры, сердцебиение, особые кисти и новые игры на стекле. Работает в паре с любимым человеком до {date}. Открой и коснись экрана 💗',
  uk: '🎁 Подарунок від Touch My Heart: преміум безкоштовно на 3 дні — інтимні стікери, серцебиття, особливі пензлі та нові ігри на склі. Діє в парі з коханою людиною до {date}. Відкрий і торкнися екрана 💗',
  en: '🎁 A gift from Touch My Heart: 3 days of Premium for free — intimate stickers, heartbeat, special brushes and new games on the glass. Works with your loved one until {date}. Open the app and touch the screen 💗',
  es: '🎁 Un regalo de Touch My Heart: 3 días de Premium gratis — stickers íntimos, latido, pinceles especiales y nuevos juegos en el cristal. Funciona con tu persona amada hasta el {date}. Abre la app y toca la pantalla 💗',
  pt: '🎁 Um presente do Touch My Heart: 3 dias de Premium grátis — figurinhas íntimas, batimento, pincéis especiais e novos jogos no vidro. Vale com o seu amor até {date}. Abra o app e toque na tela 💗',
  de: '🎁 Ein Geschenk von Touch My Heart: 3 Tage Premium gratis — intime Sticker, Herzschlag, besondere Pinsel und neue Spiele auf dem Glas. Gilt mit deinem Lieblingsmenschen bis {date}. Öffne die App und berühre den Bildschirm 💗',
  tr: '🎁 Touch My Heart’tan hediye: 3 gün ücretsiz Premium — samimi çıkartmalar, kalp atışı, özel fırçalar ve camda yeni oyunlar. Sevdiğin kişiyle {date} tarihine kadar geçerli. Uygulamayı aç ve ekrana dokun 💗',
  ar: '🎁 هدية من Touch My Heart: بريميوم مجانًا لمدة 3 أيام — ملصقات حميمة ونبض القلب وفُرَش خاصة وألعاب جديدة على الزجاج. يعمل مع من تحب حتى {date}. افتح التطبيق والمس الشاشة 💗',
  zh: '🎁 Touch My Heart 送你一份礼物：免费 3 天高级版——亲密贴纸、心跳、特殊画笔和玻璃上的新游戏。与心爱的人一起使用，有效期至 {date}。打开应用，触碰屏幕吧 💗',
  ja: '🎁 Touch My Heart からのプレゼント：プレミアムが3日間無料 — 親密なステッカー、ハートビート、特別なブラシ、ガラスの上の新しいゲーム。大切な人と {date} まで使えます。アプリを開いて画面に触れてみて 💗',
  ko: '🎁 Touch My Heart의 선물: 프리미엄 3일 무료 — 은밀한 스티커, 심장 박동, 특별한 브러시, 유리 위의 새로운 게임. 사랑하는 사람과 {date}까지 함께 쓸 수 있어요. 앱을 열고 화면을 터치해 보세요 💗',
  hi: '🎁 Touch My Heart की ओर से तोहफ़ा: 3 दिन का प्रीमियम मुफ़्त — अंतरंग स्टिकर, दिल की धड़कन, खास ब्रश और कांच पर नए गेम। अपने प्यार के साथ {date} तक मान्य। ऐप खोलो और स्क्रीन को छुओ 💗',
  id: '🎁 Hadiah dari Touch My Heart: Premium gratis 3 hari — stiker intim, detak jantung, kuas spesial, dan game baru di kaca. Berlaku bersama orang tersayang sampai {date}. Buka aplikasinya dan sentuh layarnya 💗',
  vi: '🎁 Quà từ Touch My Heart: Premium miễn phí 3 ngày — sticker thân mật, nhịp tim, cọ vẽ đặc biệt và trò chơi mới trên kính. Dùng cùng người thương đến {date}. Mở ứng dụng và chạm vào màn hình nhé 💗',
};
if (!db.gift2011) {
  db.gift2011 = now();
  db.gift = { until: now() + 3 * 864e5, at: now(), uids: Object.values(db.users).filter((u) => !u.mob).map((u) => String(u.id)) };
  save();
  console.log('подарок: премиум на 3 дня —', db.gift.uids.length, 'людей');
  if (!NO_BOT) setTimeout(async () => {
    let n = 0;
    for (const uid of db.gift.uids) {
      const u = db.users[uid]; if (!u || !u.started) continue;
      const text = (GIFT_TXT[langOf(u)] || GIFT_TXT.en).replace('{date}', fmtDay(u, db.gift.until));
      try { const r = await sendPic(uid, text, { reply_markup: { inline_keyboard: [[openBtn(u)]] } }); if (r && r.ok) n++; } catch (e) { console.error('подарок', uid, e.message); }
      pushRefresh(uid);
      await new Promise((ok) => setTimeout(ok, 150));
    }
    db.giftSent = n; save();
    console.log('подарок: уведомление дошло', n);
    sendTeam(`🎁 Touch My Heart: премиум на 3 дня выдан ${db.gift.uids.length} людям (работает в их парах любимых), уведомление в боте дошло ${n}. Действует до ${new Date(db.gift.until).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' })} МСК.`);
  }, 8000);
}

server.listen(PORT, HOST, () => console.log(`touchmyheart on ${HOST}:${PORT}${NO_BOT ? ' (no bot)' : ''}`));
if (!NO_BOT) poll();
