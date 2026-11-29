import { awardPresentation } from '../data/endgame-award-presentation.js';
import { cancelEndgameAwardRevealSounds, playEndgameAwardRevealSound } from '../core/audio.js';

const active = new Set();
let raf = 0;
const reducedMotion = () => !!(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

function drawEffect(canvas, config, elapsed, idle = false) {
  const ctx = canvas?.getContext?.('2d');
  if (!ctx) return;
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.max(1, Math.round(rect.width * (devicePixelRatio || 1)));
  canvas.height = Math.max(1, Math.round(rect.height * (devicePixelRatio || 1)));
  ctx.setTransform(devicePixelRatio || 1,0,0,devicePixelRatio || 1,0,0);
  ctx.clearRect(0,0,rect.width,rect.height);
  const cx = rect.width/2, cy = rect.height/2, min = Math.min(rect.width,rect.height);
  const style = config.reveal || config, effect = String(style.effect || ''), seed = Number(style.seed) || 1;
  const p = idle ? (elapsed / Math.max(1800, Number(config.idleEffect?.periodMs) || 4200)) % 1 : Math.min(1,elapsed / Math.max(1, Number(style.durationMs) || 600));
  const strength = idle ? Number(config.idleEffect?.strength || 0.1) : Number(style.intensity || 0.6) * (1-p) * (p < 0.15 ? p/0.15 : 1);
  const primary = idle ? config.idleEffect?.color || style.color : style.color || '#e9c878';
  const secondary = idle ? config.idleEffect?.secondary || style.secondary : style.secondary || '#f5e6b7';
  const hashUnit = (i) => ((Math.imul(i + (seed & 0xffff), 2654435761) >>> 0) % 10000) / 10000;
  const count = idle ? 5 : Math.max(6, Math.min(25, Number(style.particles) || 10));
  ctx.save(); ctx.lineCap='round'; ctx.lineJoin='round'; ctx.globalCompositeOperation='lighter';
  if (/forging-sparks/.test(effect)) {
    ctx.strokeStyle=primary; ctx.lineWidth=Math.max(1,min*.012); ctx.globalAlpha=.75*strength;
    for(let i=0;i<count;i++){const x=cx+(hashUnit(i)-.5)*min*.55,y=cy+min*(.24-p*.48)+hashUnit(i+7)*min*.2;ctx.beginPath();ctx.moveTo(x,y+min*.05);ctx.lineTo(x+(hashUnit(i+13)-.5)*min*.08,y-min*.02);ctx.stroke();}
  } else if (/crystal-sparkle|refracted-light|prismatic-burst|crimson-refraction|crystalline-prism/.test(effect)) {
    ctx.strokeStyle=primary; ctx.lineWidth=Math.max(1,min*.012); ctx.globalAlpha=.8*strength;
    for(let i=0;i<count;i++){const a=(i/count)*Math.PI*2+p*.5,r=min*(.12+.24*p),x=cx+Math.cos(a)*r,y=cy+Math.sin(a)*r;ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(x,y);ctx.lineTo(x-Math.cos(a+.18)*min*.07,y-Math.sin(a+.18)*min*.07);ctx.stroke();}
  } else if (/stone-fragments/.test(effect)) {
    ctx.fillStyle=primary; ctx.strokeStyle=secondary; ctx.lineWidth=1; ctx.globalAlpha=.75*strength;
    for(let i=0;i<count;i++){const x=cx+(hashUnit(i)-.5)*min*.65,y=cy+(hashUnit(i+9)-.5)*min*.5,r=min*(.025+hashUnit(i+21)*.035),a=hashUnit(i+37)*Math.PI;ctx.beginPath();ctx.moveTo(x+Math.cos(a)*r,y+Math.sin(a)*r);ctx.lineTo(x+Math.cos(a+2.2)*r,y+Math.sin(a+2.2)*r);ctx.lineTo(x+Math.cos(a+4.2)*r,y+Math.sin(a+4.2)*r);ctx.closePath();ctx.fill();ctx.stroke();}
  } else if (/glowing-crest|royal-rays|golden-particles|radiant-light|expanding-aura/.test(effect)) {
    ctx.strokeStyle=primary; ctx.lineWidth=Math.max(1,min*.014); ctx.globalAlpha=.65*strength;
    const radius=min*(.14+.2*p);ctx.beginPath();ctx.arc(cx,cy,radius,0,Math.PI*2);ctx.stroke();
    for(let i=0;i<12;i++){const a=i*Math.PI/6+p*.08,r0=min*.24,r1=min*(.34+.04*Math.sin(i+p*5));ctx.beginPath();ctx.moveTo(cx+Math.cos(a)*r0,cy+Math.sin(a)*r0);ctx.lineTo(cx+Math.cos(a)*r1,cy+Math.sin(a)*r1);ctx.stroke();}
  } else if (/lightning-trails/.test(effect)) {
    ctx.strokeStyle=primary; ctx.lineWidth=Math.max(1.5,min*.02); ctx.globalAlpha=.8*strength;
    for(let i=0;i<4;i++){const x=cx+(i-1.5)*min*.13,y0=cy+min*.32,y1=cy-min*.32,drift=(hashUnit(i)-.5)*min*.09;ctx.beginPath();ctx.moveTo(x-drift,y0);ctx.lineTo(x+drift,y0-min*.16);ctx.lineTo(x-drift,y0-min*.29);ctx.lineTo(x+drift,y1);ctx.stroke();}
  } else if (/crescent|arcane-runes|floating-glyphs|temporal-distortion|ancient-seal|rune|seal|ward|fate-thread/.test(effect)) {
    ctx.strokeStyle=primary; ctx.lineWidth=Math.max(1,min*0.018); ctx.globalAlpha=0.8*strength;
    const a0=-Math.PI*0.8+p*0.8, r=min*(0.2+0.24*p);
    ctx.beginPath(); ctx.arc(cx,cy,r,a0,a0+Math.PI*1.3); ctx.stroke();
    for(let i=0;i<3;i++){ const a=a0+i*0.88; const x=cx+Math.cos(a)*r,y=cy+Math.sin(a)*r; ctx.beginPath(); ctx.moveTo(x-3,y-3); ctx.lineTo(x+3,y+3); ctx.moveTo(x+3,y-3); ctx.lineTo(x-3,y+3); ctx.stroke(); }
  } else if (/shield-aura/.test(effect)) {
    ctx.strokeStyle=primary; ctx.lineWidth=Math.max(1.5,min*.025); ctx.globalAlpha=.8*strength;
    const w=min*.26,h=min*.34;ctx.beginPath();ctx.moveTo(cx,cy-h);ctx.quadraticCurveTo(cx+w,cy-h*.8,cx+w,cy-h*.15);ctx.quadraticCurveTo(cx+w*.8,cy+h*.55,cx,cy+h);ctx.quadraticCurveTo(cx-w*.8,cy+h*.55,cx-w,cy-h*.15);ctx.quadraticCurveTo(cx-w,cy-h*.8,cx,cy-h);ctx.stroke();
  } else if (/crossing|weapon|projectile|bowstring|blade|lone-warrior/.test(effect)) {
    ctx.globalAlpha=0.75*strength; ctx.lineWidth=Math.max(2,min*0.025); ctx.strokeStyle=primary;
    const spread=min*(0.12+0.28*p); ctx.beginPath(); ctx.moveTo(cx-spread,cy+spread*.62); ctx.lineTo(cx+spread,cy-spread*.62); ctx.moveTo(cx+spread,cy+spread*.62); ctx.lineTo(cx-spread,cy-spread*.62); ctx.stroke();
  } else if (/blast|eruption|flame|fire|storm-eye|apocalypse|shockwave|impact|thunder/.test(effect)) {
    ctx.globalAlpha=0.76*strength; ctx.lineWidth=Math.max(1.3,min*0.018); ctx.strokeStyle=primary;
    for(let ring=0;ring<3;ring++){ const radius=min*(0.12+0.36*((p+ring/3)%1)); ctx.globalAlpha=(1-((p+ring/3)%1))*0.55*strength; ctx.beginPath(); ctx.arc(cx,cy,radius,0,Math.PI*2); ctx.stroke(); }
  } else if (/orbit|cosmic|gravity|black-hole|gravity-vortex/.test(effect)) {
    ctx.globalAlpha=0.7*strength; ctx.strokeStyle=secondary; ctx.lineWidth=1.2;
    for(let orbit=0;orbit<3;orbit++){ const a=p*Math.PI*2+orbit*2.1, r=min*(0.2+orbit*0.06); const x=cx+Math.cos(a)*r,y=cy+Math.sin(a)*r*.55; ctx.beginPath(); ctx.ellipse(cx,cy,r,r*.55,a,0,Math.PI*2); ctx.stroke(); ctx.fillStyle=primary; ctx.beginPath(); ctx.arc(x,y,2.2,0,Math.PI*2); ctx.fill(); }
  } else if (/vine|tree|leaf|feather|wing|bird/.test(effect)) {
    ctx.strokeStyle=primary; ctx.fillStyle=secondary; ctx.lineWidth=1.5; ctx.globalAlpha=0.7*strength;
    ctx.beginPath(); ctx.moveTo(cx,cy+min*.25); ctx.bezierCurveTo(cx-min*.12,cy,cx+min*.1,cy-min*.08,cx,cy-min*.28); ctx.stroke();
    for(let i=0;i<6;i++){ const side=i%2?1:-1, y=cy+min*(.18-i*.065); ctx.beginPath(); ctx.ellipse(cx+side*min*.08,y,min*.065,min*.025,side*.4,0,Math.PI*2); ctx.fill(); }
  } else if (/coin|treasure|chest/.test(effect)) {
    ctx.strokeStyle=primary; ctx.fillStyle=secondary; ctx.lineWidth=1.1; ctx.globalAlpha=.75*strength;
    for(let i=0;i<count;i++){ const x=cx+(hashUnit(i)-.5)*min*.8, y=cy+((p+i/count)%1)*min*.6-min*.3, r=2+hashUnit(i+4)*2; ctx.beginPath(); ctx.ellipse(x,y,r,r*1.35,hashUnit(i+9),0,Math.PI*2); ctx.fill(); ctx.stroke(); }
  } else if (/claw|beast|demon|skull|shadow|mist|necrotic/.test(effect)) {
    ctx.strokeStyle=primary; ctx.lineWidth=Math.max(1.5,min*.022); ctx.globalAlpha=.65*strength;
    for(let i=0;i<3;i++){ const x=cx+(i-1)*min*.12, drift=Math.sin(p*Math.PI*2+i)*min*.05; ctx.beginPath(); ctx.moveTo(x-min*.05,cy+min*.22+drift); ctx.quadraticCurveTo(x,cy,x+min*.06,cy-min*.22+drift); ctx.stroke(); }
  } else {
    ctx.globalAlpha=.72*strength; ctx.strokeStyle=primary; ctx.fillStyle=secondary; ctx.lineWidth=1.3;
    for(let i=0;i<count;i++){ const a=hashUnit(i)*Math.PI*2+p*5, r=min*(.08+((hashUnit(i+17)+p)%1)*.4), x=cx+Math.cos(a)*r, y=cy+Math.sin(a)*r; ctx.beginPath(); ctx.arc(x,y,1+hashUnit(i+29)*2,0,Math.PI*2); ctx.fill(); if(i%4===0){ctx.beginPath();ctx.moveTo(x-3,y);ctx.lineTo(x+3,y);ctx.moveTo(x,y-3);ctx.lineTo(x,y+3);ctx.stroke();} }
  }
  ctx.restore();
}

function tick() {
  raf=0; const now=performance.now();
  for(const item of active){
    if(!item.canvas.isConnected){active.delete(item);continue;}
    const duration=item.idle ? item.config.idleEffect?.periodMs||4200 : item.config.reveal.durationMs;
    const elapsed=now-item.started; drawEffect(item.canvas,item.config,elapsed,item.idle);
    if(!item.idle && elapsed>=duration){
      if(item.config.idleEffect && !reducedMotion()){ item.idle=true; item.started=now; }
      else { active.delete(item); item.canvas.remove(); }
    }
  }
  if(active.size) raf=requestAnimationFrame(tick);
}

function addEffect(card, config) {
  if(reducedMotion() && !config.secret && config.rank<8) return;
  const canvas=document.createElement('canvas');
  canvas.className='endgame-award-vfx'; canvas.setAttribute('aria-hidden','true');
  card.append(canvas); active.add({canvas,config,started:performance.now(),idle:false});
  if(!raf) raf=requestAnimationFrame(tick);
}

export function revealAwardsSequence(grid, awards, { animate = true, onComplete = null } = {}) {
  const cards=[...grid.querySelectorAll('.endgame-award-card')], timers=new Set();
  let next=0, skipped=false, closed=false;
  const finish=()=>{
    if(closed) return;
    skipped=true;
    for(const timer of timers) clearTimeout(timer); timers.clear();
    for(const item of [...active]) if(cards.some((card)=>card.contains(item.canvas))){active.delete(item);item.canvas.remove();}
    cancelEndgameAwardRevealSounds();
    cards.forEach((card)=>{card.classList.add('revealed');card.classList.remove('reveal-pending');card.querySelector('.endgame-award-secret-kicker')?.classList.add('shown');});
    next=cards.length; onComplete?.();
  };
  const revealOne=(index)=>{
    if(closed||skipped) return;
    if(index>=cards.length){onComplete?.();return;}
    const card=cards[index], award=awards[index], config=awardPresentation(award?.id);
    card.classList.add('revealed');card.classList.remove('reveal-pending');
    if(config.secret) card.querySelector('.endgame-award-secret-kicker')?.classList.add('shown');
    addEffect(card,config); playEndgameAwardRevealSound(config.sound,0.78);
    next=index+1;
    const timer=setTimeout(()=>{timers.delete(timer);revealOne(index+1);},275); timers.add(timer);
  };
  const controller={
    skip:finish,
    get complete(){return skipped||next>=cards.length;},
    close(){closed=true;for(const timer of timers)clearTimeout(timer);timers.clear();for(const item of [...active])if(cards.some((card)=>card.contains(item.canvas))){active.delete(item);item.canvas.remove();}cancelEndgameAwardRevealSounds();},
  };
  if(!animate||!cards.length){finish();return controller;}
  revealOne(0); return controller;
}
