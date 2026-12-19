// Радиола (07.12.2026, Олег): маленький плеер — включить, пауза, переключить станцию.
// Станции и песни — radio.json (та же Радиола, что в Crown Cards; песни играют с test.crownville.online).
// TMH-RADIO 16.12: radio.json теперь отдаёт сервер — вся живая Радиола (обход раз в час), станции по жанрам и десятилетиям;
// на главной внутри станции без повторов, пока не сыграны все; в комнате — общий номер песни по стабильному порядку, версия списка rv.
// На главной — мини-радиола справа внизу, в комнате — кнопка в нижней панели, по нажатию та же радиола над ней.
// Вкл/выкл и станция запоминаются; звук браузер даёт только после касания.
(() => {
  const LG = (document.documentElement.lang || 'en').slice(0, 2);
  const N = {   // названия станций и подпись, 14 языков: ru uk en es pt de tr ar zh ja ko hi id vi
    radio: ['Радиола', 'Радіола', 'Radio', 'Radio', 'Rádio', 'Radio', 'Radyo', 'راديو', '收音机', 'ラジオ', '라디오', 'रेडियो', 'Radio', 'Radio'],
    mix: ['Микс', 'Мікс', 'Mix', 'Mix', 'Mix', 'Mix', 'Karışık', 'مزيج', '混音', 'ミックス', '믹스', 'मिक्स', 'Campuran', 'Hỗn hợp'],
    disco: ['Диско', 'Диско', 'Disco', 'Disco', 'Disco', 'Disco', 'Disko', 'ديسكو', '迪斯科', 'ディスコ', '디스코', 'डिस्को', 'Disko', 'Disco'],
    synth: ['Синти-поп', 'Синті-поп', 'Synth-pop', 'Synth-pop', 'Synth-pop', 'Synthpop', 'Synth-pop', 'سينث بوب', '合成器流行', 'シンセポップ', '신스팝', 'सिंथ-पॉप', 'Synth-pop', 'Synth-pop'],
    rock: ['Рок', 'Рок', 'Rock', 'Rock', 'Rock', 'Rock', 'Rock', 'روك', '摇滚', 'ロック', '록', 'रॉक', 'Rock', 'Rock'],
    jazz: ['Джаз', 'Джаз', 'Jazz', 'Jazz', 'Jazz', 'Jazz', 'Caz', 'جاز', '爵士', 'ジャズ', '재즈', 'जैज़', 'Jazz', 'Jazz'],
    chill: ['Чилл', 'Чіл', 'Chill', 'Chill', 'Chill', 'Chill', 'Chill', 'استرخاء', '轻松', 'チル', '칠', 'चिल', 'Santai', 'Thư giãn'],
    xm: ['Рождество', 'Різдво', 'Christmas', 'Navidad', 'Natal', 'Weihnachten', 'Noel', 'عيد الميلاد', '圣诞', 'クリスマス', '크리스마스', 'क्रिसमस', 'Natal', 'Giáng sinh'],
    calm: ['111 Гц', '111 Гц', '111 Hz', '111 Hz', '111 Hz', '111 Hz', '111 Hz', '111 هرتز', '111 赫兹', '111 Hz', '111 Hz', '111 Hz', '111 Hz', '111 Hz'],
    // TMH-RADIO 16.12: станции живой Радиолы — остальные жанры, медитация, десятилетия
    dance: ['Танцевальная', 'Танцювальна', 'Dance', 'Dance', 'Dance', 'Dance', 'Dans', 'رقص', '舞曲', 'ダンス', '댄스', 'डांस', 'Dansa', 'Nhạc dance'],
    reggae: ['Регги', 'Реггі', 'Reggae', 'Reggae', 'Reggae', 'Reggae', 'Reggae', 'ريغي', '雷鬼', 'レゲエ', '레게', 'रेगे', 'Reggae', 'Reggae'],
    country: ['Кантри', 'Кантрі', 'Country', 'Country', 'Country', 'Country', 'Country', 'كانتري', '乡村', 'カントリー', '컨트리', 'कंट्री', 'Country', 'Đồng quê'],
    hiphop: ['Хип-хоп', 'Хіп-хоп', 'Hip-hop', 'Hip-hop', 'Hip-hop', 'Hip-Hop', 'Hip-hop', 'هيب هوب', '嘻哈', 'ヒップホップ', '힙합', 'हिप-हॉप', 'Hip-hop', 'Hip-hop'],
    latin: ['Латино', 'Латино', 'Latin', 'Latina', 'Latina', 'Latin', 'Latin', 'لاتيني', '拉丁', 'ラテン', '라틴', 'लैटिन', 'Latin', 'Latin'],
    soul: ['Соул', 'Соул', 'Soul', 'Soul', 'Soul', 'Soul', 'Soul', 'سول', '灵魂乐', 'ソウル', '소울', 'सोल', 'Soul', 'Soul'],
    sea: ['Море', 'Море', 'Sea', 'Mar', 'Mar', 'Meer', 'Deniz', 'البحر', '大海', '海', '바다', 'समुद्र', 'Laut', 'Biển'],
    med: ['Медитация', 'Медитація', 'Meditation', 'Meditación', 'Meditação', 'Meditation', 'Meditasyon', 'تأمل', '冥想', '瞑想', '명상', 'ध्यान', 'Meditasi', 'Thiền'],
    d60: ['60-е', '60-ті', '60s', 'Años 60', 'Anos 60', '60er', "60'lar", 'الستينيات', '60年代', '60年代', '60년대', '60 का दशक', 'Era 60-an', 'Thập niên 60'],
    d70: ['70-е', '70-ті', '70s', 'Años 70', 'Anos 70', '70er', "70'ler", 'السبعينيات', '70年代', '70年代', '70년대', '70 का दशक', 'Era 70-an', 'Thập niên 70'],
    d80: ['80-е', '80-ті', '80s', 'Años 80', 'Anos 80', '80er', "80'ler", 'الثمانينيات', '80年代', '80年代', '80년대', '80 का दशक', 'Era 80-an', 'Thập niên 80'],
    d90: ['90-е', '90-ті', '90s', 'Años 90', 'Anos 90', '90er', "90'lar", 'التسعينيات', '90年代', '90年代', '90년대', '90 का दशक', 'Era 90-an', 'Thập niên 90'],
    d00: ['2000-е', '2000-ні', '2000s', 'Años 2000', 'Anos 2000', '2000er', "2000'ler", 'الألفينيات', '2000年代', '2000年代', '2000년대', '2000 का दशक', 'Era 2000-an', 'Thập niên 2000'],
    d10: ['2010-е', '2010-ті', '2010s', 'Años 2010', 'Anos 2010', '2010er', "2010'lar", 'العقد الثاني من الألفية', '2010年代', '2010年代', '2010년대', '2010 का दशक', 'Era 2010-an', 'Thập niên 2010'],
    d20: ['2020-е', '2020-ті', '2020s', 'Años 2020', 'Anos 2020', '2020er', "2020'ler", 'العشرينيات', '2020年代', '2020年代', '2020년대', '2020 का दशक', 'Era 2020-an', 'Thập niên 2020'],
  };
  const LI = ['ru', 'uk', 'en', 'es', 'pt', 'de', 'tr', 'ar', 'zh', 'ja', 'ko', 'hi', 'id', 'vi'].indexOf(LG);
  // десятилетие, которого нет в таблице (d50, d30…) — по шаблону языка
  const DEC = ['{}-е', '{}-ті', '{}s', 'Años {}', 'Anos {}', '{}er', "{}'ler", 'عقد {}', '{}年代', '{}年代', '{}년대', '{} का दशक', 'Era {}-an', 'Thập niên {}'];
  const tx = (k, d) => (N[k] && N[k][LI < 0 ? 2 : LI]) || (/^d\d\d$/.test(k) ? DEC[LI < 0 ? 2 : LI].replace('{}', k.slice(1)) : '') || d || k;
  const KEY = 'tmh_radio';
  let on = false, st = 0, ti = 0, list = [], errs = 0, ducked = null, rv = '', heard = {};
  try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); on = !!s.on; st = s.st || 0; heard = (s.h && typeof s.h === 'object') ? s.h : {}; } catch {}
  const a = new Audio(); a.preload = 'none'; a.volume = 0.35;
  const hap = () => { try { Telegram.WebApp.HapticFeedback.impactOccurred('light'); } catch {} };
  // РАДИОЛА-ПАРА (07.12, Олег): в комнате музыка общая — что включил один, то же и с того же места слышат все в комнате.
  // sh — состояние комнаты с сервера {on, st, ti, t0}; off — сдвиг часов сервера; на главной радиола своя, как раньше.
  let sh = null, off = 0, pend = null, lastSync = 0, got = false;
  const inRoom = () => document.body.classList.contains('inRoom');
  let wsS = null;   // отправка в сокет комнаты — страница передаёт с первым сообщением radio
  const send = (m) => { try { return !!wsS && wsS(m); } catch { return false; } };
  const live = () => inRoom() && !!sh;
  const share = () => inRoom() && list[st] && send({ t: 'radio_set', on, st: list[st].id, ti, sid: list[st].items[ti] ? list[st].items[ti].id : '', pos: a.currentTime || 0 });   // TMH-RADIO: sid — песня по id
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ on, st: list[st] ? list[st].id : '', h: heard })); } catch {} };
  // TMH-RADIO: на главной — без повторов внутри станции, пока не сыграны все (h — уже сыгранные id по станциям)
  function pick(s) {
    const h = new Set(heard[s.id] || []);
    let left = s.items.map((x, i) => i).filter(i => !h.has(s.items[i].id));
    if (!left.length) {   // круг пройден — новый, но не с той же песни, что только что играла
      const last = (s.items.find(x => x.src === a.src) || {}).id;
      heard[s.id] = []; left = s.items.map((x, i) => i).filter(i => s.items.length < 2 || s.items[i].id !== last);
    }
    const i = left[Math.floor(Math.random() * left.length)];
    heard[s.id] = [...(heard[s.id] || []).filter(id => s.items.some(x => x.id === id)), s.items[i].id];
    return i;
  }

  const css = document.createElement('style');
  css.textContent = `
#radiola{position:fixed;right:12px;bottom:calc(12px + var(--safe-b,0px));z-index:6;display:none;align-items:center;gap:7px;width:244px;padding:7px 8px 7px 7px;border-radius:18px;
 background:repeating-linear-gradient(97deg,rgba(255,255,255,.035) 0 2px,rgba(0,0,0,.05) 2px 5px),linear-gradient(160deg,#6b3a22,#3c1d10 60%,#2a130a);
 border:1px solid #c9965f;box-shadow:inset 0 1px 0 rgba(255,214,160,.35),0 8px 22px rgba(0,0,0,.5);color:#ffe7c6;-webkit-user-select:none;user-select:none}
body:not(.inRoom) #radiola{display:flex}
body.inRoom #radiola.pop{display:flex;bottom:calc(66px + var(--safe-b,0px))}
#home{padding-bottom:calc(84px + var(--safe-b,0px))!important}
.rdlWin{position:relative;flex:1;min-width:0;height:44px;border-radius:10px;padding:13px 8px 0;overflow:hidden;
 background:radial-gradient(120% 140% at 50% 0%,#5a3414,#24120a 75%);border:1px solid rgba(201,150,95,.7);box-shadow:inset 0 0 12px rgba(0,0,0,.7)}
.rdl.play .rdlWin{background:radial-gradient(120% 140% at 50% 0%,#a5631f,#3a1c0c 75%)}
.rdlScale{position:absolute;left:6px;right:6px;top:3px;height:7px;background:repeating-linear-gradient(90deg,rgba(255,214,160,.55) 0 1px,transparent 1px 6px)}
.rdlNeedle{position:absolute;top:1px;width:2px;height:11px;margin-left:-1px;border-radius:1px;background:#ff5a3c;box-shadow:0 0 5px #ff7a50;transition:left .35s ease}
.rdlSt{display:block;font-size:12.5px;font-weight:700;line-height:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#ffd79a}
.rdlTr{display:block;font-size:10.5px;line-height:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;opacity:.72}
#radiola button{flex:none;width:32px;height:32px;border-radius:50%;display:grid;place-items:center;padding:0;color:#3a1c0c;border:1px solid #7a4a22;
 background:radial-gradient(circle at 35% 30%,#ffe2a8,#d29a52 55%,#8c5726);box-shadow:inset 0 1px 0 rgba(255,255,255,.5),0 2px 5px rgba(0,0,0,.45)}
#radiola button.rdlPl{width:36px;height:36px}
#radiola button:active{transform:scale(.92)}
#radiola svg{width:16px;height:16px}
#radBtn.on{color:#ffe7c6}`;
  document.head.append(css);

  const ICP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M8.5 5.8v12.4L18.5 12z"/></svg>';
  const ICS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M9 6v12M15 6v12"/></svg>';
  const ICL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 6l-6 6 6 6"/></svg>';
  const ICR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 6l6 6-6 6"/></svg>';
  const ICB = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="13" rx="3"/><path d="M8 7l7-4"/><circle cx="8.5" cy="13.5" r="3"/><path d="M14.5 11.5h3.5M14.5 14.5h3.5M14.5 17h2"/></svg>';

  const w = document.createElement('div'); w.id = 'radiola'; w.className = 'rdl';
  w.innerHTML = `<button class="rdlPv" type="button" aria-label="prev">${ICL}</button><div class="rdlWin"><div class="rdlScale"><i class="rdlNeedle"></i></div><b class="rdlSt"></b><small class="rdlTr"></small></div><button class="rdlPl" type="button" aria-label="play">${ICP}</button><button class="rdlNx" type="button" aria-label="next">${ICR}</button>`;
  const q = (s) => w.querySelector(s);
  let rb = null;

  function draw() {
    const s = list[st], playing = on && !a.paused;
    w.classList.toggle('play', playing);
    q('.rdlPl').innerHTML = on ? ICS : ICP;
    q('.rdlSt').textContent = s ? tx(s.id, s.name) : tx('radio');
    q('.rdlTr').textContent = s && s.items[ti] ? s.items[ti].title : '';
    q('.rdlNeedle').style.left = list.length ? (6 + 88 * st / Math.max(1, list.length - 1)) + '%' : '6%';
    if (rb) rb.classList.toggle('on', on);
  }
  function tune(n) {   // TMH-RADIO: и смена станции, и конец песни — следующая из перемешанной очереди станции
    if (!list.length) return;
    st = (n + list.length) % list.length;
    const s = list[st];
    ti = pick(s); save();
    a.src = s.items[ti].src;
    draw();
  }
  function sync() {   // встать на то же место песни, что у второго
    if (!live() || !sh.on || a.readyState < 1) return;
    lastSync = Date.now();
    const want = (Date.now() + off - sh.t0) / 1000;
    if (isFinite(a.duration) && a.duration > 0 && want > a.duration - 0.5) { send({ t: 'radio_end', st: sh.st, ti: sh.ti }); return; }
    if (Math.abs(a.currentTime - want) > 1.5) try { a.currentTime = Math.max(0, want); } catch {}
  }
  function apply() {
    if (!sh || !list.length) return;
    const k = list.findIndex(s => s.id === sh.st); if (k < 0) return;
    const s = list[k], i = sh.ti % s.items.length;
    if (k !== st || i !== ti || !a.src) { st = k; ti = i; a.src = s.items[i].src; }
    on = sh.on; save();
    if (on) { sync(); if (!ducked) go(); else draw(); } else { a.pause(); draw(); }
  }
  function msg(m, fn) {
    if (typeof fn === 'function') wsS = fn;
    if (!inRoom()) return;
    if (!list.length) { pend = m; return; }
    if (m.rv && rv && m.rv !== rv) { pend = m; load(m.rv); return; }   // TMH-RADIO: у сервера другая версия списка — перезапросить
    const first = !got; got = true;
    if (first && on && !m.on) { share(); return; }   // в комнате тишина, а человек вошёл со своей музыкой — она становится общей
    if (m.none) { sh = null; return; }
    off = (+m.now || Date.now()) - Date.now();
    sh = { on: !!m.on, st: String(m.st || ''), ti: m.ti | 0, t0: +m.t0 || 0 };
    apply();
  }
  window.TMHRadio = { msg };
  new MutationObserver(() => { if (!inRoom()) { sh = null; pend = null; got = false; } }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  function go() { if (on && list.length && a.paused) { if (!a.src) tune(st, true); a.play().catch(() => {}); } draw(); }

  a.addEventListener('ended', () => { if (live() && sh.on && send({ t: 'radio_end', st: sh.st, ti: sh.ti })) return; tune(st, false); go(); });
  a.addEventListener('playing', () => { errs = 0; sync(); draw(); });
  a.addEventListener('loadedmetadata', sync);
  a.addEventListener('timeupdate', () => { if (Date.now() - lastSync > 20000) sync(); });
  a.addEventListener('pause', draw);
  a.addEventListener('error', () => { if (++errs < 6) { if (live() && sh.on && send({ t: 'radio_end', st: sh.st, ti: sh.ti })) return; tune(st, false); go(); } });

  q('.rdlPl').onclick = () => { hap(); on = !on; ducked = null; save(); if (on) go(); else { a.pause(); draw(); } share(); };
  q('.rdlPv').onclick = () => { hap(); on = true; ducked = null; tune(st - 1, true); save(); a.play().catch(() => {}); draw(); share(); };
  q('.rdlNx').onclick = () => { hap(); on = true; ducked = null; tune(st + 1, true); save(); a.play().catch(() => {}); draw(); share(); };

  // звук только после касания: первое касание где угодно (кроме самой радиолы) продолжает музыку, если её оставили включённой
  addEventListener('pointerdown', (e) => {
    if (w.contains(e.target) || (rb && rb.contains(e.target))) return;
    if (w.classList.contains('pop')) w.classList.remove('pop');
    if (!ducked) go();
  }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) a.pause(); else if (!ducked) go(); });
  // голосовое или ролик со звуком — радиола замолкает, по окончании играет дальше
  document.addEventListener('play', (e) => {
    const m = e.target; if (m === a || m.muted) return;
    if (on && !a.paused) { a.pause(); ducked = m; const back = () => { m.removeEventListener('pause', back); m.removeEventListener('ended', back); if (ducked === m) { ducked = null; go(); } }; m.addEventListener('pause', back); m.addEventListener('ended', back); }
  }, true);

  function mount() {
    document.body.append(w);
    const bar = document.querySelector('#room .bottom'), tray = document.getElementById('trayBtn');
    if (bar && tray) {
      rb = document.createElement('button'); rb.className = 'ico'; rb.id = 'radBtn'; rb.type = 'button'; rb.setAttribute('aria-label', tx('radio')); rb.innerHTML = ICB;
      rb.onclick = () => { hap(); w.classList.toggle('pop'); };
      bar.insertBefore(rb, tray);
    }
    draw();
    load('');
  }
  // TMH-RADIO 16.12: radio.json — живой список с сервера (браузер держит ≤ 10 мин); want — версия, которую назвал сервер в комнате
  let loading = '', tried = {};
  function load(want) {
    if (want && (loading === want || tried[want])) return;
    loading = want || '-'; if (want) tried[want] = 1;
    fetch('radio.json?v=' + (want || '12161')).then(r => r.json()).then(j => {
      const cur = list[st] ? list[st].id : st, src = a.src;
      list = (j.stations || []).map(s => ({ ...s, items: (s.items || []).filter(x => x && x.src) })).filter(s => s.items.length);
      rv = String(j.v || want || '');
      const k = list.findIndex(s => s.id === cur); st = k >= 0 ? k : 0;
      if (list[st] && src) { const i = list[st].items.findIndex(x => x.src === src); if (i >= 0) ti = i; }   // та же песня — тот же номер в новом списке
      draw();
    }).catch(() => {}).finally(() => {
      loading = '';
      if (pend && list.length) { const m = pend; pend = null; if (m.rv && m.rv !== rv) rv = m.rv; msg(m); }   // не вышло получить ту же версию — играем по своему списку
    });
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', mount); else mount();
})();
