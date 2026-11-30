// Scenario-only guaranteed reward rolls, still using the game's item system.
import { rollItem, equipmentTierAtIlvl, EQUIPMENT_TIERS } from '../data/items.js';

// Each beat: Tier 4 or Tier 5 equipment; a bonus Tier 6 weapon chance grows along the route.
// Equipment tiers the item level hasn't unlocked yet step down through equipmentTierAtIlvl.
export function rollSandScenarioRewards(beat, ilvl, random = Math.random, characterLevel = ilvl, maxEquipmentTier = EQUIPMENT_TIERS.length - 1) {
  const slot=beat===0?'weapon':beat===1?'offhand':undefined;
  ilvl=Math.max(1,Math.min(ilvl, characterLevel));
  const items=[rollItem(ilvl,{equipmentTier:equipmentTierAtIlvl(ilvl,random()<0.25?4:3),maxEquipmentTier,slot,base:beat===1?'shield':undefined})];
  const bonusTier6Chance=ilvl>=EQUIPMENT_TIERS[5].minIlvl?Math.min(0.1,(beat+1)*0.02):0;
  if(random()<bonusTier6Chance)items.push(rollItem(ilvl,{equipmentTier:5,maxEquipmentTier,slot:'weapon'}));
  return {items,bonusTier6Chance};
}
