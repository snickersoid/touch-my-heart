// TMH-HORO (15.12.2026): гороскопы на день / неделю / месяц и совместимость знаков для Touch My Heart.
// Знак человека — users[id].zodiac (0 овен … 11 рыбы), дату рождения не храним.
// Тексты пишет Gemini (ключ и модель передаёт server.mjs, здесь ключ не читается и не печатается).
// Кэш: data/horo/<period>-<начало периода>-<lang>.json (старше 40 дней удаляются), совместимость — data/horo/compat-<lang>.json навсегда.
// API: horo/set, horo/get, horo/compat, horo/card; WS: horo_send (сообщение в чат комнаты с полем horo).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const HORO_LANGS = ['ru', 'uk', 'en', 'es', 'pt', 'de', 'tr', 'ar', 'zh', 'ja', 'ko', 'hi', 'id', 'vi'];
const PERIODS = ['day', 'week', 'month'];
const KINDS = ['day', 'week', 'month', 'compat'];
const EN_SIGNS = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];
const LANG_NAME = { ru: 'Russian', uk: 'Ukrainian', en: 'English', es: 'Spanish', pt: 'Portuguese (Brazilian)', de: 'German', tr: 'Turkish', ar: 'Arabic', zh: 'Simplified Chinese', ja: 'Japanese', ko: 'Korean', hi: 'Hindi', id: 'Indonesian', vi: 'Vietnamese' };

// названия знаков и подписи открытки — на языке человека
export const SIGNS = {
  ru: ['Овен', 'Телец', 'Близнецы', 'Рак', 'Лев', 'Дева', 'Весы', 'Скорпион', 'Стрелец', 'Козерог', 'Водолей', 'Рыбы'],
  uk: ['Овен', 'Телець', 'Близнюки', 'Рак', 'Лев', 'Діва', 'Терези', 'Скорпіон', 'Стрілець', 'Козеріг', 'Водолій', 'Риби'],
  en: EN_SIGNS,
  es: ['Aries', 'Tauro', 'Géminis', 'Cáncer', 'Leo', 'Virgo', 'Libra', 'Escorpio', 'Sagitario', 'Capricornio', 'Acuario', 'Piscis'],
  pt: ['Áries', 'Touro', 'Gêmeos', 'Câncer', 'Leão', 'Virgem', 'Libra', 'Escorpião', 'Sagitário', 'Capricórnio', 'Aquário', 'Peixes'],
  de: ['Widder', 'Stier', 'Zwillinge', 'Krebs', 'Löwe', 'Jungfrau', 'Waage', 'Skorpion', 'Schütze', 'Steinbock', 'Wassermann', 'Fische'],
  tr: ['Koç', 'Boğa', 'İkizler', 'Yengeç', 'Aslan', 'Başak', 'Terazi', 'Akrep', 'Yay', 'Oğlak', 'Kova', 'Balık'],
  ar: ['الحمل', 'الثور', 'الجوزاء', 'السرطان', 'الأسد', 'العذراء', 'الميزان', 'العقرب', 'القوس', 'الجدي', 'الدلو', 'الحوت'],
  zh: ['白羊座', '金牛座', '双子座', '巨蟹座', '狮子座', '处女座', '天秤座', '天蝎座', '射手座', '摩羯座', '水瓶座', '双鱼座'],
  ja: ['牡羊座', '牡牛座', '双子座', '蟹座', '獅子座', '乙女座', '天秤座', '蠍座', '射手座', '山羊座', '水瓶座', '魚座'],
  ko: ['양자리', '황소자리', '쌍둥이자리', '게자리', '사자자리', '처녀자리', '천칭자리', '전갈자리', '사수자리', '염소자리', '물병자리', '물고기자리'],
  hi: ['मेष', 'वृषभ', 'मिथुन', 'कर्क', 'सिंह', 'कन्या', 'तुला', 'वृश्चिक', 'धनु', 'मकर', 'कुंभ', 'मीन'],
  id: ['Aries', 'Taurus', 'Gemini', 'Kanker', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagitarius', 'Kaprikornus', 'Akuarius', 'Pisces'],
  vi: ['Bạch Dương', 'Kim Ngưu', 'Song Tử', 'Cự Giải', 'Sư Tử', 'Xử Nữ', 'Thiên Bình', 'Bọ Cạp', 'Nhân Mã', 'Ma Kết', 'Bảo Bình', 'Song Ngư'],
};
// d / w / m / c — заголовок открытки; inv — строка-приглашение; nh / nc — уведомление «<имя>: гороскоп для тебя» / «…: ваша совместимость» (без рода)
export const HT = {
  ru: { d: 'Гороскоп на сегодня', w: 'Гороскоп на неделю', m: 'Гороскоп на месяц', c: 'Совместимость', inv: 'Свой гороскоп и совместимость с любимым человеком в Touch My Heart', nh: 'гороскоп для тебя', nc: 'ваша совместимость' },
  uk: { d: 'Гороскоп на сьогодні', w: 'Гороскоп на тиждень', m: 'Гороскоп на місяць', c: 'Сумісність', inv: 'Свій гороскоп і сумісність із коханою людиною в Touch My Heart', nh: 'гороскоп для тебе', nc: 'ваша сумісність' },
  en: { d: 'Horoscope for today', w: 'Horoscope for the week', m: 'Horoscope for the month', c: 'Compatibility', inv: 'Your horoscope and compatibility with your loved one in Touch My Heart', nh: 'a horoscope for you', nc: 'your compatibility' },
  es: { d: 'Horóscopo de hoy', w: 'Horóscopo de la semana', m: 'Horóscopo del mes', c: 'Compatibilidad', inv: 'Tu horóscopo y la compatibilidad con tu persona amada en Touch My Heart', nh: 'un horóscopo para ti', nc: 'la compatibilidad de ustedes' },
  pt: { d: 'Horóscopo de hoje', w: 'Horóscopo da semana', m: 'Horóscopo do mês', c: 'Compatibilidade', inv: 'Seu horóscopo e a compatibilidade com quem você ama no Touch My Heart', nh: 'um horóscopo para você', nc: 'a compatibilidade de vocês' },
  de: { d: 'Horoskop für heute', w: 'Horoskop für die Woche', m: 'Horoskop für den Monat', c: 'Partnerhoroskop', inv: 'Dein Horoskop und eure Kompatibilität in Touch My Heart', nh: 'ein Horoskop für dich', nc: 'eure Kompatibilität' },
  tr: { d: 'Günlük burç yorumu', w: 'Haftalık burç yorumu', m: 'Aylık burç yorumu', c: 'Burç uyumu', inv: 'Burç yorumun ve sevdiğin kişiyle uyumun Touch My Heart’ta', nh: 'senin için bir burç yorumu', nc: 'burç uyumunuz' },
  ar: { d: 'برج اليوم', w: 'برج الأسبوع', m: 'برج الشهر', c: 'التوافق', inv: 'برجك وتوافقك مع من تحب في Touch My Heart', nh: 'برج من أجلك', nc: 'توافقكما' },
  zh: { d: '今日运势', w: '本周运势', m: '本月运势', c: '星座配对', inv: '在 Touch My Heart 查看你的运势和与心爱之人的配对', nh: '给你的星座运势', nc: '你们的星座配对' },
  ja: { d: '今日の星占い', w: '今週の星占い', m: '今月の星占い', c: '相性占い', inv: 'Touch My Heart で星占いと大切な人との相性をチェック', nh: 'あなたへの星占い', nc: 'ふたりの相性' },
  ko: { d: '오늘의 운세', w: '이번 주 운세', m: '이번 달 운세', c: '궁합', inv: 'Touch My Heart에서 나의 운세와 사랑하는 사람과의 궁합을 확인해 보세요', nh: '너를 위한 운세', nc: '우리의 궁합' },
  hi: { d: 'आज का राशिफल', w: 'इस हफ़्ते का राशिफल', m: 'इस महीने का राशिफल', c: 'अनुकूलता', inv: 'अपना राशिफल और अपने प्यार के साथ अनुकूलता: Touch My Heart में', nh: 'तुम्हारे लिए राशिफल', nc: 'तुम दोनों की अनुकूलता' },
  id: { d: 'Ramalan zodiak hari ini', w: 'Ramalan zodiak minggu ini', m: 'Ramalan zodiak bulan ini', c: 'Kecocokan zodiak', inv: 'Ramalan zodiakmu dan kecocokan dengan orang tersayang di Touch My Heart', nh: 'ramalan zodiak untukmu', nc: 'kecocokan kalian' },
  vi: { d: 'Tử vi hôm nay', w: 'Tử vi tuần này', m: 'Tử vi tháng này', c: 'Độ hợp nhau', inv: 'Tử vi của bạn và độ hợp với người thương trong Touch My Heart', nh: 'tử vi dành cho bạn', nc: 'độ hợp nhau của hai bạn' },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isSign = (z) => z !== null && z !== '' && z !== undefined && !Array.isArray(z) && Number.isInteger(+z) && +z >= 0 && +z <= 11;
const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}\u{1F1E6}-\u{1F1FF}]/gu;
const clean = (s) => String(s == null ? '' : s).replace(EMOJI, '').replace(/[*#_`]/g, '').replace(/\s+/g, ' ').trim();
const addD = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const mskNow = () => new Date(Date.now() + 3 * 3600e3).toISOString();   // Москва — UTC+3 круглый год
const mskDay = () => mskNow().slice(0, 10);
const mskHM = () => mskNow().slice(11, 16);
// границы периода по Москве: неделя пн–вс, месяц с 1-го по последнее число
export function span(period, d = mskDay()) {
  if (period === 'day') return { from: d, to: d };
  if (period === 'week') { const wd = (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7; const f = addD(d, -wd); return { from: f, to: addD(f, 6) }; }
  const f = d.slice(0, 8) + '01';
  const next = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 1)).toISOString().slice(0, 10);
  return { from: f, to: addD(next, -1) };
}
const ddmm = (d) => d.slice(8, 10) + '.' + d.slice(5, 7);
const pairId = (a, b) => (+a <= +b ? `${+a}-${+b}` : `${+b}-${+a}`);

export function initHoro(o) {
  const { db, save, langOf, tg, bot, APP_URL, NO_BOT, SANDBOX, dir, geminiKey, model, toUser, sendWs, notifyOnce, whoName, anonNick, anonLive, anonByToken, other, msgView, isOnline, pushRefresh } = o;
  const HDIR = path.join(dir, 'data', 'horo');
  fs.mkdirSync(HDIR, { recursive: true });
  const USAGE = path.join(HDIR, 'usage.jsonl');
  const FAKE = !!SANDBOX && process.env.HORO_FAKE === '1';   // песочница: тексты-заглушки без Gemini (для быстрых тестов)
  const RETRY_MS = +(process.env.HORO_RETRY_MS || 8000);
  const SCHED = !SANDBOX || process.env.HORO_SCHED === '1';
  const dev = { fail: false, gens: 0 };   // только песочница (dev/horo)
  const mem = new Map();   // файл -> данные
  const flights = new Map();   // файл/ключ -> промис генерации (параллельные запросы ждут один)

  // ---------- файлы ----------
  const fileOf = (period, from, lang) => path.join(HDIR, `${period}-${from}-${lang}.json`);
  const cFile = (lang) => path.join(HDIR, `compat-${lang}.json`);
  function readJ(f) {
    if (mem.has(f)) return mem.get(f);
    try { const j = JSON.parse(fs.readFileSync(f, 'utf8')); mem.set(f, j); return j; } catch { return null; }
  }
  function writeJ(f, j) {
    fs.writeFileSync(f + '.tmp', JSON.stringify(j)); fs.renameSync(f + '.tmp', f); mem.set(f, j);
  }
  function lastFile(period, lang) {   // самый свежий прошлый кэш этого периода и языка
    const re = new RegExp(`^${period}-(\\d{4}-\\d{2}-\\d{2})-${lang}\\.json$`);
    const hit = fs.readdirSync(HDIR).map((n) => n.match(re)).filter(Boolean).map((m) => m[1]).sort().pop();
    if (!hit) return null;
    const data = readJ(fileOf(period, hit, lang));
    return data ? { from: hit, to: span(period, hit).to, data, stale: true } : null;
  }
  function cleanup() {
    const lim = addD(mskDay(), -40);
    for (const n of fs.readdirSync(HDIR)) {
      const m = n.match(/^(day|week|month)-(\d{4}-\d{2}-\d{2})-/);
      if (m && m[2] < lim) { try { fs.unlinkSync(path.join(HDIR, n)); mem.delete(path.join(HDIR, n)); } catch {} }
    }
  }
  function flight(k, fn) {
    if (flights.has(k)) return flights.get(k);
    const pr = fn().finally(() => flights.delete(k));
    flights.set(k, pr);
    return pr;
  }
  async function withRetry(label, fn) {   // не больше 3 попыток, пауза растёт
    let err;
    for (let i = 0; i < 3; i++) {
      try { return await fn(); } catch (e) { err = e; console.error('гороскоп', label, 'попытка', i + 1, e.message); if (i < 2) await sleep(RETRY_MS * (i + 1)); }
    }
    throw err;
  }

  // ---------- Gemini ----------
  async function gemini(prompt, maxTok, label) {
    if (!geminiKey) throw new Error('нет ключа');
    const t0 = Date.now();
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(150000),
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.95, maxOutputTokens: maxTok, responseMimeType: 'application/json' } }),
    }).catch((e) => { throw new Error('связь: ' + String(e && e.name || 'error')); });   // текст ошибки fetch не печатаем: в нём может быть адрес с ключом
    const j = await r.json().catch(() => ({}));
    const um = j.usageMetadata || {};
    try { fs.appendFileSync(USAGE, JSON.stringify({ ts: new Date().toISOString(), label, model, status: r.status, prompt: um.promptTokenCount || 0, out: um.candidatesTokenCount || 0, thoughts: um.thoughtsTokenCount || 0, total: um.totalTokenCount || 0, ms: Date.now() - t0 }) + '\n'); } catch {}
    const cand = (j.candidates || [])[0] || {};
    const txt = ((cand.content || {}).parts || []).filter((x) => !x.thought).map((x) => x.text || '').join('').trim();
    if (!r.ok || !txt) throw new Error(`Gemini ${r.status} ${String((j.error && j.error.message) || cand.finishReason || 'пусто').slice(0, 100)}`);
    try { return JSON.parse(txt.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { throw new Error('Gemini: не JSON (' + (cand.finishReason || '?') + ')'); }
  }

  const RULES = (lang) => [
    `Write everything in ${LANG_NAME[lang]}. Address the reader informally as singular "you".`,
    'Tone: warm, gentle and hopeful; about relationships, closeness, tenderness, attention to the loved one, conversations, small gestures, being together even at a distance. The app is for couples and close people.',
    'Never assume the gender of the reader or of their partner. No he/she/him/her and no gendered nouns for the partner (no boyfriend/girlfriend/husband/wife/man/woman), and do not use the word "partner" or its translations (партнёр, партнер, партнерша, pareja is fine only as "la pareja" meaning the couple). Call the partner "your person", "the person close to you", "your loved one".',
    ['ru', 'uk', 'es', 'pt', 'de', 'ar', 'hi'].includes(lang) ? 'This language has grammatical gender: avoid ANY word form that reveals the reader\'s or the partner\'s gender. No past-tense verbs, short adjectives or participles agreeing with "you" or with the partner. Use present/future tense, imperatives, infinitives, nouns, impersonal constructions.' : '',
    lang === 'ru' ? 'Russian: use «ты», partner = «твой человек», «близкий человек», «любимый человек» (the noun «человек» is fine). FORBIDDEN forms: «ты готов/готова», «рад/рада», «устал/устала», «сделал/сделала», «был/была», «один/одна», «уверен/уверена», «он», «она», «его», «её», «ему», «ей», «любимый/любимая» used alone as a noun.' : '',
    lang === 'uk' ? 'Ukrainian: use «ти», partner = «твоя людина», «близька людина», «кохана людина». FORBIDDEN: past-tense verbs about the reader or partner (зробив/зробила), «готовий/готова», «радий/рада», «він», «вона», «його», «її».' : '',
    'No emojis, no hashtags, no markdown, no quotation marks around the whole text.',
    'No mystical threats, no doom, no warnings of danger, accidents or illness; no medical or health advice; no advice about money, purchases, investments, gambling or finances.',
    'Do not mention zodiac sign names, planets by name, or dates inside the texts.',
  ].filter(Boolean).join('\n');

  // ---------- гороскопы на период ----------
  function cleanH(x) {
    if (!x || typeof x !== 'object') return null;
    const text = clean(x.text), tip = clean(x.tip);
    if (text.length < 40 || !tip) return null;
    const r5 = (v) => Math.min(5, Math.max(1, Math.round(+v) || 3));
    return { text: text.slice(0, 1400), love: r5(x.love), work: r5(x.work), mood: r5(x.mood), lucky: Math.min(99, Math.max(1, Math.round(+x.lucky) || 7)), tip: tip.slice(0, 220) };
  }
  const PDESC = { day: 'for one day', week: 'for one week (Monday to Sunday)', month: 'for one month' };
  async function genPeriod(period, from, to, lang) {
    if (FAKE) {
      dev.gens++; await sleep(300);
      if (dev.fail) throw new Error('dev fail');
      const out = {};
      for (let i = 0; i < 12; i++) out[i] = { text: `Тестовый гороскоп ${period} ${from} ${lang} для знака ${i}. Твой человек рядом. Скажи доброе слово.`, love: 1 + (i % 5), work: 1 + ((i + 2) % 5), mood: 1 + ((i + 4) % 5), lucky: 7 + i, tip: 'Обними своего человека' };
      return out;
    }
    const wd = new Date(from + 'T00:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    const prompt = [
      'You write horoscopes for "Touch My Heart", a Telegram mini app for couples: two people draw on each other\'s screen with a finger, chat and feel close even at a distance.',
      `Period: ${PDESC[period]}, ${from}${to !== from ? ' to ' + to : ` (${wd})`}.`,
      'For each of the 12 zodiac signs (keys "0".."11": ' + EN_SIGNS.map((n, i) => `${i} ${n}`).join(', ') + ') write an object:',
      '{"text": 3 to 5 sentences of horoscope for this sign, "love": integer 1-5, "work": integer 1-5, "mood": integer 1-5, "lucky": integer 1-99, "tip": one short phrase, at most 10 words}',
      'Make each sign clearly different, reflect the sign\'s traditional character, vary sentence structure, do not repeat phrases between signs. Ratings must vary between signs (use the whole 1-5 range across the 12 signs, mostly 3-5).',
      RULES(lang),
      'Return only JSON of the form {"0": {...}, "1": {...}, ..., "11": {...}}.',
    ].join('\n');
    const j = await gemini(prompt, 24000, `${period}-${from}-${lang}`);
    const out = {};
    for (let i = 0; i < 12; i++) {
      const h = cleanH(j[i] || j[String(i)] || (Array.isArray(j) ? j[i] : null));
      if (!h) throw new Error('гороскоп: нет знака ' + i);
      out[i] = h;
    }
    return out;
  }
  async function getPeriod(period, lang) {
    const { from, to } = span(period);
    const f = fileOf(period, from, lang);
    const have = readJ(f);
    if (have) return { from, to, data: have };
    try {
      const data = await flight(f, async () => {
        const d = await withRetry(`${period}-${from}-${lang}`, () => genPeriod(period, from, to, lang));
        writeJ(f, d);
        return d;
      });
      return { from, to, data };
    } catch (e) {
      const old = lastFile(period, lang);   // сбой — отдаём прошлый, а не пустоту
      if (old) return old;
      throw e;
    }
  }

  // ---------- совместимость: 78 пар × язык, навсегда ----------
  function cleanC(x) {
    if (!x || typeof x !== 'object') return null;
    const text = clean(x.text), strong = clean(x.strong), care = clean(x.care);
    if (text.length < 40 || !strong || !care) return null;
    return { score: Math.min(100, Math.max(0, Math.round(+x.score) || 70)), text: text.slice(0, 1600), strong: strong.slice(0, 240), care: care.slice(0, 240) };
  }
  // одна «строка» = знак a со всеми b >= a, только недостающие пары
  async function genCompatRow(lang, a) {
    const cur = readJ(cFile(lang)) || {};
    const want = [];
    for (let b = a; b < 12; b++) if (!cur[pairId(a, b)]) want.push(pairId(a, b));
    if (!want.length) return cur;
    let got = {};
    if (FAKE) {
      dev.gens++; await sleep(300);
      if (dev.fail) throw new Error('dev fail');
      for (const k of want) got[k] = { score: 60 + (+k.split('-')[1]) * 3, text: `Тестовая совместимость ${k} ${lang}. Вам легко рядом. Берегите тепло. Говорите чаще.`, strong: 'Доверие', care: 'Не спешить с выводами' };
    } else {
      const prompt = [
        'You write zodiac compatibility readings for "Touch My Heart", a Telegram mini app for couples: two people draw on each other\'s screen with a finger, chat and feel close even at a distance.',
        'Sign numbers: ' + EN_SIGNS.map((n, i) => `${i} ${n}`).join(', ') + '.',
        'For each of these sign pairs (order does not matter): ' + want.map((k) => `"${k}" (${k.split('-').map((i) => EN_SIGNS[i]).join(' + ')})`).join(', '),
        'write an object {"score": integer 0-100, "text": 4 to 6 sentences about how these two people are together, "strong": one short phrase naming what makes them strong together, "care": one short phrase naming what to take care of}.',
        'Scores are traditional-astrology flavoured but kind: most pairs between 55 and 95, none below 40; no pair is hopeless, every pair has a way to be close.',
        RULES(lang),
        'The reader may be EITHER of the two signs, so never address one sign as "you" and the other as "your person". Speak to both together in plural ("you both", "the two of you"; in Russian «вы», «вы оба», «вам вдвоём»; in Ukrainian «ви», «ви обоє»), or describe the two signs by their character ("the fiery one", "the dreamy one"); never describe either of them by gender.',
        `Return only JSON of the form {${want.map((k) => `"${k}": {...}`).join(', ')}}.`,
      ].join('\n');
      const j = await gemini(prompt, 24000, `compat-${lang}-${a}`);
      for (const k of want) { const c = cleanC(j[k] || j[k.split('-').reverse().join('-')]); if (c) got[k] = c; }
      if (!Object.keys(got).length) throw new Error('совместимость: пустой ответ');
    }
    const now = readJ(cFile(lang)) || {};   // перечитать: строку могли дописать параллельно
    const merged = { ...now, ...got };
    writeJ(cFile(lang), merged);
    return merged;
  }
  async function getCompat(lang, a, b) {
    const k = pairId(a, b);
    let all = readJ(cFile(lang)) || {};
    if (all[k]) return all[k];
    const lo = Math.min(+a, +b);
    try {
      all = await flight(`compat-${lang}-${lo}`, () => withRetry(`compat-${lang}-${lo}`, () => genCompatRow(lang, lo)));
      if (all[k]) return all[k];
      all = await flight(`compat-${lang}-${lo}`, () => withRetry(`compat-${lang}-${lo}`, () => genCompatRow(lang, lo)));   // пары не хватило в ответе — дописать
      if (all[k]) return all[k];
      throw new Error('совместимость: нет пары ' + k);
    } catch (e) {
      const en = lang !== 'en' && (readJ(cFile('en')) || {})[k];   // сбой — лучше английский текст, чем пустота
      if (en) return en;
      throw e;
    }
  }

  // ---------- расписание: день в 00:05 МСК, неделя по понедельникам, месяц 1-го; совместимость досыпается по строке в минуту ----------
  const failAt = new Map();
  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      if (mskHM() >= '00:05') {
        for (const period of PERIODS) for (const lang of HORO_LANGS) {
          const { from, to } = span(period);
          const f = fileOf(period, from, lang);
          if (readJ(f) || flights.has(f) || Date.now() - (failAt.get(f) || 0) < 15 * 60e3) continue;
          try { await flight(f, async () => { const d = await withRetry(`${period}-${from}-${lang}`, () => genPeriod(period, from, to, lang)); writeJ(f, d); return d; }); } catch { failAt.set(f, Date.now()); }
        }
      }
      cleanup();
      for (const lang of HORO_LANGS) {   // одна недостающая строка совместимости за проход
        const cur = readJ(cFile(lang)) || {};
        let a = -1;
        for (let x = 0; x < 12 && a < 0; x++) for (let y = x; y < 12; y++) if (!cur[pairId(x, y)]) { a = x; break; }
        if (a < 0) continue;
        const k = `compat-${lang}-${a}`;
        if (flights.has(k) || Date.now() - (failAt.get(k) || 0) < 15 * 60e3) break;
        try { await flight(k, () => withRetry(k, () => genCompatRow(lang, a))); } catch { failAt.set(k, Date.now()); }
        break;
      }
    } catch (e) { console.error('гороскоп, расписание:', e.message); } finally { busy = false; }
  }
  if (SCHED) { setTimeout(tick, 30e3); setInterval(tick, 60e3); }

  // ---------- открытка ----------
  const cardLast = new Map();
  function cut(s, n) {
    if (s.length <= n) return s;
    const part = s.slice(0, n - 1), dot = Math.max(part.lastIndexOf('. '), part.lastIndexOf('! '), part.lastIndexOf('? '), part.lastIndexOf('。'));
    return dot > n * 0.5 ? part.slice(0, dot + 1) : part.replace(/\s+\S*$/, '') + '…';
  }
  const imgOk = (n) => fs.existsSync(path.join(dir, 'public', 'horo', n + '.jpg'));

  function refreshPeers(uid) {
    const to = new Set();
    for (const p of Object.values(db.pairs)) if ((p.a === uid || p.b === uid) && p.status === 'active' && !anonLive(p)) to.add(String(other(p, uid)));
    for (const g of Object.values(db.groups || {})) if (g.members.includes(uid)) for (const x of g.members) to.add(String(x));
    to.delete(String(uid));
    for (const x of to) pushRefresh(x);
  }

  async function api(route, body, u, uid) {
    body = body || {};
    const lang = HORO_LANGS.includes(body.lang) ? body.lang : langOf(u);   // язык страницы (человек мог сменить его в приложении), иначе — из Телеграма
    if (route === 'horo/set') {
      if (body.zodiac === null || +body.zodiac === -1) delete u.zodiac;   // снять знак
      else if (!isSign(body.zodiac)) return [400, { error: 'zodiac' }];
      else u.zodiac = +body.zodiac;
      save(); refreshPeers(uid);
      return [200, { zodiac: Number.isInteger(u.zodiac) ? u.zodiac : null }];
    }
    if (route === 'horo/get') {
      if (!PERIODS.includes(body.period)) return [400, { error: 'period' }];
      const given = body.sign !== undefined && body.sign !== null;
      if (given && !isSign(body.sign)) return [400, { error: 'sign' }];
      const sign = given ? +body.sign : u.zodiac;
      if (!Number.isInteger(sign)) return [200, { need: 'zodiac' }];
      try {
        const r = await getPeriod(body.period, lang);
        return [200, { sign, period: body.period, from: r.from, to: r.to, ...r.data[sign] }];
      } catch (e) { console.error('гороскоп, get:', e.message); return [503, { error: 'later' }]; }
    }
    if (route === 'horo/compat') {
      let a, b;
      if (body.key !== undefined) {
        const k = String(body.key);
        if ((db.groups || {})[k]) return [400, { error: 'group' }];
        const p = db.pairs[k] || anonByToken(uid, k);
        if (!p || (p.a !== uid && p.b !== uid)) return [404, { error: 'pair' }];
        if (!Number.isInteger(u.zodiac)) return [200, { need: 'zodiac' }];
        const pu = db.users[other(p, uid)];
        if (anonLive(p) || !pu || !Number.isInteger(pu.zodiac)) return [200, { need: 'partner' }];   // АНОНИМ: знак второго не раскрываем
        a = u.zodiac; b = pu.zodiac;
      } else {
        if (!isSign(body.a) || !isSign(body.b)) return [400, { error: 'sign' }];
        a = +body.a; b = +body.b;
      }
      try { return [200, { a, b, ...(await getCompat(lang, a, b)) }]; } catch (e) { console.error('гороскоп, compat:', e.message); return [503, { error: 'later' }]; }
    }
    if (route === 'horo/card') {
      const kind = body.kind;
      if (!KINDS.includes(kind) || !isSign(body.sign) || (kind === 'compat' && !isSign(body.sign2))) return [400, { error: 'bad' }];
      if (Date.now() - (cardLast.get(uid) || 0) < 5000) return [429, { error: 'slow' }];
      cardLast.set(uid, Date.now());
      const sign = +body.sign, sign2 = kind === 'compat' ? +body.sign2 : null;
      const L = HT[lang] || HT.en, S = SIGNS[lang] || SIGNS.en;
      let head, text, from;
      try {
        if (kind === 'compat') {
          const c = await getCompat(lang, sign, sign2);
          from = mskDay();
          head = `${S[sign]} + ${S[sign2]}\n${L.c}: ${c.score}%`;
          text = c.text;
        } else {
          const r = await getPeriod(kind, lang);
          from = r.from;
          head = `${S[sign]}\n${L[kind[0]]} · ${r.from === r.to ? ddmm(r.from) : ddmm(r.from) + '–' + ddmm(r.to)}`;
          text = r.data[sign].text;
        }
      } catch (e) { console.error('гороскоп, card:', e.message); return [503, { error: 'later' }]; }
      const link = `https://t.me/${bot()}?start=inv_${uid}`;
      const tail = `\n\n${L.inv} 💗\n${link}`;
      const caption = `${head}\n\n${cut(text, 1024 - head.length - tail.length - 2)}${tail}`.slice(0, 1024);
      const img = kind === 'compat' ? (imgOk('compat') ? 'compat' : String(sign)) : String(sign);
      const photo = imgOk(img) ? `${APP_URL}horo/${img}.jpg?v=1215` : `${APP_URL}invite/${fs.existsSync(path.join(dir, 'public', 'invite', lang + '.jpg')) ? lang : 'en'}.jpg?v=2011`;   // картинок знаков ещё нет — открытка-приглашение
      const kb = { inline_keyboard: [[{ text: 'Touch My Heart 💗', url: link }]] };
      if (NO_BOT) return [200, { dev: true, photo, caption }];
      const id = `h${uid}_${kind[0]}${sign}${sign2 === null ? '' : '_' + sign2}_${lang}_${from.replace(/-/g, '')}`.slice(0, 64);
      const r = await tg('savePreparedInlineMessage', { user_id: +uid, result: { type: 'photo', id, photo_url: photo, thumbnail_url: photo, caption, reply_markup: kb }, allow_user_chats: true, allow_group_chats: true });
      if (r && r.ok) return [200, { id: r.result.id }];
      console.log('гороскоп, открытка: prepared не вышел —', r && r.description);
      await tg('sendPhoto', { chat_id: uid, photo, caption, reply_markup: kb });
      return [200, { sent: true }];
    }
    if (route === 'dev/horo' && SANDBOX) {   // только песочница: сбой генерации, счётчик, сброс кэша
      if (body.fail !== undefined) dev.fail = !!body.fail;
      if (body.forget) { mem.clear(); for (const n of fs.readdirSync(HDIR)) if (/\.json$/.test(n) && (body.forget === 'all' || n.startsWith(body.forget))) fs.unlinkSync(path.join(HDIR, n)); }
      if (body.put) { const { name, data } = body.put; if (/^[\w-]+\.json$/.test(name)) writeJ(path.join(HDIR, name), data); }
      if (body.tick) await tick();
      return [200, { gens: dev.gens, fail: dev.fail, files: fs.readdirSync(HDIR).sort(), span: { day: span('day'), week: span('week'), month: span('month') } }];
    }
    return [404, { error: 'no route' }];
  }

  // ---------- WS: гороскоп в чат комнаты ----------
  const sendLast = new Map();
  function ws(s, m, { uid, p, g, peers, an, me }) {
    const kind = m.kind;
    if (!KINDS.includes(kind) || !isSign(m.sign) || (kind === 'compat' && !isSign(m.sign2))) return;
    if (an && !anonNick(p, uid)) return sendWs(s, { t: 'anon_need' });   // АНОНИМ: только под выбранным именем
    if (Date.now() - (sendLast.get(p.key) || 0) < 10000) return sendWs(s, { t: 'horo_slow' });
    sendLast.set(p.key, Date.now());
    const horo = { kind, sign: +m.sign, ...(kind === 'compat' ? { sign2: +m.sign2 } : {}), from: kind === 'compat' ? mskDay() : span(kind).from };
    const msg = { id: crypto.randomBytes(5).toString('hex'), from: uid, text: '', t: Date.now(), horo };
    p.msgs.push(msg); if (p.msgs.length > 500) p.msgs.splice(0, p.msgs.length - 500);
    save();
    toUser(uid, { t: 'chat', msg }, p.key);
    for (const x of peers) toUser(x, { t: 'chat', msg: an ? msgView(p, msg, x) : msg }, p.key);
    const name = g ? (me && me.first_name) || '' : whoName(p, uid);
    for (const x of peers) if (!isOnline(x, p.key)) notifyOnce('horo', p.key, x, 3 * 60000, (xu) => { const L = HT[langOf(xu)] || HT.en; return `🔮 ${name}: ${kind === 'compat' ? L.nc : L.nh}`; });
  }

  return { api, ws, tick, span };
}
