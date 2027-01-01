/* The live station. Everything on screen comes from /state and /log; if it has no real source, it is not drawn (the dock crew is the one exception). */
const remote=!/^(127\.0\.0\.1|localhost)$/.test(location.hostname); /* on the phone, over Tailscale: ask less often, for mobile data */
const get=async(u,o)=>{const r=await fetch(u,o),j=await r.json();if(!r.ok)throw Error(j.error||r.status);return j};
const post=async(u,d)=>{const r=await fetch(u,{method:'POST',headers:{'Content-Type':'application/json','X-Station':'1'},body:JSON.stringify(d)}),j=await r.json();if(!r.ok)throw Error(j.error||r.status);return j};
const mem=(k,d)=>{try{return JSON.parse(localStorage.getItem('station-'+k))??d}catch{return d}},keep=(k,v)=>{try{localStorage.setItem('station-'+k,JSON.stringify(v))}catch{}};
const ago=t=>{const m=(Date.now()/1000-t)/60;return m<1?'now':m<60?(m|0)+'m':m<1440?(m/60|0)+'h':(m/1440|0)+'d'},cut=(s,n)=>s.length>n?s.slice(0,n-1)+'…':s;


const WHY={ask:'asked you something',cut:'stopped before finishing',done:'finished its turn'};
const HUE={rust:'#7fdcff',ocean:'#ffd27a',giant:'#7ff0d0',ice:'#ff9a6b',moss:'#e8b7ff',ash:'#9fd0ff'},IDLE={ask:'#ff8a3c',cut:'#ff5d6c',done:'#8f8a80'};
let ship=null,back=null,st={agents:[],projects:[],facts:{},work:{}},here=null,sel=null,first=true,pinned=new Set,visited=new Set;
const dying=[],hauls=[],pend=new Map,known=new Set;const world=new T.Group;sc.add(world);
const drones=new Map,hits=[],tags=[],flights=[],decks=[],sats=[];
const mine=()=>st.agents.filter(a=>a.project==here),busy=a=>a.status=='working',
 /* it ended its turn, but a command, subagent or timer of its own is still running and will wake it: not finished */
 holds=a=>!busy(a)&&a.status!='blocked'&&a.waits?.length>0,up=a=>busy(a)||holds(a),holdFor=a=>{const w=a.waits[0],m=a.waits.length-1;return w.what+(w.until?', wakes in '+ago(2*Date.now()/1000-w.until):w.since?', '+ago(w.since):'')+(m?`, and ${m} more`:'')},
 look4=a=>pinned.has(a.id)||visited.has(a.id)||up(a)||a.status=='blocked'||(!a.aside&&Date.now()/1000-a.at<86400*$('win').value);
const waiting=p=>st.agents.filter(a=>a.project&&(!p||a.project==p)&&!up(a)&&look4(a)&&!a.aside);
const act=async(u,d)=>{try{await post(u,d);await poll()}catch(e){$('err').textContent=e.message}};
const hit=(w,h,d,data)=>{const m=new T.Mesh(new T.BoxGeometry(w,h,d));m.visible=false;m.userData=data;hits.push(m);return m};
const tag=(cls,fn)=>{const e=document.createElement('div');e.className='tag '+cls;$('tags').append(e);const t={e,fn};tags.push(t);return t};
const untag=t=>{t.e.remove();tags.splice(tags.indexOf(t),1)},wipe=g=>{g.parent?.remove(g);g.traverse(o=>{o.geometry?.dispose();const i=hits.indexOf(o);if(i>=0)hits.splice(i,1)})};
const put=(g,x,y,z)=>{g.position.set(x,y,z);world.add(g);return g};

/* ---------- a station. Nothing here is decoration: each part is a count or a state from /state ---------- */
const plat=(k,x,z,w,d,h,tone,edge)=>{k.box(M.dark,w,.9,d,x,0,z).box(floor(tone),w-.8,.25,d-.8,x,.5,z);
 if(edge)for(const s of[-1,1])k.box(stripe(edge),w-1.6,.02,.34,x,.633,z+s*(d/2-.95)).box(stripe(edge),.34,.02,d-2.24,x+s*(w/2-.97),.633,z);
 k.box(M.dark,w*.5,1.4,d*.5,x,-1.1,z);
 const nx=Math.max(2,Math.round(w/6)),nz=Math.max(2,Math.round(d/6));for(const s of[-1,1]){for(let i=0;i<nx;i++){const X=x-w/2+(i+.5)*w/nx;k.box(M.hull,w/nx*.42,.95,.5,X,-.02,z+s*(d/2+.1)).box(h.g,.9,.05,.05,X+w/nx*.36,.25,z+s*(d/2+.02))}
  for(let i=0;i<nz;i++){const Z=z-d/2+(i+.5)*d/nz;k.box(M.hull,.5,.95,d/nz*.42,x+s*(w/2+.1),-.02,Z).box(h.g,.05,.05,.9,x+s*(w/2+.02),.25,Z+d/nz*.36)}}};
const fire=(c,o)=>new T.MeshBasicMaterial({color:new T.Color(c).multiplyScalar(2.2),transparent:true,opacity:o,blending:T.AdditiveBlending,depthWrite:false});
/* ---------- engines: a thin blue-white flame at each nozzle, as long as the thrust at that moment. One mesh for all nozzles of a ship ---------- */
const JET=fire('#4d8cff',.5),NOZ={fable:[[[.8,-.04,-1.22,.085],[-.8,-.04,-1.22,.085]],1.25],small:[[[.36,.01,-.55,.042],[-.36,.01,-.55,.042]],.62]};
function jets(noz,len,down){const l=[];for(const[x,y,z,r]of noz)for(const[a,b]of[[1,1],[.5,.6]])l.push(new T.ConeGeometry(r*a,len*b,8,1,true).translate(0,len*b/2,0).rotateX(down?Math.PI:-Math.PI/2).translate(x,down?0:y,down?z:0));
 const m=new T.Mesh(T.BufferGeometryUtils.mergeBufferGeometries(l),JET);m.position.set(0,down?noz[0][1]:0,down?0:noz[0][2]);m.down=down;m.visible=false;return m}
/* the four lift fans of the rotor drone blow down */
const fans=s=>jets([-1,1].flatMap(x=>[-1,1].map(z=>[x*.52*s,-.205*s,z*.42*s,.07*s])),.5*s,true),jetOf=(cls,lead)=>cls=='opus'?fans(lead?1.5:1):jets(...NOZ[cls]);
function throttle(m,u,t,seed){m.visible=u>.02;const k=u*(calm?1:1+.1*Math.sin(t*38+seed)+.05*Math.sin(t*61+seed));m.down?m.scale.y=k:m.scale.z=k}
const lampOff=std('#2b3236',.5,.2),hourMat=[lampOff,glow('#ffd9a0',.16),glow('#ffd9a0',.45),glow('#ffd9a0',.95)];
const bowl=c=>{const m=std(c,.5,.15);m.side=T.DoubleSide;return m},DISH=bowl('#d6d1c6'),dim=(c=>k=>c[k]||(c[k]=std('#'+new T.Color(k).multiplyScalar(.5).getHexString(),.6,.15)))({}),lit=(c=>k=>c[k]||(c[k]=bowl(k)))({});
let part={},sig={},color='#7fdcff',kind='plain';
const deck=(t,key,x,z,label)=>{const m={key,...shape(t,color)};m.pos=V(x,0,z);put(m.g,x,0,z);const h=hit(12,8,12,{deck:m});h.position.y=3;m.g.add(h);decks.push(m);tag('',()=>view.d<150?{p:V(x,9.4,z),h:label}:null);return m};
function build(){
 for(const t of[...tags])untag(t);for(const c of[...world.children])wipe(c);drones.clear();pend.clear();coming.clear();hauls.length=dying.length=decks.length=flights.length=sats.length=hits.length=0;part={};sig={};follow=null;
 const p=st.projects.find(p=>p.name==here);kind=p.kind;color=HUE[p.planet]||HUE.rust;setPlanet(p.planet);const h=tint(color),k=new Kit;
 truss(k,0,0,124,true);truss(k,0,14,30,false);
 k.box(M.mid,10.6,5,10.6,0,1.5,0).box(M.hull,12.2,1.3,12.2,0,.2,0).box(M.dark,11.4,.7,11.4,0,3.1,0).box(M.mid,7.6,4,7.6,0,5.5,0).box(M.dark,8.4,.6,8.4,0,6.4,0).cyl(M.hull,3.2,3,0,9,0,2.4,12).cyl(M.win,2.9,.1,0,9.3,0,2.9,24).cyl(M.dark,3.1,.5,0,10,0,2.6,12);
 for(const a of[-1,1])for(const b of[-1,1])k.box(M.hull,1.7,6.4,1.7,a*5.2,1.6,b*5.2).box(M.dark,.8,3.4,.8,a*3.6,6.6,b*3.6).box(NAV,.1,.1,.1,a*5.2,4.9,b*5.2);
 for(let i=0;i<7;i++)k.box(M.dark,.12,2.6-(i%3)*.4,1.5,-3.1+i*1.02,3.3,5.3).box(M.hull,.7,.5+(i*5%4)*.3,.5,-3+i*1.05,4.1,3.95);
 for(const[y,z,w]of[[1.9,5.33,11],[.95,5.33,11],[5.2,3.83,7],[7.1,3.83,7]])for(let i=0;i<w*2;i++)if((i*13+y*10|0)%5<2)k.box(M.win,.24,.08,.04,-w/2+.4+i*.46,y,z);
 k.cyl(M.dark,.16,7,.4,13.2,0,.05,8).cyl(M.dark,.08,4.6,-.9,12,.5,.03,6).cyl(M.dark,.07,3.4,1.3,11.6,-.6,.03,6).box(M.dark,2.4,.1,.1,.4,13.4,0).box(M.hull,1.1,1.2,1.4,-1,10.8,-.7).box(NAV,.12,.12,.12,.4,16.8,0).box(M.dark,3,2,24,0,-.6,-13);
 k.cyl(M.mid,2.6,5,0,2,-27,2.6,24,Math.PI/2).add(M.dark,new T.TorusGeometry(14,.9,10,72),0,2,-27);for(let i=0;i<4;i++)k.box(M.mid,26,.7,.7,0,2,-27,0,0,i*Math.PI/4);
 /* the ring is a clock: 24 lamps, now at the top, going back clockwise */
 part.hours=[];for(let i=0;i<24;i++){const a=Math.PI/2+i/24*6.2832,b=new T.Mesh(new T.BoxGeometry(3,2,3.2),lampOff);b.rotation.z=a+Math.PI/2;b.castShadow=true;put(b,Math.cos(a)*14,2+Math.sin(a)*14,-27);part.hours.push(b)}
 /* idle racks, one for each way of stopping */
 [['ask','Waiting for your answer'],['cut','Stopped before finishing'],['done','Finished']].forEach(([key,label],i)=>{const x=-19-17*i;if(key=='done')charger(k,x);else plat(k,x,0,13,13,tint(IDLE[key]),...(key=='ask'?['#54401c','#e8851a']:['#42191a','#c4201f']));const m={key,pos:V(x,0,0)};decks.push(m);const b=hit(13,2,13,{deck:m});put(b,x,.5,0);tag('',()=>{const n=mine().filter(a=>look4(a)&&!up(a)&&a.stop==key).length;return{p:V(x,[5,10,16.5][i],i==2?-9:-6),h:view.d<150||n&&key!='done'?`${label} <b>${n}</b>`:''}})});
 plat(k,CLIENT.x,CLIENT.z,9.5,17,h,'#39453c','#8fae86');truss(k,CLIENT.x,-8.8,5.6,false);for(const z of[-5.2,1.4])k.box(G.dark,.5,2.6,.5,CLIENT.x-3.6,1.7,CLIENT.z+z).box(G.dark,1.7,.3,.5,CLIENT.x-2.75,2.6,CLIENT.z+z);put(hit(6,4.5,15,{client:1}),CLIENT.x,CLIENT.y+1.2,CLIENT.z);
 tag('',()=>{const l=deals(),o=l.filter(c=>c.state=='offered').length,n=l.filter(c=>c.state=='open').length,way=sig.cl=='coming'||st.contracts?.asking?.[here]?.busy;
  return view.d<260||o||way||l.some(soon)?{p:V(CLIENT.x,CLIENT.y+6.6,CLIENT.z),h:`<button data-client="1">${way?'A client is on its way':sig.cl=='in'?`Client${n?`, <b>${n}</b> open ${n==1?'contract':'contracts'}`:''}${o?`<em>${num(o,'offer')}, ${until(Math.min(...l.filter(c=>c.state=='offered').map(c=>c.until)))} left</em>`:''}`:'Client pad, nobody docked'}</button>`}:null});
 deck('dock','read',19,0,'Reading');deck('shop','write',36,0,'Thinking and writing');deck('gate','run',53,0,'Running commands');
  part.tug={g:droneGeo('#ffb347',true),pos:PARK.clone(),seed:4};put(part.tug.g,PARK.x,PARK.y,PARK.z);part.tug.g.rotation.order='YXZ';part.tug.g.add(part.tug.jet=fans(1.5));
 if(kind=='research'){plat(k,-6+0,28,34,14,h,'#505a62');truss(k,-6,20,6,false);plat(k,34,28,40,15,h,'#23282d');k.box(M.dark,8,.8,2,12.5,-.2,28);
  part.towers=[...Array(8)].map((_,i)=>{const x=-18.5+(i%4)*5,z=24.8+(i/4|0)*6,b=new Kit,l=new Kit,o=new Kit;b.cyl(M.dark,1.9,1.2,x,1.2,z);for(let j=0;j<4;j++){b.cyl(M.mid,1.55,.45,x,2.2+j*1.15,z);l.cyl(h.g,1.35,.7,x,2.75+j*1.15,z);o.cyl(lampOff,1.35,.7,x,2.75+j*1.15,z)}b.cyl(M.hull,1.85,1.1,x,7.2,z,1.2);world.add(b.out());const r={l:l.out(),o:o.out()};world.add(r.l,r.o);return r});
  tag('',()=>{const b=st.facts.backtests;return b?{p:V(-11,9.4,28),h:`Backtest towers <b>${b.running.length}</b> of ${b.slots} running${b.queued?`<em>${b.queued} queued</em>`:!b.running.length&&view.d<190?', last run '+ago(b.last)+' ago':''}`}:null});
  tag('',()=>{const b=st.facts.backtests;if(!b)return null;const f=b.week.filter(j=>!j.ok).length;return{p:V(34,6.6,28),h:`Backtests this week <b>${b.week.length}</b>`+(view.d<150?`, ${b.week.filter(j=>j.r>0).length} made money, ${f} failed to run`:'')}});
  tag('',()=>{const c=st.facts.code;return c?{p:V(66,8,24),h:!part.ship?(c.loaded?`<button data-cargo="1">Next cargo ship on its way, ${num(c.loaded,'unpushed commit')}</button>`:'Cargo ship left with the push, the next one is on its way'):c.loaded?`<button data-cargo="1">Cargo ship loading <b>${c.loaded}</b> unpushed commits</button>`:'Cargo dock, everything is pushed'}:null});plat(k,66,28,14,24,h,'#4a4334','#d9b25a');truss(k,57,28,6,true)}
 if((st.projects.find(p=>p.name==here).repos||[]).length){plat(k,29,54,88,22,h,'#22272c','#7d8a94');shed(k);newCrew();truss(k,12,41,12,false);truss(k,46,40,10,false);
  const name=(cls,f)=>tag(cls,()=>{const t=f(),p=t&&treePos(t.path);return p?{p:p.add(V(0,2.4,0)),h:`${esc(t.title||t.branch||t.name)}<small>${holdsText(t)}</small><small>${esc(t.branch||t.name)}, ${gb(t.kb)}</small>`}:null});name('shp',()=>hover);name('shp',()=>ship&&ship.path!=hover?.path&&parked().find(t=>t.path==ship.path));
  /* close up, every ship says what it is about */
  for(let i=0;i<120;i++)tag('abt',()=>{if(view.d>62||view.z<30)return null;const t=sig.list?.[i];return!t||!sig.docked.has(t.path)||t.path==hover?.path||t.path==ship?.path?null:{p:sig.docked.get(t.path).clone().add(V(0,-1.2,shipL(t)/2+(t.edits?2:1))),h:esc(t.title||t.branch||t.name)}});
  tag('',()=>{const l=parked();return l.length?{p:V(29,6,50),h:`<button data-yard="1">Hangar, <b>${l.length}</b> worktrees, ${gb(l.reduce((s,t)=>s+t.kb,0))}</button>`}:null})}
 if(kind=='youtube'){plat(k,0,28,46,14,h,'#3b444c');
  tag('',()=>{const v=st.facts.videos;return v?{p:V(0,6.5,26),h:`Finished cuts <b>${v.cuts.length}</b>`}:null})}
 if(kind=='market')plat(k,0,28,46,14,h,'#3b444c');
 arsenal(k);world.add(k.out());tag('sec',()=>view.d>70?{p:V(0,20,0),h:`<b style="color:${color}">${esc(here)}</b>`}:null);
 tag('',()=>{const l=view.d<150&&st.facts.usage?.limits;return l?.length?{p:V(tankX(Math.min(l.length,4)/2-.5),10.9,TZ),h:'Claude used: '+l.slice(0,4).map(x=>`${x.model?esc(x.model):x.span>9e4?'week':'session'} <b>${pc(x)}</b>`).join(', ')}:null});refresh()}

/* one parked ship per open worktree. A box on it is a commit that is not in master: orange is only on this Mac, the station's colour is on GitHub too.
   Loose red pieces in front and a red beacon are files not committed. Longer means more disk. A lit window means something uses it.
   Every commit is the same crate, on a ship, in the freighter and under a drone. Nothing here changes size, appears or vanishes in view.
   Order when you arrive: work that could be lost, then other unmerged work, then the rest. After that a ship keeps its berth, and a new one takes a free berth */
const CR=[.6,.52,.6];
const parked=()=>{const r=(st.projects.find(p=>p.name==here)?.repos||[]).map(x=>x.split('/').pop());return(st.facts.trees||[]).filter(t=>r.includes(t.repo)).sort((a,b)=>rank(a)-rank(b)||b.kb-a.kb)};
const rank=t=>t.state=='work'?t.local||t.edits?0:1:2+['use','new','done'].indexOf(t.state),onShip=t=>Math.max(0,t.n-(pend.get(t.path)||0)),holdsText=t=>[t.n&&`${num(t.n,'commit')} not in master${t.local?t.local==t.n?', only on this Mac':`, ${t.local} only on this Mac`:''}`,t.edits&&num(t.edits,'uncommitted file')].filter(Boolean).join('<br>')||{use:'All in master, something still points at it',new:'Touched today, nothing unmerged',done:'Finished, all in master'}[t.state]||'';
const shipL=t=>1.6+Math.min(3.4,Math.sqrt(t.kb/1e6)*1.45),LOOSE=tint('#ff4d5e'),LOCAL='#ff7a2a';
const slot=(t,i)=>{const L=shipL(t),r=Math.max(2,Math.floor((L-.2)/.63));return V((i%3-1)*.63,.81+(i/(3*r)|0)*.54,-L/2+.45+((i/3|0)%r)*.63)};
function shipAt(kit,t,to){const k=new Kit,p=V(0,0,0);dice=seeded(t.path);const L=shipL(t),done=t.state=='done',n=Math.min(onShip(t),72);
 const m=done?F.grey:F.pale,b=-L/2,f=L/2,side=(w,n,q)=>[[-w,b],[-w,f-q],[-n,f+.55],[n,f+.55],[w,f-q],[w,b]],at=(M,w,h,d,X,Y,Z,...o)=>k.box(M,w,h,d,p.x+X,p.y+Y,p.z+Z,...o);
 slab(k,m,side(.98,.4,.15),.26,p.x,p.y+.29,p.z);slab(k,F.dark,side(.8,.3,.3),.5,p.x,p.y-.2,p.z);slab(k,m,side(.5,.2,.5),.3,p.x,p.y-.5,p.z);
 for(const s of[-1,1]){at(m,.34,.5,L*.56,s*1.16,.02,-L*.17);at(F.dark,.2,.28,L*.34,s*1.38,-.02,-L*.12);k.cyl(F.dark,.24,.6,p.x+s*1.16,p.y+.02,p.z+b-.22,.17,12,Math.PI/2).cyl(F.dark,.3,.55,p.x+s*.42,p.y-.06,p.z+b-.25,.22,12,Math.PI/2);at(F.dark,.07,.2,L-.3,s*.96,.62,-.1);at(F.dark,.5,.08,.4,s*1.5,-.1,-L*.32)}
 at(F.dark,.62,.24,.5,0,.5,f+.05);at(F.dark,.03,.7,.03,-.3,.9,f+.1);at(t.use?tint(color).g:lampOff,.46,.05,.04,0,.52,f+.31);at(t.use?tint(color).g:lampOff,.04,.04,.7,.72,.2,f-.4);
 for(let i=0;i<n;i++){const s=slot(t,i);crate(k,i<t.n-t.local?color:LOCAL,...CR,p.x+s.x,p.y+s.y,p.z+s.z,i)}
 if(t.edits){k.cyl(F.dark,.035,1.5,p.x+1.2,p.y+.8,p.z+L/2-.5,.02,6).box(LOOSE.g,.13,.13,.13,p.x+1.2,p.y+1.6,p.z+L/2-.5);}
 dice=R;for(const[m,l]of k.m)for(const g of l)kit.add(m,g,to.x,to.y,to.z)}
/* the berth is painted: orange, something here exists only on this Mac; station colour, unmerged but on GitHub; grey, nothing to lose */
const outline=(t,p)=>{const l=shipL(t)+3.1;return{c:t.local||t.edits?'#ff8a2a':t.n?color:'#4d565d',W:t.state=='done'?.1:.2,x:p.x,z0:p.z+.35-l/2,z1:p.z+.35+l/2}};
function berthAt(k,t,p){const{c,W,x,z0,z1}=outline(t,p);for(const s of[-1,1])k.box(stripe(c),W,.02,z1-z0,x+s*1.82,.64,(z0+z1)/2);for(const z of[z0,z1])k.box(stripe(c),3.64+W,.02,W,x,.64,z);for(let i=0;i<loose(t);i++)looseCrate(k,i,looseAt(t,i).add(V(p.x,0,p.z)))}
const loose=t=>Math.min(t.edits||0,12),looseAt=(t,i)=>V(-.9+(i%4)*.62,.86,shipL(t)/2+1.05+(i/4|0)*.6),looseCrate=(k,i,p)=>crate(k,'#ff3a4c',.44,.36,.44,p.x,p.y,p.z,i,i*1.3+.4,i%3==1?.35:0);
const berthCols=n=>Math.max(19,Math.ceil(n/3)),coming=new Set;
const berth=(i,n)=>{const c=berthCols(n);return V(-11+(i%c)*80/(c-1),1.7,47+(i/c|0)*6.8)};
const remember=()=>keep('berths-'+here,{cap:sig.cap,at:[...sig.berths]});
/* ---------- how much of the Claude plan is used: the meter at the top, its panel, and a fuel column beside the core for each limit ---------- */
const level=l=>l.pct>=90?'bad':l.pct>=75?'warn':'',gone=l=>l.end?Math.max(0,Math.min(1,1-(l.end-Date.now()/1000)/l.span)):null,pc=l=>Math.ceil(l.pct)+'%'/* rounded up, as /usage does */;
const bar=l=>`<i class="bar"><i style="width:${Math.min(100,l.pct)}%"></i>${l.end?`<u style="left:${gone(l)*100}%"></u>`:''}</i>`.replace('<i class="bar">','<span class="bar">').replace(/<\/i>$/,'</span>');
const until=s=>{const m=Math.max(0,s-Date.now()/1000)/60;return m<90?`${Math.ceil(m)} min`:m<2880?`${Math.round(m/60)} hours`:`${Math.round(m/1440)} days`};
function fuel(){const u=st.facts.usage,b=$('fu'),l=u?.limits||[];b.hidden=!l.length;if(!l.length){if(!$('fuel').hidden)sheet('fuel',false);return}
 const top=l.reduce((a,x)=>x.pct>a.pct?x:a),old=Date.now()/1000-u.at>1800;b.className=old?'old':'';b.title='Claude usage. The thin line is how much of the time has passed.';
 const h=l.map(x=>`<span class="${x==top?'top ':''}${level(x)}">${esc(x.name)} ${bar(x)}<b>${pc(x)}</b></span>`).join('');if(sig.fu!=h)b.innerHTML=sig.fu=h;if($('fuel').hidden)return;
 const x=u.extra,money=n=>n.toLocaleString(undefined,{style:'currency',currency:x.cur||'USD'});
 $('fb').innerHTML=l.map(x=>{const g=gone(x),end=g>.1&&x.pct/g;return`<div class="${level(x)}"><h3><span>${x.model?`${esc(x.model)}, this week`:x.span>9e4?'This week, all models':'This 5 hour session'}</span><span>${pc(x)} used</span></h3>${bar(x)}<p>${x.end?`Resets in ${until(x.end)}, ${new Date(x.end*1000).toLocaleString(undefined,{weekday:'long',hour:'numeric',minute:'2-digit'})}. ${Math.round(g*100)}% of the time has passed.`:''}${end?end>=100?' <b>At this rate it runs out before the reset.</b>':` At this rate it ends at about ${Math.round(end)}%.`:''}</p></div>`}).join('')
  +(x?`<div><h3><span>Extra usage</span><span>${x.on?'On':'Off'}</span></h3><p>${x.on?'':x.why=='out_of_credits'?'Out of credits, so work stops at a limit. ':'Work stops at a limit. '}${money(x.used)} spent${x.max?` of ${money(x.max)} a month`:''}.</p></div>`:'')+`<p>${old?'This is old: the last check that worked was ':'Checked '}${ago(u.at)=='now'?'just now':ago(u.at)+' ago'}.</p>`}
/* a tank farm on the spine behind the core: one steel pressure tank for each limit, side by side. The sight glass on its front shows what is left */
const TZ=-10,tankX=i=>5.6+i*3.3,FUEL={'':glow('#8fd8f5',.8),warn:glow('#ff8a1c',1.2),bad:glow('#ff3a48',1.3)};
function tanks(){const l=(st.facts.usage?.limits||[]).slice(0,4),n=l.map(x=>Math.max(0,Math.ceil((100-x.pct)/5))),s=l.map((x,i)=>x.name+n[i]+level(x)).join();if(sig.tank==s)return;sig.tank=s;if(part.tank)wipe(part.tank);part.tank=null;if(!l.length)return;
 const k=new Kit,w=l.length*3.3+1.1,cx=tankX(0)-2.2+w/2,end=cx+w/2;dice=seeded('tanks');
 k.box(G.dark,w,.8,5.4,cx,0,TZ).box(floor('#3b444c'),w-.6,.2,4.8,cx,.45,TZ).box(G.dark,w*.6,1.1,3,cx,-.9,TZ);for(let i=0;i<l.length*2;i++)k.box(G.hull,1,.85,.4,cx-w/2+1+i*(w-2)/(l.length*2-1),-.02,TZ+2.75);
 /* one manifold along the front feeds the core, and a gantry joins the tops */
 k.cyl(G.dark,.2,w-.8,cx-.2,.95,TZ+1.95,.2,10,0,Math.PI/2).cyl(G.dark,.2,3.6,3.7,.95,TZ+3.6,.2,10,Math.PI/2).box(G.hull,.6,.6,.6,3.7,.95,TZ+1.95).box(G.hull,.9,.9,.5,3.7,.95,TZ+4.4);
 k.box(G.dark,w-1.6,.1,.7,cx,8.35,TZ-1.1);for(const y of[8.75,9.1])k.box(G.dark,w-1.6,.04,.04,cx,y,TZ-1.42);for(let i=0;i<=l.length*2;i++)k.box(G.dark,.05,.8,.05,cx-w/2+.8+i*(w-1.6)/(l.length*2),8.75,TZ-1.42);
 for(const q of[-.22,.22])k.box(G.dark,.05,8.6,.05,end-.5+q,4.6,TZ-1.1);for(let i=0;i<16;i++)k.box(G.dark,.44,.04,.04,end-.5,.9+i*.5,TZ-1.1);
 l.forEach((x,i)=>{const X=tankX(i),m=FUEL[level(x)],F0=TZ+1.3;for(const a of[-1,1])for(const b of[-1,1])k.box(G.dark,.26,1.5,.26,X+a*.85,1.1,TZ+b*.85);
  k.cyl(G.hull,1.25,5.4,X,4.5,TZ,1.25,28).add(G.hull,new T.SphereGeometry(1.25,28,10,0,6.2832,0,1.5708).scale(1,.62,1),X,7.2,TZ).add(G.hull,new T.SphereGeometry(1.25,28,10,0,6.2832,1.5708,1.5708).scale(1,.62,1),X,1.8,TZ);
  for(const y of[1.95,3.7,5.4,7.1])k.cyl(G.dark,1.3,.16,X,y,TZ,1.3,28);k.cyl(G.dark,.34,.5,X,8.1,TZ,.26,12).cyl(G.dark,.13,.9,X,1.05,TZ+1.1,.13,8).box(G.hull,.4,.3,.4,X,1.1,TZ+1.5).cyl(G.dark,.09,5.6,X-.95,4.5,TZ+.98,.09,8);
  k.box(G.dark,.5,5,.16,X,4.5,F0-.04).box(G.black,.24,4.7,.06,X,4.5,F0+.03);for(let q=0;q<n[i];q++)k.box(m,.16,.2,.04,X,2.28+q*.234,F0+.06);for(let q=0;q<5;q++)k.box(G.hull,.14,.03,.05,X+.33,2.2+q*1.17,F0+.02)});
 k.cyl(G.dark,.05,2.2,end-.9,9.4,TZ-1.2,.02,6).box(NAV,.09,.09,.09,end-.9,10.5,TZ-1.2);dice=R;part.tank=k.out();world.add(part.tank)}
/* counts that change while you watch */
function refresh(){const w=st.work[here],F=st.facts;tanks();client();defend();craft();(part.hours||[]).forEach((b,i)=>{const m=w?.hours[i]||0;b.material=hourMat[m?m<8?1:m<30?2:3:0]});
 if(kind=='research'&&F.backtests){const b=F.backtests;part.towers.forEach((t,i)=>{t.l.visible=i<b.running.length;t.o.visible=!t.l.visible});
  const s=b.week.map(j=>j.id).join()+'|'+b.queued;if(sig.yard!=s){const old=sig.ids;if(old)b.week.filter(j=>!old.has(j.id)).slice(0,3).forEach((_,i)=>fly({small:true,pad:V(34,6,28),wait:3,delay:i*2}));sig.ids=new Set(b.week.map(j=>j.id));sig.yard=s;
   if(part.yard)wipe(part.yard);const k=new Kit;b.week.slice().reverse().slice(0,168).forEach((j,i)=>{const c=i%14,r=(i/14|0)%4,y=i/56|0;crate(k,!j.ok?'#c2414d':j.r>0?color:'#8d8a82',2.3,1.45,2.7,34-17.5+c*2.7,1.4+y*1.55,28-5+r*3.3,i)});
   for(let i=0;i<Math.min(b.queued,12);i++)k.box(tint('#ff8a3c').p,1.6,1.3,1.6,-1.5+(i%3)*2.4,1.3+(i/12|0)*1.4,23.5+(i/3|0)*2.4);part.yard=k.out();world.add(part.yard)}}
 if(kind=='research'&&F.code){const c=F.code;if(sig.push&&sig.push!=c.last&&!calm&&!jump)sig.due=true;sig.push=c.last;freight(Math.max(0,c.loaded-(pend.get('cargo')||0)))}
 {const l=sig.list=parked(),s=l.map(t=>[t.path,t.state,onShip(t),t.local,t.edits,t.use]).join()+[...coming]+'|'+(part.crew?.job?.path||'');if(sig.trees!=s&&(l.length||sig.berths)){sig.trees=s;const old=sig.docked,was=sig.was;
  if(!sig.berths&&l.length){const m=mem('berths-'+here);if(m&&l.length<=m.cap&&m.cap<=l.length+18){sig.cap=m.cap;sig.berths=new Map(m.at)}}
  if(!sig.berths||l.length>sig.cap){sig.cap=l.length+6;sig.berths=new Map(l.map((t,i)=>[t.path,i]))}else{const now=new Set(l.map(t=>t.path));for(const p of[...sig.berths.keys()])if(!now.has(p))sig.berths.delete(p);
   const used=new Set(sig.berths.values());if(part.crew?.job)used.add(part.crew.job.from);for(const t of l)if(!sig.berths.has(t.path)){let i=0;while(used.has(i))i++;used.add(i);sig.berths.set(t.path,i);if(!first&&!calm&&coming.size<4){coming.add(t.path);fly({ship:t,pad:berth(i,sig.cap),stay:()=>{coming.delete(t.path);refresh()}})}}}
  if(l.length)remember();const job=part.crew?.job;sig.docked=new Map(l.map(t=>[t.path,berth(sig.berths.get(t.path),sig.cap)]));if(sig.docked.has(job?.path)&&!job.dead)sig.docked.get(job.path).copy(job.pos);sig.was=new Map(l.map(t=>[t.path,t]));
  if(old)[...old].filter(([p])=>!sig.docked.has(p)&&!coming.has(p)).slice(0,6).forEach(([p,at])=>fly({ship:was.get(p),leave:true,pad:at,wait:.2}));
  if(part.hangar)wipe(part.hangar);const k=new Kit,docks=l.filter(t=>!coming.has(t.path)&&t.path!=job?.path);for(const t of docks){const p=sig.docked.get(t.path);shipAt(k,t,p);berthAt(k,t,p)}part.hangar=k.out();world.add(part.hangar);
  for(const t of docks){const h=hit(Math.min(3.9,80/(berthCols(sig.cap)-1)-.2),1.5,Math.max(4.4,shipL(t)+1),{tree:t});h.position.copy(sig.docked.get(t.path));part.hangar.add(h)}if(job&&!job.dead&&sig.docked.has(job.path))job.draw()}}
 if(kind=='youtube'&&F.videos){const s=F.videos.cuts.join(),v=F.videos.public;if(sig.cuts!=s){sig.cuts=s;if(part.cuts)wipe(part.cuts);const k=new Kit;F.videos.cuts.slice(0,28).forEach((n,i)=>{const x=-19.5+(i%14)*3,z=25.5+(i/14|0)*5;k.box(M.mid,2.3,.5,3.8,x,.9,z).cyl(tint(color).p,.85,2.6,x,2.1,z,.85,16,Math.PI/2).cyl(M.hull,.85,.8,x,2.1,z+1.7,.3,16,Math.PI/2)});part.cuts=k.out();world.add(part.cuts)}
  const q=v.map(x=>x.id+x.views).join();if(sig.v!=q){if(sig.vn&&v.length>sig.vn)fly({pad:V(0,6,28),leave:true});sig.v=q;sig.vn=v.length;for(const s of sats){wipe(s.g);untag(s.tag)}sats.length=0;
   v.forEach((x,i)=>{const k=new Kit,h=tint(color),r=.9+Math.min(2.6,Math.log10(1+x.views)*.8);k.box(M.hull,1.8,1.8,2.6,0,0,0).box(M.solar,7,.1,1.8,5,0,0).box(M.solar,7,.1,1.8,-5,0,0).cyl(M.hull,.3,.9,0,1.3,0).add(DISH,new T.SphereGeometry(r*1.3,24,10,0,6.29,0,1.05),0,1.5+r*1.3,0,Math.PI).add(h.g,new T.SphereGeometry(.28,10,8),0,1.5+r*1.3,0);const g=k.out();world.add(g);const o={g,a:i/v.length*6.283,r:44+i*4,y:20+i*3};o.tag=tag('',()=>({p:g.position.clone().add(V(0,3.5,0)),h:`${esc(cut(x.title.replace(/\s*\([^)]*\)\s*$/,''),view.d<150?60:26))} <b>${x.views}</b> ${x.views==1?'view':'views'}`}));sats.push(o)})}}
 if(kind=='market'){const a=mine().filter(look4),s=a.map(x=>x.id+busy(x)).join();if(sig.dish!=s){sig.dish=s;if(part.dish)wipe(part.dish);const k=new Kit;a.slice(0,14).forEach((x,i)=>{const X=-19+i*6.4%44,z=28;k.cyl(M.mid,.5,4,X,2.6,z).add(busy(x)?lit(color):DISH,new T.SphereGeometry(2.8,28,12,0,6.29,0,1.05),X,6.5,z-1.6,Math.PI-.6).cyl(M.dark,.09,2,X,5.7,z-1,.09,6,-.6).add(busy(x)?tint(color).g:lampOff,new T.SphereGeometry(.32,12,8),X,6.5,z-1.6)});part.dish=k.out();world.add(part.dish)}
  if(!part.dl)part.dl=tag('',()=>view.d<190?{p:V(0,8,28),h:`One dish per market agent, lit while it works`}:null)}}
function spinSats(dt){for(const s of sats){if(!calm)s.a+=dt*.035;s.g.position.set(Math.cos(s.a)*s.r,s.y,Math.sin(s.a)*s.r*.6);s.g.rotation.y=-s.a}}
const hold=i=>V((i%6-2.5)*.63,1.22+((i%12)/6|0)*.54,6.6-(i/12|0)*.63);
const freighter=n=>{const k=new Kit,h=tint(color);k.box(M.dark,1.6,1.4,17,0,0,0).box(M.hull,5,3.4,4,0,.6,9).box(M.win,4,.4,.1,0,1.3,11.05).box(M.mid,5,3,3,0,0,-9);for(const s of[-1,1])k.cyl(M.dark,1.1,1.8,s*1.4,0,-11,.8,18,Math.PI/2).cyl(h.g,.7,.12,s*1.4,0,-11.95,.7,18,Math.PI/2);
 k.box(M.mid,4.1,.3,14,0,.8,0);for(const s of[-1,1])k.box(M.dark,.12,.35,14,s*2.05,1,0);
 for(let i=0;i<Math.min(n,264);i++){const p=hold(i);crate(k,LOCAL,...CR,p.x,p.y,p.z,i)}return k.out()};
/* ---------- the client: a hauler that comes to the pad behind the work decks with offers, sent by the watcher or called by you. It stays while an offer is out
   or a contract is open, and then leaves with what it was paid for. An offer stands for half an hour. Its deck is a rack of 24 cradles, one for each contract you accepted on this visit.
   An open contract lights its cradle's lamp in the station's colour, orange in its last day, red once it missed its deadline. A paid one is a crate in the cradle:
   pale if it was paid on proof, grey if you signed it off by hand. The slit on the bridge is orange while offers wait for your answer ---------- */
const CLIENT=V(46,2.5,-20),RACK=24,PAID='#e9e2cf',HAND='#77726a',cradle=i=>V((i%4-1.5)*.86,.95,-3.55+(i/4|0)*.86),DUE={soon:glow('#ff8a1c',1.5),missed:glow('#ff3a48',1.4)};
const deals=()=>(st.contracts?.list||[]).filter(c=>c.station==here),soon=c=>c.state=='open'&&c.due-Date.now()/1000<86400,cr=n=>Math.round(n*100)+' cr';
const aboard=()=>{const v=st.contracts?.visits?.[here]?.n||0;return deals().filter(c=>c.n&&(c.visit||0)==v).sort((a,b)=>a.n-b.n).slice(-RACK)};
function clientGeo(l,offers){const k=new Kit,h=tint(color);dice=seeded('client');
 const hullPts=(w,n,a,f)=>[[-w,a],[-w,f-2.4],[-n,f],[n,f],[w,f-2.4],[w,a]];
 slab(k,F.dark,hullPts(1.9,.9,-6.2,6.9),1,0,-.5,0);slab(k,F.dark,hullPts(1.3,.5,-5.4,5.6),.5,0,-1,0);k.box(F.hull,3.5,.13,5.6,0,.565,-1.4);
 slab(k,F.pale,hullPts(1.5,.8,1.9,5.1),1.5,0,.5,0);k.box(F.dark,3.06,.12,1.9,0,2.06,2.85);slab(k,F.pale,hullPts(.9,.45,2.1,4.2),.7,0,2.12,0);k.box(F.dark,1.5,.1,1.2,0,2.87,2.75).box(F.dark,.5,.4,.7,-1,2.3,2.4);
 k.box(M.win,1.3,.12,.05,0,1.5,5.11).box(offers?M.sig:lampOff,.7,.08,.05,0,2.5,4.21).box(F.mid,3.4,1.5,1.8,0,1.25,-5.2).box(F.dark,3.6,.2,1.3,0,2.1,-5.3).box(F.dark,.1,1.5,1.7,-1.3,2.9,-5.3).box(F.dark,.1,.8,1,1.1,2.6,-5).box(F.dark,.5,.5,2.2,2.05,0,1.6);
 for(const e of[-1,1])k.box(F.dark,.1,.36,5.6,e*1.82,.75,-1.4).cyl(F.dark,.7,1.6,e*.95,.35,-6.9,.5,16,Math.PI/2).cyl(h.g,.42,.1,e*.95,.35,-7.75,.42,16,Math.PI/2);
 k.cyl(F.dark,.05,2.2,.6,3.9,2.6,.02,6).cyl(F.dark,.04,1.3,.2,3.5,2.9,.02,6).box(NAV,.1,.1,.1,.6,5.05,2.6);
 l.forEach((c,i)=>{if(c.state=='paid'&&!pend.has('deal:'+c.id)){const p=cradle(i);crate(k,c.by=='hand'?HAND:PAID,...CR,p.x,p.y,p.z,i)}});
 for(let i=0;i<RACK;i++){const p=cradle(i),c=l[i];k.box(F.dark,.74,.06,.74,p.x,.66,p.z).box(!c||c.state=='paid'?lampOff:c.state=='missed'?DUE.missed:soon(c)?DUE.soon:h.g,.3,.05,.05,p.x,.7,p.z+.4)}
 dice=R;return k.out()}
function client(){const all=deals(),l=aboard(),was=sig.dealt,offers=all.some(c=>c.state=='offered');
 /* a contract that was paid while you watch: its crate comes up the hatch and is carried over, by the agent that worked on it or by the tug */
 if(was&&sig.cl=='in'&&!first&&!calm&&!jump)for(const c of l)if(c.state=='paid'&&was.get(c.id)=='open'&&hauls.length<6){pend.set('deal:'+c.id,1);hauls.push({key:'deal:'+c.id,what:'delivering',col:c.by=='hand'?HAND:PAID,s:c.title,by:(c.agents||[]).find(a=>drones.has(a))||null,d:null,step:0,up:0,t:0})}
 sig.dealt=new Map(l.map(c=>[c.id,c.state]));
 const want=offers||all.some(c=>c.state=='open')||[...pend.keys()].some(k=>k.startsWith('deal:'));
 if(!sig.cl)sig.cl=want?'in':'out';/* as it stood when you arrived at the station */
 else if(sig.cl=='out'&&want){if(calm||first||jump)sig.cl='in';else{sig.cl='coming';fly({geo:clientGeo(l,offers),pad:CLIENT,stay:()=>{sig.cl='in';refresh()}})}}
 else if(sig.cl=='in'&&!want){sig.cl='out';if(part.client){wipe(part.client);part.client=null}if(!calm&&!jump)fly({geo:clientGeo(l,false),pad:CLIENT,leave:true,wait:1.5})}
 const s=sig.cl+l.map(c=>[c.id,c.state,c.by,soon(c),pend.has('deal:'+c.id)]).join()+'|'+offers;if(sig.client==s)return;sig.client=s;if(part.client)wipe(part.client);part.client=null;
 if(sig.cl=='in'){part.client=clientGeo(l,offers);put(part.client,CLIENT.x,CLIENT.y,CLIENT.z)}}
/* the cargo ship. On a push the ship at the dock itself leaves, with the crates it has. The dock is empty for a while, then the next one flies in with what is still not pushed */
const CARGODOCK=V(66,3.4,30);
function freight(n){
 if(sig.away){if(sig.away=='out'){sig.load=n;sig.due=false}return}/* the one flying in keeps its load until it has landed, and leaves again if there was a push meanwhile */
 if(sig.due&&part.ship){if(hauls.some(h=>h.key=='cargo'&&h.step))return;/* a crate on its way is set down first */
  const g=part.ship;part.ship=null;sig.due=false;sig.away='out';sig.load=n;
  return fly({geo:g,big:true,pad:CARGODOCK,leave:true,wait:1.5,gone:()=>{sig.away='in';fly({big:true,n:sig.load,pad:CARGODOCK,delay:8,stay:()=>{sig.away=null;dock(sig.load);refresh()}})}})}
 if(sig.load!=n||!part.ship)dock(n)}
function dock(n){sig.load=n;if(part.ship)wipe(part.ship);part.ship=freighter(n);put(part.ship,CARGODOCK.x,CARGODOCK.y,CARGODOCK.z)}
/* flights: a shuttle brings each finished backtest, cargo and client ships come and go */
function fly(o){let g;if(o.geo)g=o.geo;else if(o.big)g=freighter(o.n);else if(o.ship){const k=new Kit;shipAt(k,{...o.ship,edits:0},V(0,0,0));g=k.out()}else g=shipGeo(color);world.add(g);g.visible=false;
 const b=o.ship?-shipL(o.ship)/2-.53:0,jet=o.jet?jets(...o.jet):o.big?jets([[1.4,0,-12.02,.5],[-1.4,0,-12.02,.5]],6):o.geo?jets([[.95,.35,-7.81,.36],[-.95,.35,-7.81,.36]],4.5):o.ship?jets([[1.16,.02,b,.14],[-1.16,.02,b,.14],[.42,-.06,b,.18],[-.42,-.06,b,.18]],2.4):jets([[.9,0,-4.86,.3],[-.9,0,-4.86,.3]],3.2);g.add(jet);
 flights.push({g,jet,was:0,thr:0,t:-(o.delay||0),leave:!!o.leave,stay:o.stay,gone:o.gone,big:o.big||!!o.geo,wait:o.wait||.5,pad:o.pad,dir:V(o.ship?.1:o.big||o.geo?.12:.35,.2,o.leave&&(o.big||o.ship||o.geo)?1:-1).normalize()})}
function ships(dt){for(const f of[...flights]){f.t+=dt;if(f.t<0)continue;f.g.visible=true;const land=f.leave?1:Math.min(f.t/5,1),u=Math.max(f.t-(f.leave?f.wait:5+f.wait),0),d=land<1?1500*Math.pow(1-land,5):u*u*u*(f.big?1.1:2.6),tilt=Math.min(1,d/14);
 /* engines light before it moves off, and throttle down as it comes in */f.thr+=(Math.min(1,Math.abs(d-f.was)/Math.max(dt,1e-3)/(f.big?22:40)+(f.leave?Math.min(.22,f.t/f.wait*.22):0))-f.thr)*Math.min(1,dt*6);f.was=d;throttle(f.jet,f.thr,f.t,0);
 f.g.position.copy(f.pad).addScaledVector(f.dir,d);f.g.position.y+=Math.min(d*.7,9);const way=V(f.dir.x*(f.leave||f.stay?tilt:1),f.dir.y*tilt,f.dir.z).multiplyScalar(land<1||f.stay?-1:1);f.g.lookAt(f.g.position.clone().add(way));
 if(u>9||f.stay&&land==1){wipe(f.g);flights.splice(flights.indexOf(f),1);f.stay?.();f.gone?.()}}}

const STATUS={busy:glow('#5dff96',1.25),hold:glow('#3aa8ff',1.5),ask:glow('#ff8a1c',1.5),cut:glow('#ff3a48',1.5),done:glow('#cfe0ea',1)};
/* ---------- drones: big ones are agents, small ones are subagents. The hull is the model ---------- */
function hullOf(d,cls,lead){const old=d.g;d.cls=cls;d.g=agentGeo(cls,color,lead);if(!lead)d.g.scale.setScalar(CLASS[cls].sub);d.low=CLASS[cls].low*d.g.scale.y;d.lamp=new T.Mesh(statusGeo(cls,lead),STATUS.done);d.beam=new T.Mesh(new T.CylinderGeometry(.05,.05,3,6),STATUS.done);d.beam.position.y=2.6;
 d.jet=jetOf(cls,lead);d.g.rotation.order='YXZ';d.g.add(d.lamp,hit(3,3,3,{drone:d}),d.beam,d.jet);if(old){d.g.position.copy(old.position);d.g.rotation.copy(old.rotation);wipe(old)}world.add(d.g)}
function sync(){if(!st.projects.length)return;
 if(!here||!st.projects.some(p=>p.name==here)){const w=mem('here');here=st.projects.some(p=>p.name==w)?w:st.projects[0].name;build()}
 if(sel&&!agent()){const o=st.agents.find(a=>a.pane&&a.pane==sel.pane);if(o){sel=null;drafts[o.id]=$('msg').value;$('msg').value='';return choose(o.id)}}
 /* an old agent that is hidden comes out while another one reads it */
 visited=new Set(st.agents.flatMap(a=>busy(a)?[a.to,...a.subs.map(s=>s.to)]:[]).filter(o=>o?.kind=='agent').map(o=>o.id.split('/')[0]));
 const live=new Map;for(const a of mine())if(look4(a)){live.set(a.id,{a,to:up(a)&&a.to,key:busy(a)?a.stage||'write':holds(a)?'run':a.stop,name:a.title});for(const s of a.subs)if(s.live)live.set(a.id+'/'+s.id,{a,s,to:s.to,key:s.stage||'write',name:s.title})}
 for(const[id,d]of drones)if(!live.has(id)){untag(d.tag);if(d.ray){wipe(d.ray);wipe(d.tip)}const a=id.split('/')[0];/* only an agent that really ended in herdr burns; one that is merely hidden or renamed does not */
  if(d.pane&&!st.error&&!st.agents.some(x=>x.id==a||x.pane==d.pane))deorbit(d);else wipe(d.g);if(follow==d)follow=null;drones.delete(id)}
 for(const[id,x]of live){let d=drones.get(id);if(!d){d={id,seed:R()*9,pos:V(R()*6-3,12,R()*6-3)};hullOf(d,classOf(x.s?x.s.model:x.a.model),!x.s);
   d.tag=tag('ag',()=>{const s=sel&&key(sel)==d.id;if(!s&&!wide()&&view.d>110)return null;/* the list names them */return s||d.at||d.haul||d.hold&&view.d<230||view.d<(d.key=='done'&&part.full?24:58)||(d.busy&&view.d<160)?{p:d.g.position.clone().add(V(0,d.busy||d.hold?4.4:1.6,0)),up:d.busy||!!d.hold,h:esc(cut(d.name,s?60:28))+(d.haul?`<small>${d.haul.what||'loading commit'}: ${esc(cut(d.haul.s,44))}</small>`:d.hold?`<small>waiting for: ${esc(cut(d.hold,38))}</small>`:d.at?`<small>${VERB[d.at.how]} ${esc(cut(d.at.name,40))}</small>`:'')}:null});drones.set(id,d);if(first)d.snap=true}
  {const m=x.s?x.s.model:x.a.model;if(m&&classOf(m)!=d.cls)hullOf(d,classOf(m),!x.s)}
  d.want=x.to||null;d.key=x.key;d.name=x.name;d.pane=x.a.pane;d.busy=busy(x.a);d.hold=!x.s&&holds(x.a)?holdFor(x.a):'';d.beam.visible=d.busy;d.lamp.material=d.beam.material=STATUS[d.busy?'busy':d.hold?'hold':d.key]||STATUS.done}
 /* everyone keeps their place while others come and go */
 const n={};for(const d of drones.values()){const u=n[d.key]||(n[d.key]=new Set);if(d.nk!=d.key||u.has(d.n))d.n=null;else u.add(d.n)}
 for(const d of drones.values())if(d.n==null){let i=0;while(n[d.key].has(i))i++;n[d.key].add(i);d.n=i;d.nk=d.key}
 newCommits();refresh();fuel();const g=st.agents.filter(a=>a.project),w=waiting();$('s1').innerHTML=`<b>${g.filter(busy).length}</b> working${g.filter(holds).length?`, <b>${g.filter(holds).length}</b> waiting for a task`:''}`;$('ops').innerHTML=`Operations${w.length?` <b>${w.length} idle</b>`:''}`;$('where').textContent=here;$('err').textContent=st.error||'';
 rows();head();drawClient();announce();{const l=deals(),due=l.filter(soon).length,of=l.filter(c=>c.state=='offered').length;$('bk').innerHTML='Contracts'+(due?` <b>${due} due</b>`:of?` <b>${num(of,'offer')}</b>`:'')}const wt=st.facts.trees||[],ww=wt.filter(t=>t.state=='work').length;$('bw').innerHTML=`Worktrees${ww?` <b>${ww} unfinished</b>`:''}`;if(!$('board').hidden)drawBoard();if(!$('map').hidden)drawMap();first=false}
/* ---------- the finished dock is where agents recharge: 25 cradles on a floor, each with a boom that plugs into the agent on it. More floors open when it is full.
   Power comes from the reactor behind it. A conduit in the deck is lit only as far as the agents it feeds, and the gauge on the reactor shows one tick for each, up to 24 ---------- */
const ARC='#a9d8ff',PLUG=glow(ARC,1.1),CORE=glow('#d6ecff',2.6),FAINT=glow(ARC,.32),NAV=glow('#ff4a38',2.2),FLOOR=2.2,pad=n=>V(-4.8+(n%5)*2.4,(n/25|0)*FLOOR,4.8-((n/5|0)%5)*2.4);
function charger(k,x){const z=-10,b=(m,w,h,d,X,y,Z,...o)=>k.box(m,w,h,d,x+X,y,Z,...o),c=(m,r,h,X,y,Z,...o)=>k.cyl(m,r,h,x+X,y,Z,...o);
 /* deck, stepped underneath, with buttresses and a few marker lights in place of a bright rim */
 b(floor('#2f4a5c'),13,.5,13,0,.36,0);b(G.dark,12.4,.7,12.4,0,-.2,0);b(G.dark,8.5,1.3,9,0,-1.1,0);b(G.hull,3,1.6,5,0,-2.2,-.5);b(G.dark,.5,3.4,.5,1,-4,-1);
 for(const e of[-1,1]){for(const q of[-4.6,-1.5,1.7,4.4]){b(G.hull,.5,.95,1.5,e*6.5,.05,q);b(G.dark,.3,.5,.7,e*6.8,-.1,q)}for(const q of[-4.2,-.6,3.8])b(G.hull,1.7,.9,.45,q*e,.05,6.55);b(FAINT,1.1,.05,.05,e*4.9,.4,6.53);b(FAINT,.05,.05,1.1,e*6.53,.4,5.3);for(const f of[-1,1])b(NAV,.09,.09,.09,e*6.45,.7,f*6.45)}
 /* reactor: ribs around a thin column of plasma, on a stepped base */
 b(G.dark,11.5,1.1,5,0,-.1,z);b(G.deck,9.6,1.5,4.2,.4,1.1,z);b(G.hull,5,1.3,3.6,0,2.4,z);b(G.dark,2.2,.5,3.4,0,.5,-7.3);
 c(G.dark,1.9,.9,0,3.4,z,1.5,12);c(CORE,.2,7.6,0,7.4,z,.2,10);for(let i=0;i<9;i++)c(i%3?G.dark:G.hull,i%3?1.12:1.4,i%3?.26:.44,0,4.2+i*.8,z,i%3?1.12:1.4,12);
 for(const[p,q]of[[1,1],[-1,1],[1,-1],[-1,-1]])b(G.dark,.26,7.2,.26,p*1.02,7.3,z+q*1.02);b(G.hull,.8,7.5,.7,0,7.3,z-1.35);
 c(G.hull,1.6,.8,0,11.4,z,1.1,12);b(G.dark,1.1,1.2,1.1,.1,12.3,z);c(G.dark,.09,3.6,.35,14.4,z,.03,6);c(G.dark,.05,1.9,-.3,13.7,z,.02,6);b(NAV,.11,.11,.11,.35,16.2,z);
 /* radiators, uneven on purpose */
 for(let i=0;i<7;i++){const h=4.6-Math.abs(i-2)*.45;b(G.dark,.1,h,2.7,2.7+i*.42,1.8+h/2,z-.2);b(G.hull,.14,.16,2.8,2.7+i*.42,1.85+h,z-.2)}b(G.dark,3.1,.22,.3,3.95,3.2,z+1.25);b(G.dark,3.1,.22,.3,3.95,4.7,z+1.05);
 /* control block, tanks and pipes on the other side */
 b(G.hull,2.5,2.6,2.7,-3.5,3,z-.2);b(G.dark,1.7,1.1,2,-3.8,4.8,z-.3);b(G.dark,2.7,.2,2.9,-3.5,3.3,z-.2);for(const[y,n]of[[2.6,5],[3.75,4]])for(let i=0;i<n;i++)if((i*7+n)%3)b(M.win,.2,.07,.03,-4.4+i*.42,y,z+1.17);
 c(G.dark,.05,3.4,-4.3,6.6,z-.5,.02,6);c(G.dark,.04,2.3,-3.3,6.3,z-.2,.02,6);b(NAV,.09,.09,.09,-4.3,8.3,z-.5);for(const q of[0,1])c(G.hull,.42,2.6,-5.2-q*.1,2.2+q*.9,z+.3,.42,14,Math.PI/2);
 for(const p of[-1.7,-1.35,1.5])c(G.dark,.13,3.6,p,1.1,-7.6,.13,8,Math.PI/2);
 /* trenches the conduits lie in */
 for(let i=0;i<5;i++)b(G.black,.2,.03,12.1,-3.6+i*2.4,.615,-.35);b(G.black,10,.03,.2,1.2,.615,-6.2);
 const l=new T.PointLight(ARC,1.1,24,2);l.position.set(x,6,z+2.4);world.add(l)}
function charge(dt,t){const m=decks.find(m=>m.key=='done');if(!m)return;if(!calm)PLUG.color.copy(FAINT.color).multiplyScalar(3.2+Math.sin(t*1.7)*.6);
 const on=new Set,reach=new Map;let top=24;for(const d of drones.values())if(d.key=='done'){top=Math.max(top,d.n);if(!d.at&&!d.haul&&d.pos.distanceTo(spot(d))<.08&&Math.abs(Math.sin(d.g.rotation.y))<.08&&upright(d)){on.add(d.n);reach.set(d.n,d.cls=='small'?.54:0)}}
 part.full=on.size>10;const slots=((top/25|0)+1)*25,arms=part.arms||(part.arms=[]);
 while(arms.length<slots){const p=pad(arms.length),a=new Kit().box(G.dark,.98,.1,.1,-.47,.04,0).box(G.dark,.4,.17,.17,-.3,.02,0).box(G.black,.5,.05,.05,-.55,-.05,.07).box(G.dark,.16,.22,.26,-.88,-.03,0).out();put(a,m.pos.x+p.x+1.2,1.52+p.y,p.z-.45);a.rotation.z=-1.5;arms.push(a)}
 while(arms.length>slots)wipe(arms.pop());
 arms.forEach((a,i)=>{const to=reach.get(i)??-1.5,v=to-a.rotation.z;a.rotation.z+=Math.sign(v)*Math.min(Math.abs(v),dt*3)});
 const lit=[...on].filter(i=>Math.abs(arms[i].rotation.z-reach.get(i))<.05).sort((a,b)=>a-b),s=slots+':'+lit;if(sig.volt==s)return;sig.volt=s;if(part.volt)wipe(part.volt);const k=new Kit,has=new Set(lit),X=m.pos.x;
 for(let f=1;f<slots/25;f++){const y=.55+f*FLOOR;for(const sx of[-1,1]){for(const sz of[-1,0,1])k.box(G.dark,.28,FLOOR,.28,X+sx*6.2,y-FLOOR/2,sz*6.2);for(const sz of[-1,1])k.box(G.dark,.1,.1,6.5,X+sx*6.2,y-FLOOR/2,sz*3.1,0,sz*.33)}for(const e of[-1,1])k.box(G.dark,12.7,.24,.24,X,y,e*6.2).box(G.dark,.24,.24,12.7,X+e*6.2,y,0);for(let r=0;r<5;r++)for(const e of[-.42,.42])k.box(G.dark,12.3,.12,.14,X,y,4.8-r*2.4+e)}
 for(let i=0;i<slots;i++){const p=pad(i),x=X+p.x,y=p.y,z=p.z,g=has.has(i)?PLUG:G.black;for(const e of[-1,1])k.box(G.dark,.2,.12,1.7,x+e*.78,.67+y,z).box(G.dark,.3,.2,.3,x+e*.78,.7+y,z+.62).box(G.dark,.3,.2,.3,x+e*.78,.7+y,z-.62);
  k.box(G.dark,1.4,.06,.24,x,.64+y,z).box(G.dark,.26,.3,.6,x+1.2,.75+y,z-.45).box(G.dark,.17,.72,.2,x+1.2,1.15+y,z-.45).box(g,.05,.3,.03,x+1.2,1.2+y,z-.335)}
 for(let c=0;c<5;c++){const rows=lit.filter(i=>i%5==c).map(i=>(i/5|0)%5);if(rows.length){const far=pad(Math.max(...rows.map(r=>4-r))==0?20:Math.min(...rows)*5).z-.45;k.box(PLUG,.045,.03,far+6.2,X-3.6+c*2.4,.632,(far-6.2)/2)}}
 if(lit.length)k.box(PLUG,9.6,.03,.045,X+1.2,.632,-6.2);
 for(let i=0;i<24;i++)k.box(i<lit.length?PLUG:G.black,.34,.09,.04,X+(i%2?.24:-.24),4.35+(i>>1)*.52,-8.87);
 k.box(G.dark,1.1,6.7,.12,X,7.2,-8.95);part.volt=k.out();world.add(part.volt)}
const spot=d=>{if(d.key=='done')return pad(d.n).add(V(decks.find(m=>m.key=='done').pos.x,d.cls=='small'?.83:1.04,d.cls=='small'?-.15:0));const n=d.n,p=decks.find(m=>m.key==d.key).pos;return d.key=='write'?V(p.x-2.7+(n%3)*2.7,1.75+(n/6|0)*4,p.z-1.3+((n/3|0)%2)*2.6):d.key in IDLE?V(p.x-4.8+(n%5)*2.4,1.5+(n/25|0)*2,p.z+4.8-((n/5|0)%5)*2.4):V(p.x-4.4+(n%5)*2.2,2,p.z+4.2+(n/5|0)*2.5)};
/* ---------- visits: an agent flies to the object its latest tool call names, and works on it there ---------- */
const VERB={read:'reading',write:'writing to',run:'running in'};
/* where that object is at this station right now, or null if it is not here */
function place(o,d){if(!o)return null;if(o.kind=='tree')return sig.docked?.get(o.id)?.clone().add(V(0,.4,0))||null;
 if(o.kind=='agent'){const x=drones.get(o.id)||drones.get(o.id.split('/')[0]);return x&&x!=d?x.pos.clone():null}
 if(o.kind=='cut'){const i=st.facts.videos?.cuts.indexOf(o.id)??-1;return kind!='youtube'||i<0||i>27?null:V(-19.5+(i%14)*3,2.2,25.5+(i/14|0)*5)}
 return kind!='research'?null:o.kind=='towers'?V(-11,6.5,28):o.kind=='yard'?V(34,3,28):o.kind=='cargo'?V(66,4,30):null}
/* ---------- a commit: a crate comes up through the hatch at the workshop, and the agent that made it sets it down in its place on the worktree's ship,
   or in the freighter if it was made in a main folder. With no agent (you made it yourself) the tug parked there does it ---------- */
const HATCH=V(36,.92,4.5),PARK=V(40.6,1.03,5),grip=d=>(d.low||.315)+CR[1]/2;
const dest=h=>{if(h.key.startsWith('deal:')){const i=aboard().findIndex(c=>'deal:'+c.id==h.key);return i<0||sig.cl!='in'?null:cradle(i).add(CLIENT)}if(h.key=='cargo')return part.ship?hold(Math.min(sig.load,263)).add(part.ship.position):null;const t=sig.list?.find(t=>t.path==h.key),p=sig.docked?.get(h.key);return t&&p&&!coming.has(h.key)?slot(t,Math.min(onShip(t),71)).add(p):null};
function newCommits(){for(const c of st.commits||[]){if(known.has(c.id))continue;known.add(c.id);const r=(st.projects.find(p=>p.name==here)?.repos||[]).map(x=>x.split('/').pop());if(first||calm||jump||!r.includes(c.repo)||kind!='research'||hauls.length>5)continue;
  const key=c.main?'cargo':c.path;if(!c.main&&!sig.docked?.has(key))continue;pend.set(key,(pend.get(key)||0)+1);hauls.push({key,s:c.s,by:c.by,d:null,step:0,up:0,t:0})}}
const flat2=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function haul(dt){const used=new Set;let hatch=false;for(const h of[...hauls]){
  if(!h.step){if(hatch)continue;hatch=true;if(!h.g){h.g=crate(new Kit,h.col||LOCAL,...CR,0,0,0).out();world.add(h.g)}h.up=Math.min(1,h.up+dt/1.1);h.g.position.copy(HATCH).add(V(0,-.57*(1-h.up),0));
   h.d=h.by&&(drones.get(h.by)||drones.get(h.by.split('/')[0]))||part.tug}
  else if(h.d!=part.tug&&drones.get(h.d.id)!=h.d){done(h);continue}
  const d=h.d;if(used.has(d))continue;used.add(d);d.haul=h;const off=h.step&&h.key=='cargo'&&!part.ship;/* no cargo ship at the dock: it holds the crate above the hatch until the next one has landed */if(!off)h.t+=dt;const at=h.step&&!off?dest(h):HATCH;if(!at||h.t>45){done(h);continue}
  h.low=!off&&flat2(d.pos,at)<.25;h.to=at.clone().add(V(0,grip(d)+(h.low&&h.up==1?0:h.step?3:1.6),0));
  if(h.low&&h.up==1&&d.pos.distanceTo(h.to)<.06&&Math.abs(Math.sin(d.g.rotation.y))<.05&&upright(d)){if(h.step)done(h);else{h.step=1;h.low=false;h.to=d.pos.clone().add(V(0,2,0))}}}
 const g=part.tug;if(g){const j=g.haul,to=j?.to?.clone()||PARK.clone().add(V(0,flat2(g.pos,PARK)>.25?4:0,0)),v=glide(g,to,dt,38);turn(g,v.length()>.6&&!j?.low&&flat2(to,g.pos)>.3?Math.atan2(v.x,v.z):0,dt);g.g.position.copy(g.pos);sail(g,dt,g.t=(g.t||0)+dt)}}
/* after the drones have moved, so a crate never trails behind the one that holds it */
function carry(){for(const h of hauls)if(h.step&&h.g){h.g.position.copy(h.d.g.position).add(V(0,-grip(h.d),0).applyQuaternion(h.d.g.quaternion));h.g.quaternion.copy(h.d.g.quaternion)}}
/* ships have weight: they pick up speed, carry it through a turn and ease in. A ship with engines at the back turns to face its way before it pushes; the rotor drone goes any way */
function glide(d,to,dt,max){const v=to.sub(d.pos),l=v.length(),flat=Math.hypot(v.x,v.z),s=d.vel||(d.vel=V(0,0,0)),was=s.clone(),want=l>.03?v.clone().multiplyScalar(Math.min(max,1+l*1.4)/l):V(0,0,0);
 if(d.jet&&!d.jet.down&&flat>1.5)want.multiplyScalar(.2+.8*Math.max(0,Math.cos(Math.atan2(v.x,v.z)-d.g.rotation.y)));if(flat>9&&d.pos.y<13)want.y+=d.haul?16:8;
 s.lerp(want,1-Math.exp(-dt*(2+10.6/(1+l))));d.acc=s.clone().sub(was).divideScalar(Math.max(dt,1e-3));
 if(l<=.03||l<.5&&s.length()*dt>=l){if(l>.03)d.pos.add(v);s.set(0,0,0);d.acc.set(0,0,0)}else d.pos.addScaledVector(s,dt);return v}
function turn(d,r,dt){let e=r-d.g.rotation.y;e=Math.atan2(Math.sin(e),Math.cos(e));e*=Math.min(1,dt*4);d.g.rotation.y+=e;d.spin=e/Math.max(dt,1e-3)}
/* it leans with what it is doing, and its flames show the push: winged ships bank into a turn and point up a climb, the rotor drone tips the way it speeds up.
   Level again before it sets anything down or plugs in */
function sail(d,dt,t,idle){const g=d.g,s=d.vel,a=d.acc,sp=s.length(),h=g.rotation.y,sx=Math.sin(h),cz=Math.cos(h),still=calm||d.haul?.low||sp<.3;let px=0,pz=0,u;
 if(d.jet.down){const af=a.x*sx+a.z*cz,as=a.x*cz-a.z*sx;if(!still){px=clip(af*.025,.3);pz=clip(-as*.025,.3)}u=a.length()/45+sp/50}
 else{if(!still){pz=clip(-d.spin*.4*Math.min(1,sp/8),.5);px=clip(-s.y/Math.max(sp,3)*.5,.25)}u=Math.max(0,a.x*sx+a.z*cz)/26+sp/45}
 if(d.sway){px+=d.sway*.05*Math.sin(t*.61+d.seed);pz+=d.sway*.06*Math.sin(t*.49+d.seed*2)}
 g.rotation.x+=(px-g.rotation.x)*Math.min(1,dt*5);g.rotation.z+=(pz-g.rotation.z)*Math.min(1,dt*5);d.thr=(d.thr||0)+(Math.min(1,Math.max(u,idle?.12:0))-(d.thr||0))*Math.min(1,dt*8);throttle(d.jet,d.thr,t,d.seed)}
const clip=(x,m)=>Math.max(-m,Math.min(m,x)),upright=d=>Math.abs(d.g.rotation.x)+Math.abs(d.g.rotation.z)<.03;
function done(h){if(h.g)wipe(h.g);if(h.d?.haul==h)h.d.haul=null;hauls.splice(hauls.indexOf(h),1);const n=(pend.get(h.key)||1)-1;n>0?pend.set(h.key,n):pend.delete(h.key);refresh()}
const same=(a,b)=>a&&b&&a.kind==b.kind&&a.id==b.id,RAY={read:fire('#58c8ff',.34),write:fire('#ff8a3c',.75),run:fire('#dfe8ff',.4)},PULSE=fire('#dfe8ff',.95);
/* stay long enough to be seen: agents often move on within a second */
function visit(d,t){const w=place(d.want,d)&&d.want;if(w&&(!d.at||same(w,d.at)||d.there&&t-d.there>2.5)){if(!same(w,d.at))d.there=0;d.at=w}else if(!w&&d.at&&d.there&&t-d.there>5)d.at=null;
 const p=place(d.at,d);if(!p){d.at=null;d.there=0;return null}const a=d.seed*2.1;return{p,to:p.clone().add(V(Math.cos(a)*2.1,d.at.kind=='towers'||d.at.kind=='cargo'?5:3.1,Math.sin(a)*2.1))}}
function work(d,v,t){const on=v&&d.there;if(!on){if(d.ray)d.ray.visible=d.tip.visible=false;return}
 if(!d.ray){d.ray=new T.Mesh(new T.CylinderGeometry(.5,.5,1,10,1,true),RAY.read);d.tip=new T.Mesh(new T.SphereGeometry(1,12,8),RAY.write);world.add(d.ray,d.tip)}
 const h=d.at.how,k=calm?0:t+d.seed,e=v.p.clone().add(h=='read'?V(Math.sin(k*1.7)*1.1,0,Math.cos(k*1.3)*1.1):h=='write'?V(Math.sin(k*9)*.5,0,Math.cos(k*7)*.5):V(Math.sin(k*.8)*.7,0,Math.cos(k*.55)*.7)),a=d.g.position,l=a.distanceTo(e),r=h=='read'?.55:h=='write'?.2+(calm?0:R()*.14):.1;
 d.ray.visible=true;d.ray.material=RAY[h];d.ray.position.copy(a).lerp(e,.5);d.ray.quaternion.setFromUnitVectors(V(0,1,0),e.sub(a).normalize());d.ray.scale.set(r,l,r);d.tip.visible=h=='write'||h=='run'&&!calm;d.tip.material=h=='run'?PULSE:RAY.write;
 /* a running command: short pulses go down the line for as long as it runs */if(h=='run'){const u=k*.7%1;d.tip.position.copy(a).addScaledVector(e,l*(.08+u*.84));d.tip.quaternion.copy(d.ray.quaternion);d.tip.scale.set(.1,.32*Math.sin(u*Math.PI)+.02,.1)}if(h=='write'){d.tip.position.copy(v.p).add(V(Math.sin(k*9)*.5,0,Math.cos(k*7)*.5));d.tip.scale.setScalar(.45+(calm?0:R()*.35))}}
/* nothing in space hangs dead still: a ship that has stopped floats around its place, further out at an object than between its neighbours on a deck.
   It settles before it plugs in or handles a crate. Only what is drawn moves, so d.pos stays the place it holds */
function drift(d,dt,t,l,vis,job){const still=calm||job||d.key=='done'&&!d.at||l>2,k=Math.min(1,dt*1.5),s=d.seed;d.sway=(d.sway||0)+((still?0:1)-(d.sway||0))*(still?Math.min(1,dt*4):k);if(still&&d.sway<.01)d.sway=0;d.room=(d.room??.13)+((vis?.5:.13)-(d.room??.13))*k;
 const w=d.sway*d.room;d.g.position.x+=w*(Math.sin(t*.53+s)+.5*Math.sin(t*.29+s*2.3));d.g.position.z+=w*(Math.cos(t*.47+s*1.6)+.5*Math.sin(t*.31+s*3.1));d.g.position.y+=d.sway*(.14*Math.sin(t*.9+s)+.08*Math.sin(t*.43+s*1.9))}
function flyDrones(dt,t){for(const d of drones.values()){const job=d.haul,vis=visit(d,t),to=job?.to?job.to.clone():vis?vis.to:spot(d);if(vis&&!job&&!d.there&&d.pos.distanceTo(to)<1)d.there=t;if(d.snap){d.pos.copy(to);d.snap=false;d.vel?.set(0,0,0)}const v=glide(d,to,dt,job?38:vis?34:16),l=v.length();
 d.g.position.copy(d.pos);drift(d,dt,t,l,vis,job);work(d,job?null:vis,t);const r=job?.low?0:l>.6&&Math.hypot(v.x,v.z)>.2?Math.atan2(v.x,v.z):vis?Math.atan2(vis.p.x-d.pos.x,vis.p.z-d.pos.z):(d.key=='write'?Math.PI:0)+(d.sway||0)*Math.sin(t*.4+d.seed)*(d.busy?.5:.22);turn(d,r,dt);sail(d,dt,t,d.busy&&d.key!='done')}}

/* ---------- the dock crew: machines, not agents, and the one thing here that stands for nothing. When a closed worktree leaves a gap in the hangar they come out of
   their shed after a while and move ships up to fill it. Two lifters clamp on and carry the ship, grabbers bring its loose crates, the painter does the berth outline.
   Each machine is a generator that is handed the time step every frame ---------- */
const SHED=V(-18.6,0,54),OUT=-14,LANE=43.9,BAY={paint:[V(-17.2,.635,54)],grab:[53.1,54,54.9].map(z=>V(-18.7,.95,z)),lift:[51.7,56.3].map(z=>V(-19.2,.64,z))};
const tone=t=>t.local||t.edits?0:t.n?1:2;
function shed(k){const x=SHED.x,z=SHED.z;plat(k,x,z,6.8,9.6,tint(color),'#22272c');
 k.box(G.hull,.4,2.9,8,x-2.9,2.05,z).box(G.hull,5.6,2.9,.4,x-.1,2.05,z-3.95).box(G.hull,5.6,2.9,.4,x-.1,2.05,z+3.95).box(G.dark,6.2,.35,8.5,x-.1,3.65,z).box(G.dark,3.2,.5,5,x-.8,4,z).box(G.dark,.5,.7,8.3,x+2.75,3.4,z);
 for(const s of[-1,1])k.box(G.dark,.6,3.1,.6,x+2.75,2.1,z+s*3.95).box(G.dark,1.1,1.5,.5,x-1.2,1.5,z+s*4.3).box(NAV,.1,.1,.1,x+2.75,3.85,z+s*3.95);
 for(let i=0;i<5;i++)k.box(G.dark,.16,.5+(i%3)*.25,3.4,x-2+i*.5,4.4,z-.4);k.cyl(G.dark,.06,2.6,x-2.4,5.4,z+3,.02,6).box(M.win,.05,.06,5.6,x-2.68,2.9,z).box(G.dark,.9,2.9,7.6,x+2.75,-1.4,z)}
const flash=glow('#ffc26a',1.6);
/* origin: a lifter's clamp, the grabber's jaws, the painter's tracks */
function machine(type,s=1){const k=new Kit;
 if(type=='lift'){k.box(F.rust,.5,.5,1.15,s*.2,.82,0).box(F.dark,.42,.3,1.5,s*.2,.6,0).box(F.dark,.26,.62,.5,0,.31,0).box(F.grey,.3,.12,.72,0,.06,0).box(F.dark,.3,.2,.6,s*.2,1.14,-.1).box(M.win,.26,.09,.03,s*.2,.92,.585);
  for(const e of[-1,1])k.cyl(F.dark,.27,.42,s*.2,.7,e*.88,.24,12).cyl(M.win,.15,.04,s*.2,.475,e*.88,.15,10).box(F.rust,.12,.14,.4,s*.2,.98,e*.72)}
 if(type=='grab'){k.box(F.rust,.34,.2,.34,0,.36,0).box(F.dark,.22,.14,.22,0,.51,0).box(F.dark,.1,.24,.1,0,.18,0).box(F.grey,.4,.05,.4,0,.03,0);for(const a of[-1,1])for(const b of[-1,1])k.cyl(F.dark,.1,.16,a*.2,.36,b*.2,.1,8).cyl(M.win,.055,.02,a*.2,.275,b*.2,.055,8)}
 if(type=='paint'){for(const e of[-1,1])k.box(F.dark,.13,.2,.86,e*.22,.1,0);k.box(F.rust,.42,.17,.62,0,.27,-.06).box(F.dark,.3,.09,.26,0,.39,-.16).cyl(F.grey,.09,.5,0,.1,.46,.09,10,0,Math.PI/2).box(M.win,.2,.05,.03,0,.29,.26)}
 const g=k.out(),l=new T.Mesh(new T.BoxGeometry(.07,.07,.07),flash);l.position.set(...{lift:[s*.2,1.28,-.3],grab:[0,.61,0],paint:[0,.47,-.2]}[type]);g.add(l);return{type,s,g,l,pos:V(0,0,0),phase:R()}}
/* round the corners of a path, so nothing turns on the spot */
function route(pts){const p=pts.filter((q,i)=>!i||q.distanceTo(pts[i-1])>.02),c=new T.CurvePath;if(p.length<2)return null;let a=p[0];
 for(let i=1;i<p.length-1;i++){const b=p[i],u=p[i-1].clone().sub(b),w=p[i+1].clone().sub(b),r=Math.min(1.6,u.length()*.48,w.length()*.48);u.setLength(r).add(b);w.setLength(r).add(b);c.add(new T.LineCurve3(a,u));c.add(new T.QuadraticBezierCurve3(u,b,w));a=w}
 c.add(new T.LineCurve3(a,p[p.length-1]));return c}
/* speeds up and slows down, never jumps. `face` holds a heading; otherwise it looks where it is going */
function*travel(b,pts,max,face){const c=route([b.pos.clone(),...pts]);if(!c)return;const L=c.getLength();let d=0,v=0;
 while(d<L-.002){const dt=yield;v=Math.min(max,v+dt*7,Math.sqrt(14*(L-d))+.12);d=Math.min(L,d+v*dt);const p=c.getPoint(d/L),x=p.x-b.pos.x,z=p.z-b.pos.z;b.pos.copy(p);if(b.g)if(face!=null)turn(b,face,dt);else if(Math.hypot(x,z)>dt*.4)turn(b,Math.atan2(x,z),dt)}}
function*square(b,r){while(Math.abs(Math.sin((b.g.rotation.y-r)/2))>.004)turn(b,r,yield);b.g.rotation.y=r}
function*pause(s){while(s>0)s-=yield}
const above=(p,y)=>V(p.x,y,p.z),cruise=()=>4+Math.max(1.2,...(sig.list||[]).map(t=>slot(t,Math.max(0,Math.min(onShip(t),72)-1)).y));
/* the outline of a berth, drawn from one point along it to another */
function ring(t,p){const{c,W,x,z0,z1}=outline(t,p),g=new T.Group,sides=[[x-1.82,z0,0,1],[x-1.82,z1,1,0],[x+1.82,z1,0,-1],[x+1.82,z0,-1,0]].map(([X,Z,a,b])=>{const l=a?3.64:z1-z0,m=new T.Mesh(new T.BoxGeometry(a?1:W,.02,a?W:1),stripe(c));m.receiveShadow=true;g.add(m);return{m,X,Z,a,b,l}}),all=2*(3.64+z1-z0);world.add(g);
 const at=s=>{for(const e of sides){if(s<=e.l)return V(e.X+e.a*s,.635,e.Z+e.b*s);s-=e.l}return V(x-1.82,.635,z0)};
 const set=(from,to)=>{let o=0;for(const e of sides){const u=Math.max(0,from-o),w=Math.min(e.l,to-o);e.m.visible=w-u>.01;if(e.m.visible){e.m.position.set(e.X+e.a*(u+w)/2,.64,e.Z+e.b*(u+w)/2);e.m.scale.set(e.a?w-u:1,1,e.b?w-u:1)}o+=e.l}};return{g,at,set,all}}
/* the next ship to move: into the first gap goes one from the far end, unsafe work first, so the colours stay together. Never one that is in use on screen */
function nextMove(){if(!sig.berths||!sig.docked||coming.size||jump)return null;const at=new Set(sig.berths.values());let gap=0;while(at.has(gap))gap++;
 const used=new Set(ship?[ship.path]:[]);for(const d of drones.values())for(const o of[d.at,d.want])if(o?.kind=='tree')used.add(o.id);
 return sig.list.filter(t=>sig.berths.get(t.path)>gap&&!used.has(t.path)&&!pend.has(t.path)).map(t=>({t,from:sig.berths.get(t.path),to:gap})).sort((a,b)=>tone(a.t)-tone(b.t)||b.from-a.from)[0]||null}
function begin(c,m){const{t,from,to}=m,a=berth(from,sig.cap),b=berth(to,sig.cap),j=c.job={t,path:t.path,from,to,a,b,pos:a.clone(),grip:0,off:0,left:0,next:0,loose:[]};
 sig.berths.set(t.path,to);remember();for(let i=0;i<loose(t);i++){const s=looseAt(t,i),g=looseCrate(new Kit,i,V(0,0,0)).out(),p=s.clone().add(V(a.x,0,a.z));put(g,p.x,p.y,p.z);j.loose.push({g,s})}
 j.left=j.loose.length;j.was=ring(t,a);j.was.set(0,j.was.all);j.new=ring(t,b);j.new.set(0,0);
 j.draw=()=>{if(j.g)wipe(j.g);const n=sig.list.find(x=>x.path==j.path)||j.t,k=new Kit;shipAt(k,n,V(0,0,0));j.g=k.out();j.g.add(hit(3.6,1.5,Math.max(4.4,shipL(n)+1),{tree:n}));j.g.position.copy(j.pos);world.add(j.g)};
 j.end=()=>{if(j.g)wipe(j.g);for(const l of j.loose)wipe(l.g);wipe(j.was.g);wipe(j.new.g);c.job=null};refresh();return j}
function*comeOut(b,y,face){if(!b.home)return;const h=b.home;b.home=null;yield*travel(b,b.type=='paint'?[V(OUT+.4,.635,h.z)]:[V(h.x,1.35,h.z),V(OUT,1.35,h.z),V(OUT,y,h.z)],b.type=='paint'?4:6,face)}
function*goHome(b,y,gate,n){if(b.home)return;const h=b.bay;if(b.type=='paint')yield*travel(b,[V(b.pos.x,.635,LANE),V(OUT+.4,.635,LANE),V(OUT+.4,.635,h.z)],9);else{yield*travel(b,[above(b.pos,y),V(OUT,y,h.z)],16);if(gate)yield*meet(gate,'home',n,true)}yield*square(b,Math.PI/2);yield*travel(b,b.type=='paint'?[h]:[V(OUT,1.35,h.z),V(h.x,1.35,h.z),h],3.5,Math.PI/2);b.home=h}
function*lifter(b,j,y){yield*comeOut(b,y,Math.PI/2);const t=j.t,o=V(b.s*1.2,.27,-shipL(t)*.17),down=j.a.clone().add(o);
 yield*travel(b,[above(b.pos,y),above(down,y)],16);yield*square(b,0);yield*travel(b,[down],5,0);yield*pause(.5);j.grip++;
 while(!j.down&&!j.dead){yield;b.pos.copy(j.pos).add(o)}yield*pause(.5);j.off++;yield*travel(b,[above(b.pos,y)],6,0)}
function*hull(j,y){while((j.grip<2||!j.painted)&&!j.dead)yield;if(j.dead)return;yield*travel(j,[above(j.a,y-1)],3.2,0);j.up=true;yield*travel(j,[above(j.b,y-1)],9,0);yield*travel(j,[j.b],2.8,0);j.down=true}
/* wait until n of them have got this far */
function*meet(o,key,n,always){key='met '+key;o[key]=(o[key]||0)+1;while(o[key]<n&&(always||!o.dead))yield}
/* they work as a team: across together, each on its own level, and up or down only when all are in place, so none flies through another */
function*grabber(b,j,y,i){const N=j.loose.length,team=Math.min(3,N);if(i>=N)return;yield*pause(i*.5);yield*comeOut(b,y,0);yield*meet(j,'out',team,true);const wait=p=>V(p.x+(i-1)*1.3,y,p.z+shipL(j.t)/2+3.4);yield*travel(b,[above(b.pos,y),wait(j.a)],14,0);while(!j.down&&!j.dead)yield;
 for(let q=i;q<N&&!j.dead;q+=3){const l=j.loose[q],n=Math.min(3,N-q+i),up=V(0,.18,0),from=V(j.a.x,0,j.a.z).add(l.s).add(up),to=V(j.b.x,0,j.b.z).add(l.s).add(up),m=k=>meet(j,k+(q-i),n);
  yield*travel(b,[above(from,y)],15,0);yield*square(b,0);yield*m('a');if(j.dead)break;yield*travel(b,[from],9,0);yield*pause(.25);b.load=l;yield*travel(b,[above(from,y)],9,0);yield*m('b');
  yield*travel(b,[above(to,y)],15,0);yield*m('c');if(j.dead)break;yield*travel(b,[to],9,0);yield*pause(.2);b.load=null;j.left--;yield*travel(b,[above(to,y)],9,0);yield*m('d')}
 b.load=null;yield*travel(b,[above(b.pos,y)],14,0);yield*meet(j,'end',team,true);yield*travel(b,[wait(j.b)],14,0)}
function*painter(b,j){yield*comeOut(b,0,Math.PI/2);const drive=p=>[V(b.pos.x,.635,LANE),V(p.x,.635,LANE),p],lap=function*(r,mark){let s=0;while(s<r.all&&!j.dead){const dt=yield;s=Math.min(r.all,s+dt*5.5);const p=r.at(s),q=r.at(Math.min(r.all-.001,s+.05));if(q.distanceTo(p)>.01)turn(b,Math.atan2(q.x-p.x,q.z-p.z),dt*2.5);b.pos.copy(p);mark(s)}};
 yield*travel(b,drive(j.new.at(0)),11);yield*lap(j.new,s=>j.new.set(0,s));j.painted=true;yield*travel(b,drive(j.was.at(0)),11);while((!j.up||j.left)&&!j.dead)yield;yield*lap(j.was,s=>j.was.set(s,j.was.all));yield*travel(b,[V(b.pos.x,.635,LANE)],8)}
function*foreman(c){const all=function*(l){const g=l.map(x=>({x}));for(const e of g)e.end=e.x.next().done;while(g.some(e=>!e.end)){const dt=yield;for(const e of g)if(!e.end)e.end=e.x.next(dt).done}};
 for(;;){yield*pause(c.rest);while(!nextMove())yield*pause(1.5);yield*pause(4+R()*8);if(!nextMove())continue;
  c.open=true;while(c.door.position.y>-1.35)yield;
  for(let n=0,m;n<8&&(m=nextMove());n++){const j=begin(c,m),y=cruise()+1;yield*all([hull(j,y),...c.lift.map(b=>lifter(b,j,y)),...c.grab.map((b,i)=>grabber(b,j,y+2.2+i*.8,i)),painter(c.paint[0],j)]);j.end();sig.trees='';refresh()}
  const y=cruise()+1,gate={},n=c.grab.filter(b=>!b.home).length;yield*all([...c.lift.map(b=>goHome(b,y)),...c.grab.map((b,i)=>goHome(b,y+2.2+i*.8,gate,n)),goHome(c.paint[0])]);c.open=false;c.rest=45+R()*60}}
function newCrew(){const c=part.crew={rest:15,open:false,t:0};for(const type in BAY)c[type]=BAY[type].map((p,i)=>{const b=machine(type,i?1:-1);b.bay=b.home=p;b.pos.copy(p);b.g.rotation.y=Math.PI/2;b.g.position.copy(p);world.add(b.g);return b});
 const k=new Kit;for(let i=0;i<5;i++)k.box(i%2?G.dark:G.hull,.18,.5,7.2,0,-1+i*.5,0);c.door=k.out();put(c.door,SHED.x+2.75,1.9,SHED.z);c.all=[...c.paint,...c.grab,...c.lift];c.boss=foreman(c);c.boss.next()}
function runCrew(dt){const c=part.crew;if(!c||calm)return;c.t+=dt;const to=c.open?-1.4:1.9,d=to-c.door.position.y;c.door.position.y+=Math.sign(d)*Math.min(Math.abs(d),dt*2.2);const j=c.job;if(j&&!sig.berths.has(j.path))j.dead||(j.dead=true,wipe(j.g),j.loose.forEach(l=>l.g.visible=false));
 c.boss.next(dt);if(c.job){c.job.g.position.copy(c.job.pos);sig.docked.get(c.job.path)?.copy(c.job.pos)}
 for(const b of c.all){b.g.position.copy(b.pos);b.l.visible=!b.home&&(c.t+b.phase)%1<.45;if(b.load)b.load.g.position.copy(b.pos).add(V(0,-.18,0))}}

/* ---------- deorbit: an agent that has ended powers off, falls away from the station and burns up over the planet ---------- */
const wideView=()=>{const v=back&&back.here==here&&back.d>70?back:OVER();return v};
function deorbit(d){const i=hits.findIndex(h=>h.userData.drone==d);if(i>=0)hits.splice(i,1);if(calm)return wipe(d.g);
 /* it lands where the pulled-back camera will see open planet, below the station */
 const v=wideView(),c=new T.PerspectiveCamera(cam.fov,cam.aspect,1,9000),k=Math.cos(v.pit)*v.d;c.position.set(v.x+Math.sin(v.yaw)*k,v.y+Math.sin(v.pit)*v.d,v.z+Math.cos(v.yaw)*k);c.lookAt(v.x,v.y,v.z);c.updateMatrixWorld();
 const side=d.pos.x<8?-1:1,r=new T.Raycaster;r.setFromCamera(new T.Vector2(!wide()?R()*.6-.3:side<0?-.7+R()*.08:.72+R()*.06,wide()?-.36-R()*.16:-.6),c);const far=r.intersectObject(planet)[0]?.distance||900,to=r.ray.at(Math.min(620,far*.94),V(0,0,0)),a=d.pos.clone();
 d.beam.visible=d.jet.visible=false;const head=new T.Mesh(new T.SphereGeometry(1,16,12),fire('#ffb066',0)),trail=new T.Mesh(new T.ConeGeometry(1,1,14,1,true).translate(0,.5,0),fire('#ff6a1e',0));world.add(head,trail);
 dying.push({d,t:0,a,b:a.clone().add(V(side*26,14,30)),to,head,trail,was:a.clone()})}
function burn(dt){for(const x of[...dying]){x.t+=dt;const g=x.d.g,u=Math.min(1,Math.max(0,(x.t-.6)/4.3)),e=u*u*(1.6-.6*u),q=1-e,p=V(0,0,0).addScaledVector(x.a,q*q).addScaledVector(x.b,2*q*e).addScaledVector(x.to,e*e);
  p.y+=Math.min(x.t,.6)*2.4*(1-e);const v=p.clone().sub(x.was);x.was.copy(p);g.position.copy(p);g.rotation.x+=dt*(.25+u*5);g.rotation.z+=dt*(.15+u*3);
  const s=cam.position.distanceTo(p)/90,h=Math.min(1,Math.max(0,(u-.34)/.3)),end=Math.max(0,x.t-4.95),fl=.85+Math.sin(x.t*47)*.15;g.visible=!end;
  x.head.position.copy(p);x.head.scale.setScalar(s*(end?.9+end*5:.25+h*.65)*fl);x.head.material.opacity=end?Math.max(0,1-end/.7):h;
  x.trail.position.copy(p);if(v.lengthSq()>1e-6)x.trail.quaternion.setFromUnitVectors(V(0,1,0),v.normalize().negate());x.trail.scale.set(s*.7*h+.001,s*(2+h*17)*(1+end*.5)+.001,s*.7*h+.001);x.trail.material.opacity=end?Math.max(0,.6-end):h*.6*fl;
  if(end>.75){wipe(g);for(const m of[x.head,x.trail]){wipe(m);m.material.dispose()}dying.splice(dying.indexOf(x),1)}}}

/* ---------- warp between stations ---------- */
let jump=null;const wc=$('warp'),wx=wc.getContext('2d'),rays=[...Array(260)].map(()=>[R()*6.283,.05+R()*.95,.5+R()]);
function warp(name){if(name==here||jump||fl||leaving)return;man(false);shutShip();map(false);board(false);yard(false);follow=null;if(calm){here=name;keep('here',name);build();first=true;sync();overview();Object.assign(view,goal);if(sel)look(key(sel));return}jump={t:0,to:name};overview();goal.d=900}
function streaks(dt){if(!jump)return;const j=jump;j.t+=dt;if(j.t>1.5&&!j.done){j.done=true;here=j.to;keep('here',here);build();first=true;sync();overview();Object.assign(view,goal,{d:1300})}
 const T0=j.t;cv.style.opacity=T0<1.5?1-Math.max(0,(T0-.7)/.7):Math.min(1,(T0-1.6)/.8);stretch(T0,T0<1.5?Math.min(1,T0/1.1):Math.max(0,1-(T0-1.7)/1.1));if(T0>2.9){jump=null;stretch();cv.style.opacity=1;if(sel)look(key(sel))}}
/* the stars draw out into lines, p from 0 to 1. Without p they are cleared away */
function stretch(T0,p){if(p==null){wx.setTransform(1,0,0,1,0,0);return wx.clearRect(0,0,wc.width,wc.height)}const W=wc.width=innerWidth,H=wc.height=innerHeight,m=Math.hypot(W,H)/2;wx.translate(W/2,H/2);wx.lineCap='round';
 for(const r of rays){const k=(r[1]+T0*r[2]*.9)%1,a=k*k*m,b=a*(1+p*p*1.1)+2;wx.strokeStyle=`rgba(236,240,255,${p*k*.8})`;wx.lineWidth=.6+k*1.6;wx.beginPath();wx.moveTo(Math.cos(r[0])*a,Math.sin(r[0])*a);wx.lineTo(Math.cos(r[0])*b,Math.sin(r[0])*b);wx.stroke()}}
const look=id=>{if(jump)return;const d=drones.get(id)||drones.get(id.split('/')[0]);if(d){follow=d;goal.d=Math.min(goal.d,34);goal.pit=.72}};

/* ---------- left: who is at this station ---------- */
let rowsHtml='';const byAge=(a,b)=>b.at-a.at;
const row=(id,cls,dot,name,r,why)=>`<button class="a ${cls} ${sel&&key(sel)==id?'on':''}" data-id="${esc(id)}"><i class="dot" style="background:${dot}"></i><span>${esc(name)}${why?`<em>${esc(cut(why,90))}</em>`:''}</span><small>${r}</small></button>`,LIVE='#8dffb0',HOLD='#58c8ff';
/* on the phone each row also says what it is about, and the list can show ships instead of agents */
const why=a=>wide()?'':busy(a)?a.doing||'thinking':holds(a)?'waiting for: '+holdFor(a):lastBit(a.line||'').replace(/^…/,'').split(/(?<=[.?!])\s+/).pop();
let listing='agents',touching=false,walk=null;
const shipSecs=q=>{const l=parked().filter(t=>!q||[t.title,t.branch,t.name].join(' ').toLowerCase().includes(q)),n=t=>t.local+t.edits;return[['Work that is not in master',l.filter(t=>t.state=='work').sort((a,b)=>n(b)-n(a)||b.n-a.n)],['Finished, can be closed',l.filter(t=>t.state=='done')],['Merged, still in use or touched today',l.filter(t=>t.state!='work'&&t.state!='done')]]};
const shipRow=t=>`<button class="a" data-ship="${esc(t.path)}"><i class="dot" style="background:${t.edits?'#ff5d6c':t.state=='work'?'#ff8a3c':'#8f8a80'}"></i><span>${esc(t.title||t.branch||t.name)}<em>${holdsText(t)}</em></span><small>${gb(t.kb)}</small></button>`;
function listHtml(kind){const q=$('q').value.trim().toLowerCase();let h='';
 if(kind=='ships')return shipSecs(q).map(([t,l])=>l.length?`<h3>${t}<b>${l.length}</b></h3>`+l.map(shipRow).join(''):'').join('')||`<p>${q?'No ship matches that.':'No ships at this station.'}</p>`;
 if(q){const l=st.agents.filter(a=>(a.title+' '+(a.project||'')+' '+a.repo).toLowerCase().includes(q)).sort(byAge);h=l.map(a=>row(a.id,'',busy(a)?LIVE:holds(a)?HOLD:IDLE[a.stop],a.title,a.project?ago(a.at):'not in game',why(a))).join('')||'<p>No agent matches that.</p>'}
 else{const l=mine(),v=l.filter(look4).sort(byAge),sec=(t,as)=>as.length?`<h3>${t}<b>${as.length}</b></h3>`+as.map(a=>row(a.id,'',busy(a)?LIVE:holds(a)?HOLD:IDLE[a.stop],a.title,busy(a)?'':holds(a)?(a.waits[0].until?'timer':a.waits[0].since?ago(a.waits[0].since):''):ago(a.at),why(a))+a.subs.filter(s=>s.live).map(s=>row(a.id+'/'+s.id,'sub',LIVE,s.title,'subagent')).join('')).join(''):'';
  h=sec('Working',v.filter(busy))+sec('Waiting for its own task',v.filter(holds))+['ask','cut','done'].map(k=>sec({ask:'Waiting for your answer',cut:'Stopped before finishing',done:'Finished'}[k],v.filter(a=>!up(a)&&a.stop==k))).join('');
  const r=l.length-v.length;h+=`<p>${v.length?'':'No recent agents here. '}${r?r+' older or set aside. Search finds them.':''}</p>`}
 return h}
/* not while a finger is on it: a row that is replaced under the finger loses the tap */
function rows(){if(touching)return;const h=listHtml(wide()?'agents':listing);if(h!=rowsHtml)$('rows').innerHTML=rowsHtml=h}
$('rows').addEventListener('pointerdown',e=>{if(e.pointerType=='touch')touching=true});for(const n of['pointerup','pointercancel'])addEventListener(n,()=>touching&&setTimeout(()=>{touching=false;rows()},80));
/* Previous and Next go through the list in the order it had when you started, so nothing is skipped when agents change places */
function step(n){if(ship?.client||ship?.craft||ship?.guns!=null)return;const k=ship?'ships':'agents',now=ship?ship.path:key(sel);if(walk?.k!=k||!walk.ids.includes(now)){const e=document.createElement('div'),q=$('q').value;if(k!=listing)$('q').value='';e.innerHTML=listHtml(k);$('q').value=q;walk={k,ids:[...e.querySelectorAll('.a')].map(b=>b.dataset.ship||b.dataset.id)}}
 const l=walk.ids.filter(i=>i==now||(ship?parked().some(t=>t.path==i):st.agents.some(a=>a.id==i.split('/')[0]))),i=l.indexOf(now),to=l[i<0?0:(i+n+l.length)%l.length];if(!to||to==now)return;ship?openShip(to):choose(to)}
function kindOf(k){listing=k;for(const b of $('kinds').querySelectorAll('[data-kind]'))b.setAttribute('aria-pressed',b.dataset.kind==k);$('win').hidden=k=='ships';$('q').value='';$('q').placeholder=k=='ships'?'Search ships':'Search all agents';rows();$('rows').scrollTop=0}
const bare=on=>{document.body.classList.toggle('bare',on);$('bl').textContent=on?'Show list':'Hide list'};
/* closes whatever is on top, one thing at a time */
const over=()=>['new','cargo','goals','shut','board','yard','map','term','ship'].filter(i=>!$(i).hidden);
function closeTop(){const o=over()[0];if(o=='new'||o=='cargo'||o=='goals')sheet(o,false);else if(o=='shut'){if(!$('hg').disabled||$('hg').hidden)sheet(o,false)}else if(o=='board'||o=='yard'||o=='map'){board(false);yard(false);map(false)}else if(o){closeTerm();shutShip();leave()}}

/* ---------- operations: what is idle everywhere, and what could be put back to work ---------- */
let boardHtml='';const hm=m=>m<60?m+'m':(m/60|0)+'h '+m%60+'m';
function board(on){$('board').hidden=!on;$('ops').setAttribute('aria-pressed',on);if(on){map(false);yard(false);boardHtml='';drawBoard()}}
function drawBoard(){const P=st.projects,g=st.agents.filter(a=>a.project),w=waiting().sort(byAge),b=st.facts.backtests,hrs=[...Array(24)].map((_,i)=>P.map(p=>[p,st.work[p.name]?.hours[i]||0])),mx=Math.max(20,...hrs.map(h=>h.reduce((s,x)=>s+x[1],0))),sum=k=>P.reduce((s,p)=>s+(st.work[p.name]?.[k]||0),0),now=new Date().getHours();
 const col=(k,t,d)=>{const l=w.filter(a=>a.stop==k);return`<div class="col"><h3 style="color:${IDLE[k]=='#8f8a80'?'var(--ink)':IDLE[k]}">${t} <b>${l.length}</b></h3><p>${d}</p>${l.map(a=>`<article><button class="open" data-id="${a.id}"><b>${esc(a.title)}</b><small>${esc(a.project)}, ${ago(a.at)=='now'?'just now':ago(a.at)+' ago'}</small><span>${esc(lastBit(a.line))}</span></button><div class="xs"><button class="x" data-aside="${a.id}">Set aside</button>${a.can?`<button class="x" data-off="${a.id}">Deorbit</button>`:''}</div></article>`).join('')||'<p>Nothing here.</p>'}</div>`};
 const h=`<div class="nums"><div><b>${g.filter(busy).length}</b>${g.filter(busy).length==1?'agent':'agents'} working, ${g.filter(holds).length} waiting for a task, ${w.length} idle</div><div><b>${hm(sum('today'))}</b>of agent activity today, ${hm(sum('yesterday'))} yesterday</div>${b?`<div><b>${b.running.length} of ${b.slots}</b>backtest slots in use${b.running.length?'':', last run '+ago(b.last)+' ago'}</div>`:''}</div>
 <div class="day" role="img" aria-label="Agent activity by hour over the last 24 hours">${hrs.map((h,i)=>`<div title="${h.reduce((s,x)=>s+x[1],0)} active agent-minutes">${h.map(([p,m])=>m?`<i style="height:${m/mx*100}%;background:${HUE[p.planet]}"></i>`:'').join('')}<small>${i%4?'':i?((now-i+24)%24)+':00':'now'}</small></div>`).reverse().join('')}</div><p class="key">Active agent-minutes in each of the last 24 hours. ${P.map(p=>`<i style="background:${HUE[p.planet]}"></i>${esc(p.name)}`).join(' ')}</p>
 <div class="cols">${col('ask','Waiting for your answer','They ended on a question.')}${col('cut','Stopped before finishing','Interrupted or restarted partway through.')}${col('done','Finished','Ready for the next job, or to be set aside.')}</div>`;
 if(h!=boardHtml){const s=$('board').scrollTop;$('board').innerHTML=boardHtml=h;$('board').scrollTop=s}}
const lastBit=s=>{s=s.replace(/[*`#]/g,'').replace(/\s+/g,' ').trim();if(s.length<150)return s;const c=s.slice(-150);return'…'+c.slice(c.indexOf(' '))};

/* ---------- star map ---------- */
let mapHtml='';function map(on){$('map').hidden=!on;$('bm').setAttribute('aria-pressed',on);if(on){board(false);yard(false);mapHtml='';drawMap()}}
const GLOBE={rust:'#c9713a,#4a1c0c',ocean:'#5fb4d8,#0b2c44',giant:'#e8cfa2,#7a5230',ice:'#e8f4f8,#5b7c8c',moss:'#8fb06a,#20341a',ash:'#c7602c,#1d1b1d'};
function drawMap(){const P=st.projects,n=P.length,h=P.map((p,i)=>{const a=st.agents.filter(a=>a.project==p.name),w=waiting(p.name),q=w.filter(a=>a.stop!='done').length,wk=a.filter(busy).length;return`<button class="world" data-warp="${esc(p.name)}" style="left:${n<2?50:14+72*i/(n-1)}%;top:${[56,34,60,30][i%4]}%"><i style="background:radial-gradient(circle at 30% 25%,${GLOBE[p.planet]} 75%)"></i><b>${esc(p.name)}</b><small>${wk} working, ${a.filter(holds).length?a.filter(holds).length+' waiting for a task, ':''}${w.length} idle</small>${q?`<em>${q} could use you</em>`:''}${p.name==here?'<small>You are here</small>':''}</button>`}).join('')+`<svg viewBox="0 0 100 100" preserveAspectRatio="none">${P.slice(1).map((_,i)=>`<path vector-effect="non-scaling-stroke" d="M${14+72*i/(n-1)} ${[56,34,60,30][i%4]}L${14+72*(i+1)/(n-1)} ${[56,34,60,30][(i+1)%4]}"/>`).join('')}</svg>`;if(h!=mapHtml)$('stars').innerHTML=mapHtml=h}
/* ---------- right: one agent's terminal ---------- */
const key=s=>s.id+(s.sub?'/'+s.sub:''),agent=()=>sel&&st.agents.find(a=>a.id==sel.id),drafts={};
function choose(id,far){const[a,sub]=id.split('/');if(!st.agents.some(x=>x.id==a))return;if(sel)drafts[key(sel)]=$('msg').value;
 const x=st.agents.find(x=>x.id==a);mark();sel={id:a,sub,pane:x.pane,from:0,to:null,};pinned.add(a);board(false);map(false);yard(false);if(x.project&&x.project!=here){if(!far)warp(x.project)}
 shutShip();$('term').hidden=false;$('log').innerHTML='<p>Loading the log</p>';$('msg').value=drafts[id]||'';grow();sync();look(id)
 load(sel);if(wide())$('msg').focus({preventScroll:true})}
const modelName=m=>{const x=/^claude-([a-z]+)-(\d+)(?:-(\d{1,2})(?!\d))?/.exec(m||'');return x?x[1][0].toUpperCase()+x[1].slice(1)+' '+x[2]+(x[3]?'.'+x[3]:'')+', ':''};
function head(){const a=agent();if(!a)return;const s=sel.sub&&a.subs.find(s=>s.id==sel.sub);
 $('tt').textContent=s?s.title:a.title;const w=a.status=='working';
 $('ts').textContent=modelName((s||a).model)+(s?'Subagent of '+a.title+(s.live?', '+(s.doing||'thinking'):', finished'):(w?(a.doing||'thinking'):a.status=='blocked'?'asking you something':holds(a)?'waiting for: '+holdFor(a):WHY[a.stop]+', '+(ago(a.at)=='now'?'just now':ago(a.at)+' ago')));
 const o=`<option value="">Main log</option>`+a.subs.map(s=>`<option value="${esc(s.id)}">${s.live?'Running: ':'Subagent: '}${esc(s.title)}</option>`).join('');if($('subs').dataset.h!=o){$('subs').innerHTML=o;$('subs').dataset.h=o}$('subs').value=sel.sub||'';$('subs').hidden=!a.subs.length;const v='<option value="">Not in the game</option>'+st.projects.map(p=>`<option>${esc(p.name)}</option>`).join('');if($('mv').dataset.h!=v){$('mv').innerHTML=v;$('mv').dataset.h=v}if(document.activeElement!=$('mv'))$('mv').value=a.project||'';$('as').textContent=a.aside?'Bring back':'Set aside';$('as').disabled=w;
 {const w=(a.trees||[]).map(p=>(st.facts.trees||[]).find(t=>t.path==p)).filter(Boolean),h=w.length?`<label>Worktree${w.length>1?'s':''}</label>`+w.map(t=>`<button data-wt="${esc(t.path)}" title="${esc((t.branch||'No branch')+', '+t.path)}">${esc(cut(t.title||t.branch||t.name,44))}</button>`).join(''):'';if($('wt').dataset.h!=h){$('wt').innerHTML=h;$('wt').dataset.h=h}$('wt').hidden=!h}
 const t=$('to');$('msg').disabled=$('f').lastChild.disabled=!!a.away;$('hd').disabled=$('off').disabled=!a.can;
 if(!sel.err){t.className='';t.textContent=a.away?'This session is running outside herdr, so type to it there.':!a.can?'This session is closed in herdr. Sending a message reopens it there, which takes a few seconds.':sel.sub?'Goes to its lead, "'+cut(a.title,50)+'", marked for this subagent.':'';t.hidden=!t.textContent}
 $('ask').hidden=a.status!='blocked'||!!sel.sub;if(!$('ask').hidden)screen()}
const table=t=>{const r=t.trim().split('\n').filter(l=>!/^\|[\s:|-]+\|?$/.test(l)||/[^\s:|-]/.test(l)).map(l=>l.replace(/^\||\|\s*$/g,'').split('|'));return'<table>'+r.filter(c=>c.some(x=>x.trim())).map(c=>'<tr>'+c.map(x=>`<td>${x.trim()}</td>`).join('')+'</tr>').join('')+'</table>'};
/* the question an agent has on its screen, and the keys to answer it */
const lastPart=t=>{const l=t.replace(/[─━]{20,}/g,'\u0000').split('\u0000').pop().replace(/^\s*\n/,'').trimEnd();return l.trim()?l:t.trim()};
async function screen(){const me=sel;try{const r=await get('/screen?id='+me.id);if(sel!=me)return;if(!r.asking)return $('ask').hidden=true;const t=lastPart(r.text);if($('at').textContent!=t)$('at').textContent=t}catch{}}
$('ask').onclick=async e=>{const k=e.target.dataset.k;if(!k)return;const me=sel;try{await post('/key',{id:me.id,key:k})}catch{}setTimeout(()=>sel==me&&screen(),250)};
const md=s=>esc(s).replace(/(?:^\|.*(?:\n|$)){2,}/gm,table).replace(/```[^\n]*\n([\s\S]*?)```/g,'<pre>$1</pre>').replace(/`([^`\n]+)`/g,'<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g,'<b>$1</b>').replace(/^#{1,4} (.+)$/gm,'<b>$1</b>').replace(/\[([^\]\n]+)\]\((https?:&#47;&#47;|https?:\/\/)([^)\s]+)\)/g,'$1 ($2$3)');
const line=e=>e.k=='sys'||e.k=='cmd'?`<details class="out"><summary>└ system: ${esc(cut(e.s.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim(),150))}</summary><pre>${esc(e.s)}</pre></details>`:e.k=='you'?`<div class="you">${esc(cut(e.s,6000))}</div>`:e.k=='say'?`<div class="say">${md(e.s)}</div>`:e.k=='think'?`<div class="think">${esc(e.s)}</div>`:
 e.k=='tool'?`<details class="tool"><summary>● <b>${esc(e.n)}</b> ${esc(e.s.replace(/\s+/g,' '))}</summary><pre>${esc(e.f)}</pre></details>`:
 `<details class="out ${e.e?'bad':''}"><summary>└ ${esc(cut((e.s.split('\n').find(l=>l.trim())||'Done, no output').trim(),160))}${e.s.split('\n').length>1?' (+'+(e.s.split('\n').length-1)+' lines)':''}</summary><pre>${esc(e.s)}</pre></details>`;
const add=h=>{const l=$('log'),end=l.scrollHeight-l.scrollTop-l.clientHeight<60,w=l.querySelector('.wait');w?w.insertAdjacentHTML('beforebegin',h):l.insertAdjacentHTML('beforeend',h);if(end)l.scrollTop=l.scrollHeight};
const url=s=>'/log?id='+s.id+(s.sub?'&sub='+s.sub:'');
async function load(me){try{const r=await get(url(me));if(sel!=me)return;me.from=r.from;me.to=r.to;$('log').innerHTML=(r.from>0?'<button id="more">Load earlier</button>':'')+(r.e.map(line).join('')||'<p class="none">Nothing said yet. Send it a first message.</p>');$('log').scrollTop=1e9}catch(e){if(sel==me)$('log').innerHTML=`<p class="bad">${esc(e.message)}</p>`}}
async function more(){const me=sel,l=$('log'),b=$('more');b.disabled=true;try{const r=await get(url(me)+'&before='+me.from);if(sel!=me)return;const h=l.scrollHeight;me.from=r.from;b.remove();l.insertAdjacentHTML('afterbegin',(r.from>0?'<button id="more">Load earlier</button>':'')+r.e.map(line).join(''));l.scrollTop+=l.scrollHeight-h}catch{b.disabled=false}}
const flat=s=>s.replace(/\s+/g,' ').trim();
async function tailLog(){const me=sel;if(me&&!$('ask').hidden)screen();if(!me||me.to==null)return;try{const r=await get(url(me)+'&after='+me.to);if(sel!=me)return;me.to=r.to;if(!r.e.length)return;$('log').querySelector('.none')?.remove();
 for(const e of r.e)if(e.k=='you')for(const w of $('log').querySelectorAll('.wait'))if(flat(w.dataset.t)==flat(e.s)){w.remove();break}
 add(r.e.map(line).join(''))}catch{}}
async function send(){const me=sel,a=agent(),raw=$('msg').value.trim();if(!raw||!a||a.away)return;const s=me.sub&&a.subs.find(s=>s.id==me.sub),text=s?`For your subagent "${s.title}": ${raw}`:raw;
 const w=document.createElement('div');w.className='you wait';w.textContent=text;w.dataset.t=text;$('log').append(w);$('log').scrollTop=1e9;$('msg').value='';grow();me.err=false;
 try{await post('/say',{id:me.id,text});if(me.sub&&sel==me){me.err=true;$('to').hidden=false;$('to').className='';$('to').textContent='Sent to its lead. Open the main log to see the reply.';w.classList.remove('wait')}}
 catch(e){w.remove();if(sel==me){if(!$('msg').value)$('msg').value=raw;me.err=true;$('to').hidden=false;$('to').className='bad';$('to').textContent='Not sent. '+e.message}else drafts[key(me)]=raw}}
const grow=()=>{const m=$('msg');m.style.height='auto';m.style.height=Math.min(m.scrollHeight+2,180)+'px'};
$('f').onsubmit=e=>{e.preventDefault();send()};$('msg').oninput=()=>{grow();if(sel?.err){sel.err=false;head()}};
$('msg').onkeydown=e=>{if(e.key=='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send()}};
const closeTerm=()=>{if(!sel)return;drafts[key(sel)]=$('msg').value;sel=null;follow=null;$('term').hidden=true;rows()};
$('cl').onclick=()=>{closeTerm();leave()};
$('mv').onchange=async e=>{const id=sel.id,to=e.target.value||null;await act('/move',{id,project:to});if(sel?.id==id)look(id)};
$('as').onclick=()=>act('/aside',{id:sel.id,on:!agent().aside});
$('off').onclick=()=>askOff(sel.id);
$('wt').onclick=e=>{const b=e.target.closest('[data-wt]');if(b)openShip(b.dataset.wt)};
$('hd').onclick=()=>post('/focus',{id:sel.id}).catch(e=>{sel.err=true;$('to').hidden=false;$('to').className='bad';$('to').textContent=e.message});
$('subs').onchange=e=>choose(sel.id+(e.target.value?'/'+e.target.value:''));

document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;if(b.id=='more')more();if(d.id)choose(d.id);if(d.cargo)openCargo();if(d.client)openClient();if(d.deal){const[k,id]=d.deal.split(':');k=='sign'?askSign(id):act('/contract',{id,do:k})}if(d.brief)briefFor(d.brief);if(b.id=='ka')askClient();if(d.goals)openGoals();if(d.msg)msgDeal(d.msg);if(d.say)sayDeal(d.say);if(d.watch)act('/watch',{on:d.watch=='1'});if(d.yard)yard(true);if(d.shut)askShut(d.shut);if(d.reread)loadYard(1);if(d.here)openNew(d.here);if(d.retire)retire();if(d.ship)openShip(d.ship);if(d.off)askOff(d.off);if(d.aside)act('/aside',{id:d.aside,on:true});if(d.warp){if(d.warp==here)map(false);else{if(sel)$('cl').click();warp(d.warp)}}});
$('q').oninput=rows;$('win').value=mem('win','7');$('win').onchange=()=>{keep('win',$('win').value);sync()};$('bl').onclick=()=>{const list=!document.body.classList.contains('bare');if(sel||ship)closeTop();else bare(list)};$('mo').onclick=()=>$('mo').setAttribute('aria-expanded',$('head').classList.toggle('more'));
/* the phone's own back button closes what is open instead of leaving the page */
document.addEventListener('click',e=>{const d=e.target.closest('button')?.dataset||{};if(d.kind)kindOf(d.kind);if(d.fresh)openNew();if(d.step)step(+d.step);if(d.back)closeTop();
 setTimeout(()=>{if(wide())return;const o=over().length>0,s=!!history.state?.open;if(o&&!s)history.pushState({open:1},'');if(!o&&s)history.back()})});
addEventListener('popstate',()=>{if(!wide()&&!history.state?.open&&over().length){closeTop();if(over().length)history.pushState({open:1},'')}});
/* ---------- starting an agent ---------- */
const sheet=(id,on)=>{$(id).hidden=!on};
function openNew(dir,text,deal){forDeal=deal||null;sheet('cargo',false);board(false);map(false);yard(false);const p=st.projects.find(p=>p.name==here),f=[...new Set([...(p.dirs||[]),...st.folders])];$('nt').textContent='New agent at '+here;$('nd').innerHTML=f.map(d=>`<option>${esc(d)}</option>`).join('');$('nd').value=mem('dir-'+here,f[0]);if(!$('nd').value)$('nd').value=f[0];
 if(dir){if(![...$('nd').options].some(o=>o.value==dir))$('nd').add(new Option(dir));$('nd').value=dir}if(text){$('nx').value=text;$('nk').value=''}$('nk').hidden=$('nkl').hidden=p.kind!='research';if(p.kind!='research')$('nk').value='';$('nm').value=mem('model','');$('ne').textContent='';sheet('new',true);$('nx').focus();if(text){$('nx').setSelectionRange(0,0);$('nx').scrollTop=0}}
$('new').onsubmit=async e=>{e.preventDefault();const text=$('nx').value.trim(),go=$('ng');if(!text)return $('nx').focus();const d={project:here,dir:$('nd').value,model:$('nm').value,text:($('nk').value+' '+text).trim(),contract:forDeal};keep('dir-'+here,d.dir);keep('model',d.model);
 go.disabled=true;$('ne').className='';$('ne').textContent='Starting. This takes a few seconds.';try{const r=await post('/start',d);$('nx').value='';$('nk').value='';sheet('new',false);for(let i=0;i<8&&!st.agents.some(a=>a.id==r.id);i++){await poll();await new Promise(r=>setTimeout(r,400))}choose(r.id)}catch(x){$('ne').className='bad';$('ne').textContent=x.message}go.disabled=false};
$('nw').onclick=()=>openNew();$('nc').onclick=()=>sheet('new',false);$('nx').onkeydown=e=>{if(e.key=='Enter'&&(e.metaKey||e.ctrlKey))$('new').requestSubmit()};
/* what the cargo ship is carrying */
function openCargo(){const c=st.facts.code;if(!c)return;$('cb').innerHTML=c.branches.map(b=>`<tr><td><b>${esc(b.branch)}</b><small>${esc(b.repo)}, ${esc(b.dir)}</small></td><td>${b.n}</td><td>${ago(b.at)}</td></tr>`).join('');$('co').textContent=c.other?c.other+' more unpushed commits sit on local branches with no worktree. They are not on the ship.':'';sheet('new',false);sheet('cargo',true)}
$('cx').onclick=()=>sheet('cargo',false);$('fu').onclick=()=>{sheet('fuel',true);fuel()};$('fx').onclick=()=>sheet('fuel',false);
/* ---------- worktrees: work that never reached master, and folders that can go ---------- */
let yd=null,yardHtml='',shutting=[],confirmed=null;const gb=k=>k<1e3?k+' KB':k<1e6?(k/1e3|0)+' MB':(k/1e6).toFixed(1)+' GB',num=(n,w)=>n+' '+w+(n==1?'':'s'),freeKb=t=>Math.max(0,t.kb-t.ownkb);
function yard(on){$('yard').hidden=!on;$('bw').setAttribute('aria-pressed',on);if(on){board(false);map(false);yardHtml='';drawYard();loadYard()}}
async function loadYard(now){try{yd=await get('/trees'+(now?'?now=1':''));drawYard();if(yd.busy&&!$('yard').hidden)setTimeout(loadYard,1500)}catch(e){$('err').textContent=e.message}}
const treeRow=t=>{const a=st.agents.find(a=>a.id==t.agent),bits=[];
 if(t.ncommits)bits.push(`<details data-k="c${esc(t.path)}"><summary><em>${num(t.ncommits,'commit')} not in ${esc(t.base)}</em>${t.nlocal?t.nlocal==t.ncommits?', only on this Mac':`, ${t.nlocal} only on this Mac`:', pushed to GitHub'}</summary><ul>${t.commits.map(c=>`<li>${esc(c.s)}</li>`).join('')}${t.ncommits>t.commits.length?`<li>and ${t.ncommits-t.commits.length} more</li>`:''}</ul></details>`);
 if(t.nedits)bits.push(`<details data-k="e${esc(t.path)}"><summary><em>${num(t.nedits,'file')} not committed</em></summary><ul>${t.edits.map(e=>`<li>${esc(e.f)} (${e.c})</li>`).join('')}${t.nedits>t.edits.length?`<li>and ${t.nedits-t.edits.length} more</li>`:''}</ul></details>`);
 if(!t.main&&t.holds.length)bits.push(`<small>${t.holds.map(esc).join('. ')}</small>`);if(t.state=='new')bits.push('<small>Touched in the last day</small>');
 if(!bits.length)bits.push(t.main?'':`Everything is in ${esc(t.base)}`);
 return`<div class="tr"><div>${t.main?`<b>${esc(t.branch||'No branch')}</b>`:`<button class="nm" data-ship="${esc(t.path)}">${esc(t.title||t.branch||'No branch')}</button>${t.title?`<small>${esc(t.branch||'No branch')}</small>`:''}`}<small>${esc(t.path)}</small></div><div>${bits.join('')}<small>Last touched ${ago(Math.max(t.at,t.agentAt))=='now'?'just now':ago(Math.max(t.at,t.agentAt))+' ago'}</small></div><div class="sz">${gb(t.kb)}</div><div class="do">${a?`<button data-id="${a.id}" title="${esc(a.title)}">Open its agent</button>`:t.state=='work'?`<button data-here="${esc(t.path)}">New agent here</button>`:''}${t.main?'':`<button data-shut="${esc(t.path)}" ${t.holds.length?`disabled title="Cannot close yet. ${esc(t.holds.join('. '))}"`:''}>Close</button>`}</div></div>`};
function drawYard(){if($('yard').hidden)return;if(!yd||!yd.at){$('yard').innerHTML='<p>Reading your worktrees. This takes about ten seconds.</p>';return}
 const T=yd.trees,by=k=>T.filter(t=>t.state==k).sort((a,b)=>b.kb-a.kb),w=by('work').sort((a,b)=>b.nlocal+b.nedits-a.nlocal-a.nedits||b.ncommits-a.ncommits),d=by('done'),u=[...by('use'),...by('new')],m=by('main').filter(t=>t.nedits||t.ncommits),own=T.filter(t=>!t.main),sum=(l,f)=>l.reduce((s,t)=>s+f(t),0),k=yd.kept||[];
 const h=`<div class="nums"><div><b>${own.length}</b>worktrees, using ${gb(sum(own,t=>t.kb))}</div><div><b>${w.length}</b>hold work that is not in master</div><div><b>${gb(sum(d,freeKb))}</b>can be freed now, from ${num(d.length,'finished worktree')}</div></div>
 <h3>Work that is not in master <b>${w.length}</b></h3><p>Work that exists only on this Mac comes first. Closing one keeps its branch.</p>${w.map(treeRow).join('')||'<p>Nothing.</p>'}
 <h3>Finished <b>${d.length}</b>${d.length>1?`<button data-shut="*">Close all ${d.length}</button>`:''}</h3><p>Everything in these is committed and in master, nothing is using them, and they have not been touched for a day.</p>${d.map(treeRow).join('')||'<p>Nothing.</p>'}
 <h3>Merged, not cleared to close <b>${u.length}</b></h3><p>Everything in these is in master. Each row says what still points at the folder and blocks closing it, or that it was touched in the last day.</p>${u.map(treeRow).join('')||'<p>Nothing.</p>'}
 ${m.length?`<h3>Main folders with loose work <b>${m.length}</b></h3><p>These are your repos themselves, so they cannot be closed.</p>${m.map(treeRow).join('')}`:''}
 ${k.length?`<h3>Files kept from closed worktrees <b>${gb(sum(k,t=>t.kb))}</b></h3><p>Delete these folders yourself once you are sure you do not need them.</p>${k.map(x=>`<div class="tr"><div><b>${esc(x.path.split('/').pop())}</b></div><div><small>${esc(x.path)}</small></div><div class="sz">${gb(x.kb)}</div></div>`).join('')}`:''}
 <p style="margin-top:26px"><button data-reread="1" ${yd.busy?'disabled':''}>${yd.busy?'Reading':'Read again'}</button> ${yd.error?esc(yd.error):'Last read '+(ago(yd.at)=='now'?'just now':ago(yd.at)+' ago')}</p>`;
 if(h!=yardHtml){const y=$('yard'),s=y.scrollTop,o=new Set([...y.querySelectorAll('details[open]')].map(e=>e.dataset.k));y.innerHTML=yardHtml=h;for(const e of y.querySelectorAll('details'))e.open=o.has(e.dataset.k);y.scrollTop=s}}
/* one worktree: what it was for, where it stands, and what to do with it */
let hover=null;const treePos=p=>sig.docked?.get(p)?.clone()||null;
async function openShip(p){mark();closeTerm();yard(false);board(false);map(false);const me=ship={path:p};$('ship').hidden=false;$('vd').hidden=false;$('bk').setAttribute('aria-pressed',false);$('bd').setAttribute('aria-pressed',false);$('vt').textContent=p.split('/').pop();$('vb').innerHTML='<p>Reading its history</p>';$('vd').innerHTML='';const q=treePos(p);if(q){follow=null;focus(q,46);if(!wide()){goal.y=4;goal.d=58}}
 try{const t=await get('/tree?path='+encodeURIComponent(p));if(ship!=me)return;me.t=t;if(!yd)loadYard();drawShip();if(!t.sum){me.wait=true;drawShip();await new Promise(r=>setTimeout(r,900));if(ship!=me)return;/* no summary for ships you only step past */try{t.sum=(await post('/about-tree',{path:p})).s}catch(e){t.nosum=e.message}me.wait=false;if(ship==me)drawShip()}}catch(e){if(ship==me)$('vb').innerHTML=`<p class="bad">${esc(e.message)}</p>`}}
const shutShip=()=>{ship=null;$('ship').hidden=true;$('vd').hidden=false;$('bk').setAttribute('aria-pressed',false);$('bd').setAttribute('aria-pressed',false);$('bf').setAttribute('aria-pressed',false)};
function drawShip(){const t=ship.t,s=t.story,when=x=>ago(x)=='now'?'just now':ago(x)+' ago',li=(a,f)=>`<ul>${a.map(x=>`<li>${f(x)}</li>`).join('')}</ul>`,open=new Set([...$('vb').querySelectorAll('details[open]')].map(e=>e.dataset.k)),fold=(k,h,b)=>`<details data-k="${k}"><summary>${h}</summary>${b}</details>`;
 $('vt').textContent=t.title||t.branch||t.name;$('vs').textContent=`${t.branch||'No branch'}, ${t.repo}, ${t.path}, ${gb(t.kb)}`;
 const stand=[];if(t.ncommits)stand.push(fold('c',`<em>${num(t.ncommits,'commit')} not in ${esc(t.base)}</em>${t.nlocal?t.nlocal==t.ncommits?', only on this Mac':`, ${t.nlocal} only on this Mac`:', pushed to GitHub'}`,li(t.commits,c=>esc(c.s))));
 if(t.nedits)stand.push(fold('e',`<em>${num(t.nedits,'file')} not committed</em>`,li(t.edits,e=>esc(e.f)+' ('+e.c+')')));if(!stand.length)stand.push(`<p>Everything in it is committed and in ${esc(t.base)}.</p>`);if(t.nown)stand.push(fold('o',`${num(t.nown,'file')} git does not track, ${gb(t.ownkb)}`,li(t.own,esc)));
 stand.push(t.holds.length?`<p>${t.holds.map(esc).join('. ')}.</p>`:'<p>Nothing is using it.</p>',`<p>Last touched ${when(Math.max(t.at,t.agentAt))}.</p>`);
 $('vb').innerHTML=`<h3>What it is about</h3>${t.sum?`<p class="sum">${esc(t.sum)}</p><p><small>Written by Haiku from the facts below.</small></p>`:ship.wait?'<p>Writing a summary</p>':`<p>${esc(t.nosum||'')}</p>`}
 <h3>Where it stands</h3>${stand.join('')}
 ${t.who.length?`<h3>Agents that worked here</h3>${t.who.map(w=>`<div class="wk"><b>${esc(w.title)}</b><small>${when(w.at)}, ${num(w.steps,'step')} in this folder</small>${w.ask?`<span>You asked: ${esc(cut(w.ask,260))}</span>`:''}${st.agents.some(a=>a.id==w.id)?`<button data-id="${w.id}">Open this agent</button>`:''}</div>`).join('')}`:''}
 <h3>${s.here?'Commits made here':'Latest commits on its branch'}</h3>${li(s.made.slice(0,10),m=>`${esc(m.s)} <small>${when(m.at)}</small>${m.b?fold('b'+m.h,'<small>Full message</small>',`<pre>${esc(m.b)}</pre>`):''}`)}${s.nmade>10?fold('m',`${s.nmade-10} more`,li(s.made.slice(10),m=>esc(m.s))):''}
 ${s.nfiles?fold('f',`${num(s.nfiles,'file')} touched`,li(s.files,esc)):''}${s.notes.map((n,i)=>fold('n'+i,esc(n.f),`<pre>${esc(n.s)}</pre>`)).join('')}`;for(const e of $('vb').querySelectorAll('details'))e.open=open.has(e.dataset.k);
 $('vd').innerHTML=`<button class="go" data-shut="${esc(t.path)}" ${t.holds.length?'disabled':''}>Close worktree</button><button data-retire="1">Send an agent to decommission it</button><button data-here="${esc(t.path)}">New agent here</button>`}
/* the brief is only a starting point: it opens in the New agent form, to be changed before anything starts */
function retire(){const t=ship.t,has=[t.ncommits&&num(t.ncommits,'commit')+' not in '+t.base+(t.nlocal?` (${t.nlocal} only on this Mac)`:''),t.nedits&&num(t.nedits,'uncommitted file'),t.nown&&num(t.nown,'file')+' git does not track'].filter(Boolean).join(', ');
 openNew(t.root,`Decommission the worktree ${t.path} (branch ${t.branch||'none'}).\n\nIt has ${has||'nothing outside '+t.base}. Work out what it was for and whether anything in it is worth keeping. Tell me in a few plain lines what is there, what you would merge and what you would drop, then wait for my answer. Do not commit, merge, push or delete anything before I answer.\n\nOnce I agree, do it, then close the worktree with:\npython3 -B ~/src/agent-station/trees.py close ${t.path}\nThat keeps the branch and any files git does not have.`)}
$('vx').onclick=()=>{shutShip();leave()};
/* closing: say exactly what stays, what moves and what goes, then do it one at a time */
function askShut(p){const l=p=='*'?yd.trees.filter(t=>t.state=='done'):yd.trees.filter(t=>t.path==p);if(!l.length)return;shutting=l;confirmed=closeTrees;$('hg').textContent='Close';const t=l[0],one=l.length==1,own=l.reduce((s,t)=>s+t.nown,0),ok=l.reduce((s,t)=>s+t.ownkb,0),say=[];
 $('ht').textContent=one?'Close '+t.name:`Close ${l.length} finished worktrees`;
 if(one&&t.ncommits)say.push(`${num(t.ncommits,'commit')} ${t.ncommits==1?'is':'are'} not in ${t.base}. ${t.ncommits==1?'It stays':'They stay'} on the branch ${t.branch||'kept/'+t.name}${t.nlocal?', and '+(t.nlocal==t.ncommits?'':t.nlocal+' of them ')+'only on this Mac':''}.`);
 else say.push(one?`The branch ${t.branch||'(none)'} stays in git.`:'All their branches stay in git.');
 if(one&&t.nedits)say.push(`${num(t.nedits,'uncommitted file')} will move to the kept folder, with a patch of the changes.`);
 if(own)say.push(`${num(own,'file')} that git does not track (${gb(ok)}) will move to the kept folder${one&&t.nedits?' too':''}.`);
 say.push(`Frees up to ${gb(l.reduce((s,t)=>s+freeKb(t),0))} of build output and checked-out files.`);
 $('hb').innerHTML=say.map(s=>`<p>${esc(s)}</p>`).join('')+(one?'':`<ul>${l.map(t=>`<li>${esc(t.name)}, ${gb(t.kb)}</li>`).join('')}</ul>`);$('he').textContent='';$('he').className='';$('hg').hidden=false;$('hg').disabled=false;$('hc').textContent='Cancel';sheet('shut',true);$('hc').focus()}
$('hg').onclick=()=>confirmed();
async function closeTrees(){const l=shutting,bad=[];let kb=0,n=0;$('hg').disabled=true;for(const t of l){$('he').textContent=`Closing ${t.name}${l.length>1?` (${n+bad.length+1} of ${l.length})`:''}`;try{kb+=(await post('/close-tree',{path:t.path,token:t.token})).kb;n++}catch(e){bad.push(t.name+': '+e.message)}}
 $('hg').hidden=true;$('hc').textContent='OK';$('hb').innerHTML=bad.length?`<ul>${bad.map(b=>`<li>${esc(b)}</li>`).join('')}</ul>`:'';$('he').className=bad.length?'bad':'';$('he').textContent=(n?`Closed ${n}.`:'Nothing was closed.')+(bad.length?` ${bad.length} left open, for the reasons above.`:'');await poll();await loadYard();if(ship?.path&&!yd.trees.some(t=>t.path==ship.path)){shutShip();leave()}$('hc').focus()}
/* shutting an agent down */
function askOff(id){const a=st.agents.find(a=>a.id==id);if(!a?.can)return;const w=up(a),n=a.subs.filter(s=>s.live).length;$('ht').textContent='Deorbit '+cut(a.title,60);
 $('hb').innerHTML=`${w?`<p style="color:var(--sig)">${holds(a)?'It is waiting for a task that is still running: '+esc(holdFor(a)):'It is working right now'}${n&&!holds(a)?', with '+num(n,'subagent')+' running':''}. That work stops partway.</p>`:''}<p>This ends its Claude session and closes it in herdr, along with anything it left running there. Its log stays on disk, so it can be resumed later. Files and worktrees are not touched.</p>`;
 $('he').textContent='';$('he').className='';$('hg').hidden=false;$('hg').disabled=false;$('hg').textContent='Deorbit';$('hc').textContent='Cancel';sheet('shut',true);$('hc').focus();
 confirmed=async()=>{$('hg').disabled=true;$('he').textContent='Powering it off';try{const r=await post('/shut-agent',{id,sure:w}),watching=sel?.id==id,card=document.querySelector(`[data-off="${id}"]`)?.closest('article');
   pinned.delete(id);sheet('shut',false);note(a.title,r.resume);if(card){card.classList.add('burn');await new Promise(r=>setTimeout(r,calm?0:700))}
   if(watching){closeTerm();setTimeout(leave,1300)}while(busyPoll)await new Promise(r=>setTimeout(r,50));await poll()}
  catch(e){$('he').className='bad';$('he').textContent=e.message;$('hg').hidden=true;$('hc').textContent='OK';poll()}}}
let noteT;function note(title,cmd){clearTimeout(noteT);$('note').hidden=false;$('nb').textContent=cut(title,60)+' has been deorbited.';$('nc2').hidden=$('ncp').hidden=!cmd;$('nc2').textContent=cmd||'';$('ncp').textContent='Copy';noteT=setTimeout(()=>$('note').hidden=true,30000)}
$('ncp').onclick=()=>(navigator.clipboard?navigator.clipboard.writeText($('nc2').textContent):Promise.reject()).then(()=>$('ncp').textContent='Copied',()=>getSelection().selectAllChildren($('nc2')));$('ncx').onclick=()=>$('note').hidden=true;
$('hc').onclick=()=>sheet('shut',false);$('bw').onclick=()=>yard($('yard').hidden);
$('ops').onclick=()=>board($('board').hidden);$('bm').onclick=()=>map($('map').hidden);
$('newp').onsubmit=async e=>{e.preventDefault();const v=$('pn').value.trim();if(!v)return;try{await post('/project',{name:v});$('pn').value='';$('pe').textContent='Built. Move agents there from the menu at the top of their log.';await poll()}catch(x){$('pe').textContent=x.message}};
addEventListener('keydown',e=>{if(e.key=='Escape'){if(!$('goals').hidden)return sheet('goals',false);if(ship?.place)return placing();sheet('new',false);sheet('cargo',false);if(!$('shut').hidden)sheet('shut',$('hg').disabled&&!$('hg').hidden);else{if($('yard').hidden&&$('board').hidden&&$('map').hidden){closeTerm();shutShip();leave()}board(false);map(false);yard(false)}}});

/* ---------- contracts: your goals in the game, whether clients come uncalled, the client's offers, what is open, and what was paid or missed ---------- */
let forDeal=null,dealHtml='',kmsg='',openAt=null;const hours=m=>m<60?m+' min':(m/60).toFixed(1)+' hours',day=t=>new Date(t*1000).toLocaleString(undefined,{weekday:'long',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
const proofText=(c,me)=>{const e=c.proof;return e.kind=='merge'?`every commit of the branch ${e.branch} in ${e.repo} is in master`:e.kind=='backtest'?`a backtest with "${e.match}" in its config, branch or note finishes with a result`:`${me?'I':'you'} sign it off${e.what?': '+e.what:''}`};
function openClient(){mark();closeTerm();$('bd').setAttribute('aria-pressed',false);yard(false);board(false);map(false);ship={client:true};$('ship').hidden=false;$('bk').setAttribute('aria-pressed',true);$('vd').hidden=true;$('vt').textContent='Contracts at '+here;dealHtml=kmsg='';
 $('vb').innerHTML='<div id="kl"></div>';follow=null;focus(CLIENT,46);if(!wide()){goal.y=4;goal.d=58}drawClient()}
function drawClient(){if(!ship?.client||!$('kl'))return;const K=st.contracts||{},l=deals(),a=K.asking?.[here]||{},when=x=>ago(x)=='now'?'just now':ago(x)+' ago',by=k=>l.filter(c=>c.state==k),v=K.visits?.[here],L=K.looked;
 $('vs').textContent=`Wallet ${st.defense?.wallet??0} cr, from all stations`;
 const msg=a.busy?'A client is reading the station and will dock with offers. This takes a minute or two.':kmsg||a.error||'';
 const talk=c=>{const t=c.talk||[],w=(K.talking||[]).includes(c.id);return`<details data-k="m${c.id}"><summary>Messages${t.length?` <b>${t.length}</b>`:''}</summary>${t.map(x=>`<div class="tk ${x.who=='you'?'you':''}">${esc(x.s)}</div>`).join('')}${w?'<p>The client is writing</p>':''}<textarea data-k="t${c.id}" rows="2" aria-label="Message to the client about this contract" placeholder="Ask the client about this, or ask it to change"></textarea><div class="row"><button data-say="${c.id}" ${w?'disabled':''}>Send</button></div></details>`};
 const card=(c,body,btns)=>`<div class="kc"><span class="pay">${cr(c.pay)}</span><b>${esc(c.title)}</b>${body}${btns?`<div class="row">${btns}</div>`:''}</div>`,brief=c=>`<details data-k="b${c.id}"><summary>Brief</summary><pre>${esc(c.brief)}</pre></details>`;
 const offers=by('offered').map(c=>card(c,`<small>${c.until-Date.now()/1000<600?'<em>':''}This offer stands for ${until(c.until)} more${c.until-Date.now()/1000<600?'</em>':''}.</small><small>${c.size[0].toUpperCase()+c.size.slice(1)}, due ${num(c.days,'day')} after you accept. Pays when ${esc(proofText(c))}.</small>${c.why?`<small>For: ${esc(c.why)}</small>`:''}${brief(c)}${talk(c)}`,`<button class="go" data-deal="accept:${c.id}">Accept</button><button data-msg="${c.id}">Message</button><button data-deal="decline:${c.id}">Decline</button>`)).join('');
 const open=by('open').sort((a,b)=>a.due-b.due).map(c=>{const n=(c.agents||[]).length,on=(c.agents||[]).filter(i=>st.agents.some(x=>x.id==i));
  return card(c,`<small>${soon(c)?'<em>':''}Due in ${until(c.due)}${soon(c)?'</em>':''}, ${day(c.due)}. Pays when ${esc(proofText(c))}.</small><small>${n?`${num(n,'agent')} started on it, ${hours(c.minutes||0)} of agent time so far.`:'No agent has been started on it.'}</small>${brief(c)}${talk(c)}`,on.map(i=>`<button data-id="${i}">Open its agent</button>`).join('')+`<button data-brief="${c.id}">Start an agent on it</button><button data-msg="${c.id}">Message</button><button data-deal="sign:${c.id}">Sign off by hand</button>`)}).join('');
 const paid=by('paid'),mins=paid.reduce((s,c)=>s+(c.minutes||0),0),got=paid.reduce((s,c)=>s+c.pay,0),ended=[...paid,...by('missed')].sort((a,b)=>b.done-a.done);
 const led=ended.map(c=>c.state=='paid'?card(c,`<small>${c.by=='hand'?'Signed off by hand':'Delivered'} ${when(c.done)}${c.got?': '+esc(c.got):''}.${c.minutes?` ${hours(c.minutes)} of agent time.`:''}</small>`):`<div class="kc"><span class="pay">0</span><b>${esc(c.title)}</b><small><em>Missed its deadline ${when(c.done)}.</em> It would have paid ${cr(c.pay)}.</small></div>`).join('');
 const h=`<h3>Your goals in the game</h3>${K.goals?.trim()?`<p class="sum goals">${esc(K.goals.trim())}</p>`:'<p>None written yet. Clients work from these.</p>'}<div class="row"><button data-goals="1">${K.goals?.trim()?'Change goals':'Write goals'}</button><button class="go" id="ka" ${a.busy?'disabled':''}>Call a client here</button></div><p id="ke" class="${!a.busy&&msg?'bad':''}">${esc(msg)}</p>
 <p>${K.watch?'Clients also come by on their own, less often while you have contracts open.':'Clients come only when you call them.'}</p><div class="row"><button data-watch="${K.watch?0:1}">${K.watch?'Only when I call':'Let clients come by'}</button></div>
 <h3>Offers</h3>${v?.why&&offers?`<p>This client came ${when(v.at)}: ${esc(v.why)}</p>`:''}${offers||'<p>None.</p>'}<h3>Open contracts</h3>${open||'<p>None.</p>'}<h3>Paid and missed</h3>${ended.length?`<p>${num(paid.length,'contract')} paid here, ${cr(got)}${mins>=1?`, for ${hours(mins)} of agent time: ${Math.round(got*100/(mins/60))} cr per agent hour`:''}.</p>`:'<p>Nothing yet.</p>'}${led}`;
 if(h!=dealHtml){const e=$('kl'),o=new Set([...e.querySelectorAll('details[open]')].map(x=>x.dataset.k)),typed=new Map([...e.querySelectorAll('textarea')].map(x=>[x.dataset.k,x.value])),f=document.activeElement?.dataset?.k,at=document.activeElement?.selectionStart;
  e.innerHTML=dealHtml=h;for(const x of e.querySelectorAll('details'))x.open=o.has(x.dataset.k);for(const x of e.querySelectorAll('textarea')){x.value=typed.get(x.dataset.k)||'';if(x.dataset.k==f){x.focus({preventScroll:true});x.setSelectionRange(at,at)}}}}
async function askClient(){kmsg='';try{await post('/ask-client',{project:here});await poll()}catch(e){kmsg=e.message}drawClient()}
function msgDeal(id){const d=$('kl').querySelector(`details[data-k="m${id}"]`);if(d){d.open=true;d.querySelector('textarea').focus()}}
async function sayDeal(id){const t=$('kl').querySelector(`textarea[data-k="t${id}"]`),text=t.value.trim();if(!text)return t.focus();kmsg='';try{await post('/contract-say',{id,text});t.value='';await poll()}catch(e){kmsg=e.message}drawClient()}
/* your goals: one text for the whole game, changed whenever your aims change */
function openGoals(){$('gg').value=st.contracts?.goals||'';$('ge').textContent='';sheet('goals',true);$('gg').focus()}
$('goals').onsubmit=async e=>{e.preventDefault();try{await post('/goals',{text:$('gg').value});sheet('goals',false);await poll()}catch(x){$('ge').textContent=x.message}};$('gx').onclick=()=>sheet('goals',false);
/* the brief is only a starting point: it opens in the New agent form, to be changed before anything starts. The agent started from it counts as the contract's cost */
function briefFor(id){const c=deals().find(c=>c.id==id);if(!c)return;const e=c.proof,p=st.projects.find(p=>p.name==here),dir=e.kind=='merge'&&[...(p.dirs||[]),...st.folders].find(r=>r.split('/').pop()==e.repo);
 openNew(dir||undefined,`${c.brief}\n\nThis is the contract "${c.title}". It is due ${day(c.due)}, and counts as delivered when ${proofText(c,true)}.${e.kind=='merge'?` Do the work on the branch ${e.branch} in its own worktree, and ask me before merging it to master.`:''}`,id)}
/* your word instead of proof: allowed, but said out loud first and marked for good */
function askSign(id){const c=deals().find(c=>c.id==id);if(!c)return;$('ht').textContent='Sign off '+cut(c.title,60);
 $('hb').innerHTML=`<p>This pays ${cr(c.pay)} on your word that it is done. It stays marked as signed off by hand, and its crate is grey.</p>${c.proof.kind!='hand'?`<p>Left alone, it pays by itself once ${esc(proofText(c))}.</p>`:''}`;
 $('he').textContent='';$('he').className='';$('hg').hidden=false;$('hg').disabled=false;$('hg').textContent='Sign off';$('hc').textContent='Cancel';sheet('shut',true);$('hc').focus();
 confirmed=async()=>{$('hg').disabled=true;try{await post('/contract',{id,do:'sign'});sheet('shut',false);while(busyPoll)await new Promise(r=>setTimeout(r,50));await poll()}catch(e){$('he').className='bad';$('he').textContent=e.message;$('hg').hidden=true;$('hc').textContent='OK'}}}
$('bk').onclick=()=>{if(ship?.client){shutShip();leave()}else openClient()};
/* a client that came uncalled is announced once, wherever you are */
function announce(){const K=st.contracts||{},seen=mem('visit',0),e=Object.entries(K.visits||{}).filter(([p,v])=>v.by=='watcher'&&v.at>seen&&K.list.some(c=>c.station==p&&c.state=='offered')).sort((a,b)=>b[1].at-a[1].at)[0];
 if(openAt&&here==openAt&&!jump){openAt=null;openClient()}$('kn').hidden=!e;if(!e)return;$('kb').textContent='A client arrived at '+e[0];$('kw').textContent=e[1].why;$('kn').dataset.at=e[1].at;$('kn').dataset.p=e[0]}
$('kn').onclick=e=>{const b=e.target.closest('button');if(!b)return;const d=$('kn').dataset;keep('visit',+d.at);$('kn').hidden=true;if(b.id=='kv'){if(d.p==here)openClient();else{openAt=d.p;if(sel)$('cl').click();warp(d.p)}}};

/* ---------- picking and camera ---------- */
function focus(p,d){goal.x=p.x;goal.z=p.z;goal.y=0;goal.d=d;goal.pit=.66}
const OVER=()=>({x:9,y:0,z:9,d:cam.aspect>1.5?212:cam.aspect>1?250:350,yaw:.26,pit:.52});
function overview(){follow=null;Object.assign(goal,OVER())}
/* a panel zooms in on its object. Closing it returns to the view it was opened from, or to the whole station if that was close up too */
function mark(){if(!sel&&!ship&&!jump)back={...goal,here}}
function leave(){if(sel||ship||jump)return;walk=null;follow=null;if(back&&back.here==here&&back.d>70){const{here:_,...v}=back;Object.assign(goal,v)}else overview();back=null}
function aim(e){cam.updateMatrixWorld();ray.setFromCamera(new T.Vector2((e.clientX+cam.view.offsetX)/innerWidth*2-1,1-(e.clientY+cam.view.offsetY)/innerHeight*2),FLAT());
 return ray.intersectObjects(hits,false).map(x=>x.object.userData).filter(u=>aimable(u.guns))}
/* a finger is wider than a drone, so a touch that hits nothing tries a little around it */
function touchAim(e){let h=aim(e);const real=h=>h.some(u=>u.drone||u.tree||u.client||u.craft||u.guns!=null);if(e.pointerType!='touch'||real(h))return h;for(const r of[10,20])for(let i=0;i<8;i++){const g=aim({clientX:e.clientX+r*Math.cos(i*Math.PI/4),clientY:e.clientY+r*Math.sin(i*Math.PI/4)});if(real(g))return g}return h}
function pick(e){const h=touchAim(e),s=h.find(u=>canPlace(u.guns));if(s)return buyAt(s.guns);const d=h.find(u=>u.drone);if(d)return choose(d.drone.id);const w=h.find(u=>u.tree);if(w)return openShip(w.tree.path);if(h.some(u=>u.client))return openClient();if(h.some(u=>u.craft))return openCraft();const y=h.find(u=>u.guns!=null);if(y)return openGuns(y.guns);const m=h.find(u=>u.deck)?.deck;if(m){follow=null;focus(m.pos,40)}}
/* name the ship under the pointer */
let aiming=0;cv.addEventListener('pointermove',e=>{if(e.buttons||aiming||e.pointerType=='touch')return;aiming=requestAnimationFrame(()=>{aiming=0;const h=aim(e);hover=h.find(u=>u.tree)?.tree||null;spotOver=h.find(u=>canPlace(u.guns))?.guns??null;cv.style.cursor=hover||h.some(u=>u.drone||u.deck||u.client||u.craft||u.guns!=null)?'pointer':''})});cv.addEventListener('pointerleave',()=>hover=null);
const flatCam=new T.PerspectiveCamera;function FLAT(){flatCam.copy(cam);flatCam.clearViewOffset();flatCam.updateProjectionMatrix();flatCam.updateMatrixWorld();return flatCam}
$('bo').onclick=()=>{board(false);map(false);yard(false);if(!wide()){closeTerm();shutShip();back=null;walk=null;bare(false)}overview()};

/* ---------- loop ---------- */
let shift=0,lift=0;const fit=()=>{const w=innerWidth,h=innerHeight;cam.aspect=w/h;cam.updateProjectionMatrix();rn.setSize(w,h,false);comp.setPixelRatio(rn.getPixelRatio());comp.setSize(w,h)};
/* keep the scene centred in the space between the panels */
function centre(dt){const r=$('term').offsetWidth||$('ship').offsetWidth,l=$('list').offsetWidth,wantX=wide()?(r-l)/2:0,wantY=wide()||gunner.on||fl?0:innerHeight*(r?.3:document.body.classList.contains('bare')?0:.25);lift+=(wantY-lift)*Math.min(1,dt*5);shift+=(wantX-shift)*Math.min(1,dt*5);cam.setViewOffset(innerWidth,innerHeight,shift,lift,innerWidth,innerHeight)}
let busyPoll=false;async function poll(){if(busyPoll||document.hidden)return;busyPoll=true;try{st=await get('/state?at='+encodeURIComponent(jump?'':here||''),{signal:AbortSignal.timeout(20000)});sync()}catch(e){$('err').textContent=remote?'Cannot reach your Mac. It is asleep or offline, or server.py is not running.':'Lost the station server. Start it again with server.py.'}busyPoll=false}
fit();addEventListener('resize',()=>{fit();if(!$('map').hidden)drawMap()});overview();Object.assign(view,goal);if(!calm)view.d*=1.6;poll();setInterval(poll,remote?4000:1500);setInterval(()=>document.hidden||tailLog(),remote?2000:700);document.addEventListener('visibilitychange',poll);
{let last=performance.now();const p=V(0,0,0);rn.setAnimationLoop(n=>{const dt=Math.min((n-last)/1000,.1),t=n/1000;last=n;runCrew(dt);haul(dt);flyDrones(dt,t);carry();charge(dt,t);burn(dt);ships(dt);battle(dt,t);centre(dt);moveCam(dt);gunCam(dt);flight(dt);cam.updateMatrixWorld();
 if(!calm)turnPlanet(dt);spinSats(dt);streaks(dt);
 const set=[];/* labels of working agents move up until they do not cover another */
 for(const g of tags){const r=jump||fl||view.d>420||gunner.on&&!g.e.classList.contains('foe')||ship?.place&&!g.e.classList.contains('spot')&&!g.e.classList.contains('foe')?null:g.fn();if(r){p.copy(r.p).project(cam);if(p.z<1&&Math.abs(p.x)<1.05&&Math.abs(p.y)<1.05){g.e.hidden=false;if(g.h!=r.h)g.e.innerHTML=g.h=r.h;const X=(p.x+1)/2*innerWidth;let Y=(1-p.y)/2*innerHeight;if(r.up){if(g.m!=r.h){g.m=r.h;g.w=g.e.offsetWidth;g.t=g.e.offsetHeight}for(let i=0;i<set.length;i++){const o=set[i];if(Math.abs(o[0]-X)<(o[2]+g.w)/2+4&&Y>o[1]-o[3]&&Y-g.t<o[1]){Y=o[1]-o[3]-1;i=-1}}set.push([X,Y,g.w,g.t])}else if(!wide()){/* a small screen shows no label on top of another */if(g.m!=r.h){g.m=r.h;g.w=g.e.offsetWidth;g.t=g.e.offsetHeight}if(set.some(o=>Math.abs(o[0]-X)<(o[2]+g.w)/2+4&&Y>o[1]-o[3]&&Y-g.t<o[1])){g.e.hidden=true;continue}set.push([X,Y,g.w,g.t])}g.e.style.transform=`translate(${X.toFixed(1)}px,${Y.toFixed(1)}px) translate(-50%,-100%)`;continue}}g.e.hidden=true}
 comp.render()})}
