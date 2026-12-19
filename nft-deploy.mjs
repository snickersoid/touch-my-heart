// Выпуск коллекции Touch My Heart в сеть. По умолчанию только показывает план. Отправка — «--go» и слово владельца:
//   I_HAVE_OWNER_WORD=yes node nft-deploy.mjs --go
// Ключ кошелька минта: /root/.secrets/touchheart-mint.env (MNEMONIC=24 слова, v5r1). Не печатается.
import fs from 'node:fs';
import { toNano, fromNano, Address } from '@ton/core';
import { TonClient, WalletContractV5R1, internal, SendMode } from '@ton/ton';
import { mnemonicToPrivateKey } from '@ton/crypto';
import { collectionInit, royaltyToBody } from './nft-lib.mjs';

const KEY_FILE = process.env.NFT_KEY_FILE || '/root/.secrets/touchheart-mint.env';
const BASE = process.env.NFT_BASE || 'https://touch.crownville.online/nft/';
const env = Object.fromEntries(fs.readFileSync(KEY_FILE, 'utf8').split(/\r?\n/).filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]));
const kp = await mnemonicToPrivateKey(String(env.MNEMONIC || '').split(/\s+/));
const wallet = WalletContractV5R1.create({ workchain: 0, publicKey: kp.publicKey });
const client = new TonClient({ endpoint: 'https://toncenter.com/api/v2/jsonRPC', apiKey: env.TONCENTER_API_KEY || undefined });
const { init, address } = collectionInit(wallet.address, BASE);
// куда приходят деньги за минт и чей адрес записан в роялти (ставка 0%): wallet из настроек приложения
const CFG = process.env.NFT_CONFIG || new URL('data/nft-config.json', import.meta.url);
const payTo = Address.parse(process.env.NFT_PAY_TO || JSON.parse(fs.readFileSync(CFG, 'utf8')).wallet);
const state = await client.getContractState(address);
console.log('кошелёк минта (owner):', wallet.address.toString({ bounceable: false }));
console.log('деньги минта и адрес роялти (0%):', payTo.toString({ bounceable: false }));
console.log('коллекция:', address.toString(), '| метаданные:', BASE);
console.log('баланс кошелька:', fromNano(await client.getBalance(wallet.address)), '| коллекция уже в сети:', state.state === 'active');
if (!process.argv.includes('--go') || state.state === 'active') process.exit(0);
if (process.env.I_HAVE_OWNER_WORD !== 'yes') { console.log('нужно слово владельца: I_HAVE_OWNER_WORD=yes'); process.exit(1); }
const w = client.open(wallet), seqno = await w.getSeqno();
await w.sendTransfer({ seqno, secretKey: kp.secretKey, sendMode: SendMode.PAY_GAS_SEPARATELY, messages: [internal({ to: address, value: toNano('0.05'), init, bounce: false, body: royaltyToBody(BASE, payTo) })] });
console.log('отправлено; проверьте адрес коллекции в обозревателе через минуту');
