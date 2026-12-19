// Отключить автопродление подписки Stars одному человеку (Олег 01.12.2026: Лещёвым). Списаний и возвратов не делает.
// Запуск на 46 из каталога проекта: node nft-cancel-renew.mjs <uid>. Вернуть: добавить вторым словом on.
import fs from 'node:fs';
const token = fs.readFileSync('.env', 'utf8').match(/^BOT_TOKEN=(.*)$/m)[1].trim();
const [uid, mode] = process.argv.slice(2);
const db = JSON.parse(fs.readFileSync('data/db.json', 'utf8'));
const pay = db.payments.filter((p) => p.uid === uid && p.recurring && p.charge && p.first).pop();
if (!pay) { console.log('подписки в базе нет'); process.exit(1); }
const r = await fetch(`https://api.telegram.org/bot${token}/editUserStarSubscription`, { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ user_id: +uid, telegram_payment_charge_id: pay.charge, is_canceled: mode !== 'on' }) });
const j = await r.json();
console.log(j.ok ? (mode === 'on' ? 'продление включено' : 'продление отключено') : 'ошибка: ' + j.description, '| платёж', pay.stars, '⭐ от', new Date(pay.at).toISOString().slice(0, 10));
process.exit(j.ok ? 0 : 1);
