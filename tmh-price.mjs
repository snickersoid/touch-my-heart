// TMH-PRICE 01.12.2026 (Олег): ровные цены в звёздах — 50 / 140 / 250 / 500 за 1, 3, 6 и 12 месяцев;
// CROWN и Gram — по курсу той же суммы в долларах (звезда = STAR_USD, по умолчанию 0.013 — столько получает бот).
// Курс берётся из tonapi раз в 10 минут; скачок больше чем втрое не принимается. Оплата в Gram — на кошелёк приёма Премиума.
import crypto from 'node:crypto';
import { Address, beginCell, toNano } from '@ton/core';

const STARS = { m1: [30, 50, 0], m3: [91, 140, 7], m6: [182, 250, 17], m12: [365, 500, 17] };   // дни, звёзды, скидка %

export function initPrice(h) {
  const { PLANS, JETTON, db, save, send, t, fmtDay, openBtn, other, grant, accrueRef, PAY, PAY_RAW, NO_BOT } = h;
  const STAR_USD = Number(process.env.STAR_USD || 0.013);
  const HDR = process.env.TONAPI_KEY ? { Authorization: 'Bearer ' + process.env.TONAPI_KEY } : {};
  for (const [id, [days, stars, disc]] of Object.entries(STARS)) PLANS[id] = { ...(PLANS[id] || {}), days, stars, disc, crown: 0, ton: 0 };

  function apply(rate) {
    for (const p of Object.values(PLANS)) {
      const usd = p.stars * STAR_USD;
      p.crown = rate.crown > 0 ? Math.max(10, Math.round(usd / rate.crown / 10) * 10) : 0;
      p.ton = rate.ton > 0 ? Math.round((usd / rate.ton) * 20) / 20 : 0;
    }
  }
  if (db.priceRate) apply(db.priceRate);
  const sane = (now, was) => now > 0 && (!was || (now < was * 3 && now > was / 3));
  async function refresh() {
    try {
      let crown, ton;
      if (process.env.PRICE_FIXED) [crown, ton] = process.env.PRICE_FIXED.split(',').map(Number);   // песочница
      else {
        const r = await fetch(`https://tonapi.io/v2/rates?tokens=ton,${JETTON}&currencies=usd`, { headers: HDR, signal: AbortSignal.timeout(12000) });
        if (!r.ok) return console.error('курс', r.status);
        const rates = (await r.json()).rates || {};
        for (const [k, v] of Object.entries(rates)) { if (k.toUpperCase() === 'TON') ton = v.prices.USD; else crown = v.prices.USD; }
      }
      const old = db.priceRate || {};
      // скачок втрое — похоже на сбой или накрутку тонкого рынка: держим прежний курс, но не дольше суток
      const stale = !old.at || Date.now() - old.at > 864e5;
      if (!(stale ? crown > 0 : sane(crown, old.crown)) || !(stale ? ton > 0 : sane(ton, old.ton))) return console.error('курс странный, оставляю прежний', crown, ton);
      db.priceRate = { crown, ton, at: Date.now() }; save(); apply(db.priceRate);
    } catch (e) { console.error('курс', e.message); }
  }
  refresh();
  setInterval(refresh, 600000).unref();

  // заказ на оплату в Gram: перевод на кошелёк приёма с кодом заказа в комментарии
  function tonOrder({ uid, key, planId, plan, wallet }) {
    const code = 'TMH' + crypto.randomBytes(3).toString('hex').toUpperCase();
    const o = db.orders[code] = { code, uid, key, plan: planId, cur: 'ton', amount: plan.ton, crownBase: plan.crown, days: plan.days, wallet, created: Date.now(), expires: Date.now() + 30 * 60000 };
    save();
    const payload = beginCell().storeUint(0, 32).storeStringTail(`Touch My Heart Premium ${plan.days}d, order ${code}`).endCell();
    return [200, { order: { code, amount: o.amount, cur: 'ton' }, tx: { validUntil: Math.floor(o.expires / 1000), messages: [{ address: Address.parse(PAY.toString()).toString({ bounceable: false }), amount: toNano(o.amount.toFixed(2)).toString(), payload: payload.toBoc().toString('base64') }] } }];
  }
  // оплата дошла: то же, что при оплате CROWN
  function paid(o, amount, from, id) {
    o.paid = Date.now(); o.tx = id;
    const u = db.users[o.uid];
    db.payments.push({ uid: o.uid, code: o.code, ton: amount, at: Date.now(), ref: (u && u.ref) || '', from });
    accrueRef(o.uid, o.crownBase, 'ton:' + o.code);
    const s = grant(o.uid, o.days, o.key, 'ton');
    const p = db.pairs[s.pair];
    send(o.uid, t(u, 'paid', fmtDay(u, s.until)), { reply_markup: { inline_keyboard: [[openBtn(u, s.pair)]] } });
    if (p) { const ou = db.users[other(p, o.uid)]; send(ou.id, t(ou, 'premForTwo', u.first_name), { reply_markup: { inline_keyboard: [[openBtn(ou, p.key)]] } }); }
    save();
  }
  function take(code, amount, from, id) {
    const o = db.orders[code];
    if (!o || o.cur !== 'ton' || o.paid) { console.log('Gram: платёж без заказа', code, amount); return false; }
    if (amount + 1e-6 < o.amount) { o.short = amount; console.log('Gram: мало', code, amount, '<', o.amount); save(); return false; }
    paid(o, amount, from, id);
    return true;
  }
  let busy = false;
  async function scan() {
    if (busy || !PAY || !Object.values(db.orders).some((o) => o.cur === 'ton' && !o.paid && o.expires > Date.now() - 6 * 3600000)) return;
    busy = true;
    try {
      const r = await fetch(`https://tonapi.io/v2/blockchain/accounts/${PAY_RAW}/transactions?limit=100`, { headers: HDR, signal: AbortSignal.timeout(15000) });
      if (!r.ok) return console.error('Gram scan', r.status);
      for (const x of ((await r.json()).transactions || []).slice().reverse()) {
        const m = x.in_msg || {}, code = (String((m.decoded_body && m.decoded_body.text) || '').toUpperCase().match(/\bTMH[0-9A-F]{6}\b/) || [''])[0];
        const id = 'p:' + x.hash;
        if (!code || !x.success || m.bounced || db.seen.includes(id)) continue;
        db.seen.push(id); if (db.seen.length > 3000) db.seen.splice(0, 1000);
        take(code, Number(m.value || 0) / 1e9, String((m.source || {}).address || ''), id);
        save();
      }
    } catch (e) { console.error('Gram scan', e.message); } finally { busy = false; }
  }
  if (!NO_BOT) setInterval(scan, 20000).unref();

  return { tonOrder, take, refresh };
}
