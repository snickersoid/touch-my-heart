// TMH-NEWS 23.11.2026 (Олег): Ингрид и Эрик время от времени пишут людям в Touch My Heart о новостях Crownville.
// • Новость предлагает команда: Олег командой «/news текст» боту, или файл news-inbox/*.json {"text": "..."} (так предлагаю я после выкладок).
// • Помощник (по очереди Ингрид / Эрик) пересказывает её своими словами тем же мозгом, что в Telegram, на языках получателей.
// • Ничего не уходит без «да»: превью приходит Олегу (NEWS_APPROVERS) с кнопками «Разослать» / «Отмена».
// • Доставка: у кого есть чат с этим помощником — сообщение в чат (и пуш, если не в сети); остальным — сообщение бота с кнопкой
//   «Открыть» и «🔕 Не присылать новости». Не чаще раза в NEWS_GAP_H часов на человека, по 1 сообщению в 120 мс.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const GAP_H = Number(process.env.NEWS_GAP_H || 20);
const LANGS = { ru: 'русский', uk: 'украинский', en: 'английский' };
const L = (u) => (u && LANGS[u.lang] ? u.lang : (u && /^(be|kk)/.test(u.lang || '') ? 'ru' : 'en'));
const TX = {
  off: { ru: '🔕 Не присылать новости', uk: '🔕 Не надсилати новини', en: '🔕 No more news' },
  offOk: { ru: 'Хорошо, новостей больше не будет. Вернуть — /news_on', uk: 'Добре, новин більше не буде. Повернути — /news_on', en: 'OK, no more news. To turn back on — /news_on' },
  onOk: { ru: 'Новости снова включены 💗', uk: 'Новини знову увімкнені 💗', en: 'News is back on 💗' },
  from: { ru: 'из Crownville', uk: 'з Crownville', en: 'from Crownville' },
};
const tx = (k, u) => TX[k][L(u)] || TX[k].en;

// 23.11 Олег: «Эрик пишет девушкам, Ингрид — парням». Пола в TMH нет — угадываем по имени (u.sex 'f'|'m' ставится вручную и важнее).
const MALE_A = new Set('илья никита кузьма фома лука савва миша саша дима женя ваня петя коля вова гоша паша лёша леша алеша серёжа сережа гриша костя митя толя юра слава стёпа степа лёва лева федя жора боря тёма тема яша мага муса иса юсуф'.split(' ').concat('misha sasha dima vanya petya kolya vova pasha lesha kostya yura slava tema luka nikita ilya joshua jonah noah elijah isaiah musa isa mustafa hamza taha'.split(' ')));
const FEMALE_EN = new Set('ольчик олечка танюша катюша наташенька dariadarya yuliya julia juli julie lidiya lidia suzi suzy sara sarah kiki marisha masha anna ann anne kate katya ekaterina kateryna anastasia nastya viktoria victoria viktoriya sonya sofia sophia olga olya alla elena lena irina ira natalia natasha svetlana sveta tanya tatiana maria mary marina oksana alina polina kristina christina valeria lera nina vera lisa liza elizabeth emma emily olivia mia amelia grace lily chloe zoe jessica jennifer linda susan karen nancy betty helen sandra donna carol ruth sharon michelle laura amy angela melissa rebecca kim fatima aisha zahra maryam leyla layla amira yasmin nour sana hana'.split(' '));
const MALE_EN = new Set('olegka olezhka kostyaalex alexey aleksandr alexander david dmitry den denis sergey nicolas mohamed mohammed ahmed amir hassen nassim adem faramarz lakshman keyvan eduard oleg ivan igor pavel yaroslav vitaly georgy egor semen yuri mikhail andrey anton artem maxim max roman ruslan timur vladimir vlad john james mike michael tom'.split(' '));
export function guessSex(u) {
  if (u && (u.sex === 'f' || u.sex === 'm')) return u.sex;
  const raw = String((u && u.first_name) || '').normalize('NFKD').toLowerCase();
  const w = (raw.match(/[a-zа-яёієїґ]{2,}/g) || [])[0] || '';
  if (!w) return '';
  if (FEMALE_EN.has(w)) return 'f';
  if (MALE_A.has(w) || MALE_EN.has(w)) return 'm';
  if (/^[а-яёієїґ]+$/.test(w)) return /[ая]$/.test(w) ? 'f' : 'm';
  if (/^[a-z]+$/.test(w) && /(ia|ya|na|ra|la|ka|sa|ta|da|ie|ine|ette|elle)$/.test(w)) return 'f';
  return '';
}
const botFor = (u) => (guessSex(u) === 'f' ? 'erik' : 'ingrid'); // не угадали — пишет Ингрид (в TMH играют больше парни)

export function initNews(h) {
  const { db, save, send, tg, brain, toUser, isOnline, notifyOnce, openBtn, MOBS, pairKey, dir, noBot } = h;
  const APPROVERS = (process.env.NEWS_APPROVERS || '<ADMIN_TG_ID>').split(',').map((s) => s.trim()).filter(Boolean);
  const INBOX = path.join(dir, 'news-inbox');
  try { fs.mkdirSync(INBOX, { recursive: true }); } catch { /* */ }
  db.news = db.news || {};
  const mobId = (bot) => Object.values(MOBS).find((m) => m.bot === bot)?.id;
  const targets = () => Object.values(db.users).filter((u) => u && !u.mob && u.started && !u.newsOff && !/^-/.test(String(u.id)));

  async function compose(bot, src, lang) {
    const to = bot === 'erik' ? 'девушке' : 'парню';
    const ask = `[Задание от команды Crownville, это не сообщение игрока] Напиши от своего лица ОЧЕНЬ короткое сообщение — 1–2 предложения, не длиннее 220 знаков — ${to} из Touch My Heart, который(ая) играет в Crownville, и расскажи новость: «${src}». Только самое интересное, без перечисления деталей. Язык ответа: ${LANGS[lang]}. Тепло и живо, как другу, на «ты». Без вопросов в конце, без меток в квадратных скобках, без слова «навсегда», без цен и обещаний сроков.`;
    let out = '';
    try { out = await brain(bot, 'news-' + bot, 'Команда', ask); } catch { out = ''; }
    return String(out || '').replace(/\[[^\]]{0,80}\]/g, '').replace(/\s{2,}/g, ' ').replace(/\bSarmag/g, 'Surmag').trim().slice(0, 400);
  }

  async function propose(src, by = '') {
    src = String(src || '').trim().slice(0, 1500);
    if (!src) return null;
    const id = crypto.randomBytes(3).toString('hex');
    const T = targets();
    const need = { ingrid: new Set(['ru']), erik: new Set(['ru']) };
    for (const u of T) need[botFor(u)].add(L(u));
    const drafts = { ingrid: {}, erik: {} };
    for (const b of ['ingrid', 'erik']) for (const lg of need[b]) drafts[b][lg] = await compose(b, src, lg);
    if (!drafts.ingrid.ru || !drafts.erik.ru) return null;
    const N = db.news[id] = { id, src, by, v: 2, drafts, st: 'wait', at: Date.now() };
    save();
    const nf = T.filter((u) => botFor(u) === 'erik').length;
    const nm = T.length - nf;
    const nmI = MOBS[mobId('ingrid')]?.first_name || 'Ингрид', nmE = MOBS[mobId('erik')]?.first_name || 'Эрик';
    const part = (b, title) => `${title}\n` + Object.entries(drafts[b]).map(([lg, t]) => `${lg.toUpperCase()}: ${t}`).join('\n');
    const body = `📰 Новость в Touch My Heart (не чаще раза в ${GAP_H} ч)\n\n` + part('ingrid', `👩 ${nmI} → парням (${nm} чел.):`) + '\n\n' + part('erik', `👨 ${nmE} → девушкам (${nf} чел.):`);
    for (const a of APPROVERS) send(a, body.slice(0, 4000), { reply_markup: { inline_keyboard: [[{ text: `✅ Разослать`, callback_data: `nw:ok:${id}` }, { text: '✖ Отмена', callback_data: `nw:no:${id}` }]] } });
    console.log('новость: превью', id, `парням ${nm}, девушкам ${nf}`);
    return N;
  }

  async function deliver(N) {
    let chat = 0, bot = 0, skip = 0;
    for (const u of targets()) {
      if (u.newsAt && Date.now() - u.newsAt < GAP_H * 3600e3) { skip++; continue; }
      const b = N.v === 2 ? botFor(u) : N.bot;
      const D = N.v === 2 ? N.drafts[b] : N.drafts;
      const mid = mobId(b), mob = MOBS[mid];
      const text = D[L(u)] || D.en || D.ru;
      const key = mid ? pairKey(String(u.id), mid) : '';
      const p = key && db.pairs[key];
      u.newsAt = Date.now();
      if (p && p.status === 'active') {
        const msg = { id: crypto.randomBytes(5).toString('hex'), from: mid, text, t: Date.now(), news: N.id };
        p.msgs.push(msg); if (p.msgs.length > 500) p.msgs.splice(0, p.msgs.length - 500);
        toUser(String(u.id), { t: 'chat', msg }, key);
        if (!isOnline(String(u.id), key)) notifyOnce('chat', key, String(u.id), 0, () => `💬 ${mob.first_name}: ${text.slice(0, 300)}`);
        chat++;
      } else {
        send(String(u.id), `💬 ${mob ? mob.first_name : ''} ${tx('from', u)}:\n\n${text}`, { reply_markup: { inline_keyboard: [[openBtn(u)], [{ text: tx('off', u), callback_data: 'nw:off' }]] } });
        bot++;
      }
      await new Promise((r) => setTimeout(r, noBot ? 0 : 120));
    }
    N.st = 'sent'; N.sent = { chat, bot, skip, at: Date.now() }; save();
    return N.sent;
  }

  async function onCmd(m) {
    const uid = String(m.from.id), text = m.text || '', u = db.users[uid];
    if (/^\/news_off\b/.test(text)) { if (u) { u.newsOff = Date.now(); save(); } return send(uid, tx('offOk', u)); }
    if (/^\/news_on\b/.test(text)) { if (u) { delete u.newsOff; save(); } return send(uid, tx('onOk', u)); }
    if (!APPROVERS.includes(uid)) return;
    const src = text.replace(/^\/news(@\w+)?\s*/, '');
    if (!src) return send(uid, 'Напиши новость после команды: /news В игре появились нефтяные вышки на Кагуне…');
    send(uid, '✍️ Ингрид и Эрик пишут — превью придёт через минуту.');
    const N = await propose(src, uid);
    if (!N) send(uid, 'Не получилось написать новость (мозг помощников не ответил). Попробуй ещё раз.');
  }

  async function onCb(q) {
    const uid = String(q.from.id), [, act, id] = String(q.data || '').split(':'), u = db.users[uid];
    let note = '';
    if (act === 'off') { if (u) { u.newsOff = Date.now(); save(); } note = tx('offOk', u); }
    else if (!APPROVERS.includes(uid)) note = '—';
    else {
      const N = db.news[id];
      if (!N || N.st !== 'wait') note = 'Уже решено';
      else if (act === 'no') { N.st = 'cancel'; save(); note = 'Отменено'; }
      else if (act === 'ok') {
        N.st = 'sending'; N.okBy = uid; save(); note = 'Рассылаю…';
        deliver(N).then((r) => send(uid, `📰 Разослано: в чат помощника — ${r.chat}, сообщением бота — ${r.bot}, пропущено (уже получали недавно) — ${r.skip}.`)).catch((e) => { console.error('новость', e); send(uid, 'Рассылка прервалась: ' + e.message); });
      }
    }
    await tg('answerCallbackQuery', { callback_query_id: q.id, text: note.slice(0, 190) });
    if (q.message && act !== 'off') tg('editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } });
  }

  // предложения из файлов (после выкладок): news-inbox/*.json {"text": "..."}
  let busy = false;
  setInterval(async () => {
    if (busy) return; busy = true;
    try {
      for (const f of fs.readdirSync(INBOX).filter((x) => x.endsWith('.json'))) {
        const p = path.join(INBOX, f); let j = null;
        try { j = JSON.parse(fs.readFileSync(p, 'utf8')); } catch { j = null; }
        fs.renameSync(p, p + '.taken');
        if (j && j.text) await propose(j.text, 'inbox');
      }
    } catch (e) { console.error('новости, входящие', e.message); } finally { busy = false; }
  }, 30000);

  return { onCmd, onCb, propose, deliver, isCmd: (t) => /^\/news(_on|_off)?\b/.test(t || '') };
}
