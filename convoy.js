/* Your own ship, and the cargo convoys it raids. The server says which convoys are in reach and what a crate is worth, and keeps the money and the hull (convoy.py);
   the raid is flown in fight.js, and its outcome is reported once at the end.
   Loaded before live.js, like defense.js. */

/* ---------- your ship and the slip it stands on. Both are there only once it is bought ---------- */
const SLIP=V(-44.5,0,-24),BERTH=V(-44.5,2.35,-24),RAIDER_JET=[[[-1.15,.1,-4.75,.42],[1.15,.1,-4.75,.42],[0,.95,-4.35,.26]],4.6];
const CV=()=>st.convoy||{ship:null,price:300,fit:30,mend:20,log:[],run:null,convoys:{}},myShip=()=>CV().ship,slipHere=()=>!!CV().slip&&CV().slip==here;
/* worn: 0 whole, 1 hit, 2 badly hit. The ship shows what its hull has been through */
const wornBy=h=>h>75?0:h>45?1:2;
function raiderShip(c,worn=0){const k=new Kit,h=tint(c);dice=seeded('corsair');
 slab(k,F.hull,[[-1.5,-4],[-1.9,-.6],[-1,2.4],[-.45,4.6],[.45,4.6],[1,2.4],[1.9,-.6],[1.5,-4]],.9,0,-.35,0);slab(k,F.dark,[[-1.1,-3.8],[-1.3,-.4],[-.5,2.6],[.5,2.6],[1.3,-.4],[1.1,-3.8]],.55,0,-.9,0);slab(k,F.mid,[[-.8,-3.6],[-.95,.2],[-.35,2],[.35,2],[.95,.2],[.8,-3.6]],.6,0,.55,0);
 k.box(M.win,.62,.14,.05,0,.86,2.02).box(M.win,.05,.12,.7,.72,.86,1.05,-.33).box(M.win,.05,.12,.7,-.72,.86,1.05,.33).box(F.dark,.5,.4,3,0,1.25,-1.9).box(F.dark,.14,1.5,1.5,.25,2,-3,0,-.3).box(F.dark,.05,1.3,.05,-.4,1.9,-.9).box(NAV,.09,.09,.09,.25,2.85,-3.3);
 for(const s of[-1,1]){slab(k,F.hull,(l=>s>0?l:l.map(([a,b])=>[-a,b]).reverse())([[1.5,-3.2],[1.5,.6],[3.7,-1.2],[4.1,-3]]),.24,0,.02,0);k.box(h.p,.9,.03,.34,s*2.9,.28,-2.3).box(h.g,.05,.05,1.2,s*3.96,.15,-2.3).box(F.dark,.5,.5,2.6,s*2.45,-.2,-.7).cyl(F.dark,.1,2.5,s*2.45,-.2,1.5,.08,10,Math.PI/2).cyl(F.hull,.17,.5,s*2.45,-.2,2.5,.17,10,Math.PI/2).cyl(F.dark,.62,1.5,s*1.15,.1,-4.1,.5,16,Math.PI/2).cyl(M.win,.36,.05,s*1.15,.1,-4.84,.36,14,Math.PI/2);for(let i=0;i<5;i++)k.box(F.dark,.9,.05,.12,s*1.1,.58,-1-i*.42)}
 k.box(F.dark,.55,.6,3.4,-1.65,.45,-1.6).cyl(F.dark,.36,1,0,.95,-4,.28,12,Math.PI/2).cyl(M.win,.2,.05,0,.95,-4.48,.2,12,Math.PI/2).box(G.black,1.5,.04,1.8,0,-.92,-.9);for(const s of[-1,1])k.box(h.g,.05,.05,1.6,s*.85,-.93,-.9);for(const[x,z]of[[-1.2,-3],[1.2,-3],[0,2]])k.box(F.dark,.22,.8,.3,x,-1.2,z).box(F.dark,.6,.1,.8,x,-1.62,z);

 /* plating laid on plating, hatches, pipes and the small things a yard leaves on a hull */
 for(const s of[-1,1]){k.box(F.hull,.7,.1,1.1,s*.95,.6,.9,s*-.16).box(F.dark,.34,.05,.5,s*.95,.66,.95).box(F.mid,1,.09,.8,s*1.9,.3,-1.5).box(F.hull,.5,.14,1.5,s*2.9,.32,-1.9).box(F.dark,.12,.1,2.2,s*1.45,.6,-2.3).cyl(F.dark,.05,2.6,s*.62,1.1,-2.2,.05,6,Math.PI/2).box(F.mid,.3,.3,.5,s*3.4,.18,-2.9).box(F.dark,.5,.16,.3,s*1.5,-.5,2).cyl(F.dark,.2,.35,s*1.5,.5,-.4,.16,10).box(F.dark,.26,.26,.26,s*3.9,.14,-3.05).box(M.win,.08,.05,.05,s*.5,.2,4.4).box(F.rust,.34,.05,.6,s*2.1,.37,-2.9);for(let i=0;i<4;i++)k.box(F.dark,.05,.04,.9,s*(.25+i*.16),1.18,.1).cyl(F.dark,.03,.06,s*(1.7+i*.45),.31,-.9-i*.28,.03,6);k.box(G.black,.5,.05,.7,s*2.45,.1,-1.5)}
 k.box(F.mid,.9,.12,.9,0,1.2,.5).cyl(F.dark,.26,.2,0,1.34,.5,.2,12).box(F.dark,.06,.5,.06,.1,1.6,.5).box(F.hull,1.5,.12,.5,0,.6,3.1).box(F.dark,.5,.08,1,0,.64,3.4).cyl(F.hull,.09,1.4,.7,.2,3.9,.06,8,Math.PI/2).box(stripe('#8d7a55'),.9,.02,.16,0,1.47,-2.2);
 for(let i=0;i<worn*9;i++){const a=dice(),x=(dice()-.5)*6,z=-3+dice()*(Math.abs(x)>1.6?1.9:5),w=.3+dice()*.5;k.cyl(CHAR,w,.03,x,Math.abs(x)>1.5?.33:.62+.02*i%.1,z,w*.8,7);if(a<.5)k.box(worn>1&&a<.14?EMBER:M.pit,w*.7,.05,w*.4,x,Math.abs(x)>1.5?.35:.72,z,a*6)}
 dice=R;return k.out()}
function slipGeo(){const k=new Kit,g=new T.Group;plat(k,0,0,11.5,13,tint(color),'#3c4247','#8d7a55');truss(k,0,15,16,false);for(const s of[-1,1])k.box(G.dark,.5,3.4,.5,s*4.9,2.3,-5).box(G.hull,.9,.5,1.1,s*4.9,4.1,-4.8).box(M.win,.5,.08,.05,s*4.9,3.84,-4.22);k.box(G.dark,9.8,.3,.3,0,3.9,-5.1).box(G.hull,1.6,1.4,2,-4.3,1.3,3.8).box(G.dark,1.1,.9,1.3,-4.2,1.1,1.6).box(tint(color).g,.04,.05,1,-3.48,1.5,3.8);g.add(k.out());return g}
/* bring the slip and the ship on it in line with the server: what was bought is flown in, and the ship leaves and lands by itself */
function craft(){const c=CV(),r=c.run;if(r&&r.page==PAGE&&!fl&&!leaving)return giveUp(r);const worn=wornBy(c.ship?.hull??100),quiet=first||calm||!!jump;
 if(slipHere()&&!part.slip){part.slip='coming';const g=slipGeo(),stand=()=>{part.slip=g;put(g,SLIP.x,0,SLIP.z);put(hit(9,5,11,{craft:1}),SLIP.x,2.6,SLIP.z);sig.wounds='';craft()};if(quiet)stand();else fly({geo:slung({g}),jet:slungJet,pad:SLIP.clone(),stay:()=>{stand();fly({geo:slung(),jet:slungJet,pad:SLIP.clone(),leave:true,wait:.6})}})}
 const home=slipHere()&&c.ship&&part.slip&&part.slip!='coming'&&!r&&!fl&&!leaving;if(home&&part.craft&&part.craft!='coming'&&part.worn!=worn){wipe(part.craft);part.craft=null;part.worn=worn;part.craft=put(raiderShip(color,worn),BERTH.x,BERTH.y,BERTH.z)}
 if(home&&!part.craft){part.craft='coming';part.worn=worn;const stand=()=>{part.craft=put(raiderShip(color,worn),BERTH.x,BERTH.y,BERTH.z)};if(quiet)stand();else fly({geo:raiderShip(color,worn),jet:RAIDER_JET,pad:BERTH.clone(),stay:stand})}
 else if(!home&&part.craft&&part.craft!='coming'){const g=part.craft;part.craft=null;quiet?wipe(g):fly({geo:g,jet:RAIDER_JET,pad:BERTH.clone(),leave:true,wait:.7})}
 drawCraft()}

/* ---------- the way out and back: stars stretch, as on a warp ---------- */
let rush=null;/* t runs up; in the middle, where the screen is dark, the scene is changed */
function rushTo(mid){rush={t:0,mid}}
function drawRush(dt){const j=rush;j.t+=dt;if(j.t>1&&j.mid){const m=j.mid;j.mid=null;m()}const u=j.t;cv.style.opacity=u<1?1-Math.max(0,(u-.55)/.45):Math.min(1,(u-1)/.6);stretch(u,u<1?u:Math.max(0,1-(u-1.1)/.9));if(u>2){rush=null;stretch();cv.style.opacity=1}}
const lockMouse=()=>{if(wide())try{cv.requestPointerLock()?.catch?.(()=>{})}catch{}};
async function launch(kind){if(fl||leaving||jump||rush)return;leaving=true;craftMsg='';snd.wake();lockMouse();try{await post('/convoy',{do:'launch',kind,station:here,page:PAGE})}catch(e){leaving=false;craftMsg=e.message;if(document.pointerLockElement)document.exitPointerLock();return drawCraft()}
 while(busyPoll)await new Promise(r=>setTimeout(r,50));await poll();const run=CV().run;if(!run||run.page!=PAGE){leaving=false;return}closeTerm();shutShip();follow=null;document.body.classList.add('fly');craft();focus(SLIP,95);setTimeout(()=>rushTo(()=>{leaving=false;startHunt(run)}),2100)}
function flyBack(){const f=fl;if(f.phase=='home')return;const lost=f.phase=='dead';f.phase='home';f.over={id:f.run.id,page:PAGE,do:'over',station:here,crates:lost?0:f.crates,hull:Math.round(f.hull),lost,killed:f.killed};giveUp.id=f.run.id;reportRaid(f.over);rushTo(()=>{clearRaid();overview();Object.assign(view,goal);back=null;craft();openCraft()})}
let reportRaid=async x=>{for(let i=0;i<5;i++)try{await post('/convoy',x);break}catch(e){if(/over/.test(e.message))break;await new Promise(r=>setTimeout(r,1500))}while(busyPoll)await new Promise(r=>setTimeout(r,50));await poll()};
/* this page was loaded again in the middle of a raid: the ship comes back without loot and in a worse state, if it comes back */
function giveUp(r){if(giveUp.id==r.id)return;giveUp.id=r.id;reportRaid({id:r.id,page:PAGE,do:'quit',station:here})}

/* ---------- the panel: the ship, the convoys in reach, and how the last raids went ---------- */
let craftHtml='',craftMsg='';const swap=on=>`<div class="row">${[['guns','Defences'],['craft','Your ship']].map(([k,n])=>`<button ${on==k?'class="go"':`data-${k}="1"`}>${n}</button>`).join('')}</div>`;
const ranText=e=>e.lost?'Shot down. The ship and its crates are lost.':`${e.crates?`${num(e.crates,'crate')} brought home, ${e.got} cr`:'Came home with nothing'}. ${num(e.killed,'target')} destroyed, hull at ${e.hull}%.`;
function openCraft(){craftMsg='';mark();closeTerm();yard(false);board(false);map(false);shutShip();ship={craft:true};$('ship').hidden=false;$('bd').setAttribute('aria-pressed',true);$('vd').hidden=true;$('vt').textContent='Your ship';craftHtml='';$('vb').innerHTML='<div id="cl2"></div>';follow=null;slipHere()?focus(SLIP,wide()?64:74):(Object.assign(goal,OVER()),goal.d=Math.min(goal.d,190));drawCraft()}
function drawCraft(){if(!ship?.craft||!$('cl2'))return;const c=CV(),s=c.ship,w=DEF().wallet,card=(p,t,b,btn)=>`<div class="kc">${p?`<span class="pay">${p}</span>`:''}<b>${t}</b><small>${b}</small>${btn?`<div class="row">${btn}</div>`:''}</div>`,need=s?100-s.hull:0,pay=Math.min(need,w),no=!s||s.hull<c.fit||c.run||DEF().raid||calm||s.station!=here;
 $('vs').textContent=`Wallet ${w} cr`;
 const why=!s?'':c.run?'Your ship is out.':calm?'Reduced motion is switched on for this computer, so raids cannot be flown here.':DEF().raid?'Raiders are on their way to your station, so the ship stays in.':s.hull<c.fit?`<em>The hull needs ${c.fit}% to fly.</em>`:'';
 const cards=Object.entries(c.convoys).map(([k,v])=>card(`up to ${v.crates*v.each} cr`,FR[k].name,`${v.crates} crates at ${v.each} cr, ${num(v.turrets,'turret')}${v.escorts+v.heavy?`, ${num(v.escorts+v.heavy,'escort')}${v.heavy?', one of them heavy':''}`:''}.${v.in>0?` Next one in ${until(Date.now()/1000+v.in)}.`:''}`,s?`<button class="${no||v.in>0?'':'go'}" data-launch="${k}" ${no||v.in>0?'disabled':''}>Raid it</button>`:'')).join('');
 const h=`${swap('craft')}${craftMsg?`<p id="ke" class="bad">${esc(craftMsg)}</p>`:''}${s?`<h3>Hull ${s.hull}%</h3><span class="bar hull"><i style="width:${s.hull}%"></i></span><p>${need?`Every commit mends ${c.mend}% for free.`:'No damage.'}</p>${need?`<div class="row"><button data-craft="repair" ${pay&&!c.run?'':'disabled'}>${pay>=need||!pay?`Repair it, ${need} cr`:`Repair ${pay}%, ${pay} cr`}</button></div>`:''}${s.station!=here?`<p>It stands at ${esc(s.station)}.</p><div class="row"><button class="go" data-warp="${esc(s.station)}">Go there</button></div>`:''}`
  :card(c.price+' cr',c.slip?'A new ship':'A raider of your own',c.slip?c.slip==here?'':'It gets a slip at this station.':'For raiding cargo convoys. Shot down, it is gone.',`<button class="go" data-craft="buy" ${w<c.price?'disabled':''}>Buy</button>`)}
 <h3>Reported convoys</h3>${why?`<p>${why}</p>`:''}${cards}
 ${c.log.length?`<h3>Your raids</h3>${c.log.slice(0,8).map(e=>card(e.got?e.got+' cr':'',FR[e.kind].name,(ago(e.at)=='now'?'Just now':ago(e.at)+' ago')+'. '+ranText(e))).join('')}`:''}`;if(h!=craftHtml)$('cl2').innerHTML=craftHtml=h}
async function craftDo(what){craftMsg='';try{await post('/convoy',{do:what,station:here})}catch(e){craftMsg=e.message}while(busyPoll)await new Promise(r=>setTimeout(r,50));await poll();craftHtml='';if(what=='buy'&&slipHere()&&ship?.craft)focus(SLIP,wide()?64:74);drawCraft()}
/* a convoy that was not there when you last looked is reported once, at the top of the page */
function tip(){const c=CV(),known=mem('tips',[]),l=Object.entries(c.convoys);if(!c.ship||c.ship.hull<c.fit||c.run||calm||ship?.craft)return null;const gone=known.filter(k=>!(c.convoys[k]?.in>0));if(gone.length!=known.length)keep('tips',gone);return l.find(([k,v])=>!(v.in>0)&&!gone.includes(k))?.[0]||null}
const tipsRead=()=>keep('tips',Object.entries(CV().convoys).filter(([,v])=>!(v.in>0)).map(([k])=>k));
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;if(d.tipok||d.craft=='1'){tipsRead();alarm()}if(d.launch)launch(d.launch);else if(d.craft=='1')openCraft();else if(d.craft){b.disabled=true;craftDo(d.craft)}else if(d.fly=='home')flyHome();else if(d.fly=='on'){hold1(false);lockMouse()}});
