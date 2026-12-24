// Shaders that draw solid things like a two-ink print: three flat tones by the side the sun is on, hard shadows, and a fade into the paper.
import * as THREE from 'three';
import { PAPER, WHITE } from './paint.js';

export const rgb = (c) => new THREE.Color().setStyle(c, THREE.LinearSRGBColorSpace);
export const SHADE = [0.52, 0.35]; // where the shadow of one metre of height falls, east and north

// At night everything is dim and blue, and only what is lit keeps its colour.
const DUSK = 'uniform float night; vec3 dusk(vec3 c){return c*mix(vec3(1.),vec3(.2,.24,.42),night);}';
const FOG = DUSK + 'uniform vec3 haze; uniform float near,end; varying float far; vec3 fog(vec3 c){return mix(c,haze,smoothstep(near,end,far));}';
// A building that stands in the line of sight from the camera to the driver is cut down to its first metres. m: middle, reach and height.
const CUT = 'uniform vec2 eye,car; uniform float up; float cut(vec4 m){vec2 a=car+(car-eye)*.1-eye;float l=max(length(a),1.),t=clamp(dot(m.xy-eye,a)/(l*l),0.,1.),side=1.-smoothstep(m.z*.7,m.z,distance(m.xy,eye+a*t));return mix(1.,.1,side*smoothstep(-3.,1.,m.w-up*(1.-min(1.,t+max(m.z-9.,0.)*.7/l))));}';
// Blocks of the city that stand there in detail are taken out of the plain ones. done: which blocks, over and over every 64.
const OUT = '\n#ifdef FAR\nuniform sampler2D done;\n#endif\n', GONE = '\n#ifdef FAR\nif(texelFetch(done,ivec2(mod(floor(middle.xy/64.),64.)),0).r>.5)gl_Position=vec4(2.,2.,2.,1.);\n#endif\n';
// The front of a building. Every pattern is worked out from metres, and turns into its average where it is too small to see.
const FRONT = `${FOG} uniform float small; uniform vec3 sun; varying vec4 o,s; varying vec3 n,c,t; varying float k;
float hash(float a,float b,float d){return fract(sin(dot(vec3(a,b,d),vec3(127.1,311.7,74.7)))*43758.5453);}
float gap(float f,float w,float a,float b){return mix(smoothstep(a-w,a+w,f)*(1.-smoothstep(b-w,b+w,f)),b-a,smoothstep(.3,.8,w));}
vec3 sign_(float r){return r<.2?vec3(.79,.19,.17):r<.4?vec3(.12,.31,.62):r<.55?vec3(.12,.48,.3):r<.7?vec3(.95,.76,.19):r<.85?vec3(.91,.46,.17):vec3(.14,.15,.18);}
void main(){
  float l=dot(normalize(n),sun),st=floor(s.x+.5); vec3 p=c,lit=n.z>.5?vec3(1.):l>.28?vec3(1.):l>-.3?vec3(.9,.885,.91):vec3(.735,.735,.83);
  vec3 dim=dusk(lit);
  if(st>10.5){ // a monument: tall pointed arches, one on a wall about as wide as it is high
    float N=max(1.,floor(o.y/(o.z*.85)+.3)),x=abs(fract(o.x/o.y*N)-.5)*2.,y=o.w/o.z,wx=fwidth(o.x/o.y*N)*2.,rise=clamp((y-.42)/.3,0.,1.),open=.56*sqrt(1.-rise*rise)*(1.-.12*rise),frame=1.-smoothstep(.7-wx,.7+wx,x);
    p*=1.-.1*frame*step(y,.8)*step(.02,y); if(y<.72)p=mix(p,c*mix(.34,.5,y),1.-smoothstep(open-wx,open+wx,x)); p*=1.-.14*gap(y,fwidth(y),.86,.89);
    p=mix(p,p*vec3(1.,.8,.52)*(1.12-.55*y)/dim,night*.85); // lit from its foot at night
  }
  else if(st>9.5){p=mix(c,vec3(.45,.6,.8),gap(fract(o.x*2.),fwidth(o.x)*2.,0.,.1));}
  else if(st>8.5||st<.5||k<.5){}
  else if(st>4.5&&st<5.5&&o.z<.01){float q=(o.x+o.y)*.8;p=c*(1.-.1*gap(fract(q),fwidth(q)*.75,0.,.5));}
  else{
    float F=floor(s.y+.001),fh=o.z/s.y,y=o.w/fh,fi=floor(y),fy=fract(y),wy=fwidth(y)*.75,bay=st<1.5?3.2:st<2.5?3.6:st<4.5?1.6:st<5.5?8.:st<6.5?3.2:st<7.5?4.:.9,N=max(1.,floor(o.y/bay+.5)),x=o.x/o.y*N,xi=floor(x),fx=fract(x),wx=fwidth(x)*.75,far_=smoothstep(.3,.8,max(wx,wy)),r=mix(hash(xi,fi,s.z*91.),.5,far_);
    vec3 bulb=mix(vec3(1.,.72,.36),vec3(1.,.92,.72),fract(r*7.))/dim; float on=night*mix(step(r,st<2.5?.46:.6),st<2.5?.46:.6,far_);
    vec3 glass=mix(mix(vec3(.24,.3,.36),vec3(.42,.52,.58),r),bulb,on); bool top=y>=F&&s.y>F+.002;
    if(top||o.y<1.2){p=mix(c,t,top?gap(fract(y),wy,0.,.04):0.);}
    else if(st<1.5){
      if(fi>.5)p*=1.-.16*gap(fy,wy,0.,.05);
      p=mix(p,mix(c,vec3(1.),.45),gap(fx,wx,.2,.8)*gap(fy,wy,.77,.83)); p*=1.-.26*gap(fx,wx,.2,.8)*gap(fy,wy,.71,.77);
      if(fi<.5&&r<.34)p=mix(p,vec3(.42,.27,.18),gap(fx,wx,.32,.68)*gap(fy,wy,0.,.68));
      else if(r<.9||far_>.5){p=mix(p,vec3(.97,.95,.9),gap(fx,wx,.25,.75)*gap(fy,wy,.27,.7));p=mix(p,glass,gap(fx,wx,.29,.71)*gap(fy,wy,.31,.67)*(1.-.45*gap(fract(fy*16.),wy*16.,0.,.25)));}
      if(o.w<.45)p*=.74;
    }else if(st<2.5){
      bool b=mod(xi+floor(s.z*3.),3.)<.5; if(b)p=mix(p,t,.3); p=mix(p,vec3(.97,.95,.9),gap(fy,wy,0.,.05));
      if(b){p=mix(p,c*.5,gap(fx,wx,.05,.95)*gap(fy,wy,.05,.86));p=mix(p,glass,gap(fx,wx,.2,.8)*gap(fy,wy,.05,.72));p=mix(p,t,gap(fx,wx,.03,.97)*gap(fy,wy,.05,.34));}
      else{p=mix(p,vec3(.97,.95,.9),gap(fx,wx,.24,.76)*gap(fy,wy,.28,.76));p=mix(p,glass,gap(fx,wx,.28,.72)*gap(fy,wy,.32,.72)*(1.-gap(fx,wx,.48,.52)));}
    }else if(st<4.5){
      vec3 g=mix(vec3(.2,.38,.46),vec3(.5,.72,.78),.25+.45*o.w/max(o.z,12.)+(r-.5)*.5); g=mix(g,mix(bulb,vec3(.8,.93,1.)/dim,.5)*.85,on);
      p=st<3.5?mix(c,g,gap(fy,wy,.26,.82)*(1.-gap(fx,wx,0.,.08))):mix(mix(g,g*.7,gap(fy,wy,0.,.16)),vec3(.86,.9,.9),max(gap(fx,wx,0.,.05),gap(fy,wy,.16,.2))*.8);
    }else if(st<5.5){float q=o.x*1.7;p*=1.-.1*gap(fract(q),fwidth(q)*.75,0.,.5);if(o.w<4.4)p=mix(p,t*.9,gap(fx,wx,.3,.7)*step(o.w,min(4.2,o.z*.7))*step(r,.6));}
    else if(st<6.5){p=mix(p,vec3(.97,.95,.9),gap(fy,wy,0.,.06));p=mix(p,c*.42,gap(fx,wx,.1,.9)*gap(fy,wy,.34,.86));p=mix(p,t,gap(fx,wx,0.,.07)*.6);}
    else if(st<7.5){p=mix(p,vec3(.18,.55,.52),gap(fy,wy,0.,.1));p=mix(p,mix(glass,vec3(.5,.7,.74),.4),gap(fx,wx,.08,.92)*gap(fy,wy,.36,.76)*(1.-gap(fx,wx,.48,.52)));}
    else if(s.z>0.){p=mix(vec3(.96,.94,.88),vec3(.73,.2,.17),gap(fx,wx,0.,.5));}
    else{p=mix(c,vec3(.98,.93,.8),gap(fx,wx,0.,.22));p=mix(p,c*.4,gap(fx,wx,.42,.8)*gap(o.w/o.z,fwidth(o.w/o.z),.15,.62));p=mix(p,vec3(.97,.85,.5),gap(o.w/o.z,fwidth(o.w/o.z),.84,1.));}
    if(s.w>.5&&o.w<3.5&&!top){
      float m=max(1.,floor(o.y/3.4+.5)),q=o.x/o.y*m,qi=floor(q),qx=fract(q),wq=fwidth(q)*.75,wz=fwidth(o.w)*.75,a=hash(qi,3.,s.z*57.),open=gap(qx,wq,.06,.94)*gap(o.w,wz,.0,2.6); p=c*.93;
      vec3 in_=mix(vec3(.23,.18,.17),mix(sign_(hash(floor(qx*4.),floor(o.w*1.7),a)),vec3(.86,.78,.66),.45),.5*gap(fract(qx*4.),wq*4.,.14,.86)*gap(fract(o.w*1.7),wz*1.7,.2,.72));in_=mix(in_,vec3(1.,.86,.55),gap(o.w,wz,2.35,2.6)); in_=mix(in_,(in_*.75+vec3(.25,.18,.08))/dim,night);
      p=mix(p,a<.3?vec3(.62,.67,.7)*(1.-.16*gap(fract(o.w*5.),wz*5.,0.,.4)):in_,open); p=mix(p,sign_(hash(qi,8.,s.z*33.))*mix(vec3(1.),.95/dim,night),gap(qx,wq,.03,.97)*gap(o.w,wz,2.7,3.5));
    }
  }
  p=mix(p,c,small*mix(.72,.25,night)*smoothstep(.0,1.,st)*step(st,8.5));
  gl_FragColor=vec4(mix(p*dim,haze,smoothstep(near,end,far)*(1.-.45*smoothstep(25.,60.,o.w))),1.);}`;
const AT = `mat4 m=modelMatrix;
#ifdef USE_INSTANCING
m=m*instanceMatrix;
#endif
`;
const END = 'gl_Position=projectionMatrix*viewMatrix*p;';

export function print() {
  const v = (value) => ({ value });
  const u = { eye: v(new THREE.Vector2()), car: v(new THREE.Vector2()), haze: v(rgb(PAPER)), near: v(420), end: v(1300), sun: v(new THREE.Vector3(-0.62, -0.42, 0.66).normalize()), white: v(rgb(WHITE)), done: v(new THREE.DataTexture(new Uint8Array(4096), 64, 64, THREE.RedFormat)), up: v(60), small: v(0), blink: v(0), night: v(0), wet: v(0), time: v(0), high: v(0), size: v(900), mid: v(rgb(WHITE)), dark: v(rgb(WHITE)), tone: v(rgb(WHITE)) };
  u.done.value.needsUpdate = true;
  const material = (vertexShader, fragmentShader, more = {}) => new THREE.ShaderMaterial({ uniforms: { ...u, ...more.uniforms }, vertexShader, fragmentShader, side: THREE.DoubleSide, ...Object.fromEntries(Object.entries(more).filter(([k]) => k !== 'uniforms')) });
  // where shadows overlap they do not get darker
  const once = { transparent: true, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp };
  const dim = 'uniform float night; uniform vec3 tone; uniform float near,end; varying float far; void main(){gl_FragColor=vec4(mix(vec3(.13,.13,.2),tone,.3),.36*(1.-.45*night)*(1.-smoothstep(near,end,far)));}';
  // drawn first and mixed with the ground of the map, so that whatever stands on it covers it
  const flat_ = { blending: THREE.CustomBlending, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false };
  const glare = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, depthTest: false, depthWrite: false };
  const fall = `p.xy+=vec2(${SHADE})*p.z;p.z=.2;far=distance(p.xy,eye);${END}`;
  const kit = {
    uniforms: u,
    tones(c) { for (const k of ['mid', 'dark', 'tone']) u[k].value.copy(rgb(c[k])); },
    /** air: the colour of what is far away. */
    mood({ night, wet, air }) { u.night.value = night ? 1 : 0; u.wet.value = wet ? 1 : 0; u.haze.value.copy(rgb(air)); },
    /** Vehicles, trees and lamps: a colour for every corner. Below 0 it is the paint of the single vehicle, above 1 a lamp that flashes. */
    ...Object.fromEntries([['solid', u.night], ['toy', v(0)]].map(([name, night]) => [name, material(`attribute vec3 color; uniform float blink; varying float glow; float is(vec3 q){return step(distance(color,q),.02);} uniform vec2 eye; varying float far; varying vec3 n,c; void main(){${AT}vec4 p=m*vec4(position,1.);vec3 own=vec3(1.);
#ifdef USE_INSTANCING_COLOR
own=instanceColor;
#endif
glow=min(1.,step(1.5,color.r)+is(vec3(1.,.953,.769))+is(vec3(1.,.698,.243))+is(vec3(.788,.141,.114))+is(vec3(1.,.294,.227))+is(vec3(.22,.839,.42)));n=mat3(m)*normal;c=color.r<0.?own*-color.r:color.r>1.5?(color.g<.5?vec3(1.,.2,.16):vec3(.2,.45,1.))*(abs(color.b-blink)<.5?1.3:.42):color;far=distance(p.xy,eye);${END}}`,
      `${FOG} uniform vec3 sun; varying vec3 n,c; varying float glow; void main(){float l=dot(normalize(n),sun);vec3 s=l>.3?vec3(1.):l>-.25?vec3(.9,.885,.91):vec3(.735,.735,.83);gl_FragColor=vec4(fog(mix(dusk(c*s),c*1.2,glow*night)),1.);}`, { uniforms: { night } })])),
    solidShade: material(`uniform vec2 eye; varying float far; void main(){${AT}vec4 p=m*vec4(position,1.);${fall}}`, dim, once),
    /** Buildings. on: metres along the wall, its length, its height, metres up. look: what is drawn on it, floors, a number of its own, shops.
        far away they are plainer: those near the driver are drawn a second time in detail, and left out here. */
    ...Object.fromEntries([['', ''], ['Far', '#define FAR\n']].flatMap(([name, far]) => [
      [`wall${name}`, material(`${far}attribute vec4 on,look; attribute vec3 paint,trim; attribute vec4 middle; ${CUT}${OUT} varying vec4 o,s; varying vec3 n,c,t; varying float k,far; void main(){k=cut(middle);vec4 p=vec4(position,1.);p.z*=k;n=normal;o=on;s=look;c=paint;t=trim;far=distance(p.xy,eye);${END}${GONE}}`, FRONT, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })],
      [`wallShade${name}`, material(`${far}attribute vec4 middle; ${CUT}${OUT} varying float far; void main(){vec4 p=vec4(position,1.);p.z*=cut(middle);${fall}${GONE}}`, dim, once)],
      [`edge${name}`, material(`${far}attribute vec3 paint; attribute vec4 middle; ${CUT}${OUT} varying float far; varying vec3 c; void main(){vec4 p=vec4(position,1.);p.z*=cut(middle);c=paint;far=distance(p.xy,eye);${END}${GONE}}`, `${FOG} uniform float small; uniform vec3 tone; varying vec3 c; void main(){gl_FragColor=vec4(fog(mix(dusk(mix(c,c*.7+.3,smoothstep(120.,600.,far)*(1.-night))),tone*(1.-.45*night),small)),1.);}`)]
    ])),
    /** Boards with names, plain from behind. */
    board: (picture) => material(`attribute vec4 middle; ${CUT} varying vec2 at; varying float far,k,front; void main(){k=cut(middle);vec4 p=vec4(position,1.);p.z*=k;at=uv;front=dot(eye-p.xy,normal.xy);far=distance(p.xy,eye);${END}}`, `${FOG} uniform sampler2D picture; varying vec2 at; varying float k,front; void main(){if(k<.6)discard;gl_FragColor=vec4(fog(front>0.?texture2D(picture,at).rgb*(1.-.12*night):dusk(vec3(.42,.43,.46))),1.);}`, { uniforms: { picture: v(picture) }, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    /** The ground fades into the paper too. */
    paper: material(`varying vec2 at; void main(){vec4 p=modelMatrix*vec4(position,1.);at=p.xy;${END}}`, 'uniform vec2 eye; uniform vec3 haze; uniform float near,end; varying vec2 at; void main(){gl_FragColor=vec4(haze,smoothstep(near,end,distance(at,eye)));}', flat_),
    /** Paint on the road and kerbs, see roads.js. run: metres along. kind: 0 solid, 1 dashes, 2 kerb stones in two colours, 3 bars of a crossing. */
    ground: material(`attribute vec3 paint; attribute float run,kind; varying float r,k; varying vec3 c; void main(){vec4 p=vec4(position,1.);c=paint;r=run;k=kind;${END}}`,
      `${DUSK} varying float r,k; varying vec3 c; float part(float every,float share){float f=fract(r/every),w=fwidth(r)/every*.75;return mix(smoothstep(-w,w,f)*(1.-smoothstep(share-w,share+w,f)),share,smoothstep(.3,.8,w));}
      void main(){float a=1.;vec3 q=c;if(k>2.5)a=part(1.15,.5);else if(k>1.5)q=mix(vec3(.13,.13,.15),c,part(2.4,.5));else if(k>.5)a=part(7.5,.42);if(a<.02)discard;gl_FragColor=vec4(mix(q,dusk(q)*1.5,night),a);}`, flat_),
    /** The streets themselves: strips with round ends, of which only the edge is smooth. more: metres wider on each side. walks: with the footpath. small: the colour of small streets. aside: metres moved, for the shadow of a bridge. */
    street: ({ colour, small = colour, more = 0, walks = 0, aside = 0, strong = 1 }) => material(`attribute vec4 seg; attribute vec3 size; attribute vec4 ends; uniform float more,walks,aside; varying vec2 at,e; varying vec4 s; varying float w,rank; void main(){w=size.x+size.y*walks+more;e=ends.xz+ends.yw*walks+more;rank=size.z;s=seg;vec2 d=seg.zw-seg.xy;float l=length(d);d=l>0.?d/l:vec2(1.,0.);at=mix(seg.xy,seg.zw,position.x)+d*(position.x*2.-1.)*(w+.3)+vec2(-d.y,d.x)*position.y*(w+.3);vec4 p=vec4(at+vec2(${SHADE})*aside,.0,1.);${END}}`,
      DUSK + 'uniform float wet; uniform vec3 colour,little; uniform float strong; varying vec2 at,e; varying vec4 s; varying float w,rank; void main(){vec2 d=s.zw-s.xy,q=at-s.xy;float t=dot(q,d)/max(dot(d,d),.0001),m=distance(q,d*clamp(t,0.,1.))-(t<0.?e.x:t>1.?e.y:w),f=length(vec2(dFdx(at.x),dFdy(at.y)))*.6+.01,a=1.-smoothstep(-f,f,m);if(a<.02)discard;gl_FragColor=vec4(dusk((rank<1.5?little:colour)*mix(vec3(1.),vec3(.66,.7,.76),wet)),a*strong);}',
      { ...flat_, ...(strong < 1 && { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp }), uniforms: { colour: v(rgb(colour)), little: v(rgb(small)), more: v(more), walks: v(walks), aside: v(aside), strong: v(strong) } }),
    /** Light on the ground: a round pool if its length is below 0, otherwise a beam. */
    pool: material(`attribute vec4 at,hue; uniform vec2 eye; varying vec2 q; varying vec3 c; varying float far,round_; void main(){float l=abs(at.w);round_=step(at.w,0.);vec2 k=vec2(round_>.5?(position.x*2.-1.)*l:position.x*l,position.y*(round_>.5?l:l*.24+1.2));q=vec2(position.x,position.y);vec4 p=vec4(at.xy+vec2(cos(at.z)*k.x-sin(at.z)*k.y,sin(at.z)*k.x+cos(at.z)*k.y),0.,1.);c=hue.rgb*hue.a;far=distance(p.xy,eye);${END}}`,
      'uniform float near,end,wet; varying vec2 q; varying vec3 c; varying float far,round_; void main(){float r=length(vec2(q.x*2.-1.,q.y)),a=round_>.5?pow(max(0.,1.-r),1.6):smoothstep(0.,.05,q.x)*pow(1.-q.x,1.4)*exp(-pow(q.y/(.16+.7*q.x),2.)*2.6);gl_FragColor=vec4(c*a*(1.+.35*wet)*(1.-smoothstep(near,end,far)),0.);}', glare),
    /** The shine around a lamp, always turned to the camera. */
    halo: material(`attribute vec4 hue; uniform vec2 eye; uniform float high,size; varying vec3 c; varying float far; void main(){vec4 p=vec4(position,1.);c=hue.rgb;far=distance(position,vec3(eye,high));gl_PointSize=min(190.,hue.a*size/max(far,1.));${END}}`,
      'uniform float near,end; varying vec3 c; varying float far; void main(){float r=length(gl_PointCoord-.5)*2.,a=pow(max(0.,1.-r),2.4);gl_FragColor=vec4(c*a*.8*(1.-smoothstep(near,end,far)),0.);}', { ...glare, depthTest: true }),
    /** Stars far behind everything. */
    star: material(`attribute float size; uniform vec2 eye; uniform float high; varying float s; void main(){s=size;vec4 p=vec4(vec3(eye,high)+position*3000.,1.);${END}gl_Position.z=gl_Position.w*.9999;gl_PointSize=size;}`,
      'varying float s; void main(){float r=length(gl_PointCoord-.5)*2.;if(s>9.){if(r>1.||length(gl_PointCoord-vec2(.72,.36))<.42)discard;gl_FragColor=vec4(.98,.94,.78,1.);}else gl_FragColor=vec4(vec3(.78,.83,1.)*(.45+.2*s),1.);}', { depthTest: false, depthWrite: false }),
    /** Rain: position is where a drop is in a box around the camera, from 0 to 1. */
    drop: material(`attribute float tip; uniform vec2 eye; uniform float high,time; varying float a; void main(){vec3 b=vec3(46.,46.,26.),e=vec3(eye,high),w=vec3(3.,1.4,-19.),q=mod(position*b+w*time-e,b)-b*.5;a=(1.-smoothstep(12.,23.,length(q.xy)))*(tip>.5?.08:.8)*smoothstep(1.,3.,length(q));vec4 p=vec4(e+q-w*.034*tip,1.);if(p.z<0.)a=0.;${END}}`,
      'uniform float night; varying float a; void main(){gl_FragColor=vec4(mix(vec3(.93,.95,.97),vec3(.62,.7,.86),night),a);}', { transparent: true, depthWrite: false }),
    /** A band along the trip. half: half its width. lift: height of its top. gone: metres already driven. */
    band({ top, side = top, done = top, arrows = '', half, lift, gone = v(-1), flat = true }) {
      return material(`attribute vec2 off; attribute float d,up,a; uniform float half_,lift; varying float far,run,rise,across; uniform vec2 eye; void main(){vec4 p=vec4(position.xy+off*half_,up*lift+.1,1.);far=distance(p.xy,eye);run=d;rise=up;across=a;${END}}`,
        `${FOG} uniform vec3 top,side,done,mark; uniform float gone,half_; varying float run,rise,across;
        void main(){vec3 c=rise<.99?side:run<gone?done:top;${arrows}gl_FragColor=vec4(${flat ? 'fog(c)' : 'c'},1.);}`,
        { uniforms: { top: v(rgb(top)), side: v(rgb(side)), done: v(rgb(done)), mark: v(rgb('#DDEB3A')), half_: half, lift, gone }, depthTest: !flat, depthWrite: !flat });
    }
  };
  const TAR = '#6E7179', LANE = '#85878E', walk = (rim, stone, more) => [kit.street({ colour: rim, more, walks: 1 }), kit.street({ colour: stone, walks: 1 }), kit.street({ colour: '#F3F0E7', more: 0.28 }), kit.street({ colour: TAR, small: LANE })];
  /** The coats of paint a street is drawn with on each level, the lowest first. */
  kit.levels = { 0: walk('#A9A395', '#D6CFC1', 0.3), 1: [kit.street({ colour: '#22222C', more: 1.2, walks: 1, aside: 7, strong: 0.34 }), ...walk('#77746F', '#BDB9B0', 0.5)], 2: [kit.street({ colour: '#A9A395', more: 0.5 }), kit.street({ colour: '#5A5C64' })] };
  return kit;
}

/** Collects loose triangles or lines and turns them into one geometry. lists: the numbers of each part, to push into. */
export function heap(parts) {
  const lists = Object.fromEntries(Object.keys(parts).map((k) => [k, []])), names = Object.keys(parts), bytes = ['paint', 'trim'];
  return {
    lists,
    push: (k, ...values) => { lists[k].push(...values); },
    get empty() { return !lists[names[0]].length; },
    done() { const g = new THREE.BufferGeometry(); for (const k of names) g.setAttribute(k, bytes.includes(k) ? new THREE.BufferAttribute(Uint8Array.from(lists[k], (c) => Math.min(255, c * 255)), parts[k], true) : new THREE.BufferAttribute(new Float32Array(lists[k]), parts[k])); return g; }
  };
}

/** The band along a line: a quad and two walls for every piece, and a disc at every point so that corners are round. */
export function strip(line, far, rounded = true) {
  const h = heap({ position: 3, off: 2, d: 1, up: 1, a: 1 });
  const put = (p, o, d, up, a) => { h.push('position', p[0], p[1], 0); h.push('off', o[0], o[1]); h.push('d', d); h.push('up', up); h.push('a', a); };
  const face = (...c) => { for (const i of [0, 1, 2, 0, 2, 3]) put(...c[i]); };
  for (let i = 1; i < line.length; i++) {
    const [p, q] = [line[i - 1], line[i]], long = Math.hypot(q[0] - p[0], q[1] - p[1]); if (!long) continue;
    const l = [-(q[1] - p[1]) / long, (q[0] - p[0]) / long], r = [-l[0], -l[1]], a = far[i - 1], b = far[i];
    face([p, l, a, 1, 1], [p, r, a, 1, -1], [q, r, b, 1, -1], [q, l, b, 1, 1]);
    if (rounded) { face([p, l, a, 0, 1], [q, l, b, 0, 1], [q, l, b, 1, 1], [p, l, a, 1, 1]); face([p, r, a, 0, 1], [q, r, b, 0, 1], [q, r, b, 1, 1], [p, r, a, 1, 1]); }
  }
  if (rounded) line.forEach((p, i) => {
    const on = (k) => [Math.cos((k * Math.PI) / 7), Math.sin((k * Math.PI) / 7)];
    for (let k = 0; k < 14; k++) { const [m, n] = [on(k), on(k + 1)]; put(p, [0, 0], far[i], 1, 1); put(p, m, far[i], 1, 1); put(p, n, far[i], 1, 1); face([p, m, far[i], 0, 1], [p, n, far[i], 0, 1], [p, n, far[i], 1, 1], [p, m, far[i], 1, 1]); }
  });
  return h.done();
}
