import * as THREE from 'three';
import { NOISE, TAU, clamp, lerp, rng, smooth } from './common.js';

const TAIL = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;
const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
const inst = (g, name, arr, n, dyn) => { const a = new THREE.InstancedBufferAttribute(arr, n); if (dyn) a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
const mesh = (g, m, order = 0) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; return o; };
const BILL = 'vec4 mv=viewMatrix*vec4(c,1.); mv.xy+=position.xy*s; gl_Position=projectionMatrix*mv;';

export function makeFire(U) {
  const group = new THREE.Group();
  // flame: a few overlapping upright billboards with stepped colour bands
  const n = 6, g = quad(), a = new Float32Array([0, 0, 1.15, 0, .3, .12, .85, 2.1, -.3, .1, .8, 4.7, .06, -.28, .75, 7.3, -.12, .3, .7, 9.9, .02, .05, .62, 12.4]); inst(g, 'aF', a, 4); g.instanceCount = n;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uTime: U.uTime, uFire: U.uFire },
    vertexShader: `attribute vec4 aF; varying vec2 vU; varying float vP; uniform float uFire; void main(){ vU=uv2_(position.xy); vP=aF.w; float k=.62+.38*uFire; vec3 c=vec3(aF.x,.16,aF.y); vec3 r=vec3(viewMatrix[0][0],0.,viewMatrix[2][0]); r=normalize(r); vec3 p=c+r*position.x*1.55*aF.z*k+vec3(0.,(position.y+.5)*2.25*aF.z*k,0.); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`.replace('void main', 'vec2 uv2_(vec2 p){return p+.5;} void main'),
    fragmentShader: `varying vec2 vU; varying float vP; uniform float uTime,uFire;${NOISE}
    void main(){ vec2 p=vec2(vU.x*2.-1.,vU.y); float t=uTime*1.25+vP; float w=(vnoise(vec2(p.x*1.6+vP,p.y*2.2-t*2.1))-.5)*1.15*p.y; p.x+=w;
      float n=vnoise(vec2(p.x*3.2+vP*3.,p.y*3.-t*3.1))*.6+vnoise(vec2(p.x*6.5,p.y*6.-t*4.7))*.4;
      float body=1.-abs(p.x)/(.62*pow(max(0.,1.-p.y),.62)*(.55+min(1.,p.y*4.)*.45)+.001); float f=body+(n-.55)*(.55+p.y*1.2)-p.y*.28-smoothstep(.62,1.,vU.y)*.9;
      float a=smoothstep(.0,.10,f)*smoothstep(0.,.05,vU.y); float b=smoothstep(.22,.32,f), cc=smoothstep(.50,.62,f);
      vec3 col=mix(vec3(1.15,.13,.015),vec3(1.75,.46,.04),b); col=mix(col,vec3(2.1,1.25,.30),cc); col=mix(col,vec3(1.1,.10,.015),smoothstep(.45,1.,vU.y)*.55*(1.-cc));
      if(a<.01) discard; gl_FragColor=vec4(col,a*.92); ${TAIL} gl_FragColor.rgb*=gl_FragColor.a; gl_FragColor.a*=.85; }` });
  group.add(mesh(g, m, 5));
  // embers + smoke share one instanced draw: aE = seed, type
  const ne = 46, ge = quad(), e = new Float32Array(ne * 4), R = rng(3); for (let i = 0; i < ne; i++) e.set([R(), R(), R(), i < 34 ? 0 : 1], i * 4); inst(ge, 'aE', e, 4); ge.instanceCount = ne;
  const smokeC = { value: new THREE.Color(.1, .11, .16) };
  const me = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uTime: U.uTime, uFire: U.uFire, smokeC },
    vertexShader: `attribute vec4 aE; varying vec2 vU; varying vec3 vE; uniform float uTime,uFire; void main(){ vU=position.xy*2.; float ty=aE.w; float life=fract(uTime*(ty<.5?.16+aE.x*.22:.055+aE.x*.03)+aE.y); float h=ty<.5?.5+life*(3.2+aE.z*3.):1.3+life*7.5; float an=aE.z*6.283+life*(ty<.5?5.:1.3); float rad=(ty<.5?.16+life*.85:.1+life*1.25)*(.4+aE.x); vec3 c=vec3(cos(an)*rad+life*life*.9,h,sin(an)*rad); float s=ty<.5?(.05+.05*aE.x)*(1.-life*.6):.8+life*3.; vE=vec3(life,ty,ty<.5?.6+.4*sin(uTime*18.+aE.x*60.):aE.x); s*=ty<.5?step(aE.x,uFire+.05):1.; ${BILL} }`,
    fragmentShader: `varying vec2 vU; varying vec3 vE; uniform vec3 smokeC; void main(){ float d=length(vU); if(vE.y<.5){ float a=smoothstep(1.,.2,d)*(1.-vE.x)*vE.z; gl_FragColor=vec4(vec3(3.2,1.15,.2),a); } else { float a=smoothstep(1.,0.,d)*smoothstep(0.,.18,vE.x)*(1.-vE.x)*.17; gl_FragColor=vec4(smokeC,a); } ${TAIL} gl_FragColor.rgb*=gl_FragColor.a; gl_FragColor.a*=vE.y; }` });
  group.add(mesh(ge, me, 6));
  // teepee of logs
  const parts = []; const col = []; for (let i = 0; i < 6; i++) { const g0 = new THREE.CylinderGeometry(.075, .105, 1.25, 7, 1); g0.translate(0, .55, 0); g0.rotateX(-.86); g0.translate(0, .06, .62); g0.rotateY(i / 6 * TAU + .3); parts.push(g0); const cc = new THREE.Color().setHSL(.05, .35, .1 + (i % 3) * .025); for (let k = 0; k < g0.attributes.position.count; k++) { const y = g0.attributes.position.getY(k), h = smooth(.75, .1, y); col.push(cc.r * h + .012, cc.g * h + .01, cc.b * h + .01); } }
  const L = mergeGeo(parts); L.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); const lm = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xff4a10, emissiveIntensity: .07 }); const lo = new THREE.Mesh(L, lm); group.add(lo);
  return { group, smokeC, logs: lm };
}
export function mergeGeo(list) { const pos = [], nor = [], idx = []; let b = 0; for (const g of list) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); for (const i of g.index.array) idx.push(i + b); b += g.attributes.position.count; } const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); G.setIndex(idx); return G; }

// Additive glow sprites at lanterns, fire and (big, faint) windows.
export function makeGlows(U, lamps) {
  const pts = lamps.filter(l => l.spr).map(l => [l.x, l.y, l.z, l.spr * 2.1, 1, .5, .16, 0]); pts.push([0, 1.0, 0, 6.0, 1, .36, .10, 1]);
  const g = quad(), a = new Float32Array(pts.length * 4), b = new Float32Array(pts.length * 4); pts.forEach((p, i) => { a.set(p.slice(0, 4), i * 4); b.set(p.slice(4), i * 4); }); inst(g, 'aO', a, 4); inst(g, 'aC', b, 4); g.instanceCount = pts.length;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, uLamp: U.uLamp, uFire: U.uFire },
    vertexShader: `attribute vec4 aO,aC; varying vec2 vU; varying vec3 vC; uniform float uTime,uLamp,uFire; void main(){ vU=position.xy*2.; float f=.9+.1*sin(uTime*7.+aO.x*9.); vC=aC.rgb*mix(uLamp,uFire*.45,aC.w)*f; vec3 c=aO.xyz+normalize(cameraPosition-aO.xyz)*.35; float s=aO.w; ${BILL} }`,
    fragmentShader: `varying vec2 vU; varying vec3 vC; void main(){ float d=length(vU); float a=pow(max(0.,1.-d),2.6)*.62; gl_FragColor=vec4(vC*a,1.); ${TAIL} }` });
  return mesh(g, m, 7);
}

export function makeMist(low, U) {
  const n = low ? 14 : 22, g = quad(), a = new Float32Array(n * 4), R = rng(8); for (let i = 0; i < n; i++) { const t = i / n * TAU + R() * .3, r = 9.5 + R() * 17; a.set([Math.cos(t) * r, Math.sin(t) * r, 9 + R() * 8, R() * 10], i * 4); } inst(g, 'aM', a, 4); g.instanceCount = n;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: U.uTime, col: U.uFogTint, amt: U.uFogAmt },
    vertexShader: `attribute vec4 aM; varying vec2 vU; varying float vS; uniform float uTime; void main(){ vU=position.xy*2.; vS=aM.w; vec3 c=vec3(aM.x+sin(uTime*.07+aM.w)*3.,.75,aM.y+cos(uTime*.05+aM.w*2.)*2.); vec4 mv=viewMatrix*vec4(c,1.); mv.xy+=position.xy*vec2(aM.z,3.4); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec2 vU; varying float vS; uniform float uTime,amt; uniform vec3 col;${NOISE} void main(){ float d=1.-length(vU); if(d<=0.) discard; float n=.45+.75*vnoise(vU*vec2(2.6,1.3)+vec2(vS*4.+uTime*.06,vS)); gl_FragColor=vec4(col,smoothstep(0.,.85,d)*n*.34*amt); ${TAIL} }` });
  return mesh(g, m, 3);
}

export function makeLeaves(low, U) {
  const n = low ? 26 : 54, g = quad(), a = new Float32Array(n * 4), R = rng(21); for (let i = 0; i < n * 4; i++) a[i] = R(); inst(g, 'aL', a, 4); g.instanceCount = n;
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uTime: U.uTime, tint: { value: new THREE.Color(1, 1, 1) } },
    vertexShader: `attribute vec4 aL; varying vec3 vC; uniform float uTime; void main(){ float l=fract(uTime*(.035+aL.w*.03)+aL.y); float y=7.5*(1.-l); float t=uTime*(1.1+aL.w)+aL.x*40.; vec3 c=vec3((aL.x-.5)*30.+sin(t*.6)*.9+l*3.,y,(aL.z-.5)*30.+cos(t*.45)*.8); float ca=cos(t),sa=sin(t); vec3 p=vec3((position.x+position.y)*.12,(position.y-position.x)*.065,0.)*smoothstep(3.,7.,distance(c,cameraPosition)); p=vec3(p.x,p.y*ca,p.y*sa); float cb=cos(t*.7),sb=sin(t*.7); p=vec3(p.x*cb+p.z*sb,p.y,-p.x*sb+p.z*cb); vC=mix(vec3(.55,.16,.05),vec3(.72,.42,.08),aL.w); gl_Position=projectionMatrix*viewMatrix*vec4(c+p,1.); }`,
    fragmentShader: `varying vec3 vC; uniform vec3 tint; void main(){ gl_FragColor=vec4(vC*tint,1.); ${TAIL} }` });
  return mesh(g, m);
}

export function makeBats() {
  const n = 22, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, .06, .16, 0, 0, -.2, .42, .1, -.02, .42, .1, -.02, 0, 0, -.2, .36, 0, -.26, .42, .1, -.02, .36, 0, -.26, .95, .02, -.16, 0, .06, .16, -.42, .1, -.02, 0, 0, -.2, -.42, .1, -.02, -.36, 0, -.26, 0, 0, -.2, -.42, .1, -.02, -.95, .02, -.16, -.36, 0, -.26, -.07, .1, .1, .07, .1, .1, 0, .02, .26], 3));
  const a = new Float32Array(n * 4), R = rng(4); for (let i = 0; i < n * 4; i++) a[i] = R(); inst(g, 'aB', a, 4); g.instanceCount = n; const u = { t: { value: 0 }, uTime: { value: 0 }, o: { value: new THREE.Vector3() }, ax: { value: new THREE.Vector3(1, 0, 0) }, col: { value: new THREE.Color(.012, .01, .025) } };
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: u,
    vertexShader: `attribute vec4 aB; uniform float t,uTime; uniform vec3 o,ax; void main(){ float ph=(t*1.25-aB.x*.3); vec3 c=o+ax*(mix(-15.,17.,ph)+aB.y*5.)+vec3(0.,(aB.z-.5)*6.5+sin(uTime*2.+aB.w*20.)*.7+ph*2.5,(aB.w-.5)*7.); float f=sin(uTime*(15.+aB.x*7.)+aB.w*30.); vec3 p=position; p.y+=abs(p.x)*f*.75; float s=.75+aB.y*.65; vec3 fw=normalize(ax+vec3(0.,.12,0.)), sd=normalize(cross(vec3(0,1,0),fw)); vec3 q=sd*p.x+vec3(0,1,0)*p.y+fw*p.z; vec4 v=viewMatrix*vec4(c+q*s,1.); gl_Position=projectionMatrix*v; }`,
    fragmentShader: `uniform vec3 col; void main(){ gl_FragColor=vec4(col,1.); ${TAIL} }` });
  const o = mesh(g, m, 2); o.visible = false; o.userData.u = u; return o;
}

// CPU particle pool: soft puffs, confetti and spark bursts in one draw.
export class Particles {
  constructor(max = 260) { this.max = max; this.p = []; const g = this.g = quad(); this.a = inst(g, 'aP', new Float32Array(max * 4), 4, 1); this.c = inst(g, 'aC', new Float32Array(max * 4), 4, 1); this.k = inst(g, 'aK', new Float32Array(max * 2), 2, 1); g.instanceCount = 0;
    this.mesh = mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 aP,aC; attribute vec2 aK; varying vec2 vU; varying vec4 vC; varying float vT; void main(){ vU=position.xy*2.; vC=aC; vT=aK.x; vec3 c=aP.xyz; float s=aP.w; vec4 mv=viewMatrix*vec4(c,1.); float a=aK.y; vec2 q=position.xy; if(vT>.5&&vT<1.5){ q=vec2(q.x*cos(a)*.6,q.y*.9); } q=mat2(cos(a),sin(a),-sin(a),cos(a))*q; mv.xy+=q*s; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying vec2 vU; varying vec4 vC; varying float vT; void main(){ float d=length(vU); float a=vT<.5?smoothstep(1.,.1,d):vT<1.5?1.:pow(max(0.,1.-d),1.6); a*=vC.a; if(a<.004) discard; gl_FragColor=vec4(vC.rgb,a); ${TAIL} gl_FragColor.rgb*=a; gl_FragColor.a=vT>1.5?0.:a; }` }), 8); this.mesh.visible = false; }
  add(o) { if (this.p.length < this.max) this.p.push({ t: 0, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, drag: 0, s0: .3, s1: .6, r: 1, gr: 1, b: 1, a: 1, type: 0, rot: Math.random() * 6, vr: 0, ...o }); }
  puff(x, y, z, n = 26, col = [.5, .5, .62], k = 1) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = (.5 + Math.random() * 1.6) * k; this.add({ x: x + Math.cos(a) * .3, y: y + Math.random() * 1.1, z: z + Math.sin(a) * .3, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: .3 + Math.random() * .9, drag: 2.2, life: .9 + Math.random() * .9, s0: .5 * k, s1: 1.7 * k, r: col[0], gr: col[1], b: col[2], a: .5, vr: Math.random() - .5 }); } }
  burst(x, y, z, col, n = 34, sp = 5) { for (let i = 0; i < n; i++) { const u = Math.random() * 2 - 1, a = Math.random() * TAU, q = Math.sqrt(1 - u * u), v = sp * (.55 + Math.random() * .5); this.add({ x, y, z, vx: q * Math.cos(a) * v, vy: u * v, vz: q * Math.sin(a) * v, g: -2.4, drag: 1.3, life: 1 + Math.random() * .7, s0: .34, s1: .12, r: col[0], gr: col[1], b: col[2], type: 2 }); } }
  confetti(n, cols, y = 7) { for (let i = 0; i < n; i++) { const c = cols[i % cols.length]; const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * 6.5; this.add({ x: Math.cos(a) * r, y: y + Math.random() * 4, z: Math.sin(a) * r, vx: (Math.random() - .5), vz: (Math.random() - .5), vy: -.8, g: -.5, drag: .5, life: 4 + Math.random() * 2, s0: .22, s1: .2, r: c[0], gr: c[1], b: c[2], type: 1, vr: 3 + Math.random() * 6 }); } }
  update(dt) { const P = this.p; let n = 0; for (let i = 0; i < P.length; i++) { const q = P[i]; q.t += dt; if (q.t >= q.life || q.y < -.2) continue; const d = Math.exp(-q.drag * dt); q.vx *= d; q.vz *= d; q.vy = q.vy * d + q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.rot += q.vr * dt; const f = q.t / q.life; this.a.setXYZW(n, q.x, q.y, q.z, lerp(q.s0, q.s1, f)); this.c.setXYZW(n, q.r, q.gr, q.b, q.a * (q.type === 1 ? clamp((1 - f) * 6) : (1 - f) * clamp(f * 12))); this.k.setXY(n, q.type, q.rot); P[n++] = q; } P.length = n; this.g.instanceCount = n; this.mesh.visible = n > 0; if (n) this.a.needsUpdate = this.c.needsUpdate = this.k.needsUpdate = true; }
}

// Ground marks: fire-cast soft shadows, target/selected rings and speaking ripples. One draw each kind.
export function makeMarks(U) {
  const max = 12, flat = () => { const g = quad(); g.attributes.position.array.set([-.5, 0, .5, .5, 0, .5, .5, 0, -.5, -.5, 0, -.5]); return g; };
  const gs = flat(), sA = inst(gs, 'aS', new Float32Array(max * 4), 4, 1); gs.instanceCount = 0;
  const ms = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: U.uTime, uFire: U.uFire },
    vertexShader: `attribute vec4 aS; varying vec2 vU; varying float vA; uniform float uTime,uFire; void main(){ vU=position.xz*2.; vA=aS.w; vec2 d=normalize(aS.xy), n=vec2(-d.y,d.x); float fl=1.+.06*sin(uTime*9.)+.04*sin(uTime*23.); float len=mix(1.6,4.3*fl,uFire); vec2 p=aS.xy-d*.5+d*(position.z+.5)*len+n*position.x*(1.35+.55*(position.z+.5)); gl_Position=projectionMatrix*viewMatrix*vec4(p.x,.03,p.y,1.); }`,
    fragmentShader: `varying vec2 vU; varying float vA; uniform float uFire; void main(){ float v=vU.y*.5+.5; float e=smoothstep(1.,.25,abs(vU.x))*smoothstep(0.,.14,v)*pow(1.-v,1.1); gl_FragColor=vec4(.015,.01,.03,e*vA*mix(.45,.8,uFire)); }` });
  const gr = flat(), rA = inst(gr, 'aR', new Float32Array(max * 4), 4, 1), rB = inst(gr, 'aQ', new Float32Array(max), 1, 1); gr.instanceCount = 0;
  const mr = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, colA: { value: new THREE.Color(1.3, .75, .22) }, colB: { value: new THREE.Color(2.4, .16, .1) } },
    vertexShader: `attribute vec4 aR; attribute float aQ; varying vec2 vU; varying vec3 vR; void main(){ vU=position.xz*2.; vR=vec3(aR.z,aR.w,aQ); gl_Position=projectionMatrix*viewMatrix*vec4(aR.x+position.x*3.1,.05,aR.y+position.z*3.1,1.); }`,
    fragmentShader: `varying vec2 vU; varying vec3 vR; uniform float uTime; uniform vec3 colA,colB; void main(){ float d=length(vU),a=atan(vU.y,vU.x); float p=.5+.5*sin(uTime*3.4);
      float w=mix(.035,.06,vR.y); float r=.72+.03*p*(1.-vR.y); float ring=smoothstep(w,w*.35,abs(d-r)); float dash=mix(1.,smoothstep(-.15,.15,sin(a*8.+uTime*1.3)),1.-vR.y); float fill=smoothstep(.15,.72,d)*step(d,.72)*(.10+.12*vR.y);
      float inner=vR.y*smoothstep(.02,.008,abs(d-.58))*step(0.,sin(a*3.-uTime*2.));
      vec3 c=mix(colA,colB,vR.y)*(ring*dash*(.65+.35*p)+fill+inner)*vR.x; float rp=fract(uTime*1.1); c+=vec3(.35,1.25,.55)*vR.z*(smoothstep(.05,0.,abs(d-.55-.4*rp))*(1.-rp)+smoothstep(.045,.0,abs(d-.56))*.8); gl_FragColor=vec4(c,1.); ${TAIL} }` });
  return { shadow: mesh(gs, ms, 1), rings: mesh(gr, mr, 2), sA, rA, rB, gs, gr, col: mr.uniforms };
}

// Vote arcs: one instanced ribbon per voter, bent in the vertex shader from voter to target.
export function makeArcs(U) {
  const S = 18, g = new THREE.InstancedBufferGeometry(), pos = [], idx = []; for (let i = 0; i <= S; i++) { pos.push(i / S, -1, 0, i / S, 1, 0); if (i < S) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const a = inst(g, 'aA', new Float32Array(48), 4, 1), b = inst(g, 'aB', new Float32Array(48), 4, 1); g.instanceCount = 0;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uTime: U.uTime },
    vertexShader: `attribute vec4 aA,aB; varying vec3 vU; vec3 at(float t){ vec3 p=mix(aA.xyz,aB.xyz,t); p.y+=4.*t*(1.-t)*(.45+.16*distance(aA.xyz,aB.xyz)); return p; }
    void main(){ float t=position.x*aA.w; vec3 p=at(t),q=at(t+.02); vec3 d=normalize(q-p),s=normalize(cross(d,cameraPosition-p)); float head=smoothstep(.88,.89,position.x); float w=mix(mix(.012,.036,position.x),.115*(1.-position.x)/.12,head); vU=vec3(position.x,position.y,aB.w); gl_Position=projectionMatrix*viewMatrix*vec4(p+s*position.y*w,1.); }`,
    fragmentShader: `varying vec3 vU; uniform float uTime; void main(){ float f=.55+.45*sin(vU.x*22.-uTime*7.); float a=smoothstep(0.,.25,vU.x)*vU.z*(vU.x>.88?1.:.55+.4*f); vec3 c=mix(vec3(1.2,.42,.05),vec3(1.5,.07,.04),vU.x); gl_FragColor=vec4(c,a); ${TAIL} gl_FragColor.rgb*=a; gl_FragColor.a*=.8; }` });
  return { mesh: mesh(g, m, 6), g, a, b };
}

export function makeVignette() {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { k: { value: .55 }, c: { value: new THREE.Color(.01, .008, .03) } }, vertexShader: 'varying vec2 vU; void main(){ vU=position.xy; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'varying vec2 vU; uniform float k; uniform vec3 c; void main(){ float d=dot(vU*vec2(.78,.72),vU*vec2(.78,.72)); gl_FragColor=vec4(c,smoothstep(.35,1.35,d)*k); }' });
  return mesh(g, m, 999);
}
