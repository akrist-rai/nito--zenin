const rng=s=>()=>(s=(s*16807)%2147483647)/2147483647;
const BLUE='#0B4FD9',INK='#141414',PAPER='#F0EDE3',RED='#D7353F',GREEN='#14873F',MARK='#DDEB3A';
function fit(c){const r=c.getBoundingClientRect(),d=Math.min(2,devicePixelRatio||1);c.width=Math.max(1,Math.round(r.width*d));c.height=Math.max(1,Math.round(r.height*d));const g=c.getContext('2d');g.setTransform(d,0,0,d,0,0);return{g,w:r.width,h:r.height}}
function grain(g,w,h,n,dark,light){const r=rng(99);for(let i=0;i<w*h*n;i++){g.fillStyle=r()<.5?dark:light;g.fillRect(r()*w,r()*h,1.1,1.1)}}

/* ---- the dive: an interchange under deep water, traffic as lit squares ---- */
function dive(canvas,opt){
 let g,W,H,bg,paths,cars,mx=-999,my=-999,cell,glow,visible=true,t0=0;
 const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const bez=(p,t)=>{const u=1-t;return[0,1].map(i=>u*u*u*p[0][i]+3*u*u*t*p[1][i]+3*u*t*t*p[2][i]+t*t*t*p[3][i])};
 function build(){
  ({g,w:W,h:H}=fit(canvas));const o=opt?opt(W,H):null,S=o?o.s:Math.min(W*.76,H*.4),cx=o?o.x:W/2,cy=o?o.y:H*.39,P=(x,y)=>{const a=-.32;return[cx+(x*Math.cos(a)-y*Math.sin(a))*S,cy+(x*Math.sin(a)+y*Math.cos(a))*S]};
  const raw=[[[-.62,.03],[-.2,.03],[.2,.03],[.62,.03]],[[.62,-.05],[.2,-.05],[-.2,-.05],[-.62,-.05]],[[.04,-.66],[.04,-.2],[.04,.2],[.04,.66]],[[-.04,.66],[-.04,.2],[-.04,-.2],[-.04,-.66]]];
  for(const [sx,sy] of [[1,1],[-1,1],[-1,-1],[1,-1]]){
   raw.push([[.04*sx,.12*sy],[.04*sx,.42*sy],[.42*sx,.42*sy],[.3*sx,.18*sy]],[[.3*sx,.18*sy],[.23*sx,.05*sy],[.14*sx,.04*sy],[.04*sx,.04*sy]]);
   raw.push([[.04*sx,.56*sy],[.08*sx,.22*sy],[.22*sx,.08*sy],[.56*sx,.04*sy]]);
  }
  paths=raw.map(p=>p.map(q=>P(...q)));
  cell=Math.max(5,Math.round(S/88));
  bg=document.createElement('canvas');bg.width=canvas.width;bg.height=canvas.height;const k=bg.getContext('2d');k.scale(canvas.width/W,canvas.height/H);
  const sea=k.createLinearGradient(0,0,0,H);sea.addColorStop(0,'#155F86');sea.addColorStop(.35,'#093F66');sea.addColorStop(.75,'#051E38');sea.addColorStop(1,'#020B16');k.fillStyle=sea;k.fillRect(0,0,W,H);
  const r=rng(31);
  for(let i=0;i<110;i++){const y=r()*r()*H*.17,x=r()*W,rw=20+r()*90;const gr=k.createRadialGradient(0,0,0,0,0,1);gr.addColorStop(0,'rgba(170,215,235,'+(.22*(1-y/(H*.17)))+')');gr.addColorStop(1,'rgba(170,215,235,0)');k.save();k.translate(x,y);k.rotate(-.2);k.scale(rw,rw*.16);k.fillStyle=gr;k.beginPath();k.arc(0,0,1,0,7);k.fill();k.restore()}
  k.lineCap='round';k.strokeStyle='#041527';k.globalAlpha=.93;
  paths.forEach((p,i)=>{k.lineWidth=S*(i<4?.062:.034);k.beginPath();k.moveTo(...p[0]);k.bezierCurveTo(...p[1],...p[2],...p[3]);k.stroke()});
  k.globalAlpha=1;grain(k,W,H,.09,'rgba(0,0,0,.22)','rgba(190,220,255,.07)');
  glow=document.createElement('canvas');glow.width=glow.height=40;const q=glow.getContext('2d'),gr=q.createRadialGradient(20,20,2,20,20,20);gr.addColorStop(0,'rgba(215,238,255,.55)');gr.addColorStop(1,'rgba(215,238,255,0)');q.fillStyle=gr;q.fillRect(0,0,40,40);
  const c=rng(7);cars=[];
  paths.forEach((p,i)=>{const n=i<4?11:3;for(let j=0;j<n;j++){const head=(j+c())/n,off=(c()-.5)*S*(i<4?.05:.03),len=2+(c()*6|0);for(let s=0;s<len;s++)cars.push({p,t:(head+s*.011)%1,off:off+(c()<.3?cell:0),v:(i<4?.028:.045)*(.85+(j%3)*.15),ph:c()*9,dx:0,dy:0})}});
 }
 function draw(now){
  g.drawImage(bg,0,0,W,H);
  for(const c of cars){
   const a=bez(c.p,c.t),b=bez(c.p,Math.min(1,c.t+.01)),L=Math.hypot(b[0]-a[0],b[1]-a[1])||1;
   let x=a[0]-(b[1]-a[1])/L*c.off, y=a[1]+(b[0]-a[0])/L*c.off;
   const ex=x-mx,ey=y-my,d=Math.hypot(ex,ey),push=d<90?(90-d)*.7:0;c.dx+=(ex/(d||1)*push-c.dx)*.12;c.dy+=(ey/(d||1)*push-c.dy)*.12;
   x=Math.round((x+c.dx)/cell)*cell;y=Math.round((y+c.dy)/cell)*cell;
   const fade=Math.min(1,c.t*9,(1-c.t)*9),tw=.72+.28*Math.sin(now/340+c.ph);
   g.globalAlpha=fade*tw*.7;g.drawImage(glow,x-cell*1.6,y-cell*1.6,cell*3.6,cell*3.6);
   g.globalAlpha=fade*tw;g.fillStyle='#F4FBFF';g.fillRect(x,y,cell*.66,cell*.66);
  }
  g.globalAlpha=1;
 }
 canvas.addEventListener('pointermove',e=>{const r=canvas.getBoundingClientRect();mx=e.clientX-r.left;my=e.clientY-r.top});
 canvas.addEventListener('pointerleave',()=>mx=my=-999);
 const io=new IntersectionObserver(e=>visible=e[0].isIntersecting);io.observe(canvas);let raf=0;
 build();draw(0);let pw=W,to;const onSize=()=>{clearTimeout(to);to=setTimeout(()=>{if(canvas.getBoundingClientRect().width!==pw){build();pw=W;draw(0)}},160)};addEventListener('resize',onSize);
 let api={paused:still,toggle(){this.paused=!this.paused;return this.paused},destroy(){cancelAnimationFrame(raf);io.disconnect();removeEventListener('resize',onSize);clearTimeout(to)}};
 (function run(now){const dt=Math.min(.05,((now||0)-t0)/1000||0);t0=now||0;if(visible&&!api.paused){for(const c of cars)c.t=(c.t+c.v*dt*2)%1;draw(t0)}else if(visible&&api.paused&&mx>-999)draw(0);raf=requestAnimationFrame(run)})();
 return api;
}

/* ---- riso city ---- */
function riso(c){
 const {g,w,h}=fit(c),r=rng(4);g.fillStyle='#DCD8CF';g.fillRect(0,0,w,h);
 const fs=Math.max(17,Math.min(w/27,38));g.font=`500 ${fs}px "NL Grot", sans-serif`;g.textBaseline='top';
 [['ONE CITY, MANY ROUTES',.05,.36],['TAKE THE LONG WAY',.57,.31]].forEach(([s,x,y])=>{
  if(w<700){y=x>.3?.64:.30;x=.05}
  for(let i=0;i<(w<700?7:11);i++){g.globalAlpha=i<3?.25+i*.2:.85;g.fillStyle=RED;g.fillText(s,w*x,h*y+i*fs*.98)}});
 g.globalAlpha=1;
 function tower(base,apex,cols,rows){ // base: two points at the edge, apex: two points toward the sky
  const L=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  const q=(u,v)=>L(L(base[0],base[1],u),L(apex[0],apex[1],u),v);
  const poly=pts=>{g.beginPath();pts.forEach((p,i)=>g[i?'lineTo':'moveTo'](p[0]*w,p[1]*h));g.closePath()};
  g.fillStyle=BLUE;poly([q(0,0),q(1,0),q(1,1),q(0,1)]);g.fill();
  g.save();poly([q(0,0),q(1,0),q(1,1),q(0,1)]);g.clip();
  g.strokeStyle='rgba(220,230,255,.55)';g.lineWidth=1;
  for(let j=0;j<rows;j++){const v=1-Math.pow(1-j/rows,1.6);g.beginPath();g.moveTo(...q(0,v).map((n,i)=>n*(i?h:w)));g.lineTo(...q(1,v).map((n,i)=>n*(i?h:w)));g.stroke()}
  for(let i=1;i<cols;i++){g.lineWidth=i%4?.7:3;g.strokeStyle=i%4?'rgba(220,230,255,.35)':'rgba(5,30,110,.8)';g.beginPath();g.moveTo(...q(i/cols,0).map((n,i)=>n*(i?h:w)));g.lineTo(...q(i/cols,1).map((n,i)=>n*(i?h:w)));g.stroke()}
  g.fillStyle='rgba(3,22,90,.35)';poly([q(.55,0),q(1,0),q(1,1),q(.55,1)]);g.fill();g.restore();
 }
 tower([[-.06,.52],[.2,-.08]],[[.24,.47],[.31,.30]],12,34);
 tower([[.80,-.08],[1.08,.50]],[[.69,.36],[.77,.55]],12,34);
 tower([[.26,1.06],[.74,1.06]],[[.49,.40],[.51,.40]],16,40);
 // the flyover
 g.lineCap='butt';const road=()=>{g.beginPath();g.moveTo(-20,h*.72);g.bezierCurveTo(w*.25,h*.62,w*.62,h*.98,w+20,h*.66)};
 road();g.strokeStyle='#DCD8CF';g.lineWidth=h*.11;g.stroke();road();g.strokeStyle=BLUE;g.lineWidth=h*.085;g.stroke();
 road();g.strokeStyle='#DCD8CF';g.lineWidth=3;g.setLineDash([16,14]);g.stroke();g.setLineDash([]);
 grain(g,w,h,.16,'rgba(20,20,40,.13)','rgba(255,255,255,.4)');
}

/* ---- pixel auto-rickshaw with a blue contour ---- */
function rickshaw(c){
 const {g,w,h}=fit(c),N=84,M=60,m=document.createElement('canvas');m.width=N;m.height=M;const k=m.getContext('2d');
 const poly=(p)=>{k.beginPath();for(let i=0;i<p.length;i+=2)k[i?'lineTo':'moveTo'](p[i],p[i+1]);k.closePath();k.fill()};
 const circ=(x,y,r)=>{k.beginPath();k.arc(x,y,r,0,7);k.fill()};
 k.beginPath();k.moveTo(10,44);k.lineTo(10,22);k.quadraticCurveTo(11,8,30,8);k.lineTo(48,9);k.quadraticCurveTo(60,11,63,24);k.lineTo(73,32);k.quadraticCurveTo(77,36,75,44);k.closePath();k.fill();circ(23,46,9);circ(68,48,6.5);
 k.globalCompositeOperation='destination-out';poly([17,21,21,14,30,14,30,30,17,30]);poly([35,14,50,14,52,36,35,36]);poly([55,15,59,20,61,28,56,28]);circ(23,46,3.5);circ(68,48,2.5);k.globalCompositeOperation='source-over';
 poly([37,36,39,23,46,23,50,36]);circ(43,19,3.5);
 const px=k.getImageData(0,0,N,M).data,on=(x,y)=>x>=0&&y>=0&&x<N&&y<M&&px[(y*N+x)*4+3]>110;
 const s=Math.min(w/(N+6),h/(M+6)),ox=(w-N*s)/2,oy=(h-M*s)/2,r=rng(17);g.clearRect(0,0,w,h);g.fillStyle=INK;
 for(let y=0;y<M;y++)for(let x=0;x<N;x++)if(on(x,y)&&r()>.07)g.fillRect(ox+x*s,oy+y*s,s+.5,s+.5);
 const edge=(dx,dy,col)=>{g.strokeStyle=col;g.lineWidth=Math.max(1.4,s*.28);g.beginPath();
  for(let y=-1;y<=M;y++)for(let x=-1;x<=N;x++){const a=on(x,y),X=ox+(x+dx)*s,Y=oy+(y+dy)*s;
   if(a!==on(x+1,y)){g.moveTo(X+s,Y);g.lineTo(X+s,Y+s)}if(a!==on(x,y+1)){g.moveTo(X,Y+s);g.lineTo(X+s,Y+s)}}g.stroke()};
 edge(-3,-2,'#2F6BE0');
}

/* ---- hatched district ---- */
function district(c){
 const {g,w,h}=fit(c),u=Math.min(w/100,h/120),ox=(w-100*u)/2,oy=(h-120*u)/2;g.clearRect(0,0,w,h);
 const poly=p=>{g.beginPath();for(let i=0;i<p.length;i+=2)g[i?'lineTo':'moveTo'](ox+p[i]*u,oy+p[i+1]*u);g.closePath()};
 const blocks=[[6,6,38,4,37,22,8,24],[46,4,60,3,59,20,45,22],[66,8,92,12,90,30,64,24],[8,30,36,28,28,50,4,47],[44,28,58,27,54,48,36,50],[64,31,94,37,92,56,59,50],[4,54,26,56,22,78,6,74],[34,57,52,55,48,80,29,79],[58,56,92,63,86,84,55,80],[8,82,22,85,26,108,12,104],[29,86,47,87,50,114,34,112],[55,87,84,91,74,112,57,116]];
 blocks.forEach((b,i)=>{poly(b);if(i===4){g.fillStyle=INK;g.fill();return}g.save();g.clip();g.strokeStyle=RED;g.lineWidth=u*.75;g.beginPath();for(let k=-150;k<250;k+=1.8){g.moveTo(ox+k*u,oy);g.lineTo(ox+(k+120)*u,oy+120*u)}g.stroke();g.restore()});
 const label=(t,x,y,a,col)=>{g.save();g.translate(ox+x*u,oy+y*u);g.rotate(a);g.fillStyle=col||INK;g.font=`700 ${Math.max(8,u*2.5)}px "NL Grot",sans-serif`;g.textAlign='center';g.textBaseline='middle';g.fillText(t,0,0);g.restore()};
 label('STATION ROAD',26,25.8,-.05);label('RING ROAD',76,30.6,.19);label('OLD BRIDGE ST',31,40,-1.19);label('MARKET LANE',43,52.8,-.08);label('CANAL ROAD',72,59,.18);label('TEMPLE ST',26,81.8,.1);
 label('JUNCTION',46.5,39,-.05,PAPER);
}

/* ---- tree rings: minutes from a junction ---- */
function rings(c){
 const {g,w,h}=fit(c),u=Math.min(w,h)/118,cx=w/2,cy=h/2,r=rng(12);g.clearRect(0,0,w,h);
 const blob=a=>1+.2*Math.sin(2*a+1)+.13*Math.sin(3*a+.4)+.06*Math.sin(5*a);
 const ring=(x,y,R,sq)=>{g.beginPath();for(let i=0;i<=160;i++){const a=i/160*6.2832,q=R*blob(a*sq)*(1+(r()-.5)*.018);g[i?'lineTo':'moveTo'](x+Math.cos(a)*q*u,y+Math.sin(a)*q*u)}g.closePath()};
 g.fillStyle=GREEN;ring(cx,cy,40,1);g.fill();g.fillStyle=PAPER;ring(cx,cy,36.5,1);g.fill();
 g.strokeStyle=GREEN;for(let R=34;R>2;R-=1.55){g.lineWidth=u*(R%7<1.6?.85:.34);ring(cx,cy,R,1);g.stroke()}
 for(const [dx,dy] of [[-17,-19],[21,13]]){g.fillStyle=PAPER;ring(cx+dx*u,cy+dy*u,7.5,1);g.fill();for(let R=7;R>1;R-=1.4){g.lineWidth=u*.34;ring(cx+dx*u,cy+dy*u,R,1);g.stroke()}}
}

/* ---- the empty road photograph, drawn ---- */
function road(c){
 const {g,w,h}=fit(c),hz=h*.62;const sky=g.createLinearGradient(0,0,0,hz);sky.addColorStop(0,'#D8DCDD');sky.addColorStop(1,'#F4F1E6');g.fillStyle=sky;g.fillRect(0,0,w,h);
 const fl=g.createLinearGradient(0,hz,0,h);fl.addColorStop(0,'#9BBE97');fl.addColorStop(1,'#3D7F68');g.fillStyle=fl;g.fillRect(0,hz,w,h-hz);
 const r=rng(5);g.fillStyle='rgba(70,105,85,.55)';for(let i=0;i<260;i++){const x=r()*w,s=2+r()*r()*13;if(x>w*.3&&x<w*.72&&s>7)continue;g.beginPath();g.ellipse(x,hz-s*.4,s*.8,s,0,0,7);g.fill()}
 g.fillStyle='#5E6E72';g.beginPath();g.moveTo(w*.56,hz);g.lineTo(w*.58,hz);g.lineTo(w*.66,h);g.lineTo(w*.08,h);g.fill();
 g.strokeStyle='#E9E6D8';g.lineWidth=3;g.setLineDash([3,6,8,10,16,16,26,20]);g.beginPath();g.moveTo(w*.57,hz);g.lineTo(w*.37,h);g.stroke();g.setLineDash([]);
 g.fillStyle=BLUE;g.fillRect(w*.33,h*.77,w*.09,h*.07);g.fillStyle='#DCEBFF';g.fillRect(w*.34,h*.785,w*.07,h*.022);g.fillStyle=INK;g.fillRect(w*.34,h*.84,w*.018,h*.015);g.fillRect(w*.392,h*.84,w*.018,h*.015);
 grain(g,w,h,.12,'rgba(0,40,30,.12)','rgba(255,255,255,.28)');
}

/* contour lines under hatching */
function contour(c){const {g,w,h}=fit(c);g.fillStyle=PAPER;g.fillRect(0,0,w,h);const r=rng(6);
 const peaks=[[.62,.45,1],[.84,.25,.7],[.4,.72,.6],[.95,.8,.6],[.12,.2,.5]].map(p=>[p[0]*w,p[1]*h,p[2]]);
 const R=Math.min(w,h)*.3,f=(x,y)=>peaks.reduce((s,p)=>s+p[2]*Math.exp(-((x-p[0])**2+(y-p[1])**2)/(R*R)),0)+.05*Math.sin(x/37)+.05*Math.cos(y/29);
 g.save();g.beginPath();g.moveTo(w*.3,h);g.lineTo(w*.74,0);g.lineTo(w*.74,h);g.closePath();g.clip();g.fillStyle='#8a877b';for(let x=0;x<w;x+=9)g.fillRect(x,0,4,h);g.restore();
 g.strokeStyle='#2f4032';g.lineWidth=1.6;const s=7;g.beginPath();
 for(let y=0;y<h;y+=s)for(let x=0;x<w;x+=s){const v=[f(x,y),f(x+s,y),f(x+s,y+s),f(x,y+s)],P=[[x,y],[x+s,y],[x+s,y+s],[x,y+s]];
  for(let L=.14;L<2;L+=.11){const hit=[];for(let i=0;i<4;i++){const a=v[i],b=v[(i+1)%4];if((a<L)!==(b<L)){const t=(L-a)/(b-a),p=P[i],q=P[(i+1)%4];hit.push([p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t])}}
   if(hit.length>1){g.moveTo(...hit[0]);g.lineTo(...hit[1])}}}
 g.stroke();grain(g,w,h,.05,'rgba(0,0,0,.12)','rgba(255,255,255,.5)')}
/* a word built from lit squares */
function word(c,text){const {g,w,h}=fit(c);const bg=g.createLinearGradient(0,0,0,h);bg.addColorStop(0,'#155F86');bg.addColorStop(1,'#04182E');g.fillStyle=bg;g.fillRect(0,0,w,h);
 const m=document.createElement('canvas');m.width=Math.ceil(w);m.height=Math.ceil(h);const k=m.getContext('2d');k.textAlign='center';k.textBaseline='middle';
 k.font=`700 ${Math.min(h*.5,w/(text.length*.72))}px "NL Grot",sans-serif`;k.fillText(text,w*(w<700?.5:.6),h*(w<700?.36:.4));
 const px=k.getImageData(0,0,m.width,m.height).data,r=rng(3),s=Math.max(6,Math.round(w/130));grain(g,w,h,.08,'rgba(0,0,0,.2)','rgba(190,220,255,.08)');
 g.shadowColor='#cfe8ff';g.shadowBlur=9;g.fillStyle='#F4FBFF';
 for(let y=0;y<h;y+=s)for(let x=0;x<w;x+=s){const i=((y+s/2|0)*m.width+(x+s/2|0))*4+3;if(px[i]>128&&r()>.12)g.fillRect(x+(r()<.08?s:0),y,s*.62,s*.62);else if(r()<.004)g.fillRect(x,y,s*.62,s*.62)}g.shadowBlur=0}

export { fit, rng, grain, dive, riso, rickshaw, district, rings, road, contour, word };
