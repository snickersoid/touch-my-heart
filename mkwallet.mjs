// Создаёт кошелёк выплат Touch My Heart (один раз). Ключ — только в /root/.secrets/touchheart-payout.env (600), печатается лишь адрес.
import fs from 'node:fs';
import { mnemonicNew, mnemonicToPrivateKey } from '@ton/crypto';
import { WalletContractV5R1 } from '@ton/ton';
const F = '/root/.secrets/touchheart-payout.env';
let words;
if (fs.existsSync(F)) {
  words = fs.readFileSync(F, 'utf8').match(/MNEMONIC=(.+)/)[1].trim().split(/\s+/);
  console.log('ключ уже есть, новый не создаю');
} else {
  words = await mnemonicNew(24);
  fs.mkdirSync('/root/.secrets', { recursive: true, mode: 0o700 });
  fs.writeFileSync(F, 'MNEMONIC=' + words.join(' ') + '\n', { mode: 0o600 });
  console.log('ключ создан:', F);
}
const kp = await mnemonicToPrivateKey(words);
const w = WalletContractV5R1.create({ workchain: 0, publicKey: kp.publicKey });
console.log('PAYOUT_WALLET=' + w.address.toString({ bounceable: false }));
