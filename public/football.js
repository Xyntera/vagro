import { Color, Vector3, BufferAttribute, BoxGeometry, DoubleSide, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, Shape, ShapeGeometry } from '/vendor/three.module.js';
import { createMatch, clockText, fullTimeText, botFullTimeText } from '/football-match.js';
import { botStep } from '/football-bot.js';
import { stepBall, kickVelocity, angleDiff, CROSSBAR } from '/football-physics.js';
// Free local practice. Not shared, saved, rewarded or connected to the city score.
export function practiceFields(world,city){
 const sg=(world?.places||[]).filter(p=>p.name==='Sports ground').map(p=>({x:p.x,z:p.z,along:'z',half:7,wide:5,goal:1.8,lift:.2,name:'Sports ground practice'})); /* #71/#72: every city's Sports ground is a real practice pitch */
 if(city!=='kerala')return sg;
 return sg.concat(world?.places||[]).flatMap(p=>p.lift?[p]:p.name?.startsWith('EMS-inspired football ground')?[{x:p.x,z:p.z,along:'z',half:16,wide:11,goal:3,name:'Kozhikode practice'}]:p.name?.startsWith('JLN-inspired stadium')||p.name?.startsWith('Greenfield-inspired stadium')?[{x:p.x,z:p.z,along:'x',half:9,wide:6,goal:1.8,name:p.name.startsWith('JLN')?'Kochi practice':'Thiruvananthapuram practice'}]:[]);
}
// Judge the ball at the goal line, not where a later simulation step ends.
export function footballGoalCrossing(oldU,oldV,u,v,half,mouth){
 const line=Math.sign(u)*(half+.38),delta=u-oldU;
 if(!delta)return false;
 const t=(line-oldU)/delta;
 return t>=0&&t<=1&&Math.abs(oldV+(v-oldV)*t)<mouth-.38;
}
function makeMatchBall() {
 const radius = .38;
 const geometry = new IcosahedronGeometry(radius, 2);
 const corners = new IcosahedronGeometry(radius, 0);
 const points = geometry.attributes.position;
 const colors = [];
 const face = new Color('#efe9d8'), panel = new Color('#17303a');
 const vertex = new Vector3(), corner = new Vector3();
 // The five corner triangles around each original vertex form a dark pentagon.
 for (let i = 0; i < points.count; i += 3) {
   let dark = false;
   for (let j = 0; j < 3 && !dark; j++) {
     vertex.fromBufferAttribute(points, i + j);
     for (let k = 0; k < corners.attributes.position.count; k++) {
       corner.fromBufferAttribute(corners.attributes.position, k);
       if (vertex.distanceToSquared(corner) < 1e-10) { dark = true; break; }
     }
   }
   const color = dark ? panel : face;
   for (let j = 0; j < 3; j++) colors.push(color.r, color.g, color.b);
 }
 corners.dispose();
 geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
 return new Mesh(geometry, new MeshStandardMaterial({vertexColors:true, roughness:.78}));
}
const BOTSPD=2.8,BOTCD=2;
export function createFootball({getWorld,getPlayer,getCity,isPlaying,scene,onMessage,onGoal,onCelebrate,onKick}){
 const panel=document.createElement('section');panel.id='football-practice';panel.hidden=true;panel.setAttribute('aria-label','Local football practice');
 const title=document.createElement('strong'),status=document.createElement('span'),note=document.createElement('small');note.textContent='Walk into the ball to push it, or face the goal and kick nearby. Tap to pass, hold for a harder lofted shot, turn as you kick to curve it. Gold arrow: kick direction. No saved points or shared ball';
 const kick=document.createElement('button');kick.type='button';kick.textContent='Kick ball';kick.setAttribute('aria-label','Kick nearby football in the direction you face');
 const start=document.createElement('button'),reset=document.createElement('button'),stop=document.createElement('button');for(const b of[start,reset,stop])b.type='button';start.textContent='Start practice';reset.textContent='Reset ball';stop.textContent='End practice';const live=document.createElement('span');live.setAttribute('aria-live','polite');live.setAttribute('role','status');live.style.cssText='position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap';let liveKey='';panel.append(title,status,live,note,start,reset,stop,kick);document.body.append(panel);const options=document.createElement('button');options.type='button';options.textContent='Options';options.setAttribute('aria-expanded','false');panel.append(options);let expanded=false;options.onclick=()=>{expanded=!expanded;panel.classList.toggle('expanded',expanded);options.setAttribute('aria-expanded',String(expanded));};
 const gY=(x,z)=>getWorld().groundY(x,z)+(active&&active.lift||0);let celG=0;let keeperOn=false,kg=null,keeperEnd=1,dive=null,diveT=1,saved=0,goals=0;const keeperBtn=document.createElement('button');keeperBtn.type='button';keeperBtn.textContent='Goalkeeper: off';keeperBtn.setAttribute('aria-pressed','false');keeperBtn.hidden=true;panel.append(keeperBtn);const matchBtn=document.createElement('button');matchBtn.type='button';matchBtn.textContent='Play 2-min match';matchBtn.setAttribute('aria-label','Play a timed two minute match against the goalkeeper');matchBtn.hidden=true;panel.append(matchBtn);const botBtn=document.createElement('button');botBtn.type='button';botBtn.textContent='Match vs bot';botBtn.setAttribute('aria-label','Play a timed two minute match against a bot, with a goalkeeper behind it');botBtn.hidden=true;panel.append(botBtn);for(const b of[keeperBtn,matchBtn,botBtn,reset,stop])b.classList.add('fb-extra'); /* #194 phone strip hides these until Options is tapped */let match=createMatch(),matchOn=false,fin=false,lastG=0,lastS=0,botFin=false,botOn=false,botWait=0,bot=null,botGoals=0,botMesh=null;
 let world=null,active=null,ball=null,aim=null,tally=0,x=0,z=0,vx=0,vz=0,lastPlayer=null,renderKey=null,kickWait=0,by=0,vy=0,spin=0,charging=false,chargeT=0,pointerKicked=false,lastDir=null,turnRate=0;const bs={x:0,z:0,y:0,vx:0,vz:0,vy:0,spin:0};
 function killBot(){if(botMesh){botMesh.removeFromParent();botMesh.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});botMesh=null;}bot=null;botOn=false;}
 function goalEnd(sg){const a=active;return a.along==='x'?{x:a.x+sg*a.half,z:a.z}:{x:a.x,z:a.z+sg*a.half};}
 function placeBot(){if(!bot||!active)return;const g=goalEnd(keeperEnd);bot.x=active.along==='x'?active.x+keeperEnd*active.half*.45:active.x;bot.z=active.along==='x'?active.z:active.z+keeperEnd*active.half*.45;bot.cooldown=.7;botWait=1.5;const pp=getPlayer();if(pp&&botOn){pp.x=active.along==='x'?active.x-keeperEnd*3.5:active.x;pp.z=active.along==='x'?active.z:active.z-keeperEnd*3.5;pp.dir=active.along==='x'?keeperEnd*Math.PI/2:(keeperEnd>0?0:Math.PI);}}
 function makeBot(){const g=makeKeeper();let i=0;g.traverse(o=>{if(o.isMesh&&o.material&&(o.material.color.getHexString()==='e8742a')){o.material.color.set('#3b82f6');}});return g;}
 function killKeeper(){if(kg){kg.removeFromParent();kg.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});kg=null;}}
 function makeKeeper(){const g=new Group(),m=c=>new MeshStandardMaterial({color:c,flatShading:true,roughness:.85});const add=(geo,c,x,y,z)=>{const o=new Mesh(geo,m(c));o.position.set(x,y,z);o.castShadow=true;g.add(o);return o;};add(new BoxGeometry(.7,.95,.4),'#e8742a',0,1.15,0);add(new BoxGeometry(.64,.7,.36),'#1c1c22',0,.35,0);add(new IcosahedronGeometry(.27,0),'#e9c9a4',0,1.85,0);add(new BoxGeometry(.2,.8,.2),'#e8742a',-.52,1.25,0).rotation.z=.7;add(new BoxGeometry(.2,.8,.2),'#e8742a',.52,1.25,0).rotation.z=-.7;return g;}
 function setKeeper(on){if(!on){matchOn=false;match.stop();killBot();}keeperOn=on;keeperBtn.textContent='Goalkeeper: '+(on?'on':'off');keeperBtn.setAttribute('aria-pressed',String(on));saved=0;goals=0;dive=null;diveT=1;renderKey=null;if(on&&active&&!kg){kg=makeKeeper();scene().add(kg);}if(!on)killKeeper();}
 keeperBtn.onclick=()=>{if(active){fin=false;setKeeper(!keeperOn);}};matchBtn.onclick=()=>{if(!active||!eligible())return;killBot();setKeeper(true);center();match.start();matchOn=true;fin=false;lastG=lastS=0;renderKey=null;onMessage('Kick off. Two minutes. Local only.');render();};
 botBtn.onclick=()=>{if(!active||!eligible())return;setKeeper(true);killBot();keeperEnd=1;botGoals=0;bot={x:0,z:0,cooldown:.7};botOn=true;botMesh=makeBot();scene().add(botMesh);center();match.start();matchOn=true;fin=false;lastG=lastS=0;renderKey=null;onMessage('Kick off against the bot. Two minutes. Local only.');render();};
 function dispose(){matchOn=false;fin=false;match.stop();killBot();killKeeper();keeperOn=false;keeperBtn.textContent='Goalkeeper: off';keeperBtn.setAttribute('aria-pressed','false');dive=null;if(aim){aim.removeFromParent();aim.geometry.dispose();aim.material.dispose();aim=null;}if(ball){ball.removeFromParent();ball.geometry.dispose();ball.material.dispose();ball=null;}active=null;lastPlayer=null;}
 function center(){placeBot();dive=null;diveT=1;kickWait=0;by=vy=spin=0;x=active.x;z=active.z;vx=vz=0;if(ball)ball.position.set(x,gY(x,z)+.38,z);lastPlayer=null;}
 function eligible(){const p=getPlayer();return isPlaying()&&p&&!p.vkind;}
 function nearby(){const p=getPlayer();if(!p||!eligible())return null;return practiceFields(getWorld(),getCity()).find(f=>Math.abs(p.x-f.x)<(f.along==='x'?f.half:f.wide)+5&&Math.abs(p.z-f.z)<(f.along==='z'?f.half:f.wide)+5);}
 function startPractice(expected){const f=nearby();if(!f||(expected&&(f.name!==expected.name||f.x!==expected.x||f.z!==expected.z)))return false;dispose();world=getWorld();active=f;tally=0;expanded=false;panel.classList.remove('expanded');options.setAttribute('aria-expanded','false');ball=makeMatchBall();ball.castShadow=true;scene().add(ball);const shape=new Shape();shape.moveTo(-.08,0);shape.lineTo(.08,0);shape.lineTo(.08,.8);shape.lineTo(.24,.8);shape.lineTo(0,1.2);shape.lineTo(-.24,.8);shape.lineTo(-.08,.8);shape.closePath();aim=new Mesh(new ShapeGeometry(shape),new MeshBasicMaterial({color:'#ffdc58',side:DoubleSide,depthWrite:false}));aim.name='football-kick-direction';aim.rotation.x=Math.PI/2;scene().add(aim);center();render();return true;}
 start.onclick=()=>startPractice();
 function doKick(ch){const p=getPlayer();if(!active||world!==getWorld()||!eligible()||kickWait>0||Math.hypot(x-p.x,z-p.z)>1.8)return;const k=kickVelocity(ch,p.dir,turnRate);vx=k.vx;vz=k.vz;vy=k.vy;by=Math.max(by,k.vy>0?.01:0);spin=k.spin;kickWait=.35;if(onKick)onKick(ch);renderKey=null;render();}
 function endCharge(fire){if(!charging)return;charging=false;kick.textContent='Kick ball';if(fire){pointerKicked=true;doKick(chargeT);}chargeT=0;}
 kick.onpointerdown=()=>{if(active&&kickWait===0){charging=true;chargeT=0;}};kick.onpointerup=()=>endCharge(true);kick.onpointercancel=()=>endCharge(false);kick.onpointerleave=()=>endCharge(false);
 kick.onclick=()=>{if(pointerKicked){pointerKicked=false;return;}doKick(0);};
 reset.onclick=()=>{if(active&&world===getWorld()&&eligible())center();};stop.onclick=()=>{dispose();render();};
 function ballCue(){const p=getPlayer();if(!active||!p)return '';const dx=x-p.x,dz=z-p.z,d=Math.hypot(dx,dz);if(d<=1.8)return 'Ball in kick range';const angle=Math.atan2(dx,dz)-p.dir,turn=Math.atan2(Math.sin(angle),Math.cos(angle)),direction=Math.abs(turn)>2.35?'behind you':Math.abs(turn)<.65?'ahead':turn>0?'to your left':'to your right';return 'Ball '+Math.round(d)+' game units '+direction;}
 function render(){const near=nearby(),show=active||near,key=JSON.stringify([matchOn&&clockText(match.state.left),fin,botGoals,botOn,show?.name,!!active,tally,ballCue(),active&&Math.hypot(x-getPlayer().x,z-getPlayer().z)<=1.8,kickWait>0,keeperOn,saved,goals]);if(key===renderKey)return;renderKey=key;panel.hidden=!show;panel.classList.toggle('active',!!active);options.hidden=!active;if(!show)return;title.textContent=(active||near).name;status.textContent=active&&matchOn?'Match '+clockText(match.state.left)+' · You '+goals+(botOn?' · Bot '+botGoals:' · Saved '+saved):active&&fin?'Full time · You '+goals+(botGoals||botFin?' · Bot '+botGoals:' · Saved '+saved):active?(keeperOn?'Saved '+saved+' · Goals '+goals:'Goals: '+tally)+' · '+ballCue()+' · local only':'Walk onto the pitch, then start a free solo practice';{const lk=active?[goals,botGoals,saved,fin,matchOn]+'':'';if(lk!==liveKey){liveKey=lk;live.textContent=active&&(matchOn||fin)?(fin?'Full time. ':'')+'You '+goals+(botOn||botFin?', Bot '+botGoals:', Saved '+saved):'';}}kick.hidden=!active;kick.disabled=!active||kickWait>0||Math.hypot(x-getPlayer().x,z-getPlayer().z)>1.8;start.hidden=!!active;keeperBtn.hidden=!active;matchBtn.hidden=!active;botBtn.hidden=!active;matchBtn.textContent=matchOn?'Restart match':'Play 2-min match';reset.hidden=stop.hidden=!active;}
 function tick(dt){
  if(world!==getWorld()){dispose();world=getWorld();}const p=getPlayer();
  if(active&&(!eligible()||Math.abs(p.x-active.x)>(active.along==='x'?active.half:active.wide)+12||Math.abs(p.z-active.z)>(active.along==='z'?active.half:active.wide)+12))dispose();
  if(active){
   dt=Math.min(.05,Math.max(0,dt));kickWait=Math.max(0,kickWait-dt);const moved=lastPlayer?Math.hypot(p.x-lastPlayer.x,p.z-lastPlayer.z):0;lastPlayer={x:p.x,z:p.z};{const td=lastDir===null?0:angleDiff(lastDir,p.dir)/Math.max(dt,.001);turnRate+=(td-turnRate)*Math.min(1,dt*10);lastDir=p.dir;}if(charging){chargeT+=dt;const c=Math.min(100,Math.round(chargeT/.9*100));kick.textContent=chargeT<.09?'Kick ball':'Power '+c+'%';}
   const oldU=active.along==='x'?x-active.x:z-active.z,oldV=active.along==='x'?z-active.z:x-active.x;
   const dx=x-p.x,dz=z-p.z,d=Math.hypot(dx,dz);if(d>.001&&d<.94&&moved>.001&&by<.7){const kick=Math.min(11,3+moved/Math.max(.001,dt)*.8);vx=dx/d*kick;vz=dz/d*kick;x=p.x+dx/d*.95;z=p.z+dz/d*.95;}
   if(botWait>0)botWait=Math.max(0,botWait-dt);if(botOn&&bot&&matchOn&&botWait===0){const a=active,A=goalEnd(keeperEnd),B=goalEnd(-keeperEnd),r=botStep({ball:{x,z,vx,vz},bot,ownGoal:A,targetGoal:B,pitch:{minX:a.x-(a.along==='x'?a.half:a.wide),maxX:a.x+(a.along==='x'?a.half:a.wide),minZ:a.z-(a.along==='z'?a.half:a.wide),maxZ:a.z+(a.along==='z'?a.half:a.wide)},goalHalfWidth:a.goal,speed:BOTSPD},dt,Math.random);bot.x+=r.vx*dt;bot.z+=r.vz*dt;bot.cooldown=r.kick?BOTCD:r.cooldown;if(r.kick&&by<.7){vx=r.kick.vx;vz=r.kick.vz;vy=r.kick.vy;by=Math.max(by,r.kick.vy>0?.01:0);spin=r.kick.spin;}if(botMesh){botMesh.position.set(bot.x,gY(bot.x,bot.z),bot.z);const fx=B.x-bot.x,fz=B.z-bot.z;botMesh.rotation.y=Math.atan2(fx,fz);}}
   bs.x=x;bs.z=z;bs.y=by;bs.vx=vx;bs.vz=vz;bs.vy=vy;bs.spin=spin;stepBall(bs,dt);x=bs.x;z=bs.z;by=bs.y;vx=bs.vx;vz=bs.vz;vy=bs.vy;spin=bs.spin;
   if(botOn&&matchOn){const bu=active.along==='x'?x-active.x:z-active.z,bv=active.along==='x'?z-active.z:x-active.x;if(Math.sign(bu)===-keeperEnd&&Math.abs(bu)>active.half+.38&&by<CROSSBAR&&footballGoalCrossing(oldU,oldV,bu,bv,active.half,active.goal)){botGoals++;onCelebrate?.({...active},Math.sign(bu));onMessage('Bot scores. Ball back at the centre.');center();}}
   const u=active.along==='x'?x-active.x:z-active.z,v=active.along==='x'?z-active.z:x-active.x;
   if(Math.abs(u)>active.half+.38){if(by<CROSSBAR&&footballGoalCrossing(oldU,oldV,u,v,active.half,active.goal)){if(keeperOn){const line=Math.sign(u)*(active.half+.38),tt=(line-oldU)/(u-oldU),vc=oldV+(v-oldV)*tt,off=Math.sign(u)===keeperEnd&&dive!==null?dive*active.goal*.62*Math.min(1,diveT):0,block=Math.sign(u)===keeperEnd&&Math.abs(vc-off)<active.goal*.33;if(block){saved++;onMessage('Saved! Practice only.');}else{goals++;onMessage('Goal! Practice only.');}center();}else{tally++;onGoal?.({...active});onCelebrate?.({...active},Math.sign(u));onMessage('Goal! Local practice only. Ball back at the centre.');center();}}else{onMessage(by>=CROSSBAR?'Over the bar. Ball back at the centre.':'Out of play. Ball back at the centre.');center();}}
   else if(Math.abs(v)>active.wide-.38){if(active.along==='x'){z=active.z+Math.sign(v)*(active.wide-.38);vz*=-.6;}else{x=active.x+Math.sign(v)*(active.wide-.38);vx*=-.6;}}
   if(goals<celG)celG=goals;if(goals>celG){celG=goals;onCelebrate?.({...active},Math.sign(u));}
   if(matchOn){match.tick(dt);while(lastG<goals){match.goal();lastG++;}while(lastS<saved){match.save();lastS++;}if(match.state.over){matchOn=false;fin=true;botFin=botOn;onMessage(botOn?botFullTimeText(goals,botGoals):fullTimeText(goals,saved));killBot();}}
   aim.visible=kickWait===0&&Math.hypot(x-p.x,z-p.z)<=1.8;if(aim.visible){aim.position.set(x+Math.sin(p.dir)*.55,Math.max(.76,gY(x,z)+.14),z+Math.cos(p.dir)*.55);aim.rotation.set(Math.PI/2,0,-p.dir);}
   if(keeperOn&&kg){const along=active.along==='x'?vx:vz,face=active.along==='x'?Math.sin(p.dir):Math.cos(p.dir);if(!botOn&&dive===null&&Math.abs(along)<.5&&Math.hypot(x-p.x,z-p.z)<=1.8&&Math.abs(face)>.2)keeperEnd=Math.sign(face);if(dive===null&&along*keeperEnd>5){dive=[-1,0,1][Math.floor(Math.random()*3)];diveT=0;}diveT=Math.min(1,diveT+dt*2.2);const e=dive===null?0:diveT,lat=dive===null?0:dive*active.goal*.62*e;const kx=active.along==='x'?active.x+keeperEnd*(active.half+.1):active.x+lat,kz=active.along==='x'?active.z+lat:active.z+keeperEnd*(active.half+.1);kg.position.set(kx,gY(kx,kz),kz);kg.rotation.set(active.along==='x'?(dive||0)*e*1.1:0,0,active.along==='x'?0:-(dive||0)*e*1.1);}
   ball.position.set(x,gY(x,z)+.38+by,z);ball.rotation.x+=vz*dt/.38;ball.rotation.z-=vx*dt/.38;
  }render();
 }
 return{tick,startPractice,isPractice:expected=>world===getWorld()&&!!active&&active.name===expected?.name&&active.x===expected.x&&active.z===expected.z,canStart:expected=>{const f=nearby();return !!f&&f.name===expected?.name&&f.x===expected.x&&f.z===expected.z;},stop:()=>{dispose();renderKey=null;panel.hidden=true;},get snapshot(){return{active:active?.name||null,x,z,vx,vz,tally,saved,goals,keeper:keeperOn,kp:kg?[kg.position.x,kg.position.y,kg.position.z,keeperEnd]:null};},setKeeper};
}
