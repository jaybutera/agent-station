/* Defences and raids. What you bought stands on platforms at up to six places around the station, and a gun on a tower is yours to fire. The server says when raiders come and how many,
   and keeps the money and the damage (defense.py); the fight itself is flown here, and its outcome is reported once at the end.
   Loaded before live.js, so nothing here may touch the station until build() has called arsenal(). */

/* ---------- where things stand ---------- */
const MOUNT=[[-66.5,0,'far left'],[-27.5,-16,'back left'],[24,-17,'back right'],[66.5,0,'far right'],[44.5,13.5,'front right'],[-27.5,16,'front left']],TOWER=V(0,11.4,13.5),TOP=.63;
const GUN={rapid:{name:'Rapid gun',what:'Fires fast and turns fast, up to 60 m. Good against small raiders, slow work against heavy ones.',range:60,turn:3.2,every:.15,dmg:1,speed:150},
 rail:{name:'Railgun',what:'One hard shot every five seconds, up to 170 m. Turns slowly. This is what stops heavy raiders.',range:170,turn:1.1,every:5,dmg:15},
 shield:{name:'Shield generator',what:'Stops the first 12 shots of every raid, anywhere on the station. It fires nothing.'}},CHARGE=12;
/* the parts raiders shoot at, and three places on each where the damage shows: u lies on a deck, f stands on a front wall */
const HURT={core:['Core',[[-2.4,5.6,3.86,'f'],[2.9,1.7,5.36,'f'],[4.2,4.03,1.2,'u']]],ring:['Clock ring',[[-9.9,11.9,-25.4,'f'],[13.9,3,-25.4,'f'],[-13.4,-3.4,-25.4,'f']]],
 read:['Reading deck',[[21.2,TOP,4.2,'u'],[23.9,2.5,2.95,'f'],[16.2,TOP,4.6,'u']]],write:['Workshop',[[33.2,1.2,3.1,'f'],[39.6,TOP,4.3,'u'],[38.4,1.2,3.1,'f']]],run:['Command deck',[[56.6,1.5,5.14,'f'],[49.8,TOP,4,'u'],[50,TOP,-4,'u']]],
 ask:['Dock for questions',[[-22.4,TOP,3.4,'u'],[-15.6,TOP,-3.6,'u'],[-20.6,TOP,-4.4,'u']]],cut:['Dock for stopped agents',[[-39.6,TOP,-3.4,'u'],[-32.7,TOP,3.6,'u'],[-34,TOP,-4.2,'u']]],
 done:['Recharging dock',[[-49.6,1.2,-7.86,'f'],[-56.5,3.2,-8.82,'f'],[-59,TOP,1,'u']]],pad:['Client pad',[[43,TOP,-13.6,'u'],[49.2,TOP,-26,'u'],[49.4,TOP,-14,'u']]],
 towers:['Backtest towers',[[-13.5,3.9,32.4,'f'],[3.5,TOP,30.5,'u'],[8,TOP,25,'u']]],yard:['Backtest yard',[[52.4,TOP,30.4,'u'],[15.8,TOP,24,'u'],[15.8,TOP,33,'u']]],cargo:['Cargo dock',[[61.2,TOP,20,'u'],[70.6,TOP,37,'u'],[61.4,TOP,37.4,'u']]],
 hangar:['Hangar',[[13,TOP,63.4,'u'],[47,TOP,63.6,'u'],[70.6,TOP,45,'u']]],slip:['Your slip',[[-40.6,TOP,-20,'u'],[-48.6,TOP,-28.4,'u'],[-41,TOP,-28.6,'u']]],works:['Yard',[[-21,TOP,33,'u'],[20.6,TOP,23,'u'],[12,TOP,33.3,'u']]]};
const partsOf=k=>['core','ring','read','write','run','ask','cut','done','pad',...({research:['towers','yard','cargo','hangar'],youtube:['works'],market:['works']}[k]||[]),...(slipHere()?['slip']:[])];

const own=(c,o)=>new T.MeshBasicMaterial({color:new T.Color(c).multiplyScalar(2.2),transparent:true,opacity:o,blending:T.AdditiveBlending,depthWrite:false});
const CHAR=std('#070706',.97,0),EMBER=glow('#c2481a',.9),HOT=own('#ff7a30',.55),SHOT={us:own('#ffe2ae',.95),them:own('#ff5a30',.95)},RAILRAY=own('#bfe0ff',.8),SKIN={hull:fine('#4a3a34',.62,.35),dark:fine('#201d1d',.7,.3),rust:fine('#6b3a22',.72,.2)};
const DEF=()=>st.defense||{items:{},damage:{},log:[],prices:{},raid:null,wallet:0,fix:50,mounts:6},gunsHere=()=>DEF().items[here]||[],hurtHere=()=>DEF().damage[here]||{};
const PAGE=(()=>{try{return sessionStorage.page||(sessionStorage.page='p'+R().toString(36).slice(2))}catch{return'p'+R().toString(36).slice(2)}})();

/* ---------- smoke and sparks: one cloud of points for all of it ---------- */
const DUST=(()=>{const N=1400,g=new T.BufferGeometry,p=new Float32Array(N*3).fill(-9e3),c=new Float32Array(N*4),s=new Float32Array(N),q=document.createElement('canvas');q.width=q.height=64;const x=q.getContext('2d'),r=x.createRadialGradient(32,32,0,32,32,32);r.addColorStop(0,'#fff');r.addColorStop(.5,'rgba(255,255,255,.45)');r.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=r;x.fillRect(0,0,64,64);
 g.setAttribute('position',new T.BufferAttribute(p,3));g.setAttribute('color',new T.BufferAttribute(c,4));g.setAttribute('size',new T.BufferAttribute(s,1));
 const m=new T.ShaderMaterial({uniforms:{M:{value:new T.CanvasTexture(q)},H:{value:800}},transparent:true,depthWrite:false,vertexShader:'attribute float size;attribute vec4 color;varying vec4 k;uniform float H;void main(){k=color;vec4 v=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*v;gl_PointSize=min(size*H/-v.z,H*.4);}',
  fragmentShader:'uniform sampler2D M;varying vec4 k;void main(){float a=texture2D(M,gl_PointCoord).a*k.a;if(a<.004)discard;gl_FragColor=vec4(k.rgb,a);}'}),o=new T.Points(g,m);o.frustumCulled=false;o.visible=false;sc.add(o);return{N,p,c,s,g,m,o,l:[],at:0}})();
function puffAt(x,y,z,o){if(calm)return;const e={x,y,z,vx:0,vy:0,vz:0,t:0,life:1,a:1,s0:.2,s1:.2,c:[1,1,1],i:DUST.at++%DUST.N,...o};DUST.l[e.i]=e}
const smoke=(p,k=1)=>puffAt(p.x+(R()-.5)*.6,p.y+.1,p.z+(R()-.5)*.6,{vx:.35+R()*.3,vy:.7+R()*.5,vz:(R()-.5)*.3,life:5+R()*3,a:.5*k,s0:.9*k,s1:6*k,c:[.15,.125,.11]}),
 sparks=(p,n,v=9,c=[4,2,.7])=>{for(let i=0;i<n;i++){const a=R()*6.283,u=R()*2-1,r=Math.sqrt(1-u*u),s=v*(.3+R()*.8);puffAt(p.x,p.y,p.z,{vx:Math.cos(a)*r*s,vy:u*s+v*.25,vz:Math.sin(a)*r*s,life:.35+R()*.7,s0:.24,s1:.05,c})}};
function dust(dt){const D=DUST;let any=false;for(let i=0;i<D.N;i++){const e=D.l[i];if(!e)continue;e.t+=dt;const u=e.t/e.life;if(u>=1){D.l[i]=null;D.s[i]=0;D.c[i*4+3]=0;continue}any=true;e.x+=e.vx*dt;e.y+=e.vy*dt;e.z+=e.vz*dt;
  D.p.set([e.x,e.y,e.z],i*3);D.c.set([...e.c,e.a*(u<.12?u/.12:1-(u-.12)/.88)],i*4);D.s[i]=e.s0+(e.s1-e.s0)*u}
 D.o.visible=any;if(any){D.m.uniforms.H.value=rn.domElement.height/2/Math.tan(cam.fov*Math.PI/360);for(const k in D.g.attributes)D.g.attributes[k].needsUpdate=true}}

/* ---------- what stands on a mount. Origin on the deck; a head that turns, and an arm in it that tilts ---------- */
const slit=(k,x,y,z,w=.5)=>k.box(tint(color).g,w,.05,.04,x,y,z);
function gunGeo(kindOf){const g=new T.Group,b=new Kit,h=new Kit,a=new Kit;dice=seeded(kindOf);const o={g,head:new T.Group,arm:new T.Group,ticks:[],muzzle:2.6};
 if(kindOf=='shield'){b.box(G.dark,2.9,.5,2.9,0,.25,0).cyl(G.hull,1.2,.9,0,.95,0,1.05,12).cyl(G.dark,.85,1.5,0,2.1,0,.7,12).cyl(G.dark,.12,2.2,.2,3.7,-.1,.05,8).box(G.hull,.9,1.3,.8,-1.15,1.1,.7).box(G.dark,.6,.5,1.5,1.3,.75,-.4);
   for(let i=0;i<4;i++)b.add(i%2?G.hull:G.dark,new T.TorusGeometry(1.08-i*.12,.1,8,28),0,1.65+i*.38,0,Math.PI/2);for(let i=0;i<5;i++){const t=i*1.2566;b.box(G.dark,.14,1.9,.5,Math.sin(t)*1.25,1.7,Math.cos(t)*1.25,t)}
   b.box(G.black,.34,1.5,.08,-1.15,1.15,1.12);g.add(b.out());for(let i=0;i<CHARGE;i++){const m=new T.Mesh(new T.BoxGeometry(.24,.07,.04),tint(color).g);m.position.set(-1.15,.5+i*.115,1.17);g.add(m);o.ticks.push(m)}}
 else if(kindOf=='rail'){b.box(G.dark,2.8,.4,2.8,0,.2,0).cyl(G.hull,1.25,.5,0,.65,0,1.1,16).box(G.dark,.8,.7,.7,1.2,.6,-1);h.box(G.hull,1.9,.35,2.4,0,1.05,-.2).box(G.hull,.35,1.3,1.6,.85,1.7,-.2).box(G.dark,.45,1.1,1.5,-.85,1.6,-.2).box(G.dark,.5,.8,1.1,-1.2,1.5,-.7);slit(h,.85,1.55,.62,.2);
   a.box(G.hull,1.05,.8,2.1,0,0,-.5).box(G.dark,.8,.95,.7,0,0,-1.55);for(const s of[-1,1])a.box(G.dark,.16,.3,4.7,s*.2,0,2.6);for(let i=0;i<5;i++)a.box(G.hull,.72,.46-i*.03,.18,0,0,.8+i*.85);a.box(G.dark,.2,.16,3,0,-.3,1.8).box(tint(color).g,.05,.04,2.2,.38,.28,-.4);o.y=1.95;o.muzzle=5}
 else{const me=kindOf=='mine';b.box(G.dark,2.4,.4,2.4,0,.2,0).cyl(G.hull,1,.6,0,.7,0,.85,14);h.box(G.hull,1.5,.3,1.6,0,1.1,0).box(G.hull,.25,.9,1,.72,1.6,0).box(G.dark,.25,.9,1,-.72,1.6,0).cyl(G.dark,.45,.5,-1.12,1.55,-.1,.45,14,0,Math.PI/2);if(me)h.box(G.dark,1.1,.9,.2,0,1.55,-1.1).box(G.hull,.7,.5,.5,0,1.25,-1);slit(h,.72,1.45,.52,.14);
   a.box(G.hull,.95,.6,1.3,0,0,-.1).box(G.dark,.6,.35,.6,0,.1,-.95);for(const s of me?[-1,1]:[-.7,0,.7])a.cyl(G.dark,.075,2,s*.3,0,1.45,.06,8,Math.PI/2).cyl(G.hull,.12,.3,s*.3,0,2.4,.12,8,Math.PI/2);a.box(G.dark,.8,.14,.2,0,0,1.2);o.y=1.7;o.muzzle=2.6}
 if(kindOf!='shield'){o.arm.position.y=o.y;o.arm.add(a.out());o.head.add(h.out(),o.arm);g.add(b.out(),o.head)}dice=R;return o}
const mountAt=i=>V(MOUNT[i][0],TOP,MOUNT[i][1]);
/* the platform under a gun comes and goes with it: an empty place is seen only while you choose where to put something */
function platform(i){const k=new Kit,[x,z]=MOUNT[i];k.box(M.dark,5,.9,5,x,0,z).box(floor('#3a3f43'),4.4,.22,4.4,x,.52,z).box(M.mid,3,1.4,3,x,-1.1,z).cyl(M.dark,1.7,.05,x,.64,z,1.7,20);for(const s of[-1,1])k.box(M.hull,.5,.9,2.4,x+s*2.5,-.02,z).box(NAV,.08,.08,.08,x+s*2.2,.72,z+2.2);
 Math.abs(x)>60?truss(k,x-Math.sign(x)*3.5,z,4,true):truss(k,x,z/2,Math.abs(z)-3,false);const g=k.out();g.position.set(-x,-TOP,-z);return g}
const standsAt=i=>gunsHere().find(g=>g.mount==i),canPlace=i=>!!ship?.place&&typeof i=='number'&&!standsAt(i),aimable=i=>typeof i!='number'||!!ship?.place!=!!standsAt(i);
function showSpots(dt,t){part.spots?.forEach((s,i)=>{const on=canPlace(i)&&!gunner.on;s.o=calm?+on:Math.max(0,Math.min(1,s.o+(on?dt:-dt)*4));s.g.visible=s.o>0;if(!s.o)return;const h=spotOver==i;s.line.opacity=s.o;s.fill.opacity=s.o*(h?.6:.26+(calm?0:.07*Math.sin(t*3)))})}
let spotOver=null;
/* a shuttle brings it slung underneath, sets it down and goes; it takes down what you sell the same way */
const SLING=4.3,slung=o=>{const g=new T.Group,s=shipGeo(color);s.position.y=SLING;g.add(s);const k=new Kit;for(const x of[-.7,.7])k.box(F.dark,.09,1.6,.09,x,SLING-1.1,0);g.add(k.out());if(o)g.add(o.g);return g},slungJet=[[[.77,SLING,-4.14,.26],[-.77,SLING,-4.14,.26]],2.7];
function arsenal(k){part.guns=new Map;part.wounds=new Map;for(const p of['mine','sites'])part[p]=null;endWar();claiming='';spare.length=0;
 part.spots=MOUNT.map(([x,z],i)=>{put(hit(5,4,5,{guns:i}),x,2,z);const g=new T.Group,fill=new T.MeshBasicMaterial({color,transparent:true,opacity:0,depthWrite:false}),line=new T.LineBasicMaterial({color,transparent:true,opacity:0}),b=new T.BoxGeometry(5,.9,5);g.add(new T.Mesh(b,fill),new T.LineSegments(new T.EdgesGeometry(b),line));g.visible=false;put(g,x,0,z);return{g,fill,line,o:0}});
 {const{x,y,z}=TOWER,k2=y-.4;k.box(M.dark,4.6,.9,4.6,x,0,z).box(floor('#3a3f43'),4,.22,4,x,.52,z).box(M.dark,3.6,.5,3.6,x,y-.25,z).box(M.hull,2.4,.6,2.4,x,y-.8,z);for(const a of[-1,1])for(const b of[-1,1])k.box(M.dark,.3,k2,.3,x+a*1.15,k2/2,z+b*1.15);
  for(let i=0;i<4;i++)for(const s of[-1,1])k.box(M.mid,2.9,.14,.14,x,1.8+i*2.5,z+s*1.15,0,0,i%2?.7:-.7).box(M.mid,.14,.14,2.9,x+s*1.15,1.8+i*2.5,z,0,i%2?.7:-.7);k.box(M.hull,.8,k2,.7,x-.3,k2/2,z-.9);for(const s of[-1,1])k.box(M.dark,3.6,.05,.05,x,y+.7,z+s*1.75).box(M.dark,.05,.05,3.5,x+s*1.75,y+.7,z);for(const a of[-1,1])for(const b of[-1,1])k.box(M.dark,.06,.75,.06,x+a*1.75,y+.35,z+b*1.75);
  const o=part.mine=gunGeo('mine');put(o.g,x,y,z);put(hit(5,14,5,{guns:'mine'}),x,7,z)}
 tag('',()=>gunner.on||ship?.guns==null&&view.d>75?null:view.z<-8&&!ship?.guns?null:{p:V(TOWER.x,TOWER.y+3.6,TOWER.z),h:'Your gun'});
 MOUNT.forEach(([x,z,n],i)=>tag('spot',()=>{if(gunner.on||ship?.guns==null)return null;const it=standsAt(i);return it?ship.place?null:{p:V(x,5,z),h:GUN[it.kind].name+(it.out?'<em>knocked out</em>':'')}:ship.place?{p:V(x,2.4,z),h:`<button data-spot="${i}">${upper(n)}</button>`}:null}))}
const upper=s=>s[0].toUpperCase()+s.slice(1);
/* bring what stands here in line with the server */
function defend(){if(!part.guns)return;if(war&&!war.sent&&DEF().raid?.id!=war.id)callOff();const l=gunsHere(),quiet=first||calm||jump;for(const it of l){let o=part.guns.get(it.id);if(!o){const p=mountAt(it.mount);o={...gunGeo(it.kind),it,p,cool:0,yaw:Math.atan2(p.x,p.z-10),pit:.25,hp:5,ready:false};o.g.add(platform(it.mount));o.head.rotation.y=o.yaw;part.guns.set(it.id,o);const stand=()=>{o.ready=true;put(o.g,p.x,p.y,p.z);sig.wounds=''};
   if(quiet)stand();else fly({geo:slung(o),jet:slungJet,pad:p.clone(),stay0:()=>o.g.removeFromParent(),stay:()=>{stand();fly({geo:slung(),jet:slungJet,pad:p.clone(),leave:true,wait:.6})}})}o.it=it}
 for(const[id,o]of part.guns)if(!l.some(i=>i.id==id)){part.guns.delete(id);if(o.ready){o.g.removeFromParent();if(quiet)wipe(o.g);else{o.g.position.set(0,0,0);fly({geo:slung(o),jet:slungJet,pad:o.p.clone(),leave:true,wait:1.5})}}}
 wounds();alarm();drawGuns()}

/* ---------- damage: scorched plating, a torn hole with its ribs showing, a few embers and thin smoke. It stays until it is repaired ---------- */
function wound(to,x,y,z,face,seed){const k=new Kit;dice=seeded(seed);const d=dice,s=(face=='f'?1.25:1.4)+d()*.35,blot=(r,n)=>[...Array(n)].map((_,i)=>{const a=-i/n*6.283,q=r*(.62+d()*.55);return[Math.cos(a)*q,Math.sin(a)*q]});
 slab(k,CHAR,blot(1.75*s,13),.035,0,0,0);slab(k,M.pit,blot(.85*s,9),.03,0,.02,0);
 for(let i=0;i<7;i++){const a=i*.9+d()*.6,r=(.75+d()*.35)*s;k.box(i%3?G.dark:G.hull,.3+d()*.5,.05,.25+d()*.4,Math.cos(a)*r,.14+d()*.16,Math.sin(a)*r,-a,(d()-.5)*.8,.5+d()*.7)}
 for(let i=0;i<3;i++)k.box(G.dark,1.5*s,.06,.07,0,.07,(i-1)*.36*s,(d()-.5)*.5);for(let i=0;i<4;i++)k.box(EMBER,.1+d()*.22,.02,.035,(d()-.5)*1.1*s,.06,(d()-.5)*1*s,d()*3);
 dice=R;for(const[m,l]of k.m)for(const g of l){if(face=='f')g.rotateX(Math.PI/2);to.add(m,g,x,y,z)}}
/* the level each part shows: the server's, plus what this fight has added so far */
const shown=()=>{const o={...hurtHere()};if(war)for(const p in war.dmg)o[p]=Math.min(3,(o[p]||0)+war.dmg[p]);return o},isOut=o=>o.it.out||war?.out.has(o.it.id);
function wounds(){const lv=shown(),was=part.level;/* a repair is welded first: sparks for a moment, then the plating is whole */
 if(was&&!first&&!calm)for(const p in was)if((lv[p]||0)<was[p]&&HURT[p]){const n=was[p]-1;part.weld=part.weld||[];if(!part.weld.some(w=>w.p==p&&w.n==n))for(let i=lv[p]||0;i<was[p];i++)part.weld.push({p,n:i,t:2.4})}
 part.level=lv;const show=p=>Math.max(lv[p]||0,...(part.weld||[]).filter(w=>w.p==p).map(w=>w.n+1)),out=[...part.guns.values()].filter(o=>o.ready&&isOut(o)),s=partsOf(kind).map(p=>p+show(p)).join()+out.map(o=>o.it.id);if(sig.wounds==s)return;sig.wounds=s;
 if(part.scars)wipe(part.scars);const k=new Kit;part.sites=[];for(const p of partsOf(kind))for(let i=0;i<Math.min(3,show(p));i++){const[x,y,z,f]=HURT[p][1][i];wound(k,x,y,z,f,here+p+i);part.sites.push({at:V(x,y+(f=='u'?.3:.5),z+(f=='f'?.5:0)),t:R()*2,fire:show(p)>1&&!i})}/* a part that is badly hit burns at one place */
 for(const o of out){wound(k,o.p.x+1.5,TOP,o.p.z+1.4,'u',o.it.id);part.sites.push({at:o.p.clone().add(V(0,1.6,0)),t:R()})}part.scars=k.out();world.add(part.scars)}

/* ---------- the raid. A raider makes strafing runs at one part after another; one of them robs the core if there is money. After a minute those that are left fly off ---------- */
let war=null,claiming='';const spare=[],TRACER=new T.BoxGeometry(.075,.075,1.9);/* spare: shots into an empty sky */const FLEE=60,SAFE=V(0,13.2,3),LIFE={small:18,heavy:62};
function raiderGeo(big){const k=new Kit;dice=seeded(big?'heavy':'small');
 if(!big){slab(k,SKIN.hull,[[-.55,-1.7],[-.75,.1],[-.3,1.1],[.35,1.1],[.6,.2],[.5,-1.7]],.5,0,-.2,0);k.box(SKIN.dark,.26,.24,1.9,-.62,0,1.3).box(SKIN.dark,.2,.2,1.2,.6,-.05,1.1).box(SKIN.rust,.5,.35,1.2,.05,.42,-.6).box(M.sig,.3,.05,.04,.05,.32,1.12).box(SKIN.rust,1.5,.1,.8,.95,.05,-.9,.35).box(SKIN.dark,1,.1,.7,-.95,.05,-1,-.4).box(SKIN.dark,.08,.9,.7,.2,.8,-1.2);for(const s of[-1,1])k.cyl(SKIN.dark,.24,.7,s*.32,.02,-1.95,.18,10,Math.PI/2)}
 else{slab(k,SKIN.hull,[[-1.2,-3.6],[-1.5,.6],[-.7,2.6],[.5,3.1],[1.2,1],[1.1,-3.6]],1.1,0,-.5,0);slab(k,SKIN.dark,[[-.7,-3],[-.8,.8],[0,1.6],[.7,.6],[.7,-3]],.7,0,.6,0);k.box(SKIN.dark,.5,.5,3.6,-1.5,0,2.4).box(SKIN.dark,.4,.4,2.2,1.3,-.1,2.3).box(SKIN.rust,1.1,.8,2.2,1.5,0,-1.8).box(SKIN.rust,.9,1.1,1.5,-1.5,.1,-2.4).box(SKIN.dark,.14,1.9,1.4,.3,1.9,-2.2).box(SKIN.dark,2.6,.14,1,-2.1,.1,-.6,-.35).box(M.sig,.7,.08,.05,-.1,.9,1.35);for(let i=0;i<5;i++)k.box(SKIN.dark,1.5,.12,.2,0,1.32,.2-i*.5);for(const s of[-1,0,1])k.cyl(SKIN.dark,.42,1.1,s*.8,0,-4,.32,12,Math.PI/2)}
 dice=R;const g=k.out(),j=jets(big?[[-.8,0,-4.6,.26],[0,0,-4.6,.26],[.8,0,-4.6,.26]]:[[-.32,.02,-2.32,.14],[.32,.02,-2.32,.14]],big?3.4:2.2);j.material=HOT;j.visible=true;g.add(j);g.rotation.order='YXZ';return{g,jet:j}}
const targets=()=>[...partsOf(kind).map(p=>({part:p,p:()=>{const q=HURT[p][1][R()*3|0];return V(q[0],q[1],q[2])}})),...[...part.guns.values()].filter(o=>o.ready&&!isOut(o)).flatMap(o=>[o,o].map(o=>({gun:o,p:()=>o.p.clone().add(V(0,1.4,0))})))];
function startWar(r){war={id:r.id,foes:[],shots:[],bits:[],flash:[],hits:{},dmg:{},out:new Set,killed:0,came:r.small+r.heavy,stolen:false,loot:r.loot,t:0,full:0,charge:0};
 for(const o of part.guns.values()){o.hp=5;if(o.it.kind=='shield'&&o.ready&&!isOut(o))war.full+=CHARGE}war.charge=war.full;const a0=Math.PI+(R()-.5)*1.6;
 for(let i=0;i<war.came;i++){const big=i<r.heavy,a=a0+(i-war.came/2)*.13,m=raiderGeo(big),f={...m,big,hp:big?LIFE.heavy:LIFE.small,sp:big?17:25,pos:V(Math.sin(a)*(300+i*9),80+R()*30,Math.cos(a)*(300+i*9)),t:0,cool:0,seed:R()*9,thief:r.loot>0&&i==war.came-1};f.vel=f.pos.clone().multiplyScalar(-1).setLength(f.sp);aimFoe(f);world.add(f.g);f.g.position.copy(f.pos);
  f.tag=tag('foe',()=>gunner.on&&f.pos.distanceTo(cam.position)<30?null:{p:f.g.position.clone().add(V(0,big?3:2,0)),h:`${f.loot?'<em>has your credits</em>':big?'Heavy raider':'Raider'} ${Math.ceil(f.hp/(big?LIFE.heavy:LIFE.small)*100)}%`});war.foes.push(f)}}
function endWar(){if(!war)return;for(const f of war.foes){untag(f.tag);wipe(f.g)}for(const s of[...war.shots,...war.bits,...war.flash])wipe(s.g);war=null}
/* the server closed the raid without waiting for this page: those that are left fly off, and what they did here no longer counts */
function callOff(){war.sent=war.lost=true;war.dmg={};war.out=new Set;for(const f of war.foes){f.mode='leave';f.away=V(f.pos.x,260,Math.min(f.pos.z,-20)*9)}}
function aimFoe(f){const l=targets(),x=l[R()*l.length|0];f.mode='in';f.t=0;f.at=x;f.spot=x.p();f.burst=f.big?6:3}
const turnTo=(v,want,k)=>{const s=want.length();v.lerp(want,k);return v.setLength(Math.max(s*.55,v.length()))};
function foeStep(f,dt){f.t+=dt;f.cool-=dt;let to,sp=f.sp;const flee=()=>{f.mode='leave';f.away=V(f.pos.x||1,0,Math.min(f.pos.z,-20)).setLength(700).setY(260)};
 if(f.mode=='in'){to=f.spot.clone().add(V(0,f.big?13:10,0));const d=f.pos.distanceTo(f.spot);if(d<52&&f.burst>0&&f.cool<=0){f.burst--;f.cool=f.big?.32:.24;const p=f.g.localToWorld(V(f.big?-1.5:-.62,0,f.big?4.2:2.3)),e=f.spot.clone().add(V(R()-.5,0,R()-.5)),v=e.clone().sub(p),n=v.length();shoot(p,v.setLength(95),n/95,'them',f.big?1.5:1,f.at,f.big?1.6:1)}
  if(d<16||f.t>16){f.mode='out';f.t=0;f.to=f.pos.clone().add(f.vel.clone().setY(0).setLength(58).applyAxisAngle(V(0,1,0),(R()-.5)*1.7));f.to.y=20+R()*24}}
 else if(f.mode=='out'){to=f.to;if(f.t>5||f.pos.distanceTo(to)<12){if(war.t>FLEE)flee();else if(f.thief&&war.t>22&&!f.loot){f.mode='rob';f.t=0;f.held=0}else aimFoe(f)}}
 else if(f.mode=='rob'){to=SAFE;const d=f.pos.distanceTo(SAFE);sp=Math.min(f.sp,1+d*1.1);if(d<2.2){f.held+=dt;sp=.01;if(R()<dt*30)sparks(V(R()*3-1.5,10.3,R()*3-1.5),2,5);if(f.held>5){f.loot=true;f.crate=crate(new Kit,PAID,...CR,0,-.55,-.2).out();f.g.add(f.crate);f.sp*=.72;flee()}}}
 if(f.mode=='leave')to=f.away;
 const want=to.clone().sub(f.pos).setLength(sp);if(f.mode=='rob')f.vel.lerp(want,1-Math.exp(-dt*2.2));else turnTo(f.vel,want,1-Math.exp(-dt*1.5));if(f.pos.y<9&&f.vel.y<0)f.vel.y*=.4;f.pos.addScaledVector(f.vel,dt);
 f.g.position.copy(f.pos);const y=f.vel.length()>1?Math.atan2(f.vel.x,f.vel.z):f.g.rotation.y;let e=y-f.g.rotation.y;e=Math.atan2(Math.sin(e),Math.cos(e))*Math.min(1,dt*5);f.g.rotation.y+=e;f.g.rotation.z+=(Math.max(-.9,Math.min(.9,-e/Math.max(dt,1e-3)*.6))-f.g.rotation.z)*Math.min(1,dt*4);f.g.rotation.x+=((f.mode=='rob'?0:-Math.asin(Math.max(-1,Math.min(1,f.vel.y/Math.max(1,f.vel.length())))))-f.g.rotation.x)*Math.min(1,dt*5);
 f.jet.scale.z=(f.mode=='rob'?.25:1)*(1+.1*Math.sin(war.t*40+f.seed));if(f.hp<(f.big?LIFE.heavy:LIFE.small)*.5&&R()<dt*9)smoke(f.pos,.8);
 if(f.mode=='leave'&&f.pos.length()>520){if(f.loot)war.stolen=true;dropFoe(f)}}
const dropFoe=f=>{untag(f.tag);wipe(f.g);war.foes.splice(war.foes.indexOf(f),1)};
function shoot(p,v,life,by,dmg,at,size=1){const g=new T.Mesh(TRACER,SHOT[by]);g.scale.set(size,size,by=='us'?1:1.25);g.position.copy(p);g.lookAt(p.clone().add(v));world.add(g);const s={g,p:p.clone(),v:v.clone(),life,by,dmg,at};war?war.shots.push(s):spare.push(s);return s}
function strike(f,n){f.hp-=n;sparks(f.pos,3,7);if(f.hp>0||f.dead)return;f.dead=true;war.killed++;/* it breaks up, and the pieces fall towards the planet */
 sparks(f.pos,f.big?70:36,f.big?22:16);for(let i=0;i<(f.big?9:5);i++)smoke(f.pos.clone().add(V(R()*2-1,R()*2-1,R()*2-1)),f.big?1.5:1);const m=new T.Mesh(new T.SphereGeometry(1,14,10),own('#ffb066',.9));m.position.copy(f.pos);world.add(m);war.flash.push({g:m,t:0,s:f.big?6:3.4,life:.45});
 for(let i=0;i<(f.big?7:4);i++){const s=f.big?1.8:1,k=new Kit().box([SKIN.hull,SKIN.dark,SKIN.rust][i%3],(.4+R())*s,(.2+R()*.4)*s,(.6+R()*1.1)*s,0,0,0);war.bits.push({g:put(k.out(),f.pos.x,f.pos.y,f.pos.z),v:f.vel.clone().multiplyScalar(.6).add(V((R()-.5)*12,R()*7,(R()-.5)*12)),r:V(R()*5-2.5,R()*5-2.5,R()*5-2.5),t:0})}
 if(f.loot)war.saved=true;dropFoe(f)}
/* a raider's shot arrives: the shield takes it while it has charge, otherwise the part it was aimed at does */
function land(s){if(s.at.gun){const o=s.at.gun;if(isOut(o))return;o.hp-=s.dmg;if(o.hp<=0){war.out.add(o.it.id);if(o.it.kind=='shield'){war.full=Math.max(0,war.full-CHARGE);war.charge=Math.min(war.charge,war.full)}sparks(s.p,40,12);wounds()}}
 else{const p=s.at.part;war.hits[p]=(war.hits[p]||0)+s.dmg;const n=Math.floor(war.hits[p]/5);if(n>(war.dmg[p]||0)&&(hurtHere()[p]||0)+n<=3){war.dmg[p]=n;sparks(s.p,34,11);wounds()}}
 sparks(s.p,7,7);smoke(s.p,.7)}
function ripple(p,v){const m=new T.Mesh(new T.RingGeometry(.2,1,28),own(color,.7));m.material.side=T.DoubleSide;m.position.copy(p);m.lookAt(p.clone().add(v));world.add(m);war.flash.push({g:m,t:0,s:3.6,life:.5})}
/* a gun picks a raider it can reach, leads it, and fires once it points the right way */
function gunStep(o,dt,t){if(!o.ready||o.it.kind=='shield')return;const q=GUN[o.it.kind],from=o.p.clone().add(V(0,o.y,0));let best=null,near=q.range;if(isOut(o)){o.pit+=(-.32-o.pit)*Math.min(1,dt*1.5)}
 else{for(const f of war?.foes||[]){const d=f.pos.distanceTo(from)*(f.loot?.4:1);if(d<near&&f.pos.y>from.y-1){near=d;best=f}}
  o.cool-=dt;const rest=calm?0:Math.sin(t*.13+o.p.x)*.5;let y=Math.atan2(o.p.x,o.p.z-10)+rest,p=.25;if(best){const d=best.pos.distanceTo(from),a=best.pos.clone().addScaledVector(best.vel,q.speed?d/q.speed:0).sub(from);y=Math.atan2(a.x,a.z);p=Math.atan2(a.y,Math.hypot(a.x,a.z))}
  let e=y-o.yaw;e=Math.atan2(Math.sin(e),Math.cos(e));const m=(best?q.turn:.5)*dt;o.yaw+=Math.max(-m,Math.min(m,e));const c=p-o.pit;o.pit+=Math.max(-m,Math.min(m,c));
  if(best&&o.cool<=0&&Math.abs(e)<.05&&Math.abs(c)<.05){o.cool=q.every;o.kick=1;const v=aimOf(o),mz=from.clone().addScaledVector(v,o.muzzle);
   if(q.speed)shoot(mz,v.applyAxisAngle(V(0,1,0),(R()-.5)*.045).add(V(0,(R()-.5)*.045,0)).setLength(q.speed),q.range/q.speed*1.15,'us',q.dmg);
   else{const l=mz.distanceTo(best.pos),m=new T.Mesh(new T.CylinderGeometry(.07,.07,l,6,1,true),RAILRAY.clone());m.position.copy(mz).lerp(best.pos,.5);m.quaternion.setFromUnitVectors(V(0,1,0),best.pos.clone().sub(mz).normalize());world.add(m);war.flash.push({g:m,t:0,s:0,life:.3});sparks(mz,8,6,[1.4,2.2,4]);strike(best,q.dmg)}}}
 pose(o,dt)}
const aimOf=o=>V(Math.sin(o.yaw)*Math.cos(o.pit),Math.sin(o.pit),Math.cos(o.yaw)*Math.cos(o.pit));
function pose(o,dt){o.kick=Math.max(0,(o.kick||0)-dt*7);o.head.rotation.y=o.yaw;o.arm.rotation.x=-o.pit;o.arm.position.z=-(o.kick||0)*.16}
const bySeg=(a,b,p)=>{const d=b.clone().sub(a),k=Math.max(0,Math.min(1,p.clone().sub(a).dot(d)/Math.max(1e-6,d.lengthSq())));return a.clone().addScaledVector(d,k).distanceTo(p)};
function battle(dt,t){if(!part.guns)return;if(fl)return dust(dt);showSpots(dt,t);for(const o of part.guns.values()){gunStep(o,dt,t);if(o.it.kind=='shield'){const n=isOut(o)?0:war?Math.ceil(war.charge/Math.max(1,war.full)*CHARGE):CHARGE;if(o.n!=n){o.n=n;o.ticks.forEach((m,i)=>m.material=i<n?tint(color).g:lampOff)}}}
 for(const s of part.sites||[])if((s.t-=dt)<0){s.t=.45+R()*.6;smoke(s.at);if(R()<.35)sparks(s.at,3,3,[3,1.1,.3])}
 for(const s of part.sites||[])if(s.fire&&R()<dt*14)puffAt(s.at.x+(R()-.5)*1.1,s.at.y-.1,s.at.z+(R()-.5)*1.1,{vx:.3,vy:1.6+R()*1.6,life:.4+R()*.5,a:.5,s0:1.1,s1:.15,c:[2.6,.75,.14]})
 for(const w of[...(part.weld||[])]){const[x,y,z,f]=HURT[w.p][1][w.n];if(R()<dt*24)sparks(V(x+R()-.5,y+.2,z+(f=='f'?.3:R()-.5)),4,5,[2.4,3,4]);if((w.t-=dt)<0){part.weld.splice(part.weld.indexOf(w),1);wounds()}}
 for(const s of[...spare]){s.life-=dt;s.g.position.addScaledVector(s.v,dt);if(s.life<0){wipe2(s.g);spare.splice(spare.indexOf(s),1)}}
 myGun(dt,t);if(war){war.t+=dt;for(const f of[...war.foes])foeStep(f,dt);
  for(const s of[...war.shots]){const a=s.p.clone();s.p.addScaledVector(s.v,dt);s.life-=dt;s.g.position.copy(s.p);let off=s.life<=0;
   if(s.by=='us'){const f=war.foes.find(f=>bySeg(a,s.p,f.pos)<(f.big?2.7:1.5)+(s.wide||0));if(f){strike(f,s.dmg);off=true}}else if(war.charge>0&&s.life<.1){war.charge=Math.max(0,war.charge-s.dmg);ripple(s.p,s.v);off=true}else if(off)land(s);
   if(off){wipe2(s.g);war.shots.splice(war.shots.indexOf(s),1)}}
  for(const x of[...war.flash]){x.t+=dt;const u=x.t/x.life;if(u>=1){wipe(x.g);x.g.material.dispose();war.flash.splice(war.flash.indexOf(x),1);continue}if(x.s)x.g.scale.setScalar(.3+x.s*Math.sqrt(u));x.g.material.opacity=(1-u)*.8}
  for(const b of[...war.bits]){b.t+=dt;b.v.y-=dt*7;b.g.position.addScaledVector(b.v,dt);b.g.rotation.x+=b.r.x*dt;b.g.rotation.y+=b.r.y*dt;if(b.t<3&&R()<dt*7)smoke(b.g.position,.5);if(b.t>14){wipe(b.g);war.bits.splice(war.bits.indexOf(b),1)}}
  if(!war.foes.length&&!war.sent){war.sent=true;report()}else if(war.lost&&!war.foes.length&&!war.bits.length)endWar()}
 if((ticked-=dt)<0){ticked=.25;alarm()}
 dust(dt)}
/* tracers share one shape, so only the mesh goes */
const wipe2=g=>g.removeFromParent();
async function report(){const w=war,x={id:w.id,page:PAGE,do:'over',damage:w.dmg,guns:[...w.out],stolen:w.stolen,killed:w.killed};for(let i=0;i<5;i++)try{await post('/raid',x);break}catch(e){if(/over|not your/.test(e.message))break;await new Promise(r=>setTimeout(r,1500))}
 while(busyPoll)await new Promise(r=>setTimeout(r,50));if(war==w){/* what this fight did is now what the server says */DEF().damage[here]=shown();for(const i of gunsHere())if(w.out.has(i.id))i.out=true;w.dmg={};w.out=new Set}
 await poll();/* the pieces finish falling before the fight is cleared away */setTimeout(()=>{if(war==w)endWar()},w.bits.length?14000:600)}

/* ---------- your own gun: the view goes up to the tower. The mouse aims and holding the button fires; on the phone a finger does both ---------- */
const gunner={on:false,yaw:Math.PI,pit:.35,cool:0,fire:false,k:0,lock:false};
function man(on){if(on==gunner.on||on&&(jump||fl||leaving||!part.mine))return;gunner.on=on;gunner.fire=false;document.body.classList.toggle('gun',on);$('sight').hidden=!on;
 if(on){closeTerm();shutShip();board(false);map(false);yard(false);for(const s of['new','cargo','fuel','goals'])sheet(s,false);follow=null;const f=war?.foes[0];if(f){const d=f.pos.clone().sub(TOWER);gunner.yaw=Math.atan2(d.x,d.z);gunner.pit=.3}gunner.k=calm?1:0;if(wide())try{cv.requestPointerLock()?.catch?.(()=>{})}catch{}}
 else{if(document.pointerLockElement)document.exitPointerLock();overview();back=null}alarm()}
document.addEventListener('pointerlockchange',()=>{if(document.pointerLockElement)gunner.lock=true;else if(gunner.lock){gunner.lock=false;man(false)}});
const tilt=(dx,dy,k)=>{gunner.yaw-=dx*k;gunner.pit=Math.max(-.45,Math.min(1.35,gunner.pit-dy*k))};let thumb=null;
for(const n of['pointerdown','pointermove','pointerup','pointercancel','wheel'])addEventListener(n,e=>{if(!gunner.on||e.target!=cv&&n!='pointerup'&&n!='pointercancel')return;if(e.target==cv){e.stopImmediatePropagation();if(e.cancelable)e.preventDefault()}
 if(n=='pointerdown'){gunner.fire=true;thumb=[e.clientX,e.clientY];if(wide()&&!document.pointerLockElement&&e.pointerType=='mouse')try{cv.requestPointerLock()?.catch?.(()=>{})}catch{}}
 if(n=='pointermove'){if(document.pointerLockElement)tilt(e.movementX,e.movementY,.0021);else if(e.pointerType=='touch'?thumb:1){const x=e.pointerType=='touch'?e.clientX-thumb[0]:e.movementX,y=e.pointerType=='touch'?e.clientY-thumb[1]:e.movementY;tilt(x,y,e.pointerType=='touch'?.0055:.003);thumb=[e.clientX,e.clientY]}}
 if(n=='pointerup'||n=='pointercancel'){gunner.fire=false;thumb=null}},{capture:true,passive:false});
addEventListener('keydown',e=>{if(!gunner.on)return;e.stopImmediatePropagation();if(e.key=='Escape')man(false);if(e.key==' '){gunner.fire=true;e.preventDefault()}},true);addEventListener('keyup',e=>{if(gunner.on&&e.key==' ')gunner.fire=false},true);
const REACH=150,FAST=170,nestAt=()=>V(TOWER.x,TOWER.y+part.mine.y,TOWER.z);
function myGun(dt,t){const o=part.mine;if(!o)return;if(gunner.on){o.yaw=gunner.yaw;o.pit=gunner.pit;gunner.cool-=dt;if(gunner.fire&&gunner.cool<=0){gunner.cool=.16;gunner.side=!gunner.side;o.kick=1;const d=aimOf(o),p=nestAt(),eye=p.clone().addScaledVector(d,-3.6).add(V(0,1.5,0)),from=p.addScaledVector(d,2.7).add(V(Math.cos(o.yaw),0,-Math.sin(o.yaw)).multiplyScalar(gunner.side?.3:-.3)),near=war?Math.min(REACH,...war.foes.map(f=>f.pos.distanceTo(from))):90;
   const s=shoot(from,eye.addScaledVector(d,Math.max(30,near)+3).sub(from).setLength(FAST),REACH/FAST,'us',.7);s.wide=wide()?.7:2.2}}
 else{o.yaw=(o.yaw??Math.PI)+(calm?0:Math.sin(t*.11)*.02*dt);o.pit=(o.pit??.3)+(.2-(o.pit??.3))*Math.min(1,dt*2)}pose(o,dt)}
/* after the ordinary camera has moved: slide from there up to the gun, or back */
function gunCam(dt){if(gunner.on||gunner.k>0)gunner.k=calm?+gunner.on:Math.max(0,Math.min(1,gunner.k+(gunner.on?dt:-dt)*1.5));const k=gunner.k*gunner.k*(3-2*gunner.k),near=k>0?.5:2,fov=34+(wide()?22:30)*k;if(cam.near!=near||cam.fov!=fov){cam.near=near;cam.fov=fov;cam.updateProjectionMatrix()}
 if(!k||!part.mine)return;const o=part.mine,d=gunner.on?aimOf({yaw:gunner.yaw,pit:gunner.pit}):aimOf(o),q0=cam.quaternion.clone(),p0=cam.position.clone();cam.position.copy(nestAt()).addScaledVector(d,-3.6).add(V(0,1.5,0));const p1=cam.position.clone();cam.lookAt(p1.clone().add(d));const q1=cam.quaternion.clone();cam.position.lerpVectors(p0,p1,k);cam.quaternion.copy(q0).slerp(q1,k);
 /* the ring shows where to aim to hit the raider nearest to the sight */
 let best=null,off=.5;if(gunner.on&&war){cam.updateMatrixWorld();for(const f of war.foes){const l=f.pos.distanceTo(nestAt());if(l>REACH)continue;const p=f.pos.clone().addScaledVector(f.vel,l/FAST).project(cam),e=Math.hypot(p.x*cam.aspect,p.y);if(p.z<1&&e<off*2){off=e/2;best=p}}}
 const e=$('lead');e.hidden=!best;if(best)e.style.transform=`translate(${((best.x+1)/2*innerWidth).toFixed(1)}px,${((1-best.y)/2*innerHeight).toFixed(1)}px) translate(-50%,-50%)`}

/* ---------- the line at the top: raiders on their way, the fight, and how it ended ---------- */
let raidAt=0,heard=null,ticked=0,raidHtml='',told=0;const clock=s=>{s=Math.max(0,Math.ceil(s));return(s/60|0)+':'+String(s%60).padStart(2,'0')},manyRaiders=n=>num(n,'raider');
function endedText(e){const bits=[`Shot down ${e.killed} of ${e.came}.`];bits.push(e.hurt||e.guns?`${[e.hurt&&num(e.hurt,'new hit')+' to repair',e.guns&&num(e.guns,'gun')+' knocked out'].filter(Boolean).join(', ')}.`:'Nothing was damaged.');if(e.lost)bits.push(`They got away with ${e.lost} cr.`);return bits.join(' ')}
function alarm(){if(fl||leaving){$('raid').hidden=true;return}const D=DEF(),r=D.raid,now=performance.now()/1000;if(heard!=st){heard=st;raidAt=r?now+r.in:0}const left=raidAt-now,mineHere=r&&r.station==here;
 if(mineHere&&left<=0&&!war&&!calm&&!jump&&claiming!=r.id&&(!r.page||r.page==PAGE)){claiming=r.id;const at=here;post('/raid',{id:r.id,page:PAGE,do:'claim'}).then(()=>{if(here==at&&!war&&!jump)startWar(r)},()=>{})}
 let h='',b='',e=D.log[0];const aimBtn=gunner.on?'<button data-man="0">Leave the gun</button>':'<button class="go" data-man="1">Man the gun</button>',more=gunner.on?'':'<button data-guns="1">Defences</button>';
 if(war&&!war.sent){const hurt=Object.values(war.dmg).reduce((a,b)=>a+b,0);h=`<b>${manyRaiders(war.foes.length)} left</b><span>${[`${war.killed} shot down`,war.full?`shield ${Math.ceil(war.charge)} of ${war.full}`:'',hurt?num(hurt,'hit')+' on the station':'no damage yet',war.foes.some(f=>f.loot)?'<em>one has your credits, stop it</em>':war.foes.some(f=>f.mode=='rob')?'<em>one is robbing the core</em>':''].filter(Boolean).join(', ')}</span>`;b=aimBtn+more}
 else if(r&&!mineHere){h=`<b>Raiders ${left>0?'on their way to':'are at'} ${esc(r.station)}</b><span>${manyRaiders(r.small+r.heavy)}${left>0?', there in '+clock(left):''}</span>`;b=`<button class="go" data-warp="${esc(r.station)}">Go there</button>`}
 else if(r&&!war?.sent){h=`<b>${left>0?'Raiders on their way':'Raiders are here'}</b><span>${manyRaiders(r.small+r.heavy)}${r.heavy?`, ${r.heavy} of them heavy`:''}${left>0?', here in '+clock(left):r.page&&r.page!=PAGE?', fought on your other screen':''}.${r.loot?` They are after ${r.loot} cr.`:''}</span>`;b=(calm?'':aimBtn)+more}
 else if(e&&e.at>mem('raid-seen',0)){if(!told)told=now;if(now-told>60){keep('raid-seen',e.at);told=0}h=`<b>Raid on ${esc(e.station)} is over</b><span>${endedText(e)}</span>`;b=(gunner.on?aimBtn:e.station==here?more:'')+'<button data-raidok="1">Close</button>'}
 else if(tip()){const k=tip();h=`<b>${FR[k].name} reported</b><span>Your contact says one is passing. It carries up to ${CV().convoys[k].crates*CV().convoys[k].each} cr.</span>`;b='<button class="go" data-craft="1">See the report</button><button data-tipok="1">Close</button>'}
 else if(gunner.on){h='<b>Your gun</b><span>Nothing to shoot at. '+(wide()?'The mouse aims, hold the button to fire.':'Drag to aim, it fires while you touch.')+'</span>';b=aimBtn}
 document.body.classList.toggle('raided',!!h);$('raid').hidden=!h;const x=`<div>${h}</div>${b}`;if(h&&raidHtml!=x)$('raid').innerHTML=raidHtml=x}

/* ---------- the panel: what stands here, what you can buy, and what is broken ---------- */
let gunHtml='',gunMsg='';
function openGuns(at){mark();closeTerm();yard(false);board(false);map(false);shutShip();ship={guns:at??'all'};$('ship').hidden=false;$('bd').setAttribute('aria-pressed',true);$('vd').hidden=true;$('vt').textContent='Defences at '+here;gunHtml=gunMsg='';$('vb').innerHTML='<div id="gl"></div>';
 follow=null;const p=typeof at=='number'?mountAt(at):at=='mine'?TOWER:null;p?focus(p,wide()?46:58):(Object.assign(goal,OVER()),goal.d=Math.min(goal.d,190));drawGuns()}
/* buying is two steps: what, then where. Nothing is paid until a place is chosen */
const allSpots=()=>{const r=$('ship').getBoundingClientRect(),l=$('list').getBoundingClientRect(),w=wide()?r.left-l.right:innerWidth;return Math.max(150,Math.min(400,76/Math.tan(cam.fov*Math.PI/360)*innerHeight/Math.max(200,w)))};
function placing(k){if(ship?.guns==null)return;ship.place=k||null;spotOver=null;gunHtml=gunMsg='';if(k){ship.guns='all';follow=null;Object.assign(goal,OVER(),{x:0,z:0,d:allSpots()})}else Object.assign(goal,OVER(),{d:Math.min(OVER().d,190)});drawGuns();$('vb').scrollTop=0}
async function order(body){gunMsg='';try{await post('/defense',{station:here,...body})}catch(x){gunMsg=x.message}while(busyPoll)await new Promise(r=>setTimeout(r,50));await poll();gunHtml='';if(typeof ship?.guns=='number'&&!standsAt(ship.guns)){ship.guns='all';Object.assign(goal,OVER())}drawGuns()}
function buyAt(i){if(!canPlace(i))return;const k=ship.place;ship.place=null;gunHtml='';Object.assign(goal,OVER(),{d:Math.min(OVER().d,190)});drawGuns();return order({do:'buy',kind:k,mount:i})}
const HARM=['','Hit','Badly hit','Wrecked'];
function drawGuns(){const D=DEF(),l=gunsHere(),lv=hurtHere(),r=D.raid,at=ship?.guns;$('bd').innerHTML='Defences'+(r?' <b>raid</b>':'');if(at==null||!$('gl'))return;$('vs').textContent=`Wallet ${D.wallet} cr. Contracts and raids pay credits.`;
 const free=MOUNT.map((_,i)=>i).filter(i=>!standsAt(i)),kc=(p,t,b,btn)=>`<div class="kc">${p?`<span class="pay">${p}</span>`:''}<b>${t}</b><small>${b}</small>${btn?`<div class="row">${btn}</div>`:''}</div>`,busyHere=r?.station==here,hurt=partsOf(kind).filter(p=>lv[p]),outs=l.filter(i=>i.out),bill=D.fix*(outs.length+hurt.reduce((s,p)=>s+lv[p],0)),pay=Math.min(bill,Math.floor(D.wallet/D.fix)*D.fix);
 const h=ship.place?`<h3>Place the ${GUN[ship.place].name.toLowerCase()}</h3><p>Choose one of the marked places on the station, or pick it here. You pay ${D.prices[ship.place]} cr when you choose.</p>${free.length?`<div class="row spots">${free.map(i=>`<button data-spot="${i}">${upper(MOUNT[i][2])}</button>`).join('')}</div>`:'<p>Every place is taken.</p>'}<div class="row"><button data-put="">Cancel</button></div>`:`${swap('guns')}${gunMsg?`<p id="ke" class="bad">${esc(gunMsg)}</p>`:''}<h3>Standing here</h3>${kc('','Your gun','On the tower in front of the core. It fires only while you are on it.','<button data-man="1">Man the gun</button>')}
 ${[...l].sort((a,b)=>(b.mount==at)-(a.mount==at)||a.mount-b.mount).map(i=>kc('',GUN[i.kind].name,`${upper(MOUNT[i.mount][2])}.${i.out?' <em>Knocked out, does nothing until it is repaired.</em>':''}`,`<button data-def="scrap" data-gun="${i.id}" ${busyHere?'disabled':''}>Take down${i.out?'':`, returns ${D.prices[i.kind]/2} cr`}</button>`)).join('')}
 <h3>Buy</h3><p>${free.length?`You choose the place next. ${free.length} of ${MOUNT.length} free.`:'Every place is taken.'}</p>${!free.length?'':Object.keys(D.prices).map(k=>kc(D.prices[k]+' cr',GUN[k].name,GUN[k].what,`<button data-put="${k}" ${D.prices[k]>D.wallet?'disabled':''}>Buy</button>`)).join('')}
 <h3>Damage</h3>${bill?`<ul>${hurt.map(p=>`<li>${HURT[p][0]}: ${HARM[lv[p]].toLowerCase()}</li>`).join('')}${outs.map(i=>`<li>${GUN[i.kind].name}, ${MOUNT[i.mount][2]}: knocked out</li>`).join('')}</ul><div class="row"><button class="go" data-def="repair" ${!pay||busyHere?'disabled':''}>${pay==bill?`Repair everything, ${bill} cr`:pay?`Repair ${pay/D.fix} of ${bill/D.fix}, ${pay} cr`:`Repairs cost ${bill} cr`}</button></div>`:'<p>None.</p>'}${(st.projects.find(p=>p.name==here)?.repos||[]).length?"<p>Every commit in this station's repos repairs one hit on the station for free.</p>":''}
 <h3>Raids</h3><p>Raiders come every few hours, while you are here. The larger the station, the more of them, and a raid that goes badly makes the next one smaller. They break what they hit and one of them goes for your wallet: shoot it down before it is gone and you keep the money. Agents and worktrees are never harmed.</p><div class="row"><button data-def="lure" ${r?'disabled':''}>Lure raiders here now</button></div>
 ${D.log.filter(e=>e.station==here).slice(0,8).map(e=>kc('',ago(e.at)=='now'?'Just now':ago(e.at)+' ago',endedText(e))).join('')}`;if(h!=gunHtml)$('gl').innerHTML=gunHtml=h}
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;if(b.id=='bd')ship?.guns!=null?(shutShip(),leave()):openGuns();if(d.guns)openGuns();if(d.man)man(d.man=='1');if(d.raidok){keep('raid-seen',DEF().log[0]?.at||0);told=0;alarm()}
 if(d.put!=null)placing(d.put);if(d.spot)buyAt(+d.spot);if(d.def){b.disabled=true;order({do:d.def,id:d.gun})}});
