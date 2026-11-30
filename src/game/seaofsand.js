// A Sea of Sand run chains three ordinary overworld scenarios through a
// single cliff maze. The established scenario engines still own each beat.
import { createOverworldScenario, WILD_SCENARIOS, wildScenario } from './overworld.js';
import { makeMonster } from './monster.js';
import { SAND_BOSSES } from '../data/seaofsand.js';
import { GroundItem, groundDropEquipmentTierCap } from './loot.js';
import { rollSandScenarioRewards } from './sandrewards.js';
import { EQUIPMENT_TIERS } from '../data/items.js';
import { depthLevel } from '../data/depth.js';
import { G } from '../state.js';
import { UI } from '../ui/ui.js';

export function createSeaOfSandScenario(world, gen, biome, onSuccess) {
  const c=G.char, key=String(world.depth), runs=c.seaOfSandRuns||(c.seaOfSandRuns={});
  const record=runs[key]||(runs[key]={seed:gen.seed,completed:0,rewarded:0});
  const sites=gen.scenarioSites||[gen.shrine],total=sites.length;
  let beat=Math.min(total,Math.max(record.completed||0,record.rewarded||0)),current=null;
  const run={id:'sea_of_sand',active:false,completed:false,failed:false,phase:'areas',guardian:null,
    get beat(){return beat;},get total(){return total;},get current(){return current;},
    get title(){return run.phase==='guardian'?'The Sand Guardian':current?.title||'Sea of Sand';},
    get shrine(){return current?.shrine;},get type(){return current?.type;},
    get markers(){return current?.markers||[];},get route(){return current?.route||[];},
    get stage(){return current?.stage||0;},get escort(){return current?.escort||null;},
    get routeIndex(){return current?.routeIndex||0;},
    get objective(){return run.guardian&&!run.guardian.dead?{x:run.guardian.x,y:run.guardian.y,reach:1.5}:current?.objective;},
    get hud(){
      if(run.phase==='guardian')return {title:'The Sand Guardian',beat:total,total,timer:'',progress:run.guardian?.dead?'Guardian defeated':'Defeat the guardian'};
      if(!current)return {title:'Sea of Sand',beat,total,timer:'',progress:beat>=total?'All areas secured':'Preparing next area'};
      const timer=current.timer>0?`${Math.max(0,Math.ceil(current.timer-current.seconds))}s`:'';
      let progress='';
      if(current.failed)progress='Failed — return to the shrine to retry';
      else if(current.goal>0){
        const done=current.kills>0?current.kills:Math.max(0,current.goal-(current.remaining||current.goal));
        progress=`Objectives ${Math.min(current.goal,done)}/${current.goal}`;
      } else progress=`Stage ${current.stage||0}`;
      return {title:current.title,beat:Math.min(total,beat+1),total,timer,progress};
    },
    update(dt){
      if(run.phase==='guardian'){
        if(run.guardian?.dead&&!run.completed){run.active=false;run.completed=true;run.phase='complete';UI.centerMsg('THE SEA OF SAND IS WON','The guardian falls and the exit opens',3.5);if(onSuccess)onSuccess(run);}
        return;
      }
      if(current){current.update(dt);if(run.phase!=='guardian')run.active=current.active;}
    },
  };
  const finishRun=()=>{
    if(run.phase==='guardian'||run.completed)return;
    run.active=true;run.phase='guardian';
    const [,name,arch]=SAND_BOSSES[Math.abs((world.depth||1)+gen.seed)%SAND_BOSSES.length];
    let [x,y]=gen.exit;
    if(!world.map.walkable(x,y))[x,y]=world.map.randomNear(sites[0][0],sites[0][1],5);
    const guardian=makeMonster(world,arch,biome,depthLevel(world.depth)+2,'boss',x,y);
    guardian.name=name;guardian.awake=true;guardian.hunter=true;
    world.add(guardian);world.boss=guardian;run.guardian=guardian;
    UI.centerMsg(name.toUpperCase(),'Guardian of the Sea of Sand',3.2);
    UI.log(`The surface route is complete. Defeat ${name} to open the exit.`, '#ffe2a0');
  };
  const reward=(index)=>{
    if(index<record.rewarded)return;
    const {items,bonusTier6Chance}=rollSandScenarioRewards(index,depthLevel(world.depth)+2,Math.random,c?.level??depthLevel(world.depth)+2,groundDropEquipmentTierCap(world.depth));
    world.addLoot(new GroundItem(sites[index][0],sites[index][1], 'item',{item:items[0]}));
    if(items[1]){
      world.addLoot(new GroundItem(sites[index][0]+.45,sites[index][1], 'item',{item:items[1]}));
      UI.log(`The route yielded a Tier 6 weapon (${Math.round(bonusTier6Chance*100)}% scenario chance).`,'#ff536e');
    }
    record.rewarded=index+1;
    UI.log(`Sea of Sand reward ${index+1}/${total}: guaranteed ${EQUIPMENT_TIERS[items[0].equipmentTier].name} gear.`,'#ffb044');
  };
  const beginBeat=(index,chained=false)=>{
    if(index>=total){finishRun();return;}
    beat=index;run.active=true;run.completed=false;
    const p=sites[index],subgen={...gen,scenarioId:wildScenario(Math.max(0,WILD_SCENARIOS.indexOf(gen.scenarioId))+index*7),shrine:p,
      sites:Array.from({length:9},(_,i)=>{const a=i*Math.PI*2/8;return [p[0]+Math.cos(a)*7,p[1]+Math.sin(a)*6];})};
    const originalSite=subgen.sites;
    // Scenario beats use the generated ring around their own landmark rather
    // than the forest's single central shrine.
    current=createOverworldScenario(world,{...subgen,sites:originalSite},biome,()=>{
      reward(index);
      record.completed=Math.max(record.completed||0,index+1);
      UI.refresh();
      if(index+1<total){
        UI.centerMsg(`AREA ${index+1} SECURED`,`Area ${index+2} is already under way — its foes are coming`,2.4);
        beginBeat(index+1,true);
      } else finishRun();
      if(G.game?.autosave)G.game.autosave();
    });
    // A chained area starts at once: its foes hunt the hero, and the timer allows for the walk to its landmark.
    if(chained){
      current.start();
      const pl=world.player;
      if(pl&&current.timer>0)current.timer+=Math.hypot(p[0]-pl.x,p[1]-pl.y)/3;
    }
  };
  if(beat>=total){finishRun();}
  else beginBeat(beat);
  return run;
}
