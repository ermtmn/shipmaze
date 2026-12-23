"""ShipMaze oynayan sanal oyuncu ("sanal-oyuncu" becerisinin robot_web.py dosyasına --oyun ile verilir).

  python3 robot_web.py "http://localhost:4173/?test=1" --oyun tools/sanal-oyuncu/oyun_shipmaze.py --sure 1500 --tohum 1
  SEVIYE=1-99 ... "?dev=1&test=1"   → o bölümleri sırayla birer kez oynar (kilitsiz)

İnsan gibi: yalnız ekrandakini okur (mini harita pikselleri, pusula şeridi, hedef işareti, hız, kaptan mesajı),
0,25-0,45 sn gecikmeyle tepki verir, dümeni ve gaz kolunu parmak hareketiyle çevirir, bazen fazla ya da geç çevirir.
Zaman, oyunun kendi sabit adımıyla ileri sarılır (ekran kartı olmayan makinede bölüm dakikalar sürmesin diye).
"""
import math, os

IGNORE = [r"GPU stall", r"GL Driver", r"WebGL-"]
ST = {"n": 0, "tries": {}, "queue": None}

# Ekranda görüneni oku. Işınlar ana görüntüde görünen alanla sınırlıdır (kıyı köpüğü, sığ suyun rengi, kayalar, tekneler);
# uzaklık tahmini insan gibi ±%10 şaşar. Hız, pusula, hedef işareti ve mesajlar doğrudan ekrandaki yazıdan okunur.
# Rota: oyuncu mini haritadan kanalın gidişini okur ve ortasından gitmeyi düşünür (6 m ızgara, kıyıdan uzak yol).
LOOK = r"""() => {
  const plan=()=>{const g=window.__game; if(g.__plan)return g.__plan; const m=g.mission,w=m.world,c=6,W=Math.ceil(w.width/c),H=Math.ceil(w.height/c),need=m.ship.draft+0.7,free=new Uint8Array(W*H),dist=new Int16Array(W*H).fill(-1); let q=[];
    for(let j=0;j<H;j++)for(let i=0;i<W;i++){const x=(i+.5)*c,y=(j+.5)*c,h=w.hardHit(x,y); if((h&&h.kind!='edge')||w.depthAt(x,y)<need){dist[j*W+i]=0;q.push(j*W+i);}else free[j*W+i]=1;}
    for(let k=0;k<q.length;k++){const n=q[k],i=n%W,j=(n/W)|0; for(const [a,b] of [[1,0],[-1,0],[0,1],[0,-1]]){const u=i+a,v=j+b,z=v*W+u; if(u<0||v<0||u>=W||v>=H||dist[z]>=0)continue; dist[z]=dist[n]+1;q.push(z);}}
    const cell=p=>Math.min(H-1,Math.max(0,p.y/c|0))*W+Math.min(W-1,Math.max(0,p.x/c|0)), S=cell(m.state.pos),G=cell(m.level.goal.zone),want=Math.max(3,Math.ceil((m.ship.dimensions.length*.8+10)/c)),cost=new Float32Array(W*H).fill(1e9),from=new Int32Array(W*H).fill(-1),B=[]; const put=(n,d)=>{const k=d|0;(B[k]=B[k]||[]).push(n)}; cost[G]=0;put(G,0);
    for(let k=0;k<B.length;k++){const L=B[k]; if(!L)continue; for(let e=0;e<L.length;e++){const n=L[e],i=n%W,j=(n/W)|0; if((cost[n]|0)<k)continue; for(let a=-1;a<2;a++)for(let b=-1;b<2;b++){if(!a&&!b)continue; const u=i+a,v=j+b,z=v*W+u; if(u<0||v<0||u>=W||v>=H||!free[z])continue; const D=cost[n]+(a&&b?1.42:1)*(1+Math.max(0,want-dist[z])*2.2); if(D<cost[z]-1e-3){cost[z]=D;from[z]=n;put(z,D);}}}}
    const P=[]; for(let n=S,k=0;n>=0&&k<20000;k++){P.push([(n%W+.5)*c,(((n/W)|0)+.5)*c]);if(n==G)break;n=from[n];}
    return g.__plan={P,near:0};};
  const Q=plan();
  const $=q=>document.querySelector(q), g=window.__game, m=g.mission, P=m.state.pos, w=m.world, need=m.ship.draft+0.6, SEE=Math.min(230, g.scene.rig.distance*1.15), L=m.ship.dimensions.length;
  const rays=[]; for(let a=0;a<360;a+=6){let far=999,ship=999; const s=Math.sin(a*Math.PI/180),k=-Math.cos(a*Math.PI/180);
    for(let q=L*.55;q<SEE;q+=4){const x=P.x+s*q,y=P.y+k*q,h=w.hardHit(x,y); if((h&&h.kind!='edge')||w.depthAt(x,y)<need||x<4||y<4||x>w.width-4||y>w.height-4){far=q;break;}}
    rays.push([a,far*(.9+.2*Math.random()),ship]);}
  for(const n of m.npcs){ if(n.mode=='waiting')continue; const dx=n.state.pos.x-P.x,dy=n.state.pos.y-P.y,d=Math.hypot(dx,dy)-n.cfg.dimensions.length/2; if(d>SEE)continue;
    // teknenin gittiği yöne de bak: 4 sn sonraki yeri
    const hd=n.state.headingDeg*Math.PI/180; for(const t of [0,4,8]){const X=dx+Math.sin(hd)*n.state.u*t,Y=dy-Math.cos(hd)*n.state.u*t,D=Math.max(5,Math.hypot(X,Y)-n.cfg.dimensions.length/2),A=((Math.atan2(X,-Y)*180/Math.PI)+360)%360,i=Math.round(A/6)%60,wd=Math.max(1,Math.ceil(Math.atan2(n.cfg.dimensions.length*.6+8,D)*180/Math.PI/6)); for(let k=-wd;k<=wd;k++){const r=rays[(i+k+60)%60]; r[2]=Math.min(r[2],D+t*3);}}}
  let rt=null; if(Q.P.length>2){let bd=1e9; for(let k=Math.max(0,Q.near-15);k<Math.min(Q.P.length,Q.near+60);k++){const d=Math.hypot(Q.P[k][0]-P.x,Q.P[k][1]-P.y); if(d<bd){bd=d;Q.near=k;}}
    let k=Q.near; const la=Math.max(26,L*2.4,m.state.u*4.5); while(k<Q.P.length-1&&Math.hypot(Q.P[k][0]-P.x,Q.P[k][1]-P.y)<la)k++; rt=(Math.atan2(Q.P[k][0]-P.x,-(Q.P[k][1]-P.y))*180/Math.PI+360)%360;}
  const gm=$('.goal-mark'), tape=$('.tape').getBoundingClientRect(), gr=gm.getBoundingClientRect(), o=$('.assist'), ww=$('.warn');
  return {rays, rt, SEE, L, hdg: parseInt($('.hdg').textContent), goal:(gr.x+gr.width/2-tape.x-tape.width/2)/3, edge:gm.classList.contains('edge'),
    kn: parseFloat($('.speed').textContent), rem: parseInt((/(\d+) m/.exec($('.m-sub').textContent)||[0,0])[1]), say: o.classList.contains('show')?o.textContent:'', warn: ww.classList.contains('show')?ww.textContent:'',
    helm: parseFloat($('.helm svg').getAttribute('aria-valuenow')),
    hb:(r=>[r.x+r.width/2,r.y+r.height/2,r.width])($('.helm svg').getBoundingClientRect()), tb:(r=>[r.x,r.y,r.width,r.height])($('.tele svg').getBoundingClientRect())};
}"""

# Karar: ekrandakinden ve oyuncunun el becerisinden (skill, rastgele) dümen açısı ile gaz kademesi.
DECIDE = r"""(o,S)=>{ // S: oyuncunun hâli {t,stuck,skill,rng}
  const nrm=a=>((a+540)%360+360)%360-180, rnd=(a,b)=>a+(b-a)*S.rng(), v=o.kn*0.514, C=o.SEE;
  const goal=o.rt!==null?o.rt:o.hdg+(o.edge?Math.sign(o.goal)*75:o.goal), need=Math.min(C*.7,Math.max(o.L*1.6+8,v*5.5)), warnR=Math.min(C*.9,Math.max(o.L*3+15,v*11));
  const s=o.say.toLowerCase(), shallow=/sığ|shallow/.test((o.warn||'').toLowerCase());
  const clr=(i,n)=>{let c=C; for(let k=-n;k<=n;k++)c=Math.min(c,o.rays[(i+k+120)%60][1]); return c;}, shp=i=>Math.min(o.rays[i][2],o.rays[(i+1)%60][2],o.rays[(i+59)%60][2]);
  const at=h=>Math.round((((h%360)+360)%360)/6)%60;
  let best=o.hdg,bv=-1e9;
  for(let i=0;i<60;i++){const h=i*6, c=Math.min(clr(i,1),clr(i,2)*1.6), z=shp(i); let val=c/C*95-Math.abs(nrm(h-goal))*(o.rt!==null?1.25:.5)-Math.abs(nrm(h-o.hdg))*.22;
    if(o.rem<C&&c>=o.rem&&Math.abs(nrm(h-goal))<8) val+=60;
    if(c<need) val-=50+(need-c)*1.2; if(z<130) val-=(130-z)*.7;
    if(val>bv){bv=val;best=h;}}
  const ahead=clr(at(o.hdg),0), shipAhead=Math.min(shp(at(o.hdg)),shp(at(o.hdg+8)),shp(at(o.hdg-8))), shipNear=Math.min(...o.rays.map(x=>x[2]));
  if(/sancağa \(sağa\) dön|yol ver — sancağa|starboard \(right\)|turn to starboard/.test(s)&&shipNear<C&&!/yer yok|kıyı|no room|shore/.test(s)&&clr(at(o.hdg+25),1)>need) best=o.hdg+Math.max(20,nrm(best-o.hdg));
  let err=nrm(best-o.hdg), slow=/hızını kes|yavaşla|en aza indir|emniyetli hıza|slow down|safe speed|minimum speed/.test(s);
  let lvl=ahead>warnR&&Math.abs(err)<35?3:2;
  if(slow) lvl=Math.min(lvl,2);
  if(ahead<need||Math.abs(err)>75||o.rem<45||shipAhead<v*5+15) lvl=1;
  if((ahead<v*v/3+o.L*.5&&v>1.5)||(shipAhead<v*2.5+8&&v>1)) lvl=-2;
  if(shallow&&ahead<need) lvl=v>1.5?-2:1;
  S.near=o.rem<60?(S.near||0)+1:0; if(S.near>110){lvl=-2;err=0; if(S.near>140)S.near=1;}
  if(o.kn<1&&S.t>10){S.stuck++; if(S.stuck>6){lvl=-2;err=0;} if(S.stuck>20)S.stuck=0;} else if(S.stuck>6){lvl=-2;err=0; if(++S.stuck>20)S.stuck=0;} else S.stuck=Math.max(0,S.stuck-.5);
  // yandaki kıyıya sokulmaz
  const R=clr(at(o.hdg+75),4), Lf=clr(at(o.hdg-75),4), m=o.L*.9+9; if(lvl>0&&o.rem>60){ if(R<m&&R<Lf) err=Math.min(err,-(m-R)*1.6-6); else if(Lf<m&&Lf<R) err=Math.max(err,(m-Lf)*1.6+6); }
  const k=lvl<0?-1:1;
  // baş dönmeye başlayınca dümeni erken toplar (dönüş hızını gözüyle görür)
  const rate=S.ph===undefined?0:nrm(o.hdg-S.ph)/(S.pdt||.35); S.ph=o.hdg;
  const T=Math.min(3,.7+o.L/14), use=err-rate*T;
  const dt=rnd(.25,.45)+(S.rng()<.04?.5:0); S.pdt=dt; return {helm:Math.max(-180,Math.min(180,k*use*Math.max(1,o.L/6.5)*rnd(3.4,4.8)*S.skill)), lvl, dt};}"""

# Hızlı kip: aynı oyuncu, dokunuşlar sayfa içinde parmak (pointer) olayı olarak üretilir; 99 bölüm dakikalar içinde oynanır.
FAST = r"""(args)=>{ const g=window.__game; let sd=args.seed; const S={t:0,stuck:0,skill:0,rng:()=>(sd=(sd*16807)%2147483647)/2147483647}; for(let i=0;i<5;i++)S.rng(); S.skill=.75+.25*S.rng();
  const look=@LOOK, decide=@DECIDE, says=[], warns=[]; let pos=0;
  const fire=(el,type,x,y)=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:7,pointerType:'touch',clientX:x,clientY:y}));
  const hs=document.querySelector('.helm svg'), ts=document.querySelector('.tele svg'); hs.setPointerCapture=ts.setPointerCapture=()=>{};
  g.advance(2.5); S.t=2.5;
  while(S.t<1500&&g.mission.status==='running'){
    const o=look(); if(o.say&&(!says.length||says[says.length-1][1]!==o.say))says.push([Math.round(S.t),o.say]); if(o.warn&&(!warns.length||warns[warns.length-1][1]!==o.warn))warns.push([Math.round(S.t),o.warn]);
    const d=decide(o,S), dd=d.helm-o.helm;
    if(Math.abs(dd)>=5){const [cx,cy,w]=o.hb,r=w*.34,a0=S.rng()*120-60,p=a=>[cx+r*Math.sin(a*Math.PI/180),cy-r*Math.cos(a*Math.PI/180)],n=Math.max(2,Math.floor(Math.abs(dd)/18));
      fire(hs,'pointerdown',...p(a0)); for(let i=1;i<=n;i++)fire(hs,'pointermove',...p(a0+dd*i/n)); fire(hs,'pointerup',...p(a0+dd));}
    if(d.lvl!==pos){const [x,y,w,h]=o.tb,Y=q=>y+h*(80-q*13.5)/200,X=x+w*.56; fire(ts,'pointerdown',X,Y(pos)); fire(ts,'pointermove',X,Y(d.lvl)); fire(ts,'pointerup',X,Y(d.lvl)); pos=d.lvl;}
    g.advance(d.dt); S.t+=d.dt; }
  return {says,warns}; }""".replace("@LOOK", LOOK).replace("@DECIDE", DECIDE)


def helm_to(r, o, want):
    """Dümeni parmakla çevir: çemberin üstünde yay çizer."""
    want = max(-180, min(180, want)); d = want - o["helm"]
    if abs(d) < 5: return
    cx, cy, w = o["hb"]; rad = w * 0.34; a0 = r.rng.uniform(-60, 60) if abs(d) < 120 else (-70 if d > 0 else 70)
    p = lambda a: {"x": cx + rad * math.sin(math.radians(a)), "y": cy - rad * math.cos(math.radians(a))}
    n = max(2, int(abs(d) / 18)); r._t("touchStart", [p(a0)])
    for i in range(1, n + 1): r._t("touchMove", [p(a0 + d * i / n)])
    r._t("touchEnd", [])


def throttle(r, o, pos):
    """Gaz kolunu kademeye sürükle (−4..4)."""
    x, y, w, h = o["tb"]; yy = y + h * (NY - pos * STEP) / 200; xx = x + w * 0.56
    r.swipe(xx, y + h * (NY - ST.get("pos", 0) * STEP) / 200, xx, yy, 0.06); ST["pos"] = pos


NY, STEP = 80, 13.5   # telegraph.ts ile aynı


def sail(r, name):
    """Bir bölümü oyna; ekrandaki sonuca kadar."""
    r.wait(0.3); r.js("()=>{const g=window.__game; g.__r=g.scene.render.bind(g.scene); g.scene.render=()=>{}; const u=g.scene.update.bind(g.scene); g.__u=u; let k=0; g.scene.update=(dt,m,a)=>{ if(++k%12===0) u(dt*12,m,a); }; }")
    ST["pos"] = 0; t = 0.0; says = []; warns = []
    skill = r.rng.uniform(0.75, 1.0)   # her seferinde biraz farklı oyuncu
    # ilk talimatı oku
    if not os.environ.get("HIZLI"): r.js("()=>window.__game.advance(2.5)"); t += 2.5
    if os.environ.get("HIZLI"):
        k = r.page.evaluate(FAST, {"seed": r.rng.randrange(1, 2 ** 30)}); says, warns = k["says"], k["warns"]
    else:
        r.js("()=>{window.__S={t:2.5,stuck:0,skill:%f,rng:Math.random}}" % skill)
        while t < 1400 and r.js("()=>window.__game.mission.status") == "running":
            o = r.page.evaluate(LOOK)
            if o["say"] and (not says or says[-1][1] != o["say"]): says.append((round(t), o["say"]))
            if o["warn"] and (not warns or warns[-1][1] != o["warn"]): warns.append((round(t), o["warn"]))
            d = r.page.evaluate("o=>(%s)(o,window.__S)" % DECIDE, o)
            helm_to(r, o, d["helm"])
            if d["lvl"] != ST["pos"]: throttle(r, o, d["lvl"])
            r.js("()=>{window.__game.advance(%.2f); window.__S.t+=%.2f}" % (d["dt"], d["dt"])); t += d["dt"]
    m = r.js("""()=>{const g=window.__game,m=g.mission; return {st:m.status,why:m.failReason,t:Math.round(m.time),par:m.level.timeTarget.parSec,lim:m.level.timeTarget.failAfterSec,order:m.level.order,id:m.level.id,ship:m.ship.id,col:m.collisions,res:m.rescues,rem:Math.round(m.distanceToGoal),
      last:(m.events.filter(e=>e.type=='collision'||e.type=='grounding').slice(-1)[0]||{details:{}}).details.with||'',enc:m.colreg.records.map(x=>x.type+':'+(x.outcome||'?')+':'+(x.reasonKey||'').split('.').pop())}}""")
    r.js("()=>{const g=window.__game; g.scene.render=g.__r; g.scene.update=g.__u; g.start();}")
    for _ in range(40):
        r.wait(0.4)
        if r.js("()=>!document.querySelector('#overlay').hidden"): break
    else: r.log("HATA", "bölüm bitti ama sonuç ekranı gelmedi (%s)" % name)
    r.wait(0.5)
    stars = r.js("()=>document.querySelectorAll('.score-head .on').length")
    total = r.js("()=>parseInt((document.querySelector('.score-total')||{textContent:'0'}).textContent)||0")
    ST["n"] += 1
    r.log("MAÇ", "maç%d bölüm=%s tekne=%s sonuç=%s neden=%s/%s süre=%d par=%d puan=%d yıldız=%s çarpma=%d kalan=%d söz=%d karşılaşma=%s" % (ST["n"], m["order"], m["ship"], m["st"], m["why"], m["last"], m["t"], m["par"], total, stars, m["col"], m["rem"], len(says), m["enc"]), once=False)
    for a, b in says: r.log("SÖZ", "bölüm %s %ds: %s" % (m["order"], a, b[:120]), once=True)
    for a, b in warns: r.log("UYARI", "bölüm %s %ds: %s" % (m["order"], a, b[:80]), once=True)
    return m


def play(r):
    if ST["queue"] is None:
        q = os.environ.get("SEVIYE"); ST["queue"] = list(range(int(q.split("-")[0]), int(q.split("-")[1]) + 1)) if q else []
        ST["mode"] = "liste" if q else "kariyer"
    has = lambda sel: r.js("()=>{const e=document.querySelector('%s'); return !!e&&e.getBoundingClientRect().height>0}" % sel)
    if r.js("()=>!!window.__game&&document.querySelector('#overlay').hidden&&!!document.querySelector('.hud')"):
        d = r.page.evaluate(__import__("sys").modules["__main__"].COLLECT); r.audit(d)
        try: r.page.wait_for_function("window.__game.scene.natureMounted", timeout=60000)
        except Exception: r.log("HATA", "doğa modelleri 60 sn'de gelmedi")
        m = sail(r, "bölüm"); ST["tries"][m["order"]] = ST["tries"].get(m["order"], 0) + 1; ST["last"] = m
        d = r.page.evaluate(__import__("sys").modules["__main__"].COLLECT); r.audit(d); return True
    if has(".score-head"):
        if has(".rate-modal"):
            r.audit(r.page.evaluate(__import__("sys").modules["__main__"].COLLECT)); r.tap_text("Şimdi değil") if r.see("Şimdi değil") else r.js("()=>document.querySelector('.rate-modal').remove()"); r.wait(.4); return True
        if ST["mode"] == "liste": r.js("()=>document.querySelector('[data-act=levels]').click()"); r.wait(1); return True
        ok = ST["last"]["st"] == "success"
        b = '[data-act=next]' if ok else '[data-act=retry]'
        r.js("()=>document.querySelector('%s').scrollIntoView({block:'center'})" % b); r.wait(.2)
        p = r.js("()=>{const q=document.querySelector('%s').getBoundingClientRect();return [q.x+q.width/2,q.y+q.height/2]}" % b); r.tap(*p); r.wait(1.5); return True
    if has("#cap-name"):
        p = r.js("()=>{const q=document.querySelector('#cap-name').getBoundingClientRect();return [q.x+q.width/2,q.y+q.height/2]}"); r.tap(*p); r.page.keyboard.type("Test Kaptan", delay=40); r.tap_text("Seyre çık") if r.see("Seyre") else r.js("()=>document.querySelector('[data-act=start]').click()"); r.wait(1); return True
    if has(".tab-play"):
        if ST["mode"] == "liste":
            if not ST["queue"]: r.a.sure = 0; return True
            n = ST["queue"].pop(0)
            r.js("()=>document.querySelector('.node[data-order=\"%d\"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))" % n)
        else: r.tap_text("OYNA" if r.see("OYNA") else "PLAY")
        r.wait(1.5); return True
    d = r.page.evaluate(__import__("sys").modules["__main__"].COLLECT); r.audit(d)
    if has("[data-act=ok]"): r.tap_text("Anladım" if r.see("Anladım") else "Got it"); r.wait(.8); return True
    r.wait(0.5); return True
