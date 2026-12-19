// Коллекция Touch My Heart: стандартные nft-collection-editable + nft-item (тот же байткод, что в Crown Cards).
import fs from 'node:fs';
import path from 'node:path';
import { Cell, beginCell, contractAddress, toNano } from '@ton/core';

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
let C = null;
const code = () => (C = C || JSON.parse(fs.readFileSync(path.join(here, 'nft-contracts.json'), 'utf8')));

const offchain = (uri) => beginCell().storeUint(1, 8).storeStringTail(uri).endCell();
const snake = (s) => beginCell().storeStringTail(s).endCell();

// роялти 0% (0/1000); меняется только адрес
const royaltyCell = (to) => beginCell().storeUint(0, 16).storeUint(1000, 16).storeAddress(to).endCell();
const contentCell = (base) => beginCell().storeRef(offchain(base + 'collection.json')).storeRef(snake(base + 'meta/')).endCell();

export function collectionInit(owner, base) {
  const royalty = royaltyCell(owner);
  const content = contentCell(base);
  const data = beginCell().storeAddress(owner).storeUint(0, 64).storeRef(content).storeRef(Cell.fromBase64(code().itemCodeB64)).storeRef(royalty).endCell();
  const init = { code: Cell.fromBase64(code().collectionCodeB64), data };
  return { init, address: contractAddress(0, init) };
}
// op=1: один NFT сразу на кошелёк получателя
export function mintBody(index, to, queryId) {
  const content = beginCell().storeAddress(to).storeRef(snake(`${index}.json`)).endCell();
  return beginCell().storeUint(1, 32).storeUint(BigInt(queryId), 64).storeUint(BigInt(index), 64).storeCoins(toNano('0.04')).storeRef(content).endCell();
}
// op=4 владельца: тот же контент и 0%, адрес роялти — to. Идёт телом деплоя, адрес коллекции не меняет.
export function royaltyToBody(base, to) {
  return beginCell().storeUint(4, 32).storeUint(0n, 64).storeRef(contentCell(base)).storeRef(royaltyCell(to)).endCell();
}
