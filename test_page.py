"""uv run --no-project --with playwright python test_page.py: a quick look at the running game. Reads only: starts, messages and ends no agent.

Needs the server on :8795 (or PORT) and a Playwright Chromium. Screenshots go to the folder given as the first argument.
"""
import glob, os, sys
from playwright.sync_api import sync_playwright

OUT = sys.argv[1] if len(sys.argv) > 1 else None
CHROME = sorted(glob.glob(os.path.expanduser('~/Library/Caches/ms-playwright/chromium-*/chrome-mac-arm64/*.app/Contents/MacOS/*')))[-1]
bad = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=['--headless=new', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'])
    g = b.new_page(viewport={'width': 1440, 'height': 860})
    g.on('console', lambda m: bad.append(m.text) if m.type == 'error' else None)
    g.on('pageerror', lambda e: bad.append(str(e)))
    shot = lambda n: OUT and g.screenshot(path=os.path.join(OUT, n + '.png'))
    wait = g.wait_for_timeout
    dist = lambda: g.evaluate('Math.round(view.d)')
    g.goto('http://127.0.0.1:%s/' % os.environ.get('PORT', 8795))
    for _ in range(60):                       # the first worktree scan takes about ten seconds
        wait(500)
        if g.evaluate('(st.facts.trees||[]).length'):
            break
    wait(4000)
    shot('station')
    far = dist()
    if g.evaluate('parked().length'):
        miss = g.evaluate('''()=>parked().filter(t=>{const q=treePos(t.path).project(cam);return aim({clientX:(q.x+1)/2*innerWidth,clientY:(1-q.y)/2*innerHeight}).find(u=>u.tree)?.tree.path!=t.path}).length''')
        assert not miss, '%d ships cannot be clicked' % miss
    if g.evaluate('mine().filter(look4).length'):
        g.evaluate('choose(mine().filter(look4)[0].id)')
        wait(2500)
        shot('agent')
        assert dist() < 60 and g.is_visible('#term'), 'opening an agent zooms in'
        g.click('#cl')
        wait(2500)
        assert dist() == far, 'closing it zooms back out'
    who = g.evaluate("mine().find(a=>look4(a)&&(a.trees||[]).some(p=>treePos(p)))?.id")
    if who:
        g.evaluate('i=>choose(i)', who)
        wait(1500)
        shot('agent-worktree')
        g.click('#wt button')
        wait(2500)
        assert g.is_visible('#ship') and not g.is_visible('#term'), 'the worktree panel replaces the agent panel'
        assert g.evaluate('(p=>p&&Math.hypot(view.x-p.x,view.z-p.z)<9)(treePos(ship.path))'), 'and the camera is at its ship'
        shot('its-worktree')
        g.keyboard.press('Escape')
        wait(2500)
        assert dist() == far, 'closing that zooms back out'
    if g.evaluate("kind=='research'&&parked().length>0"):       # a pretend commit, in this page only: one size all the way, set down in its slot
        g.evaluate('''()=>{const t=parked()[0];pend.set(t.path,1);const h={key:t.path,s:'test',by:null,d:null,step:0,up:0,t:0};hauls.push(h);window.seen=[];
          const f=()=>{if(!hauls.includes(h))return;if(h.g)seen.push([h.g.scale.x,h.g.scale.y,h.g.scale.z,h.step,dest(h)?.distanceTo(h.g.position)]);requestAnimationFrame(f)};f()}''')
        for _ in range(50):
            wait(300)
            if not g.evaluate('hauls.length'):
                break
        got = g.evaluate('seen')
        assert not g.evaluate('hauls.length') and got[-1][3] == 1 and got[-1][4] < .1, ('the crate reaches its place', got[-1:])
        assert all(e[:3] == [1, 1, 1] for e in got), 'and never changes size'
    # a pretend push, run fast and in this page only: the ship at the dock leaves, the dock is empty for a while, a crate waits, and one other ship lands
    if g.evaluate("kind=='research'&&!!part.ship&&!sig.away"):
        got = g.evaluate('''()=>{const old=part.ship,at0=old.position.clone(),c=st.facts.code,n=sig.load,log=[];hauls.filter(h=>h.key=='cargo').forEach(done);
          st.facts.code={...c,last:c.last+1};refresh();const same=flights.some(f=>f.g==old)&&!part.ship&&old.position.distanceTo(at0)<.01;
          const h={key:'cargo',s:'test',by:null,d:null,step:0,up:0,t:0};pend.set('cargo',1);hauls.push(h);let most=0,empty=0,held=true,t=0;
          for(;t<60&&!(part.ship&&!hauls.includes(h));t+=1/30){haul(1/30);carry();ships(1/30);const f=flights.filter(f=>f.g.visible&&f.g.position.distanceTo(CARGODOCK)<500&&f.big);most=Math.max(most,f.length+!!part.ship);
            if(!f.length&&!part.ship)empty+=1/30;if(!part.ship&&!hauls.includes(h))held=false}
          const r={same,most,empty,held,back:!!part.ship&&part.ship!=old&&part.ship.position.distanceTo(CARGODOCK)<.01,load:sig.load==n,left:flights.filter(f=>f.gone).length,away:sig.away,t};st.facts.code=c;sig.push=c.last;refresh();return r}''')
        assert got['same'] and got['most'] == 1 and got['empty'] > 5 and got['held'] and got['back'] and got['load'] and not got['left'] and not got['away'], got
    # an agent that waits for its command: the beam keeps moving and the ship floats, but never far, and one on its charger keeps still
    if g.evaluate("kind=='research'&&!!part.ship&&drones.size>0"):
        got = g.evaluate('''()=>{const d=[...drones.values()].find(d=>!d.haul),was={want:d.want,at:d.at,there:d.there,busy:d.busy,key:d.key,n:d.n};let t=performance.now()/1000;
          const step=n=>{for(let i=0;i<n;i++)flyDrones(1/30,t+=1/30)},span=l=>{const b=new THREE.Box3().setFromPoints(l);return b.getSize(V(0,0,0)).length()};
          Object.assign(d,{busy:false,key:'run',want:{kind:'cargo',how:'run',name:'test'}});step(600);const ship=[],ray=[],tip=[];let far=0,jump=0;
          for(let i=0;i<300;i++){step(1);const p=d.g.position.clone();if(ship.length)jump=Math.max(jump,p.distanceTo(ship[ship.length-1]));far=Math.max(far,p.distanceTo(d.pos));ship.push(p);ray.push(d.ray.position.clone());tip.push(d.tip.position.clone())}
          const r={beam:d.ray.visible&&d.tip.visible,ship:span(ship),ray:span(ray),tip:span(tip),far,jump};
          Object.assign(d,was);step(600);r.docked=[...drones.values()].filter(d=>d.key=='done'&&!d.at&&!d.haul).every(d=>d.g.position.distanceTo(d.pos)<.001&&upright(d));return r}''')
        assert got['beam'] and got['ship'] > .3 and got['ray'] > .2 and got['tip'] > 1 and got['far'] < 1.2 and got['jump'] < .1 and got['docked'], got
    # the dock crew, run fast and in this page only: gaps are filled, ships are carried level, everyone goes home, and a worktree closed in mid-air does no harm
    if g.evaluate('!!part.crew&&sig.list.length>5'):
        got = g.evaluate('''()=>{for(const d of drones.values())for(const k of['at','want'])if(d[k]?.kind=='tree')d[k]=null;/* a ship an agent is at stays where it is, which leaves a gap */
          const c=part.crew,run=(until,s)=>{for(let i=0;i<s*30&&!until();i++){runCrew(1/30);const j=c.job;if(j&&!j.dead&&(j.g.rotation.y||j.g.scale.x!=1))odd.push(j.path);
            for(const a of c.all)for(const b of c.all)if(a!=b&&!a.home&&!b.home&&a.pos.distanceTo(b.pos)<.5)near.add(a.type+' '+b.type)}return until()},odd=[],near=new Set,b=sig.berths;
          const gap=n=>{const top=Math.max(...b.values());sig.list.filter(t=>b.get(t.path)<n).forEach((t,i)=>b.set(t.path,top+1+i));sig.trees='';refresh();c.rest=0},packed=()=>[...b.values()].sort((x,y)=>x-y).every((v,i)=>v==i),home=()=>c.all.every(x=>x.home)&&!c.open;
          const r={};gap(2);c.boss=foreman(c);c.boss.next();r.out=run(()=>!!c.job,60);r.home=run(()=>home()&&packed(),500);r.placed=sig.list.every(t=>treePos(t.path).distanceTo(berth(b.get(t.path),sig.cap))<.001);r.saved=mem('berths-'+here).at.length==sig.list.length;
          gap(1);c.boss=foreman(c);c.boss.next();run(()=>c.job?.up,90);const all=st.facts.trees,gone=c.job.path;st.facts.trees=all.filter(t=>t.path!=gone);refresh();r.closed=run(()=>home()&&!c.job,500);st.facts.trees=all;refresh();return{...r,odd,near:[...near]}}''')
        assert all(got[k] for k in ('out', 'home', 'placed', 'saved', 'closed')) and not got['odd'] and not got['near'], got
        wait(300)
    n = g.evaluate("[...drones.values()].filter(d=>d.key=='done'&&!d.at&&!d.haul).length")
    for _ in range(20):
        if g.evaluate("sig.volt.split(':')[1].split(',').filter(Boolean).length") == n:
            break
        wait(500)
    else:
        raise AssertionError('every finished agent is plugged in: %s, %s' % (n, g.evaluate('sig.volt')))
    wrong = g.evaluate('''st.agents.filter(a=>a.model&&drones.has(a.id)&&drones.get(a.id).cls!=(/fable|mythos/.test(a.model)?'fable':/sonnet|haiku/.test(a.model)?'small':'opus')).map(a=>a.title)''')
    assert not wrong, ('every ship shows its model', wrong)
    size = g.evaluate('''()=>Object.fromEntries(['fable','opus','small'].map(c=>{const s=new THREE.Box3().setFromObject(agentGeo(c,color,true)).getSize(V(0,0,0));return[c,[s.x,s.y,s.z]]}))''')
    assert size['small'][2] < size['opus'][2] / 2 < size['fable'][2] / 2 and size['fable'][0] < 2.4 and size['fable'][2] < 2.4, ('tiny, normal, slightly bigger, and all fit the dock', size)
    wrong = g.evaluate('''[...drones.values()].filter(d=>d.lamp.material!=STATUS[d.busy?'busy':d.hold?'hold':d.key]).map(d=>d.name)''')
    assert not wrong, ('every agent shows its status colour', wrong)
    if g.evaluate('st.facts.usage?.limits.length'):              # how much of the Claude plan is used: always on screen, details on a click, one tank each
        assert g.is_visible('#fu') and g.inner_text('#fu').count('%') >= 1, 'the usage meter is at the top'
        g.click('#fu')
        shot('usage')
        assert g.is_visible('#fuel') and 'Resets in' in g.inner_text('#fb'), g.inner_text('#fb')
        g.click('#fx')
        got = g.evaluate('''()=>{const u=st.facts.usage,was=u.limits,out=[];for(const p of [10,80,95]){u.limits=[{...was[0],pct:p}];fuel();tanks();out.push([$('fu').innerText.includes(p+'%'),!!$('fu').querySelector('.warn'),!!$('fu').querySelector('.bad'),!!part.tank])}u.limits=was;fuel();tanks();return out}''')
        assert got == [[True, False, False, True], [True, True, False, True], [True, False, True, True]], ('it turns orange, then red', got)
    g.click('#bk')                                               # the client: its ship is the object, its panel holds what you want done and the contracts
    wait(2500)
    assert g.is_visible('#ship') and g.is_visible('#ka') and g.is_visible('[data-goals]') and dist() < 60, 'the client panel opens at its ship'
    assert g.evaluate('(()=>{const q=CLIENT.clone().project(cam);return!!part.client&&aim({clientX:(q.x+1)/2*innerWidth,clientY:(1-q.y)/2*innerHeight}).some(u=>u.client)})()'), 'and the ship can be clicked'
    shot('client')
    g.keyboard.press('Escape')
    wait(2500)
    assert dist() == far and not g.is_visible('#ship'), 'closing it zooms back out'
    def turret():                                                # the gun on the tower is the way in: there is no button for it at the top
        at = g.evaluate('''(()=>{cam.updateMatrixWorld();const q=nestAt().project(cam);return[(q.x+1)/2*innerWidth,(1-q.y)/2*innerHeight]})()''')
        g.mouse.click(*at)
        wait(400)
    assert not g.is_visible('#bd') and g.locator('#bf').count() == 0, 'no buttons at the top for defences and ship'
    turret()                                                     # the defences: what stands here, what can be bought, what is broken
    wait(400)
    assert g.is_visible('#gl') and g.locator('[data-def=lure]').count() == 1 and 'Wallet' in g.inner_text('#vs'), 'the defence panel'
    shot('defences')
    g.keyboard.press('Escape')
    wait(2500)
    assert dist() == far, 'closing it zooms back out'
    # an empty platform shows only while something is being placed. A made-up wallet, and the order is caught before it is sent
    turret()
    got = g.evaluate('''async()=>{while(busyPoll)await new Promise(r=>setTimeout(r,30));busyPoll=true;const was=st.defense,shown=()=>part.spots.filter(s=>s.g.visible).length,rest=()=>new Promise(r=>setTimeout(r,2500));
      const at=i=>{cam.updateMatrixWorld();const q=V(MOUNT[i][0],1,MOUNT[i][1]).project(cam);return{clientX:(q.x+1)/2*innerWidth,clientY:(1-q.y)/2*innerHeight}},over=i=>aim(at(i)).some(u=>u.guns===i),out={};
      st.defense={...was,raid:null,wallet:999,items:{[here]:[{id:'t',kind:'rapid',mount:0}]}};first=true;defend();first=false;await rest();out.before=[shown(),over(0),over(3)];
      document.querySelector('[data-put=rail]').click();await rest();out.placing=[shown(),over(0),over(3),document.querySelectorAll('#vb [data-spot]').length,[1,2,3,4,5].every(i=>{const x=at(i).clientX;return x>$('list').getBoundingClientRect().right&&x<$('ship').getBoundingClientRect().left})];return out}''')
    assert got == {'before': [0, True, False], 'placing': [5, False, True, 5, True]}, got
    shot('placing')
    g.keyboard.press('Escape')
    wait(600)
    got = g.evaluate('''async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),out={gone:!part.spots.some(s=>s.g.visible),open:!ship.place&&!$('ship').hidden};const real=window.fetch;let body=null;window.fetch=async(u,o)=>{if(String(u).includes('/defense')){body=JSON.parse(o.body);return new Response('{}',{status:200,headers:{'Content-Type':'application/json'}})}return real(u,o)};
      placing('rail');await w(2500);const q=V(MOUNT[3][0],1,MOUNT[3][1]).project(cam);pick({clientX:(q.x+1)/2*innerWidth,clientY:(1-q.y)/2*innerHeight,pointerType:'mouse'});await w(300);window.fetch=real;busyPoll=false;await w(1500);await poll();out.body=[body?.do,body?.kind,body?.mount];out.after=part.spots.some(s=>s.g.visible);return out}''')
    assert got == {'gone': True, 'open': True, 'body': ['buy', 'rail', 3], 'after': False}, got
    g.keyboard.press('Escape')
    wait(2500)
    # a pretend raid, run fast and in this page only: nothing is sent to the server. With no guns raiders do harm and leave, with many they are shot down, and your own gun hits what it aims at
    got = g.evaluate('''async()=>{while(busyPoll)await new Promise(r=>setTimeout(r,30));busyPoll=true;const was={r:report,d:st.defense},out={};report=async()=>{};let t=performance.now()/1000;
      const raid=(kinds,me)=>{endWar();for(const o of part.guns.values())wipe(o.g);part.guns.clear();st.defense={...was.d,raid:null,damage:{},items:{[here]:kinds.map((k,i)=>({id:'t'+i,kind:k,mount:i}))}};first=true;defend();first=false;startWar({id:'t',small:2,heavy:0,loot:100});
        for(let i=0;i<30*170&&war.foes.length;i++){if(me){gunner.on=true;const f=war.foes[0],q=f.pos.clone().addScaledVector(f.vel,f.pos.distanceTo(nestAt())/FAST).sub(nestAt());gunner.yaw=Math.atan2(q.x,q.z);gunner.pit=Math.atan2(q.y,Math.hypot(q.x,q.z));gunner.fire=true}battle(1/30,t+=1/30)}
        gunner.on=gunner.fire=false;const r={left:war.foes.length,killed:war.killed,hurt:Object.values(war.dmg).reduce((a,b)=>a+b,0),stolen:war.stolen,scars:part.sites.length};endWar();return r};
      out.none=raid([]);out.many=raid(['rail','rail','rapid','rapid','rail']);out.me=raid([],true);st.defense=was.d;report=was.r;first=true;for(const o of part.guns.values())wipe(o.g);part.guns.clear();refresh();first=false;out.tags=document.querySelectorAll('.foe').length;busyPoll=false;return out}''')
    assert got['none']['left'] == 0 and got['none']['killed'] == 0 and got['none']['stolen'] and got['none']['hurt'] == got['none']['scars'], got
    assert got['many']['killed'] == 2 and not got['many']['stolen'] and got['me']['killed'] >= 1 and not got['tags'], got
    # your ship: its panel, and raids flown by a simple pilot, run fast and in this page only. First the hunt: it finds the convoy among the signals and comes up unseen.
    # Left alone a ship is shot at, one that shoots gets crates loose, and one without shield and hull is lost
    turret()
    g.click('[data-craft="1"]')                               # your ship shares the panel with the defences
    wait(1500)
    assert g.is_visible('#cl2') and g.locator('#cl2 .kc').count() >= 3, 'the ship panel lists the convoys'
    shot('ship')
    g.keyboard.press('Escape')
    wait(2500)
    got = g.evaluate('''async()=>{while(busyPoll)await new Promise(r=>setTimeout(r,30));busyPoll=true;const was={r:reportRaid,u:rushTo,c:st.convoy,t:tellHull},out={};let said=null;reportRaid=async x=>{said=x};tellHull=()=>{};rushTo=()=>{};st.convoy={...was.c,ship:{station:'',hull:100}};
      const point=(f,q)=>{f.aimY=Math.atan2(q.x,q.z);f.aimP=Math.asin(q.y/q.length())},near=(f,l)=>l.slice().sort((a,b)=>a.pos.distanceTo(f.pos)-b.pos.distanceTo(f.pos))[0];
      const fly=(kind,pilot,begin=startRaid)=>{said=null;leaving=false;begin({id:'t'+kind,kind,page:PAGE});const f=fl;for(let i=0;i<30*400&&f.phase!='home';i++){pilot(f);raidStep(1/30)}clearRaid();return said};
      fly('light',f=>{keys.clear();if(!f.search){out.found={awake:f.awake,far:clearance()};f.phase='home';return}const l=f.search.list,c=l.find(q=>q.what=='convoy'&&q.sig>=1),t=c||l.find(q=>q.sig<1)||l[0];if(t){point(f,t.pos);if(c&&aimOf(f).angleTo(t.pos)<.15)keys.add('w')}},startHunt);
      fly('light',f=>{if(f.search){arrive();f.fire=true;out.top=0;return}f.fire=false;out.top=Math.max(out.top,f.vel.length());if(f.t>8)f.phase='home'},startHunt);      // a shot from far away wakes them, and nothing drags you there
      out.hit=fly('armed',f=>{point(f,f.pos.clone().multiplyScalar(-1));if(f.pos.length()<70)f.aimY+=.6});
      out.loot=fly('light',f=>{f.hull=100;keys.clear();if(f.charge!=null){point(f,f.pos.clone());keys.add('w');return}const l=near(f,f.loose),t=l||near(f,f.held);if(!t||f.crates>2)return flyHome();const d=f.pos.distanceTo(t.pos);
        if(!l&&d<45)f.out=f.t+4;if(!l&&f.t<f.out){point(f,f.pos.clone());return}if(l&&d<45)keys.add('s');point(f,t.pos.clone().sub(l?f.pos:eyeNow()));f.fire=!l&&f.target==t});
      out.dead=fly('light',f=>{if(f.phase=='fight'){f.shield=0;hurtMe(200)}});
      reportRaid=was.r;rushTo=was.u;tellHull=was.t;st.convoy=was.c;out.clean=!fl&&world.visible&&!document.body.classList.contains('fly');busyPoll=false;return out}''')
    assert not got['found']['awake'] and got['found']['far'] > 430 and got['top'] < 40, got
    assert got['hit']['hull'] < 100 and got['loot']['crates'] >= 2 and not got['loot']['lost'] and got['dead']['lost'] and got['clean'], got
    g.evaluate('man(true)')
    wait(1500)
    shot('gun')
    assert g.is_visible('#sight') and not g.is_visible('#list'), 'on the gun only the sight is left'
    g.keyboard.press('Escape')
    wait(2500)
    assert not g.is_visible('#sight') and g.is_visible('#list') and g.evaluate('cam.fov') == 34, 'and Escape gets off it'
    for button, panel in (('#ops', '#board'), ('#bw', '#yard'), ('#bm', '#map')):
        g.click(button)
        wait(700)
        assert g.is_visible(panel), panel
        shot(panel[1:])
        g.keyboard.press('Escape')
        assert not g.is_visible(panel), panel
    other = g.evaluate('st.projects.find(p=>p.name!=here)?.name')
    if other:
        g.evaluate('n=>warp(n)', other)
        wait(3500)
        assert g.evaluate('here') == other, 'warp'
        shot('warp')
    b.close()
assert not bad, bad
print('all passed')
