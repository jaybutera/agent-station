/* The station's renderer, planet, materials and block shapes. */
const $=i=>document.getElementById(i), T=THREE, V=(x,y,z)=>new T.Vector3(x,y,z), R=Math.random;
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const calm=matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- renderer ---------- */
const cv=$('c'), rn=new T.WebGLRenderer({canvas:cv,antialias:false,powerPreference:'high-performance'});
rn.setPixelRatio(Math.min(devicePixelRatio,1.5)); rn.shadowMap.enabled=true; rn.shadowMap.type=T.PCFSoftShadowMap;
const sc=new T.Scene(); sc.background=new T.Color(0x010101);
const cam=new T.PerspectiveCamera(34,1,2,6000), SUN=V(-.62,.55,-.42).normalize();
const sun=new T.DirectionalLight(0xfff1dc,2.7); sun.position.copy(SUN).multiplyScalar(170); sun.castShadow=true;
sun.shadow.mapSize.set(4096,4096); Object.assign(sun.shadow.camera,{left:-125,right:125,top:95,bottom:-95,near:10,far:380}); sun.shadow.bias=-.0001; sun.shadow.normalBias=.04;
sc.add(sun,new T.HemisphereLight(0x4a5568,0x9a4a26,.42));
const rt=new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType,samples:4});
const comp=new T.EffectComposer(rn,rt); comp.addPass(new T.RenderPass(sc,cam));
const bloom=new T.UnrealBloomPass(new T.Vector2(4,4),.5,.55,.95); comp.addPass(bloom);
comp.addPass(new T.ShaderPass({uniforms:{tDiffuse:{value:null}},vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:'uniform sampler2D tDiffuse;varying vec2 v;void main(){vec3 c=texture2D(tDiffuse,v).rgb;c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);c=pow(clamp(c,0.,1.),vec3(1./2.2));float d=length(v-.5);c*=1.-d*d*.75;gl_FragColor=vec4(c,1.);}'}));

/* planet: one enormous world under the station. The station hangs over its equator, so the ground streams past below instead of turning around a point */
const C3=(r,g,b)=>new T.Color(r,g,b),NOISE=(()=>{let s=9;const d=new Uint8Array(32*32*32*4).map(()=>(s=Math.imul(s^s>>>15,s|1)+0x6d2b79f5|0)>>>24),x=new T.Data3DTexture(d,32,32,32);x.magFilter=x.minFilter=T.LinearFilter;x.wrapS=x.wrapT=x.wrapR=T.RepeatWrapping;x.needsUpdate=true;return x})();
/* t: how far the clouds have changed shape (x) and how far they have drifted over the ground (z) */
const pu={N:{value:NOISE},L:{value:SUN},t:{value:new T.Vector4(0,0,0,0)},A:{value:C3(0,0,0)},B:{value:C3(0,0,0)},C:{value:C3(0,0,0)},D:{value:C3(0,0,0)},H:{value:C3(0,0,0)},Q:{value:V(5,5,5)},S:{value:20},K:{value:.55},E:{value:1}};
/* low ground, main ground, high ground, cloud, haze, stretch, seed, cloud cover. A gas giant has no ground, so it gets almost no relief */
const PLANET={rust:[[.055,.02,.013],[.42,.15,.065],[.62,.36,.2],[.75,.62,.52],[1,.42,.18],[5,5,5],20,.55],ocean:[[.006,.03,.06],[.015,.12,.19],[.2,.26,.2],[.9,.95,1],[.3,.62,1],[4,4,4],51,1],
 giant:[[.2,.1,.06],[.55,.38,.24],[.75,.66,.52],[.85,.78,.68],[1,.75,.45],[1.1,13,1.1],7,.35],ice:[[.12,.2,.26],[.42,.54,.6],[.75,.82,.85],[1,1,1],[.6,.85,1],[6,6,6],33,.4],moss:[[.02,.05,.025],[.1,.2,.08],[.3,.3,.16],[.85,.9,.85],[.55,.9,.5],[5,6,5],72,.8],ash:[[.015,.015,.02],[.09,.085,.09],[.5,.14,.05],[.3,.29,.3],[1,.35,.15],[6,6,6],90,.3]};
function setPlanet(n){const p=PLANET[n]||PLANET.rust;'ABCDH'.split('').forEach((k,i)=>pu[k].value.setRGB(...p[i]));pu.Q.value.set(...p[5]);pu.S.value=p[6];pu.K.value=p[7];pu.E.value=n=='giant'?.12:1}
const vs='uniform vec3 L;varying vec3 n,w,p,lo;void main(){p=normalize(position);n=normalize(mat3(modelMatrix)*normal);lo=L*mat3(modelMatrix);w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}';
/* noise is read from a small 3D texture: one lookup for each layer of detail. It returns the whole sum and the sum of the small features alone.
   Relief is taken from the second, because the graphics card blends the large features in steps, which a slope would show as terraces */
const NZ=`precision highp sampler3D;uniform sampler3D N;
vec4 nz(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return texture(N,(i+f+.5)/32.);}
vec2 fb(vec3 q){float a=.5;vec2 s=vec2(0.);for(int i=0;i<7;i++){float v=a*nz(q).r;s.x+=v;if(i>2)s.y+=v;q=q*2.+3.1;a*=.5;}return s;}
vec2 f5(vec3 q){float a=.5;vec2 s=vec2(0.);for(int i=0;i<5;i++){float v=a*nz(q).g;s.x+=v;if(i>1)s.y+=v;q=q*2.+3.1;a*=.5;}return s/.97;}`;
/* clouds, shared by the cloud layer and by the ground under it, which needs to know where their shadows fall */
const CLOUD=`uniform vec4 t;uniform float K;float sm,eye;
vec3 ry(vec3 v,float a){float c=cos(a),s=sin(a);return vec3(c*v.x+s*v.z,v.y,c*v.z-s*v.x);}
/* a storm in some 30 degree slices winds the cloud around its eye. The shape is fixed: seen from orbit, weather stands almost still */
vec3 adv(vec3 v){float id=floor(atan(v.z,v.x)/.5236);vec4 r=texture(N,vec3(id+.5,9.5,4.5)/32.);
 float lo=(id+.5)*.5236,la=(r.g-.5)*.4;vec3 c=vec3(cos(lo)*cos(la),sin(la),sin(lo)*cos(la));float d=1.-dot(v,c),g=step(.6,r.r)*exp(-d*(300.+r.b*500.));
 sm=g;eye=step(.6,r.r)*exp(-d*30000.);float a=g*2.4*sign(la),k=cos(a);return v*k+cross(c,v)*sin(a)+c*dot(c,v)*(1.-k);}
const vec3 CS=vec3(7.,13.,7.);vec3 cx(vec3 v){vec3 x=adv(v)*CS+30.;return x+.16*sin(x.yzx*1.3+t.x)+.09*sin(x.zxy*2.9-2.*t.x+1.7);}
float puff(vec3 x){return (f5(x*10.).x-.5)*.14+sm*.16-eye*.5;}
float cover(float d){return smoothstep(.5,.68,d)*K;}`;
const planet=new T.Mesh(new T.SphereGeometry(1000,160,100),new T.ShaderMaterial({uniforms:pu,vertexShader:vs,fragmentShader:NZ+CLOUD+`
varying vec3 n,w,p,lo;uniform vec3 L,A,B,C,H,Q;uniform float S,E;
void main(){vec3 q=p*Q+S;float fine=E*(1.-smoothstep(.0006,.0025,length(fwidth(p))));
vec2 a2=fb(q),b2=fb(q*2.+a2.x*mix(3.5,1.,E));float a=a2.x,b=b2.x,r=smoothstep(0.,.18,abs(f5(q*3.+b*mix(1.,.4,E)).x-.5)*2.),g=f5(q*26.+a).x*fine;
vec3 c=mix(A,B,smoothstep(.5-.12/E,.5+.1/E,a));c=mix(c,C,smoothstep(.62-.07/E,.62+.07/E,b)*.6);c*=(.76+.28*r)*(.8+.4*g);
/* the shadow of the cloud layer, which floats 7 above: look from this spot towards the sun and see how much cloud is in the way */
vec3 x=cx(ry(normalize(p+lo*.007/max(dot(p,lo),.3)),-t.z));c*=1.-cover(fb(x).x+puff(x))*.6;
/* relief: the slope of the height across the screen tilts the surface towards or away from the sun */
float ht=(a2.y*.5+b2.y*.3+r*.1+g*.05)*fine;vec3 X=dFdx(w),Y=dFdy(w),r1=cross(Y,n),r2=cross(n,X);float det=dot(X,r1);
vec3 nb=normalize(abs(det)*n-sign(det)*(dFdx(ht)*r1+dFdy(ht)*r2)*26.);
float d=dot(n,L),k=smoothstep(-.08,.75,d)*clamp(1.+(dot(nb,L)-d)*1.6,.3,1.9);vec3 e=normalize(cameraPosition-w);float f=pow(1.-max(dot(n,e),0.),3.5);
/* the last light before night is the colour of the haze */
float dusk=smoothstep(-.1,.08,d)*(1.-smoothstep(.08,.4,d));c*=mix(vec3(1.),H*1.5+.15,dusk*.75);
gl_FragColor=vec4(c*k*.2+H*f*smoothstep(-.25,.5,d)*.5,1.);}`}));
const SPIN=V(-.5,.15,-.85).normalize();planet.quaternion.setFromUnitVectors(V(0,1,0),SPIN);planet.position.set(90,-1160,-330); sc.add(planet);
/* the clouds are a layer of their own above the ground, so they slide over the terrain as the view moves. The side of a cloud that faces the sun is bright, the far side is in its own shade */
const cloudDeck=new T.Mesh(new T.SphereGeometry(1007,160,100),new T.ShaderMaterial({uniforms:pu,vertexShader:vs,transparent:true,depthWrite:false,fragmentShader:NZ+CLOUD+`
varying vec3 n,w,p,lo;uniform vec3 L,D,H;
void main(){vec3 x=cx(p);vec2 c=fb(x);float u=puff(x),m=c.x+u,al=cover(m);if(al<.004)discard;
float sun=fb(x+lo*CS*.005).x+u,fine=1.-smoothstep(.0006,.0025,length(fwidth(p))),ht=c.y*.5*fine;vec3 X=dFdx(w),Y=dFdy(w),r1=cross(Y,n),r2=cross(n,X);float det=dot(X,r1);
vec3 nb=normalize(abs(det)*n-sign(det)*(dFdx(ht)*r1+dFdy(ht)*r2)*26.);
float d=dot(n,L),k=smoothstep(-.08,.75,d)*clamp(1.+(dot(nb,L)-d)*1.3,.45,1.6)*clamp(1.+(m-sun)*6.,.5,1.3);vec3 e=normalize(cameraPosition-w);float f=pow(1.-max(dot(n,e),0.),3.5);
vec3 col=D*(.82+.3*smoothstep(.58,.8,m));float dusk=smoothstep(-.1,.08,d)*(1.-smoothstep(.08,.4,d));col*=mix(vec3(1.),H*1.5+.15,dusk*.75);
gl_FragColor=vec4(col*k*.2+H*f*smoothstep(-.25,.5,d)*.5,al);}`}));
cloudDeck.position.copy(planet.position);sc.add(cloudDeck);
let planetAge=0;function turnPlanet(dt){planetAge+=dt;planet.rotateY(dt*.0014);pu.t.value.set(planetAge*.006%6.2832,0,planetAge*.0006%6.2832,0);cloudDeck.quaternion.copy(planet.quaternion);cloudDeck.rotateY(pu.t.value.z)}turnPlanet(0);
const air=new T.Mesh(new T.SphereGeometry(1026,120,80),new T.ShaderMaterial({uniforms:pu,vertexShader:vs,side:T.BackSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
 fragmentShader:'varying vec3 n,w,p;uniform vec3 L,H;void main(){float f=max(dot(normalize(w-cameraPosition),n),0.);gl_FragColor=vec4(H*pow(f*3.2,2.2)*.55*smoothstep(-.3,.5,dot(n,L)),1.);}'}));
air.position.copy(planet.position); sc.add(air);
/* sky: a band of dust and gas in the station's haze colour, and stars that crowd towards that band */
const BAND=V(.35,.9,-.25).normalize();
{const a=[],c=[];for(let i=0;i<5200;i++){let v;do v=V(R()-.5,R()-.5,R()-.5).normalize();while(i>2600&&Math.abs(v.dot(BAND))>R()*.5);v.multiplyScalar(4200);const b=(i>2600?.08:.12)+.9*Math.pow(R(),6);a.push(v.x,v.y,v.z);c.push(b,b*(.85+R()*.15),b*(.75+R()*.3));}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(a,3));g.setAttribute('color',new T.Float32BufferAttribute(c,3));sc.add(new T.Points(g,new T.PointsMaterial({size:1.7,sizeAttenuation:false,vertexColors:true})));
 sc.add(new T.Mesh(new T.SphereGeometry(4500,32,20),new T.ShaderMaterial({uniforms:{...pu,Z:{value:BAND}},vertexShader:vs,side:T.BackSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending,fragmentShader:NZ+`
varying vec3 p;uniform vec3 H,Z;void main(){float z=dot(p,Z),band=exp(-z*z*7.);vec3 x=p*2.6+11.;float a=fb(x).x,b=fb(x*1.6+a*2.5+5.).x,gas=smoothstep(.4,.8,b)*(.35+.65*smoothstep(.5,0.,abs(fb(x*3.1+b*2.).x-.5)))*band,dust=smoothstep(.42,.66,f5(x*2.2+40.).x);
vec3 c=mix(vec3(.1,.17,.36),mix(vec3(.36,.13,.1),H,.5),smoothstep(.35,.65,a));gl_FragColor=vec4((c*gas*.07+vec3(.5,.55,.7)*band*band*.006)*(1.-dust*.85),1.);}`})));}

/* materials */
const std=(c,r,m,map)=>new T.MeshStandardMaterial({color:new T.Color(c).convertSRGBToLinear(),roughness:r,metalness:m,map:map||null});
const glow=(c,k)=>new T.MeshBasicMaterial({color:new T.Color(c).convertSRGBToLinear().multiplyScalar(k)});
/* worn paint over metal, never a clean toy colour */
const paint=c=>{const m=std(c,.6,.25);m.color.lerp(new T.Color(.12,.13,.14),.45);return m};
const hue={}, tint=c=>hue[c]||(hue[c]={g:glow(c,1.35),p:paint(c)});

/* armour: plating cut into uneven panels, with seams, slits, bolts and grime. It repeats every `tile` units, so a panel is the same real size on a big wall and a small box */
const armour=(()=>{const N=1024,mk=()=>{const c=document.createElement('canvas');c.width=c.height=N;return[c,c.getContext('2d')]},[a,g]=mk(),[b,h]=mk();g.fillStyle='#bbb';g.fillRect(0,0,N,N);h.fillStyle='#999';h.fillRect(0,0,N,N);
 const cutUp=(x,y,w,l,n)=>{if(n>0&&Math.max(w,l)>120&&(n>3||R()<.82)){const f=.3+R()*.4;if(w>l*(.7+R()*.6)){const q=Math.round(w*f/16)*16;cutUp(x,y,q,l,n-1);cutUp(x+q,y,w-q,l,n-1)}else{const q=Math.round(l*f/16)*16;cutUp(x,y,w,q,n-1);cutUp(x,y+q,w,l-q,n-1)}return}
  const s=168+R()*42|0,t=(R()*8|0)-4;g.fillStyle=`rgb(${s+t},${s},${s-t})`;g.fillRect(x,y,w,l);g.strokeStyle='rgba(14,16,18,.85)';g.lineWidth=3;g.strokeRect(x,y,w,l);g.strokeStyle='rgba(255,255,255,.13)';g.lineWidth=1.5;g.strokeRect(x+4,y+4,w-8,l-8);
  const d=130+R()*60|0;h.fillStyle=`rgb(${d},${d},${d})`;h.fillRect(x,y,w,l);h.strokeStyle='#111';h.lineWidth=5;h.strokeRect(x,y,w,l);const k=R();
  if(k<.2&&w>70&&l>70)for(let i=0;i<Math.min(7,(l-36)/13|0);i++)for(const[c,f]of[[g,'rgba(16,18,20,.8)'],[h,'#111']]){c.fillStyle=f;c.fillRect(x+18,y+18+i*13,w-36,5)}
  else if(k<.6)for(const[p,q]of[[10,10],[w-13,10],[10,l-13],[w-13,l-13]]){g.fillStyle='rgba(18,20,22,.65)';g.fillRect(x+p,y+q,4,4)}
  else if(k<.68&&w>90){g.fillStyle='rgba(196,128,52,.55)';g.fillRect(x+12,y+l-20,Math.min(64,w-24),6)}};
 cutUp(0,0,N,N,8);for(let i=0;i<260;i++){g.fillStyle=`rgba(24,20,17,${R()*.13})`;g.fillRect(R()*N,R()*N,1+R()*7,30+R()*190)}for(let i=0;i<500;i++){g.fillStyle=`rgba(${R()<.5?'255,250,240':'10,10,12'},${R()*.13})`;g.fillRect(R()*N,R()*N,2+R()*22,1+R()*2)}
 return[a,b].map((c,i)=>{const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;if(!i)t.encoding=T.sRGBEncoding;t.anisotropy=8;return t})})();
const plated=(c,r,m,tile=6)=>{const s=std(c,r,m,armour[0]);s.bumpMap=armour[1];s.bumpScale=.05;s.tile=tile;return s};
const G={deck:plated('#565b5f',.6,.3,15),hull:plated('#7f8486',.5,.35),dark:plated('#33373b',.62,.3),black:std('#0d0e10',.8,.2)};
const M={hull:plated('#7f8486',.5,.35,11),mid:plated('#575c60',.58,.32,11),dark:G.dark,pit:std('#121416',.85,.1),wall:plated('#6a6f72',.56,.32,10),solar:std('#1c2230',.4,.5),win:glow('#ffd9a0',1.5),sig:glow('#ff8a3c',1.9)};
/* painted decks, one tone for each part of the station, and flat worn paint for lines on them */
const decks0={},floor=c=>decks0[c]||(decks0[c]=plated(c,.62,.25,15)),lines={},stripe=c=>lines[c]||(lines[c]=(()=>{const m=std(c,.75,.05);m.color.multiplyScalar(.6);return m})());
/* the same metals with smaller panels, for craft */
const fine=(c,r,m)=>{const x=plated(c,r,m);x.tile=4.5;x.bumpScale=.03;return x},F={hull:fine('#8f9496',.48,.38),mid:fine('#565b5f',.56,.34),dark:fine('#2f3337',.6,.3),pale:fine('#dad6ca',.5,.15),grey:fine('#6b7074',.55,.3),rust:fine('#94592a',.6,.2)};
/* size the plating to the shape: one repeat for every `tile` units */
let dice=R;const seeded=s=>{let h=7;for(const c of s)h=h*31+c.charCodeAt(0)|0;return()=>(h=Math.imul(h^h>>>15,h|1)+0x6d2b79f5|0,(h>>>0)/4294967296)};
const fitUV=(g,s,sizes)=>{const u=g.attributes.uv,o=[dice(),dice()];for(let i=0;i<u.count;i++){const[a,b]=sizes(i);u.setXY(i,o[0]+u.getX(i)*a/s,o[1]+u.getY(i)*b/s)}return g};

/* Kit: collect many small shapes, merge them per material */
class Kit{constructor(){this.m=new Map}
 add(mat,g,x=0,y=0,z=0,rx=0,ry=0,rz=0){g.applyMatrix4(new T.Matrix4().compose(V(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz)),V(1,1,1)));this.m.has(mat)||this.m.set(mat,[]);this.m.get(mat).push(g);return this}
 box(mat,w,h,d,x,y,z,ry=0,rx=0,rz=0){const g=new T.BoxGeometry(w,h,d);if(mat.tile)fitUV(g,mat.tile,i=>i<8?[d,h]:i<16?[w,d]:[w,h]);return this.add(mat,g,x,y,z,rx,ry,rz)}
 cyl(mat,r,h,x,y,z,r2=r,s=20,rx=0,rz=0){const g=new T.CylinderGeometry(r2,r,h,s);if(mat.tile){const side=(s+1)*2;fitUV(g,mat.tile,i=>i<side?[6.28*Math.max(r,r2),h]:[2*r,2*r])}return this.add(mat,g,x,y,z,rx,0,rz)}
 out(){const o=new T.Group;for(const[mat,l]of this.m){const g=T.BufferGeometryUtils.mergeBufferGeometries(l),e=new T.Mesh(g,mat);e.castShadow=!mat.isMeshBasicMaterial;e.receiveShadow=true;o.add(e)}return o}}
const truss=(k,x,z,l,alongX)=>{const n=Math.round(l/3.4);for(const[a,b]of[[-1,-1],[1,-1],[-1,1],[1,1]])alongX?k.box(M.mid,l,.28,.28,x,-1.2+a*.9,z+b*.9):k.box(M.mid,.28,.28,l,x+b*.9,-1.2+a*.9,z);
 for(let i=0;i<n;i++){const p=-l/2+(i+.5)*l/n;alongX?k.box(M.dark,.16,2.6,.16,x+p,-1.2,z+.9,0,0,i%2?.8:-.8).box(M.dark,.16,.16,2,x+p,-.3,z):k.box(M.dark,.16,2.6,.16,x+.9,-1.2,z+p,0,i%2?.8:-.8).box(M.dark,2,.16,.16,x,-.3,z+p)}};

/* cargo: a ribbed steel panel set back inside a frame, worn a little, with a stencilled label. The same drawing gives colour and depth */
const panel=(()=>{const N=256,mk=()=>{const c=document.createElement('canvas');c.width=c.height=N;return[c,c.getContext('2d')]},[a,g]=mk(),[b,h]=mk();
 g.fillStyle='#d9d9d9';g.fillRect(0,0,N,N);h.fillStyle='#888';h.fillRect(0,0,N,N);
 for(let i=0;i<8;i++){const x=i*32;for(const[c,lo,hi]of[[g,'#8f8f8f','#fff'],[h,'#000','#fff']]){const q=c.createLinearGradient(x,0,x+32,0);q.addColorStop(0,lo);q.addColorStop(.3,hi);q.addColorStop(.7,hi);q.addColorStop(1,lo);c.fillStyle=q;c.fillRect(x,0,32,N)}}
 const s=g.createLinearGradient(0,0,0,N);s.addColorStop(0,'rgba(255,255,255,.12)');s.addColorStop(.55,'rgba(0,0,0,0)');s.addColorStop(1,'rgba(20,12,8,.5)');g.fillStyle=s;g.fillRect(0,0,N,N);
 g.fillStyle='#f4efe2';g.fillRect(34,40,88,58);h.fillStyle='#ccc';h.fillRect(34,40,88,58);g.fillStyle='#2a2724';g.fillRect(43,50,46,9);g.fillRect(43,66,68,5);g.fillRect(43,77,56,5);
 for(let i=0;i<9;i++){g.fillStyle=i%2?'#2a2724':'#f4efe2';g.beginPath();g.moveTo(i*32-30,226);g.lineTo(i*32+2,226);g.lineTo(i*32-16,246);g.lineTo(i*32-48,246);g.fill()}
 for(let i=0;i<70;i++){g.fillStyle=`rgba(45,28,18,${R()*.35})`;g.fillRect(R()*N,R()*N,1+R()*3,4+R()*34)}
 return[a,b].map((c,i)=>{const t=new T.CanvasTexture(c);if(!i)t.encoding=T.sRGBEncoding;t.anisotropy=8;return t})})();
const crates={},crateMat=c=>crates[c]||(crates[c]=(()=>{const m=(k,x)=>{const s=std(c,.55,.35,x&&panel[0]);s.color.lerp(new T.Color(.14,.15,.16),.5).multiplyScalar(k*.5);if(x){s.bumpMap=panel[1];s.bumpScale=.02}return s};return{body:[m(.78,1),m(.62,1),m(.92,1)],frame:m(.3)}})());
/* a flat slab with any outline, seen from above: points are [x, z] */
const slab=(k,mat,pts,h,x,y,z)=>{const p=new T.Shape;pts.forEach(([a,b],i)=>i?p.lineTo(a,-b):p.moveTo(a,-b));const g=new T.ExtrudeGeometry(p,{depth:h,bevelEnabled:false}).rotateX(-Math.PI/2),u=g.attributes.uv;for(let i=0;i<u.count;i++)u.setXY(i,(u.getX(i)+x)/(mat.tile||4),(u.getY(i)+z)/(mat.tile||4));g.setIndex([...Array(g.attributes.position.count).keys()]);return k.add(mat,g,x,y,z)};
/* one crate with its centre at x,y,z. n picks its shade, so neighbours can be told apart */
function crate(k,c,w,h,d,x,y,z,n=0,ry=0,rx=0){const m=crateMat(c),e=Math.min(w,h,d)*.13,at=new T.Euler(rx,ry,0),put=(mat,a,b,l,u,v,o)=>{const p=V(u,v,o).applyEuler(at);k.box(mat,a,b,l,x+p.x,y+p.y,z+p.z,ry,rx)};
 put(m.body[(n*7+(n>>2))%3],w-e*.7,h-e*.7,d-e*.7,0,0,0);
 for(const s of[-1,1]){for(const t of[-1,1])put(m.frame,e,h,e,s*(w-e)/2,0,t*(d-e)/2);
  for(const t of[-1,1]){put(m.frame,e,e,d-2*e,s*(w-e)/2,t*(h-e)/2,0);put(m.frame,w-2*e,e,e,0,t*(h-e)/2,s*(d-e)/2)}}return k}

/* ---------- block geometry ---------- */
function shape(t,c){
 const b=new Kit,h=tint(c),spin=[];
 b.box(M.dark,12,.9,12,0,0,0).box(floor('#5f6d78'),11.2,.25,11.2,0,.5,0).box(M.mid,8,1.2,8,0,-1,0).box(M.dark,5,1,5,0,-2,0);
 for(const s of[-1,1])b.box(M.hull,4.6,.9,.5,-2.4*s,0,s*6.1).box(h.g,2.2,.05,.05,3.6*s,.2,s*6.02).box(h.p,1.6,.06,.9,s*4.6,.65,5).box(M.mid,.5,2.6,.5,s*5,-1.6,4.6).box(M.mid,.5,2.6,.5,s*5,-1.6,-4.6);
 for(let i=0;i<9;i++)b.box(i%3?M.mid:M.dark,.4+R(),.3+R()*.6,.4+R(),-5+R()*10,.8,-5.1+R()*.6);
 if(t=='shop'){b.box(M.wall,8.6,3,.35,0,2.1,-4).box(M.wall,.35,3,7,-4.3,2.1,-.6).box(M.wall,.35,3,7,4.3,2.1,-.6).box(M.wall,8.6,1,.35,0,1.1,2.9).box(M.win,8,.22,.12,0,1.9,2.9).box(M.pit,8.2,.1,6.6,0,.68,-.6);
  for(const x of[-2.7,0,2.7])b.box(M.mid,1.9,.9,1,x,1.1,-2.6).box(h.g,1.5,.9,.08,x,2.1,-3).box(M.dark,.9,.5,.8,x,1,.9);
  b.cyl(M.mid,1,.7,0,1.05,-.6).cyl(h.g,.8,.05,0,1.45,-.6);
  /* the hatch where finished crates come up */
  b.box(M.pit,.8,.03,.8,0,.63,4.5);for(const s of[-1,1])b.box(h.g,.94,.05,.07,0,.64,4.5+s*.46).box(h.g,.07,.05,.94,s*.46,.64,4.5)}
 if(t=='core'){b.box(M.pit,9,.1,9,0,.68,0);for(const x of[-2.3,2.3])for(const z of[-2.3,2.3]){b.cyl(M.dark,1.75,1.2,x,1.2,z);for(let i=0;i<4;i++)b.cyl(M.mid,1.45,.45,x,2.2+i*1.15,z).cyl(h.g,1.25,.5,x,2.75+i*1.15,z);b.cyl(M.hull,1.75,1.2,x,7.3,z,1.2).cyl(M.dark,.5,1,x,8.3,z)}
  b.cyl(M.mid,.6,7,0,4,0);for(const s of[-1,1])for(let i=0;i<5;i++)b.box(M.wall,.16,5,1.5,s*4.9,3.2,-4+i*2)}
 if(t=='gate'){b.add(M.hull,new T.TorusGeometry(4,.75,12,44),0,4.1,-.4,0,Math.PI/2).add(h.g,new T.TorusGeometry(3.3,.1,8,44),0,4.1,-.4,0,Math.PI/2);
  for(const s of[-1,1])b.box(M.mid,2,3.4,1.6,0,2,-.4+s*4);b.box(M.hull,3,1.8,2.2,3.6,1.5,4).box(M.win,2.4,.5,.1,3.6,1.8,5.12);
  for(let i=0;i<8;i++){const a=i/8*6.283;b.box(M.dark,1.9,.8,.8,0,4.1+Math.sin(a)*4.3,-.4+Math.cos(a)*4.3,0,-a)}
  const s=new T.Mesh(new T.CircleGeometry(3.2,40),new T.MeshBasicMaterial({color:h.g.color,transparent:true,opacity:.13,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending}));s.rotation.y=Math.PI/2;s.position.set(0,4.1,-.4);spin.push(s)}
 if(t=='dock'||t=='bay'){b.cyl(M.dark,3.7,.25,0,.75,-.6,3.7,8);b.add(h.g,new T.TorusGeometry(3.1,.07,6,40),0,.92,-.6,Math.PI/2);
  for(const s of[-1,1]){b.box(M.hull,1.3,t=='bay'?6:3.6,7,s*4.9,t=='bay'?3.6:2.4,-.6).box(M.win,.1,.3,5.6,s*4.22,2.4,-.6).box(M.dark,.7,.7,6,s*4.9,t=='bay'?6.9:4.5,-.6)}
  if(t=='dock')b.box(M.mid,.5,7,.5,-4.9,5,-4.2).box(M.sig,.3,.3,.3,-4.9,8.7,-4.2).box(M.mid,5.4,.4,.4,-2.6,8.2,-4.2).box(M.dark,.12,2.6,.12,-.6,6.8,-4.2);
  else for(let i=0;i<4;i++)b.box(M.mid,9.6,.35,.35,0,6.6,-3.6+i*2).box(M.sig,.25,.2,.25,0,6.9,-3.6+i*2)}
 if(t=='depot'){for(const x of[-3.4,0,3.4])for(const z of[-3,0])for(let y=0;y<2+((x+z)%2?1:0);y++)b.box(R()<.35?h.p:R()<.5?M.hull:M.mid,2.9,1.3,2.4,x,1.35+y*1.4,z);for(const s of[-1,1])b.box(M.dark,.3,5.6,.3,s*5.2,3.3,-4.4).box(M.dark,.3,5.6,.3,s*5.2,3.3,1.6);b.box(M.mid,10.8,.4,.4,0,6,-4.4).box(M.mid,10.8,.4,.4,0,6,1.6)}
 const g=b.out();if(spin.length)g.add(...spin);return{g,scan:spin[0]}}

const droneGeo=(c,lead)=>{const k=new Kit,h=tint(c),s=lead?1.5:1;k.box(F.pale,.7*s,.42*s,1.1*s,0,0,0).box(F.dark,.5*s,.3*s,.4*s,0,.05,.65*s).box(h.g,.34*s,.045*s,.05,0,.1*s,.86*s).box(F.pale,.5*s,.1*s,.5*s,0,.23*s,-.1*s).box(h.p,.73*s,.05*s,.09*s,0,.185*s,.3*s).box(F.dark,.2*s,.12*s,.36*s,0,.22*s,-.45*s).box(h.g,.03*s,.03*s,.4*s,.36*s,0,.1*s).box(h.g,.03*s,.03*s,.4*s,-.36*s,0,.1*s);
 for(const x of[-1,1])for(const z of[-1,1])k.cyl(F.grey,.17*s,.3*s,x*.52*s,0,z*.42*s,.17*s,10).cyl(M.win,.1*s,.05,x*.52*s,-.18*s,z*.42*s,.1*s,8);
 if(lead)k.box(F.mid,.1,1.1,.1,0,.8,-.5).box(M.sig,.14,.14,.14,0,1.4,-.5);return k.out()};
/* an agent's ship shows its model. Fable: a long twin-boom cruiser, the most a charging cradle can hold. Opus: the four-rotor workhorse above. Sonnet and Haiku: a tiny courier.
   A subagent flies a small copy. `low` is the underside, where a crate hangs */
const CLASS={fable:{low:.35,sub:.53},opus:{low:.315,sub:.8},small:{low:.16,sub:.75}},classOf=m=>/fable|mythos/.test(m)?'fable':/sonnet|haiku/.test(m)?'small':'opus';
function agentGeo(cls,c,lead){if(cls=='opus')return droneGeo(c,lead);const k=new Kit,h=tint(c);
 if(cls=='fable'){slab(k,F.pale,[[-.5,-1],[-.5,.35],[-.16,1.12],[.16,1.12],[.5,.35],[.5,-1]],.36,0,-.12,0);slab(k,F.dark,[[-.4,-.9],[-.4,.3],[-.12,.92],[.12,.92],[.4,.3],[.4,-.9]],.24,0,-.35,0);
  k.box(F.dark,.3,.34,1.45,0,.4,-.27).box(F.pale,.22,.08,1,0,.6,-.4).box(F.pale,.28,.14,.34,0,.5,.3).box(M.win,.2,.05,.03,0,.52,.475).box(F.dark,1.4,.12,.3,0,.02,.12).box(F.dark,1.4,.12,.34,0,.02,-.62).cyl(F.dark,.035,.6,.06,.92,-.72,.015,6).box(M.sig,.07,.07,.07,.06,1.24,-.72);
  for(const x of[-1,1]){k.box(F.pale,.3,.14,1.3,x*.33,.26,-.3).box(F.pale,.28,.38,1.3,x*.8,-.05,-.24).box(F.dark,.2,.26,.28,x*.8,-.05,.54).box(h.g,.12,.05,.03,x*.8,-.02,.69).cyl(F.dark,.17,.34,x*.8,-.04,-1.03,.13,14,Math.PI/2).cyl(M.win,.1,.03,x*.8,-.04,-1.2,.1,12,Math.PI/2).box(F.dark,.05,.34,.44,x*.86,.28,-.86);
   for(let i=0;i<4;i++)k.box(F.dark,.3,.03,.05,x*.8,.145,.2-i*.12)}}
 else{slab(k,F.pale,[[-.21,-.42],[-.21,.1],[-.07,.5],[.07,.5],[.21,.1],[.21,-.42]],.2,0,-.1,0);k.box(F.dark,.2,.07,.6,0,-.125,-.05).box(F.dark,.15,.08,.2,0,.13,.14).box(M.win,.1,.03,.02,0,.13,.245).box(F.pale,1.24,.045,.25,0,.1,-.3).box(F.dark,.04,.18,.2,0,.2,-.36);
  for(const x of[-1,1])k.cyl(F.dark,.09,.42,x*.36,.01,-.32,.07,10,Math.PI/2).cyl(M.win,.05,.02,x*.36,.01,-.54,.05,8,Math.PI/2)}
 return k.out()}
/* lit in the colour of what the agent is doing, the same colours as the list on the left */
const statusGeo=(cls,lead)=>{const s=cls=='opus'&&lead?1.5:1,l=(cls=='fable'?[[.14,.04,.85,.8,.16,-.42],[.14,.04,.85,-.8,.16,-.42],[.04,.08,1.1,.95,-.02,-.24],[.04,.08,1.1,-.95,-.02,-.24],[.42,.04,.34,0,.26,.68]]
 :cls=='small'?[[.24,.04,.2,0,.115,-.06],[1.1,.03,.05,0,.13,-.2],[.03,.07,.4,.22,0,-.16],[.03,.07,.4,-.22,0,-.16]]:[[.44,.05,.42,0,.3,-.08],[.05,.09,.7,.365,.05,-.05],[.05,.09,.7,-.365,.05,-.05],[.4,.06,.05,0,.1,.87]]).map(([w,h,d,x,y,z])=>new T.BoxGeometry(w*s,h*s,d*s).translate(x*s,y*s,z*s));return T.BufferGeometryUtils.mergeBufferGeometries(l)};
const shipGeo=c=>{const k=new Kit,h=tint(c);k.box(F.hull,1.9,1.3,3,0,.2,1.6).box(M.win,1.4,.28,.1,0,.5,3.12).box(F.dark,1,1,4.4,0,0,-1.4);for(const s of[-1,1])k.box(h.p,1.2,1.1,1.7,s*1.1,0,-.6).box(F.mid,1.2,1.1,1.7,s*1.1,0,-2.5).cyl(F.dark,.55,1.3,s*.9,0,-4.1,.4,14,Math.PI/2).cyl(h.g,.36,.1,s*.9,0,-4.8,.36,14,Math.PI/2);const g=k.out();g.scale.setScalar(.85);return g};

/* ---------- camera: drag moves, wheel zooms, right-drag turns. `follow` keeps it on one drone ---------- */
let follow=null;
const view={x:0,z:2,y:0,d:172,yaw:.38,pit:.62},goal={...view}; let home;
const wide=()=>innerWidth>860;
function moveCam(dt){const k=1-Math.exp(-dt*3.6);if(follow){const p=follow.g.position;goal.x=p.x;goal.y=p.y;goal.z=p.z}
 for(const i in view)view[i]+=(goal[i]-view[i])*k;const c=Math.cos(view.pit)*view.d;
 cam.position.set(view.x+Math.sin(view.yaw)*c,view.y+Math.sin(view.pit)*view.d,view.z+Math.cos(view.yaw)*c);cam.lookAt(view.x,view.y,view.z)}
const zoom=f=>goal.d=Math.max(11,Math.min(380,goal.d*f));
const pan=(dx,dy)=>{follow=null;const s=view.d*.62/innerHeight,c=Math.cos(view.yaw),n=Math.sin(view.yaw);dy/=Math.sin(view.pit);goal.x=Math.max(-110,Math.min(110,goal.x-(dx*c+dy*n)*s));goal.z=Math.max(-70,Math.min(70,goal.z-(dy*c-dx*n)*s))};
const pt=new Map;let moved=0,pinch=0;const ray=new T.Raycaster;
cv.oncontextmenu=e=>e.preventDefault();
cv.onpointerdown=e=>{cv.setPointerCapture(e.pointerId);pt.set(e.pointerId,[e.clientX,e.clientY]);if(pt.size==1)moved=0;else moved=99;pinch=0};
const slack=e=>e.pointerType=='touch'?14:6; /* a thumb is never quite still */
cv.onpointermove=e=>{const o=pt.get(e.pointerId);if(!o)return;const dx=e.clientX-o[0],dy=e.clientY-o[1];pt.set(e.pointerId,[e.clientX,e.clientY]);moved+=Math.abs(dx)+Math.abs(dy);
 if(pt.size==2){const[a,b]=[...pt.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]);if(pinch)zoom(pinch/d);pinch=d;goal.yaw-=dx*.002;return}
 if(moved<slack(e)-1)return;if(e.buttons==2||e.shiftKey){goal.yaw-=dx*.005;goal.pit=Math.max(.2,Math.min(1.35,goal.pit+dy*.004))}else pan(dx,dy)};
cv.onpointerup=e=>{pt.delete(e.pointerId);if(moved<slack(e))pick(e)};cv.onpointercancel=e=>pt.delete(e.pointerId);
cv.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(Math.max(-60,Math.min(60,e.deltaY))*.0035))},{passive:false});
addEventListener('keydown',e=>{if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)||document.querySelector('dialog[open]'))return;const k=e.key.toLowerCase();
 if(k=='escape')overview();if(k=='w'||k=='arrowup')pan(0,70);if(k=='s'||k=='arrowdown')pan(0,-70);if(k=='a'||k=='arrowleft')pan(70,0);if(k=='d'||k=='arrowright')pan(-70,0);if(k=='q')goal.yaw-=.25;if(k=='e')goal.yaw+=.25;if(k=='+'||k=='=')zoom(.8);if(k=='-')zoom(1.25)});

/* sound: a slow original drone that thickens as more agents work */
let au;$('bs').onclick=()=>{const A=window.AudioContext||window.webkitAudioContext;if(!au){const x=new A,g=x.createGain(),f=x.createBiquadFilter(),dl=x.createDelay(2),fb=x.createGain();g.gain.value=0;f.type='lowpass';f.frequency.value=500;dl.delayTime.value=.9;fb.gain.value=.62;f.connect(g);f.connect(dl);dl.connect(fb);fb.connect(dl);dl.connect(g);g.connect(x.destination);
  [55,55.25,82.4,110.3].forEach((q,i)=>{const o=x.createOscillator(),v=x.createGain(),l=x.createOscillator(),lg=x.createGain();o.type=i<2?'sawtooth':'triangle';o.frequency.value=q;v.gain.value=.07;l.frequency.value=.03+i*.017;lg.gain.value=.045;l.connect(lg).connect(v.gain);o.connect(v).connect(f);o.start();l.start()});
  au={x,g,f,on:false};const N=[220,261.6,329.6,392,440,523.3,659.3];(function sing(){const w=st.agents.filter(busy).length;if(au.on){f.frequency.linearRampToValueAtTime(300+w*70,x.currentTime+3);const o=x.createOscillator(),v=x.createGain(),t=x.currentTime;o.type='sine';o.frequency.value=N[R()*N.length|0]*(R()<.3?.5:1);v.gain.setValueAtTime(0,t);v.gain.linearRampToValueAtTime(.09,t+1.4);v.gain.exponentialRampToValueAtTime(.0005,t+6);o.connect(v);v.connect(g);v.connect(dl);o.start();o.stop(t+6.2)}setTimeout(sing,Math.max(1300,6500-w*420)*(0.7+R()*.6))})()}
 au.on=!au.on;au.x.resume();au.g.gain.setTargetAtTime(au.on?.55:0,au.x.currentTime,.8);$('bs').setAttribute('aria-pressed',au.on)};

