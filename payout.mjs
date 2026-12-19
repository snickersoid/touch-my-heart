// Touch My Heart — выплаты рефералам в CROWN с отдельного кошелька выплат (Олег 09.11.2026: 10% с оплат премиума, вывод от 100 CROWN).
// Отправка — по образцу burn.mjs пресейла (проверен на живых переводах): проверка остатка CROWN и TON → перевод жетона → ждём,
// пока seqno вырастет и остаток CROWN уменьшится на сумму. Ключ: /root/.secrets/touchheart-payout.env (MNEMONIC=24 слова TON), в код и журналы не попадает.
// PAYOUT_DRY=1 — песочница: ничего не отправляет, отвечает «отправлено»; PAYOUT_DRY=low — изображает пустой кошелёк.
import fs from 'node:fs';
import path from 'node:path';
import { TonClient, WalletContractV5R1, JettonMaster, internal, toNano, fromNano, Address, beginCell, SendMode } from '@ton/ton';
import { mnemonicToPrivateKey, mnemonicValidate } from '@ton/crypto';

const KEY_FILE = process.env.PAYOUT_KEY_FILE || '/root/.secrets/touchheart-payout.env';
const DRY = process.env.PAYOUT_DRY || '';
const readEnv = (p) => { const o = {}; try { for (const l of fs.readFileSync(p, 'utf8').split(/\r?\n/)) { const i = l.indexOf('='); if (i > 0) o[l.slice(0, i).trim()] = l.slice(i + 1).trim(); } } catch (e) {} return o; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ctx = null, lock = Promise.resolve();
async function init() {
  if (ctx) return ctx;
  const words = String(readEnv(KEY_FILE).MNEMONIC || '').trim().split(/\s+/).filter(Boolean);
  if (words.length !== 24 || !(await mnemonicValidate(words))) throw new Error('нет ключа кошелька выплат (' + KEY_FILE + ')');
  const kp = await mnemonicToPrivateKey(words);
  const wallet = WalletContractV5R1.create({ workchain: 0, publicKey: kp.publicKey });
  const apiKey = readEnv('/root/projects/crownville/prod/.env').TONCENTER_API_KEY || '';
  const client = new TonClient({ endpoint: 'https://toncenter.com/api/v2/jsonRPC', apiKey: apiKey || undefined, timeout: 20000 });
  const jw = await client.open(JettonMaster.create(Address.parse(process.env.JETTON))).getWalletAddress(wallet.address);
  ctx = { client, wallet, kp, jw };
  return ctx;
}
async function crownBalance(c) {
  try { const r = await c.client.runMethod(c.jw, 'get_wallet_data'); return Number(fromNano(r.stack.readBigNumber())); }
  catch (e) { return 0; }   // жетон-кошелёк ещё не создан — CROWN на кошелёк выплат ни разу не приходили
}
// адрес кошелька выплат (без ключа не нужен: берётся из .env, PAYOUT_WALLET)
export const payoutAddress = () => process.env.PAYOUT_WALLET || '';
export async function payoutBalance() {
  if (DRY) return { crown: DRY === 'low' ? 0 : 99999, ton: DRY === 'low' ? 0 : 5 };
  const c = await init();
  return { crown: await crownBalance(c), ton: Number(fromNano(await c.client.getBalance(c.wallet.address))) };
}
// одна выплата за раз; stage: 'pre' — ничего не отправлено (можно повторить), 'sent' — перевод ушёл в сеть
export function sendPayout(to, amount, comment) {
  const job = lock.then(() => sendNow(to, amount, comment));
  lock = job.catch(() => {});
  return job;
}
async function sendNow(to, amount, comment) {
  amount = Math.floor(Number(amount) * 100) / 100;
  if (!(amount > 0)) return { ok: false, stage: 'pre', error: 'сумма не задана' };
  let dest;
  try { dest = Address.parse(String(to)); } catch (e) { return { ok: false, stage: 'pre', error: 'неверный адрес' }; }
  if (DRY) { await sleep(800); return DRY === 'low' ? { ok: false, stage: 'pre', error: 'на кошельке выплат 0 CROWN (песочница)' } : { ok: true, stage: 'sent', dry: true, to: dest.toString({ bounceable: false }), amount }; }
  let c;
  try { c = await init(); } catch (e) { return { ok: false, stage: 'pre', error: e.message }; }
  if (dest.equals(c.wallet.address)) return { ok: false, stage: 'pre', error: 'получатель — сам кошелёк выплат' };
  let before, ton, seqno, opened;
  try {
    before = await crownBalance(c);
    if (before < amount) return { ok: false, stage: 'pre', error: `на кошельке выплат ${before} CROWN, меньше чем ${amount}` };
    ton = Number(fromNano(await c.client.getBalance(c.wallet.address)));
    if (ton < 0.1) return { ok: false, stage: 'pre', error: `на кошельке выплат мало TON на комиссию: ${ton}` };
    opened = c.client.open(c.wallet);
    seqno = await opened.getSeqno();
  } catch (e) { return { ok: false, stage: 'pre', error: 'сеть: ' + e.message }; }
  const note = beginCell().storeUint(0, 32).storeStringTail(String(comment || '').slice(0, 110)).endCell();
  const body = beginCell().storeUint(0xf8a7ea5, 32).storeUint(BigInt(Date.now()), 64).storeCoins(toNano(amount.toFixed(2))).storeAddress(dest).storeAddress(c.wallet.address)
    .storeMaybeRef(null).storeCoins(1n).storeMaybeRef(note).endCell();
  try {
    await opened.sendTransfer({ seqno, secretKey: c.kp.secretKey, sendMode: SendMode.PAY_GAS_SEPARATELY + SendMode.IGNORE_ERRORS,
      messages: [internal({ to: c.jw, value: toNano('0.06'), body, bounce: true })] });
  } catch (e) {
    // не знаем, дошло ли до сети: дальше только ручная проверка, без повтора
    return { ok: false, stage: 'sent', error: 'отправка оборвалась: ' + e.message, seqno, before };
  }
  let after = before, moved = false;
  for (let i = 0; i < 30; i++) {
    await sleep(4000);
    try { if (!moved && (await opened.getSeqno()) > seqno) moved = true; if (moved) { after = await crownBalance(c); if (after <= before - amount + 0.001) break; } } catch (e) {}
  }
  const ok = after <= before - amount + 0.001;
  return ok ? { ok: true, stage: 'sent', seqno, before, after } : { ok: false, stage: 'sent', seqno, before, after, error: moved ? 'операция ушла, но остаток CROWN не уменьшился на сумму' : 'сеть не подтвердила операцию' };
}
