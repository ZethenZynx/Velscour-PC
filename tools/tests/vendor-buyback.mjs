import assert from 'node:assert/strict';
import { buybackQuote, completeBuyback, recordBuybackSale } from '../../src/game/vendor-buyback.mjs';

const ledger = Object.create(null);
const original = { type:'gear', slot:'body', uid:'set-1', tier:8, equipmentTier:12, ilvl:100, affixes:[{s:'armorPct',v:44}], sockets:2,
  gems:[{gem:'ruby',tier:5}], glyphword:{id:'ash-and-iron'}, setId:'covenant:paladin', aug:[{id:'multiply',sk:'paladin.0.0',pow:1}] };
const recorded = recordBuybackSale(ledger, 'armor', original, 127);
assert.notEqual(recorded.item, original);
assert.deepEqual(recorded.item, original, 'buyback snapshot preserves full equipment properties');
original.affixes[0].v = -999;
assert.equal(recorded.item.affixes[0].v, 44, 'later source mutation cannot alter the buyback copy');
recordBuybackSale(ledger, 'weapons', {type:'gear',uid:'weapon'}, 9);
assert.equal(ledger.armor.length, 1);
assert.equal(ledger.weapons.length, 1, 'records remain separated by vendor identity');

const character = { gold:200 }, stored=[];
assert.deepEqual(buybackQuote(recorded, 1), {quantity:1,price:127,remainingCount:1,remainingGold:127});
assert.equal(completeBuyback(recorded, {gold:0}, 1, {canStore:()=>true,store:()=>true}).reason, 'gold');
assert.equal(completeBuyback(recorded, character, 1, {canStore:()=>false,store:()=>false}).reason, 'capacity');
assert.equal(character.gold, 200, 'failed purchases do not debit gold');
const full = completeBuyback(recorded, character, 1, {canStore:()=>true,store:(item)=>{stored.push(item);return true;}});
assert.equal(full.ok,true);
assert.equal(full.price,127,'full repurchase costs the exact original sale proceeds');
assert.equal(character.gold,73);
assert.deepEqual(stored[0].gems, recorded.item.gems);
assert.equal(recorded.remainingCount,0);

const stackLedger = Object.create(null), gem = {type:'gem',gem:'ruby',tier:4,count:5,locked:true,uid:'gem-stack'};
const stack = recordBuybackSale(stackLedger,'gems',gem,103,5);
assert.equal(stack.item.count,5);
assert.equal(buybackQuote(stack,2).price,41,'partial price uses proportional rounding and retains the exact remainder');
const gemStore=[]; const gemBuyer={gold:103};
const first = completeBuyback(stack,gemBuyer,2,{canStore:()=>true,store:(item)=>{gemStore.push(item);return true;}});
assert.equal(first.item.count,2);
assert.equal(first.price,41);
assert.equal(stack.remainingCount,3);
assert.equal(stack.remainingGold,62);
const last = completeBuyback(stack,gemBuyer,3,{canStore:()=>true,store:(item)=>{gemStore.push(item);return true;}});
assert.equal(last.price,62);
assert.equal(gemBuyer.gold,0,'successive partial purchases sum exactly to the original proceeds');
assert.equal(stack.remainingCount,0);
assert.ok(gemStore.every((item)=>item.locked&&item.gem==='ruby'&&item.tier===4),'stack properties persist across partial repurchases');

console.log('Vendor buyback tests passed: exact proceeds, isolated ledgers, immutable item snapshots, safe transaction failures, and partial stack repurchases.');
