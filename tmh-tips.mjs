// TMH-TIPS 01.12.2026 (Олег): Ингрид время от времени подсказывает мужчинам, чего часто хотят женщины, Эрик — женщинам,
// чего часто хотят мужчины: «учить любить». Пока испытание на двоих: кому и от кого — только из data/tips-users.json
// { "<id>": { "from": "ingrid"|"erik", "partner": "<id>", "lang": "ru"|"uk"|"en" (необязательно) } }. Нет файла — ничего не уходит.
// • Раз в 2–4 дня, днём по Москве. Переписку людей модуль не читает: в задание уходят только имена, тема и прошлые подсказки.
// • Есть чат с этим помощником — пишет туда (и пуш), нет — сообщением бота. Отказ: кнопка под сообщением или /tips_off.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const LANG = { ru: 'русский', uk: 'украинский', en: 'английский' };
const TOPICS = {
  ingrid: ['внимание без телефона в руках', 'спросить, как прошёл день, и дослушать без советов', 'сделать домашнее дело, не дожидаясь просьбы', 'сказать спасибо за то, что обычно не замечают',
    'комплимент не про внешность', 'обнять просто так', 'помнить мелочь, о которой она говорила', 'первым сделать шаг к примирению', 'позвать на прогулку и придумать маршрут', 'сказать вслух, что она дорога',
    'поддержать её дело или увлечение', 'дать ей отдохнуть и взять заботы на себя'],
  erik: ['благодарность за то, что он делает молча', 'сказать, что им гордишься, и за что именно', 'просить прямо, без намёков', 'дать время на своё без обиды', 'доверить дело и не переделывать за ним',
    'выслушать без оценки, когда он говорит о трудном', 'комплимент ему', 'обнять, когда он устал, без расспросов', 'позвать в то, что любит он', 'не сравнивать с другими',
    'первой сделать шаг к примирению', 'заметить его старание, даже если вышло не идеально'],
};
const TX = {
  head: { ru: 'подсказка на сегодня', uk: 'підказка на сьогодні', en: 'a hint for today' },
  off: { ru: '🔕 Не присылать подсказки', uk: '🔕 Не надсилати підказки', en: '🔕 No more hints' },
  offOk: { ru: 'Хорошо, подсказок больше не будет. Вернуть — /tips_on', uk: 'Добре, підказок більше не буде. Повернути — /tips_on', en: 'OK, no more hints. To turn back on — /tips_on' },
  onOk: { ru: 'Подсказки снова включены 💗', uk: 'Підказки знову увімкнені 💗', en: 'Hints are back on 💗' },
  intro: {
    ru: 'Привет! Мы пробуем новое: иногда я буду подсказывать, как порадовать близкого человека. Не хочешь — кнопка или /tips_off.',
    uk: 'Привіт! Ми пробуємо нове: іноді я підказуватиму, як порадувати близьку людину. Не хочеш — кнопка або /tips_off.',
    en: 'Hi! We are trying something new: now and then I will hint how to make your loved one happy. Not for you — the button or /tips_off.',
  },
};

export function initTips(h) {
  const { db, save, send, tg, brain, toUser, isOnline, notifyOnce, openBtn, MOBS, pairKey, dir, noBot } = h;
  const FILE = process.env.TIPS_FILE || path.join(dir, 'data', 'tips-users.json');
  db.tips = db.tips || {};
  const list = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; } };
  const lang = (u) => (LANG[u.ui] ? u.ui : LANG[u.lang] ? u.lang : /^(be|kk)/.test(u.lang || '') ? 'ru' : 'en');
  const tx = (k, u) => TX[k][lang(u)];
  const withLang = (u, cfg) => (cfg.lang ? { ...u, ui: cfg.lang } : u);   // язык можно задать в списке получателей
  const state = (uid) => (db.tips[uid] = db.tips[uid] || { n: 0, next: 0, hist: [] });
  // следующий раз — через 2–4 дня, между 11:00 и 20:00 по Москве
  function nextAt(from) {
    const day = new Date(from + 3 * 3600e3); day.setUTCHours(0, 0, 0, 0);
    return day.getTime() - 3 * 3600e3 + crypto.randomInt(2, 5) * 864e5 + (11 * 60 + crypto.randomInt(9 * 60)) * 60000;
  }
  const dayHour = (ms) => new Date(ms + 3 * 3600e3).getUTCHours();

  async function compose(uid, cfg) {
    const u = withLang(db.users[uid], cfg), p = db.users[cfg.partner] || {}, s = state(uid), bot = cfg.from === 'erik' ? 'erik' : 'ingrid';
    const topic = TOPICS[bot][s.n % TOPICS[bot].length];
    const whom = bot === 'ingrid' ? 'женщинам' : 'мужчинам';
    const ask = `[Задание от команды Touch My Heart, это не сообщение игрока] Напиши от своего лица короткую личную подсказку человеку по имени ${u.first_name} про отношения с ${p.first_name ? 'человеком по имени ' + p.first_name : 'близким человеком'}: чего часто хочется ${whom}. Тема сегодня: «${topic}». ` +
      `2–3 предложения, не длиннее 320 знаков, на «ты», тепло и без поучений. В конце одно маленькое конкретное действие на сегодня, бесплатное. Пиши «часто», «многим», не говори за всех. Без эротики, без покупок, без слова «навсегда», без вопросов, без меток в квадратных скобках. ` +
      (s.hist.length ? `Не повторяй прошлые подсказки: ${s.hist.slice(-5).join(' | ')}. ` : '') + `Язык ответа: ${LANG[lang(u)]}.`;
    let out = '';
    try { out = await brain(bot, 'tips-' + bot, 'Команда', ask); } catch { out = ''; }
    return String(out || '').replace(/\[[^\]]{0,80}\]/g, '').replace(/\s{2,}/g, ' ').trim().slice(0, 500);
  }

  async function deliver(uid, cfg, text) {
    const u = withLang(db.users[uid], cfg), bot = cfg.from === 'erik' ? 'erik' : 'ingrid';
    const mob = Object.values(MOBS).find((m) => m.bot === bot);
    const key = pairKey(String(uid), mob.id), p = db.pairs[key], s = state(uid);
    const full = (s.n === 0 ? tx('intro', u) + '\n\n' : '') + text;
    if (p && p.status === 'active') {
      const msg = { id: crypto.randomBytes(5).toString('hex'), from: mob.id, text: full, t: Date.now(), tip: true };
      p.msgs.push(msg); if (p.msgs.length > 500) p.msgs.splice(0, p.msgs.length - 500);
      toUser(String(uid), { t: 'chat', msg }, key);
      if (!isOnline(String(uid), key)) notifyOnce('chat', key, String(uid), 0, () => `💬 ${mob.first_name}: ${full.slice(0, 600)}`);
    } else {
      await send(String(uid), `💬 ${mob.first_name}, ${tx('head', u)}:\n\n${full}`, { reply_markup: { inline_keyboard: [[openBtn(u)], [{ text: tx('off', u), callback_data: 'tips:off' }]] } });
    }
    s.n++; s.hist.push(text.slice(0, 120)); if (s.hist.length > 8) s.hist.shift();
    s.last = Date.now(); s.next = nextAt(Date.now()); save();
  }

  let busy = false;
  async function tick(force) {
    if (busy) return; busy = true;
    try {
      for (const [uid, cfg] of Object.entries(list())) {
        const u = db.users[uid], s = state(uid);
        if (!u || !u.started || s.off) continue;
        if (!force && (Date.now() < s.next || dayHour(Date.now()) < 11 || dayHour(Date.now()) >= 20)) continue;
        const text = await compose(uid, cfg);
        if (!text) { s.next = Date.now() + 3 * 3600e3; save(); continue; }
        await deliver(uid, cfg, text);
        console.log('подсказка ушла', uid, cfg.from, 'номер', s.n);
      }
    } catch (e) { console.error('подсказки', e.message); } finally { busy = false; }
  }
  if (!noBot) setInterval(tick, 5 * 60000).unref();

  const setOff = (uid, off) => { const s = state(uid); if (off) s.off = Date.now(); else delete s.off; save(); };
  function onCmd(m) {
    const uid = String(m.from.id), off = /^\/tips_off\b/.test(m.text || '');
    setOff(uid, off);
    return send(uid, tx(off ? 'offOk' : 'onOk', db.users[uid]));
  }
  async function onCb(q) {
    const uid = String(q.from.id);
    setOff(uid, true);
    await tg('answerCallbackQuery', { callback_query_id: q.id, text: tx('offOk', db.users[uid] || {}).slice(0, 190) });
  }
  return { onCmd, onCb, tick, compose, isCmd: (t) => /^\/tips_(on|off)\b/.test(t || '') };
}
