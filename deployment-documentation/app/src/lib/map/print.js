// Shaders that draw solid things like a two-ink print: three flat tones by the side the sun is on, hard shadows, and a fade into the paper.
import * as THREE from 'three';
import { PAPER, WHITE } from './paint.js';

export const rgb = (c) => new THREE.Color().setStyle(c, THREE.LinearSRGBColorSpace);
const SHADE = [0.52, 0.35]; // where the shadow of one metre of height falls, east and north

const FOG = 'uniform vec3 haze; uniform float near,end; varying float far; vec3 fog(vec3 c){return mix(c,haze,smoothstep(near,end,far));}';
// Buildings between the camera and the driver are cut down to their first metres.
const CUT = 'uniform vec2 eye,car; float cut(vec3 m){vec2 a=car+(car-eye)*.12-eye;float t=clamp(dot(m.xy-eye,a)/max(dot(a,a),1.),0.,1.);return mix(.1,1.,smoothstep(m.z*.75,m.z,distance(m.xy,eye+a*t)));}';
const AT = `mat4 m=modelMatrix;
#ifdef USE_INSTANCING
m=m*instanceMatrix;
#endif
`;
const END = 'gl_Position=projectionMatrix*viewMatrix*p;';

export function print() {
  const v = (value) => ({ value });
  const u = { eye: v(new THREE.Vector2()), car: v(new THREE.Vector2()), haze: v(rgb(PAPER)), near: v(420), end: v(1300), sun: v(new THREE.Vector3(-0.62, -0.42, 0.66).normalize()), white: v(rgb(WHITE)), mid: v(rgb(WHITE)), dark: v(rgb(WHITE)), tone: v(rgb(WHITE)) };
  const material = (vertexShader, fragmentShader, more = {}) => new THREE.ShaderMaterial({ uniforms: { ...u, ...more.uniforms }, vertexShader, fragmentShader, side: THREE.DoubleSide, ...Object.fromEntries(Object.entries(more).filter(([k]) => k !== 'uniforms')) });
  // where shadows overlap they do not get darker
  const once = { transparent: true, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp };
  const dim = 'uniform vec3 tone; uniform float near,end; varying float far; void main(){gl_FragColor=vec4(tone*.8,.42*(1.-smoothstep(near,end,far)));}';
  const fall = `p.xy+=vec2(${SHADE})*p.z;p.z=.2;far=distance(p.xy,eye);${END}`;
  return {
    uniforms: u,
    tones(c) { for (const k of ['mid', 'dark', 'tone']) u[k].value.copy(rgb(c[k])); },
    /** Vehicles, trees and tanks: a colour for every corner. */
    solid: material(`attribute vec3 color; uniform vec2 eye; varying float far; varying vec3 n,c; void main(){${AT}vec4 p=m*vec4(position,1.);n=mat3(m)*normal;c=color;far=distance(p.xy,eye);${END}}`,
      `${FOG} uniform vec3 sun,mid,dark; varying vec3 n,c; void main(){float l=dot(normalize(n),sun);vec3 s=l>.3?vec3(1.):l>-.25?mix(mid,vec3(1.),.35):mix(dark,mid,.55);gl_FragColor=vec4(fog(c*s),1.);}`),
    solidShade: material(`uniform vec2 eye; varying float far; void main(){${AT}vec4 p=m*vec4(position,1.);${fall}}`, dim, once),
    /** Buildings. size: windows along the wall, height, length of the wall. middle: centre and reach of the building. */
    wall: material(`attribute vec3 size,middle; ${CUT} varying vec3 n,s; varying float z,k,far; void main(){k=cut(middle);vec4 p=vec4(position,1.);z=p.z;p.z*=k;n=normal;s=size;far=distance(p.xy,eye);${END}}`,
      `${FOG} uniform vec3 sun,white,mid,dark; varying vec3 n,s; varying float z,k;
      vec3 high(vec3 c){return mix(c,haze,smoothstep(near,end,far)*(1.-.45*smoothstep(25.,60.,z)));}
      float pane(float v,float a,float b){float w=fwidth(v)*.75+.0001,f=fract(v);return mix(smoothstep(a-w,a+w,f)*(1.-smoothstep(b-w,b+w,f)),b-a,smoothstep(.35,.9,w));}
      void main(){if(n.z>.5){gl_FragColor=vec4(high(k<.5?mid:white),1.);return;}
      float l=dot(n,sun);vec3 c=l>.28?white:l>-.3?mid:dark,w=l>.28?mid:l>-.3?dark:mid;
      float on=s.z<2.2||k<.5?0.:pane(s.x,.27,.73)*pane(z/s.y*max(1.,floor(s.y/3.3+.5)),.3,.74);
      gl_FragColor=vec4(high(mix(c,w,on*.85)),1.);}`, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
    wallShade: material(`attribute vec3 middle; ${CUT} varying float far; void main(){vec4 p=vec4(position,1.);p.z*=cut(middle);${fall}}`, dim, once),
    edge: material(`attribute vec3 middle; ${CUT} varying float far; void main(){vec4 p=vec4(position,1.);p.z*=cut(middle);far=distance(p.xy,eye);${END}}`, `${FOG} uniform vec3 tone; void main(){gl_FragColor=vec4(fog(tone),1.);}`),
    /** The ground fades into the paper too. */
    paper: material(`varying vec2 at; void main(){vec4 p=modelMatrix*vec4(position,1.);at=p.xy;${END}}`, 'uniform vec2 eye; uniform vec3 haze; uniform float near,end; varying vec2 at; void main(){gl_FragColor=vec4(haze,smoothstep(near,end,distance(at,eye)));}', { transparent: true, depthTest: false, depthWrite: false }),
    /** A band along the trip. half: half its width. lift: height of its top. gone: metres already driven. */
    band({ top, side = top, done = top, arrows = '', half, lift, gone = v(-1), flat = true }) {
      return material(`attribute vec2 off; attribute float d,up,a; uniform float half_,lift; varying float far,run,rise,across; uniform vec2 eye; void main(){vec4 p=vec4(position.xy+off*half_,up*lift+.1,1.);far=distance(p.xy,eye);run=d;rise=up;across=a;${END}}`,
        `${FOG} uniform vec3 top,side,done,mark; uniform float gone,half_; varying float run,rise,across;
        void main(){vec3 c=rise<.99?side:run<gone?done:top;${arrows}gl_FragColor=vec4(${flat ? 'fog(c)' : 'c'},1.);}`,
        { uniforms: { top: v(rgb(top)), side: v(rgb(side)), done: v(rgb(done)), mark: v(rgb('#DDEB3A')), half_: half, lift, gone }, depthTest: !flat, depthWrite: !flat });
    }
  };
}

/** Collects loose triangles or lines and turns them into one geometry. */
export function heap(parts) {
  const lists = Object.fromEntries(Object.entries(parts).map(([k, n]) => [k, { n, v: [] }]));
  return {
    push: (k, ...values) => { const { v } = lists[k]; for (const x of values) v.push(x); },
    get empty() { return !Object.values(lists)[0].v.length; },
    done() { const g = new THREE.BufferGeometry(); for (const [k, { n, v }] of Object.entries(lists)) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n)); return g; }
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
