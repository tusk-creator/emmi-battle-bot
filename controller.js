
const P={"draft": ["apc", "mbt", "mbt"], "split": 1, "lateCentre": 0, "hpW": 14, "back": 14, "retreat": 0.35, "kite": 0, "halt": {"mbt": 22, "apc": 13, "scout": 16, "missile": 30, "artillery": 0, "engineer": 6, "drone": 0}, "fire": {"mbt": 0.75, "apc": 0.9, "scout": 0.9, "missile": 0.95, "artillery": 0.95, "engineer": 0.9}, "steady": 200, "closeFire": 7, "lead": 0.8, "aimTol": 1.0, "los": 1, "assignMode": 0, "earlyFlank": 0, "slotScale": 1, "roam": 0, "rotate": 0, "pathMode": 3};
const FP=65536;
let H=null,fields=[],mem=new Map(),unblock=new Map();
function passable(x,y){if(x<0||y<0||x>=H.map.width||y>=H.map.height)return false;const c=H.map.terrain[y*H.map.width+x];const ts=H.rules.terrainSpeed;if(ts&&ts[c]!==undefined)return ts[c]>0;return c!==2&&c!==4&&c!==6&&c!==8;}
function fieldFor(obj){const W=H.map.width,N=W*H.map.height;const dist=new Float64Array(N).fill(1e18);const sx=Math.floor(obj.x/FP),sy=Math.floor(obj.y/FP);let seed=-1;
outer:for(let r=0;r<10;r++)for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){if(passable(sx+dx,sy+dy)){seed=(sy+dy)*W+sx+dx;break outer;}}
const parent=new Int32Array(N).fill(-1);if(seed<0)return{dist,parent};dist[seed]=0;const q=[seed];let head=0;const ts=H.rules.terrainSpeed||[];
while(head<q.length){const cur=q[head++],cx=cur%W,cy=(cur/W)|0;for(let d=0;d<4;d++){const nx=cx+[1,-1,0,0][d],ny=cy+[0,0,1,-1][d];if(!passable(nx,ny))continue;const ni=ny*W+nx,c=H.map.terrain[ni];const sp=ts[c]>0?ts[c]:1;const nd=dist[cur]+1/Math.max(0.2,sp);if(nd<dist[ni]-1e-9){dist[ni]=nd;parent[ni]=cur;q.push(ni);}}}return{dist,parent};}
function angDiff(a,b){let d=(a-b)%4096;if(d>2048)d-=4096;if(d<-2048)d+=4096;return d;}
function steerTo(u,tx,ty){const want=Math.atan2(ty-u.y,tx-u.x)*4096/(2*Math.PI);const d=angDiff(want,u.heading);const tr=(H.rules.units[u.kind]||{}).turnRate||34;return{steer:Math.max(-FP,Math.min(FP,Math.round(d/tr*FP))),diff:Math.abs(d)};}
function allyInLane(u,tx,ty,units){for(const a of units){if(!a.alive||a.id===u.id||a.kind==='drone')continue;const vx=tx-u.x,vy=ty-u.y,L2=vx*vx+vy*vy||1;let t=((a.x-u.x)*vx+(a.y-u.y)*vy)/L2;if(t<0.08||t>0.92)continue;const px=u.x+vx*t-a.x,py=u.y+vy*t-a.y;if(px*px+py*py<(1.7*FP)*(1.7*FP))return true;}return false;}
function losClear(u,tx,ty){ // sample tiles: building(8) blocks, forest(3?) count
 const steps=Math.max(2,Math.floor(Math.hypot(tx-u.x,ty-u.y)/FP*2));let forest=0;
 for(let i=1;i<steps;i++){const t=i/steps;const x=Math.floor((u.x+(tx-u.x)*t)/FP),y=Math.floor((u.y+(ty-u.y)*t)/FP);
  if(x<0||y<0||x>=H.map.width||y>=H.map.height)continue;const c=H.map.terrain[y*H.map.width+x];
  if(c===8)return false; if(c===1)forest++;}
 return forest<6;}
globalThis.controller={
 draft(h){return P.draft.slice();},
 hello(h){H=h;mem=new Map();unblock=new Map();fields=h.objectives.map(fieldFor);},
 tick(o){if(!H)return{units:[]};
  const units=o.units.filter(u=>u.alive);
  for(const c of o.contacts)mem.set(c.id,{...c,seen:o.tick});
  for(const[id,m]of mem)if(o.tick-m.seen>100)mem.delete(id);
  const contacts=[...mem.values()];
  const objs=H.objectives.map((ob,i)=>({...ob,i,state:o.objectives[i]?o.objectives[i].state:'empty',owner:o.objectives[i]?o.objectives[i].owner:null}));
  const centre=[...objs].sort((a,b)=>b.weight-a.weight)[0];
  const flanks=objs.filter(x=>x.i!==centre.i);
  // focus target: shared, low hp + close to squad centroid + dangerous kind
  let cx=0,cy=0;units.forEach(u=>{cx+=u.x;cy+=u.y;});if(units.length){cx/=units.length;cy/=units.length;}
  let focus=null,fs=1e18;
  for(const c of contacts){if(o.tick-c.seen>3)continue;const d=Math.hypot(c.x-cx,c.y-cy)/FP;
   const danger={mbt:0,missile:2,artillery:4,apc:6,scout:8,engineer:10,drone:14}[c.kind]??8;
   const s=d+P.hpW*(c.hpFrac/FP)+danger; if(s<fs){fs=s;focus=c;}}
  // assignment
  const assign=new Map();
  const sorted=[...units].sort((a,b)=>((H.rules.units[b.kind]||{}).maxSpeed||0)-((H.rules.units[a.kind]||{}).maxSpeed||0));
  const heavies=units.filter(u=>u.kind==='mbt'||u.kind==='missile'||u.kind==='artillery');
  const lights=units.filter(u=>!(u.kind==='mbt'||u.kind==='missile'||u.kind==='artillery'));
  if(P.split===0){units.forEach(u=>assign.set(u.id,centre));}
  else{
   // lights: one per flank (nearest), rest centre; heavies centre (artillery/missile stay back handled below)
   const usedFlank=new Set();
   let lightOrder=lights;
   if(P.assignMode===1) lightOrder=[...lights].sort((a,b)=>((H.rules.units[b.kind]||{}).maxSpeed||0)-((H.rules.units[a.kind]||{}).maxSpeed||0));
   if(P.assignMode===2) lightOrder=[...lights].sort((a,b)=>(a.kind==='apc'?1:0)-(b.kind==='apc'?1:0));
   lightOrder.forEach((u,idx)=>{
     let dest=centre;
     if(idx<flanks.length && P.split>=1){
       const cand=flanks.filter(f=>!usedFlank.has(f.i)).sort((a,b)=>Math.hypot(a.x-u.x,a.y-u.y)-Math.hypot(b.x-u.x,b.y-u.y))[0];
       if(cand){dest=cand;usedFlank.add(cand.i);}
     }
     // late game: if flank owned & centre not ours, come centre
     if(P.rotate && o.tick>P.rotate){ if(idx<flanks.length) dest=centre; else if(idx-2<flanks.length) dest=flanks[idx-2]; }
     if(P.roam && idx>=2+P.roam && o.tick>700){const bad=flanks.filter(f=>f.owner!==o.side);if(bad.length)dest=bad.sort((a,b)=>Math.hypot(a.x-u.x,a.y-u.y)-Math.hypot(b.x-u.x,b.y-u.y))[0];}
     if(P.earlyFlank && o.tick<P.earlyFlank && dest===centre && flanks.length) dest=flanks[idx%flanks.length];
     if(P.lateCentre && o.tick>P.lateCentre && centre.owner!==o.side) dest=centre;
     assign.set(u.id,dest);
   });
   heavies.forEach(u=>assign.set(u.id,centre));
   if(P.split>=2 && heavies.length>=2 && lights.length<flanks.length){
     // one heavy takes uncovered flank early
     const unc=flanks.filter(f=>!usedFlank.has(f.i));
     if(unc.length && o.tick<1400) assign.set(heavies[heavies.length-1].id,unc[0]);
   }
  }
  const orders=[];const slotOf=new Map();units.forEach((u,i)=>slotOf.set(u.id,i));
  for(const u of o.units){if(!u.alive)continue;
   const rules=H.rules.units[u.kind]||{};const gun=rules.gun||{};const range=gun.maxRange||18*FP;
   let tgt=focus;
   if(!tgt){let td=1e18;for(const c of contacts){const d=Math.hypot(c.x-u.x,c.y-u.y);if(d<td){td=d;tgt=c;}}}
   const tgtDist=tgt?Math.hypot(tgt.x-u.x,tgt.y-u.y):1e18;
   const fresh=tgt&&o.tick-tgt.seen<=2;
   const dest=assign.get(u.id)||centre;
   const slot=slotOf.get(u.id)||0;
   const offs=[[0,0],[3.5,2],[-3.5,2],[2.5,-3.5],[-2.5,-3.5]].map(o=>[o[0]*P.slotScale,o[1]*P.slotScale]);
   const off=offs[slot%offs.length];
   let gx=dest.x+off[0]*FP,gy=dest.y+off[1]*FP;
   // backline kinds hold offset toward own spawn side of centre
   if(u.kind==='artillery'||u.kind==='missile'){gx=dest.x+(o.side?P.back:-P.back)*FP;gy=dest.y+off[1]*FP;}
   const W=H.map.width,fd=fields[dest.i],f=fd.dist;
   const ux=Math.floor(u.x/FP),uy=Math.floor(u.y/FP);
   let wx=gx,wy=gy,best=f[uy*W+ux];
   if(P.pathMode){
     let cur=uy*W+ux,steps=0;
     while(fd.parent[cur]>=0&&steps<P.pathMode){cur=fd.parent[cur];steps++;}
     if(steps>0){wx=(cur%W+0.5)*FP;wy=(((cur/W)|0)+0.5)*FP;}
     // final approach: aim slot directly when close to objective
     if(Math.hypot(dest.x-u.x,dest.y-u.y)<7*FP){wx=gx;wy=gy;}
   }else{
   for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const nx=ux+dx,ny=uy+dy;if(!passable(nx,ny))continue;const v=f[ny*W+nx]+Math.hypot(dx,dy)*0.01;if(v<best){best=v;wx=(nx+0.5)*FP;wy=(ny+0.5)*FP;}}
   }
   const distObj=Math.hypot(dest.x-u.x,dest.y-u.y);
   const inObj=distObj<(dest.radius||4*FP)*0.95;
   let tx=wx,ty=wy,throttle=FP;
   const haltRange=(P.halt[u.kind]??10)*FP;
   if(inObj){
     if(Math.hypot(gx-u.x,gy-u.y)>1.8*FP){tx=gx;ty=gy;}else throttle=0;
   } else if(fresh&&tgtDist<haltRange&&u.kind!=='drone'){
     throttle=0;tx=tgt.x;ty=tgt.y; // face threat, front armor
   }
   // retreat badly hurt light units from close enemy
   if(P.retreat>0&&fresh&&tgtDist<8*FP&&u.hp<u.maxHp*P.retreat&&u.kind!=='mbt'){tx=u.x*2-tgt.x;ty=u.y*2-tgt.y;throttle=FP;}
   // kite: mbt too close to enemy mbt/apc -> reverse away while keeping aim (throttle negative handled via steer flip)
   let reverse=false;
   if(P.kite>0&&fresh&&u.kind==='mbt'&&tgtDist<P.kite*FP&&(tgt.kind==='mbt'||tgt.kind==='apc')&&inObj===false){reverse=true;}
   for(const inc of(o.incoming||[])){if(Math.hypot(inc.x-u.x,inc.y-u.y)<5*FP&&inc.ticks<30){tx=u.x+(u.y-inc.y);ty=u.y-(u.x-inc.x);throttle=FP;reverse=false;}}
   const ub=unblock.get(u.id)||0;
   if(u.blocked&&o.tick>ub)unblock.set(u.id,o.tick+14);
   let order={id:u.id};
   if(o.tick<(unblock.get(u.id)||0)&&u.blocked){order.throttle=-FP;order.steer=(slot%2?FP:-FP);}
   else{
     const s=steerTo(u,tx,ty);order.steer=s.steer;
     order.throttle=throttle===0?0:(s.diff>700?Math.round(FP*0.35):FP);
     if(reverse){order.throttle=-FP;}
     if(!o.canMove){delete order.throttle;delete order.steer;}
   }
   // missile lock
   if(u.kind==='missile'&&tgt){order.target=tgt.id;}
   const fireFrac=P.fire[u.kind]??0.85;
   const steady=Math.abs(u.speed||0)<P.steady||tgtDist<P.closeFire*FP;
   const minR=gun.minRange||0;
   if(fresh&&tgtDist<range*fireFrac&&tgtDist>minR&&u.reload<=0&&u.ammo!==0&&steady&&u.kind!=='drone'){
     const shell=gun.shellSpeed||2.5*FP;
     const lead=Math.min(28,tgtDist/Math.max(1,shell))*P.lead;
     const vx=Math.cos(tgt.heading*2*Math.PI/4096)*(tgt.speed||0);
     const vy=Math.sin(tgt.heading*2*Math.PI/4096)*(tgt.speed||0);
     const ax=Math.round(tgt.x+vx*lead),ay=Math.round(tgt.y+vy*lead);
     order.aimAt=[ax,ay];
     const wantA=Math.atan2(ay-u.y,ax-u.x)*4096/(2*Math.PI);
     const aimed=Math.abs(angDiff(wantA,u.turret))<=Math.max(16,(gun.aimTolerance||50)*P.aimTol);
     const los=!P.los||u.kind==='artillery'||u.kind==='missile'||losClear(u,ax,ay);
     if(aimed&&los&&!allyInLane(u,ax,ay,units))order.fire=true;
   }else if(tgt&&tgtDist<range*1.25){order.aimAt=[Math.round(tgt.x),Math.round(tgt.y)];}
   orders.push(order);
  }
  return{units:orders};
 }};
