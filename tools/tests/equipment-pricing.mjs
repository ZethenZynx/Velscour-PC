import assert from 'node:assert/strict';
import { EQUIPMENT_TIERS, itemValue, itemVendorSellPrice, makeGem } from '../../src/data/items.js';
import { GLYPHWORDS } from '../../src/data/relics.js';
import { completeBuyback, recordBuybackSale } from '../../src/game/vendor-buyback.mjs';

function armor(overrides = {}) {
  return {
    uid:'pricing-test', type:'gear', slot:'body', base:'body', equipmentTier:9, rarity:9, tier:9, ilvl:100,
    armor:900, upg:0, affixes:[{s:'str',v:18},{s:'life',v:140}], enchant:[], gems:[], sockets:0, maxSockets:6,
    ...overrides,
  };
}

const lowRoll = armor();
const highRoll = armor({ affixes:[{s:'str',v:34},{s:'life',v:310}] });
assert.ok(itemValue(highRoll) > itemValue(lowRoll), 'stronger attribute and life rolls increase value');
assert.ok(itemValue(armor({armor:990})) > itemValue(lowRoll), 'a better armor roll increases value');

const openSockets = armor({ sockets:3 });
assert.ok(itemValue(openSockets) > itemValue(lowRoll), 'unlocked sockets increase value');
const socketed = armor({ sockets:3, gems:[makeGem('ruby',5),makeGem('sapphire',5),makeGem('emerald',5)] });
assert.ok(itemValue(socketed) > itemValue(openSockets), 'socketed gem properties increase value');
assert.ok(itemValue(armor({ relic:'cov', cset:'ashen_templar' })) > itemValue(lowRoll), 'Covenant identity adds a restrained premium');
assert.ok(itemValue(armor({ legendary:'vamp', slot:'trinket', base:'trinket', armor:0, equipmentTier:9, rarity:9 })) > itemValue(armor({ slot:'trinket', base:'trinket', armor:0, equipmentTier:9, rarity:9 })), 'legendary powers increase value');
assert.ok(itemValue(armor({ slot:'ring', armor:0, aug:[{id:'multiply',sk:'paladin.1.0',pow:2}] })) > itemValue(armor({ slot:'ring', armor:0, aug:[{id:'multiply',sk:'paladin.1.0',pow:0.5}] })), 'stronger skill modifiers increase value');

const kindle = GLYPHWORDS.find((word) => word.id === 'kindle');
const glyphItem = { ...armor({ slot:'weapon', base:'sword', equipmentTier:0, rarity:0, tier:0, ilvl:1, armor:0, dmg:[10,12], sockets:kindle.sig.length,
  gems:kindle.sig.map((tier) => ({type:'gem',gem:'sig',tier,count:1})) }) };
const plainGlyphBase = { ...glyphItem, gems:glyphItem.gems.map((gem) => ({...gem,tier:gem.tier === 0 ? 1 : 0})) };
assert.ok(itemValue(glyphItem) > itemValue(plainGlyphBase), 'a completed Glyphword is valued above its uncompleted base');

const tierPrices = EQUIPMENT_TIERS.map((tier) => itemValue(armor({ equipmentTier:tier.id, rarity:tier.id })));
assert.ok(tierPrices.every((price, index) => index === 0 || price > tierPrices[index - 1]), 'all twenty tiers progress in value at the level cap');

const marketItem = armor();
const baseValue = itemValue(marketItem);
const discountedBuy = Math.ceil(baseValue * 0.6);
assert.ok(itemVendorSellPrice(marketItem,{sellBonusPct:500,buyDiscountPct:40}) < discountedBuy,
  'gear resale remains below its discounted vendor purchase price even with high sell bonuses');

const ledger=Object.create(null), sold=recordBuybackSale(ledger,'armor',marketItem,37);
const buyer={gold:37}, stored=[];
const repurchase=completeBuyback(sold,buyer,1,{canStore:()=>true,store:(item)=>{stored.push(item);return true;}});
assert.equal(repurchase.price,37,'buyback uses the original sale proceeds, not its recalculated item value');
assert.equal(itemVendorSellPrice(stored[0],{sellBonusPct:500,buyDiscountPct:40}),36,
  'repurchased equipment cannot be resold for a profit if pricing modifiers later change');

console.log('Equipment pricing tests passed: rolled properties, sockets, gems, Glyphwords, Covenant/legendary premiums, Tier 1-20 progression, and resale protection.');
