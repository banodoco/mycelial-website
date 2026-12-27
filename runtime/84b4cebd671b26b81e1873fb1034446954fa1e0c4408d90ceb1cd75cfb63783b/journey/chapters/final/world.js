import*as THREE from"three";import{makeRng,gaussOf,heat,groundY}from"../../anatomy.js";import{CAP_R_OVER_H}from"./species.js";import{PURPOSE_NAV_POCKET_STRENGTH}from"../../layout/final-composition.js";export const TAU=Math.PI*2;export{makeRng,gaussOf,heat,groundY};export const RING_C={x:-6,z:-.8};export const HERO_AZ=Math.atan2(0-RING_C.z,0-RING_C.x);export function arcOf(x,z){let a=Math.atan2(z-RING_C.z,x-RING_C.x)-HERO_AZ;a=(a%TAU+TAU)%TAU;return a/TAU}const MEMBER_SPEC=[{az:38,r:7.2,h:2,m:.55},{az:62,r:8.2,h:2.8,m:1},{az:84,r:7.8,h:2.1,m:.75},{az:104,r:7.3,h:2,m:.55,omitOnPhone:true},{az:123,r:7.9,h:1.85,m:.4,omitOnPhone:true},{az:273,r:8.3,h:2.5,m:.95},{az:297,r:8.6,h:2.6,m:.9},{az:311,r:7.4,h:2.2,m:.8},{az:327,r:6.6,h:1.3,m:.35}];export const CUT_N={x:.944,z:.331};const CUT_D=-7.82;function wob(s){return .9*Math.sin(s*.3+1.2)+.55*Math.sin(s*.12+4)}export function cutVal(x,z){const s=-CUT_N.z*x+CUT_N.x*z;return CUT_N.x*x+CUT_N.z*z-CUT_D+wob(s)}export function cutEdgePoint(s){const off=CUT_D-wob(s);return{x:CUT_N.x*off-CUT_N.z*s,z:CUT_N.z*off+CUT_N.x*s}}export const CUT_S_MIN=-14;export const CUT_S_MAX=10;export const MEMBERS=MEMBER_SPEC.flatMap((s,i)=>{const a=s.az*Math.PI/180;let r=s.r;let x=RING_C.x+Math.cos(a)*r;let z=RING_C.z+Math.sin(a)*r;let guard=0;while(cutVal(x,z)<.35&&r>4.6&&guard++<30){r-=.15;x=RING_C.x+Math.cos(a)*r;z=RING_C.z+Math.sin(a)*r}if(cutVal(x,z)<.35)return[];const arc=arcOf(x,z);const shed=s.m>=.55?.35+.65*makeRng(24301+i*7919)():0;return[{i,x,z,r,az:a,omitOnPhone:!!s.omitOnPhone,gy:groundY(x,z),h:s.h,capR:s.h*CAP_R_OVER_H,m:s.m,shed,arc,reveal:.08+.8*arc}]});const RING_LADDER=[.0966,.1445,.1909,.2365,.3728,.829,.9042,.9276,.95];const SWEEP_PTS=MEMBERS.length===RING_LADDER.length?MEMBERS.map(m=>m.arc).sort((a,b)=>a-b).map((a,i)=>[a,RING_LADDER[i]]):null;export function sweepReveal(arc){const pts=SWEEP_PTS;if(!pts)return .08+.8*arc;if(arc<=pts[0][0])return pts[0][1];if(arc>=pts[pts.length-1][0])return pts[pts.length-1][1];for(let i=1;i<pts.length;i++){if(arc<=pts[i][0]){const[a0,r0]=pts[i-1],[a1,r1]=pts[i];return r0+(r1-r0)*((arc-a0)/(a1-a0))}}return pts[pts.length-1][1]}for(const m of MEMBERS)m.reveal=sweepReveal(m.arc);const CORRIDOR={z:2.8,xMin:-15,xMax:-7.6,halfW:2};const PASSER_REVEAL=.7;for(const m of MEMBERS){if(m.x>CORRIDOR.xMin&&m.x<CORRIDOR.xMax&&Math.abs(m.z-CORRIDOR.z)<CORRIDOR.halfW){m.passer=true;m.reveal=PASSER_REVEAL}}export const SPORE_SOURCES=MEMBERS.filter(m=>m.shed>0).flatMap(m=>Array(1+Math.round(m.shed*2)).fill(m));export const PULL_MAX=1.12;export function pullOf(camX){const u=pullRawOf(camX);return u<0?0:u>PULL_MAX?PULL_MAX:u}export function pullRawOf(camX){return(-camX-8)/6}export const REVEAL_W=.16;export function heroPulse(sceneApi){let found=null;const sway=sceneApi&&sceneApi.groups&&sceneApi.groups.sway;if(sway){sway.traverse(o=>{const u=o.material&&o.material.uniforms;if(!found&&u&&u.uPulseC&&u.uPulseT&&u.uPulseP)found=u})}return found?{uPulseC:found.uPulseC,uPulseT:found.uPulseT,uPulseP:found.uPulseP}:{uPulseC:{value:new THREE.Vector3},uPulseT:{value:1e3},uPulseP:{value:new THREE.Vector3(2.6,.33,1.4)}}}export const WOB_IDLE=-999;export function makeUniforms(sceneApi){return{...heroPulse(sceneApi),uAmount:{value:0},uPull:{value:0},uPullRaw:{value:0},uRevIn:{value:1},uFront:{value:-1},uFrontOn:{value:0},uCta:{value:-1},uCtaOn:{value:0},uTime:{value:0},uFogNear:{value:7},uFogFar:{value:20},uNavPocketPx:{value:new THREE.Vector4},uWobId:{value:new THREE.Vector2(WOB_IDLE,WOB_IDLE)},uWobA:{value:new THREE.Vector3},uWobB:{value:new THREE.Vector3},uWobR:{value:new THREE.Vector4}}}const PULSE_GLSL=`
  uniform vec3 uPulseC;
  uniform float uPulseT;
  uniform vec3 uPulseP; // x: wave speed, y: range falloff, z: amplitude
  float pulseAt(vec3 wp) {
    float d = distance(wp, uPulseC);
    float w = uPulseP.x * (0.15 + 0.21 * uPulseT);
    // rb*rb, never pow(rb, 2.0) — negative base is undefined GLSL (see the
    // same note in organism.js's PULSE_GLSL; Metal hides it, D3D11/Mali may not)
    float rb = (d - uPulseP.x * uPulseT) / w;
    float ring = exp(-(rb * rb));
    return 1.0 + uPulseP.z * ring * exp(-1.15 * uPulseT) * exp(-d * uPulseP.y);
  }
`;const WOBBLE_GLSL=`
  attribute float aBody;
  uniform vec2 uWobId;
  uniform vec3 uWobA, uWobB;
  uniform vec4 uWobR;
  vec3 wobbled(vec3 wp) {
    vec3 d = vec3(0.0);
    float m0 = 1.0 - step(0.5, abs(aBody - uWobId.x));
    vec3 r0 = wp - uWobA;
    d += m0 * vec3(-uWobR.y * r0.y, uWobR.y * r0.x - uWobR.x * r0.z, uWobR.x * r0.y);
    float m1 = 1.0 - step(0.5, abs(aBody - uWobId.y));
    vec3 r1 = wp - uWobB;
    d += m1 * vec3(-uWobR.w * r1.y, uWobR.w * r1.x - uWobR.z * r1.z, uWobR.z * r1.y);
    return wp + d;
  }
`;const STRAND_VERT=`
  attribute float aArc, aReveal, aRevealIn, aTw, aBoost, aWave;
  uniform float uPull, uRevIn, uFront, uFrontOn, uCta, uCtaOn, uTime;
  ${PULSE_GLSL}
  ${WOBBLE_GLSL}
  varying vec3 vColor;
  varying float vB;
  varying float vFog;
  void main() {
    float th = mix(aReveal, aRevealIn, uRevIn);
    float reveal = aReveal < -0.5 ? 1.0
                 : smoothstep(th, th + ${REVEAL_W.toFixed(2)}, uPull);
    // unlit bodies keep a 7% ember whisper — "they were always there"
    float b = mix(0.07, 1.0, reveal);
    // the growth-front pulse travelling the arc (narrow: ~one member wide)
    float df = aArc - uFront;
    b += aBoost * uFrontOn * exp(-df * df * 260.0) * (0.30 + 0.60 * reveal);
    // CTA wave: hero -> part of the ring
    float dc = aArc - uCta;
    b += aBoost * uCtaOn * exp(-dc * dc * 200.0) * 1.1;
    // rhizomorph cords: slow outward waves
    b += aWave * (0.28 + 0.28 * sin(aArc * 12.6 - uTime * 0.42 + aTw)) * reveal;
    // slow twinkle, phase-scattered
    b *= 0.88 + 0.12 * sin(uTime * 0.9 + aTw);
    vColor = color;
    // the poke, both halves: the body swings about its own root (wobbled),
    // and the light ripples out from under the fingertip (pulseAt) — the
    // hero's own two answers, in the hero's own maths.
    vec3 wp = wobbled((modelMatrix * vec4(position, 1.0)).xyz);
    b *= pulseAt(wp);
    vec4 mv = viewMatrix * vec4(wp, 1.0);
    // near-camera fade: the lens travels through clean air (Spike A G2a) —
    // strokes brushing the camera during the rise soften instead of flaring
    b *= smoothstep(1.2, 2.8, length(mv.xyz));
    vB = b;
    vFog = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;const NAV_POCKET_STRENGTH_GLSL=PURPOSE_NAV_POCKET_STRENGTH.toFixed(2);const STRAND_FRAG=`
  uniform float uOpacity, uAmount, uFogNear, uFogFar;
  uniform vec4 uNavPocketPx;
  varying vec3 vColor;
  varying float vB;
  varying float vFog;
  void main() {
    float fogF = clamp((uFogFar - vFog) / (uFogFar - uFogNear), 0.0, 1.0);
    vec2 pocketD = (gl_FragCoord.xy - uNavPocketPx.xy)
      / max(uNavPocketPx.zw, vec2(1.0));
    float navPocketMask = smoothstep(0.68, 1.08, length(pocketD));
    float navPocket = mix(1.0, navPocketMask, ${NAV_POCKET_STRENGTH_GLSL});
    gl_FragColor = vec4(vColor * vB * uOpacity * uAmount * fogF * navPocket, 1.0);
  }
`;export function makeStrandMat(uniforms,opacity){return new THREE.ShaderMaterial({uniforms:Object.assign({uOpacity:{value:opacity}},uniforms),vertexShader:STRAND_VERT,fragmentShader:STRAND_FRAG,vertexColors:true,blending:THREE.AdditiveBlending,transparent:true,depthWrite:false})}const POINT_VERT=`
  #define MIN_PT 1.7
  attribute float aArc, aReveal, aRevealIn, aTw, aBoost, aWave, psize;
  uniform float uPull, uRevIn, uFront, uFrontOn, uCta, uCtaOn, uTime;
  ${PULSE_GLSL}
  ${WOBBLE_GLSL}
  varying vec3 vColor;
  varying float vB;
  varying float vFog;
  varying float vShrink;
  void main() {
    float th = mix(aReveal, aRevealIn, uRevIn);
    float reveal = aReveal < -0.5 ? 1.0
                 : smoothstep(th, th + ${REVEAL_W.toFixed(2)}, uPull);
    float b = mix(0.05, 1.0, reveal);
    float df = aArc - uFront;
    b += aBoost * uFrontOn * exp(-df * df * 260.0) * (0.30 + 0.60 * reveal);
    float dc = aArc - uCta;
    b += aBoost * uCtaOn * exp(-dc * dc * 200.0) * 1.1;
    b *= 0.86 + 0.14 * sin(uTime * 1.3 + aTw);
    vColor = color;
    vec3 wp = wobbled((modelMatrix * vec4(position, 1.0)).xyz);
    b *= pulseAt(wp);
    vB = b;
    vec4 mv = viewMatrix * vec4(wp, 1.0);
    vFog = -mv.z;
    float sz = psize * (0.4 + 0.6 * reveal) * (300.0 / -mv.z);
    vShrink = 1.0;
    if (sz < MIN_PT) { vShrink = (sz * sz) / (MIN_PT * MIN_PT); sz = MIN_PT; }
    gl_PointSize = sz;
    gl_Position = projectionMatrix * mv;
  }
`;const POINT_FRAG=`
  uniform sampler2D uMap;
  uniform float uOpacity, uAmount, uFogNear, uFogFar;
  varying vec3 vColor;
  varying float vB;
  varying float vFog;
  varying float vShrink;
  void main() {
    vec4 t = texture2D(uMap, gl_PointCoord);
    float fogF = clamp((uFogFar - vFog) / (uFogFar - uFogNear), 0.0, 1.0);
    gl_FragColor = vec4(vColor * t.a * vB * uOpacity * uAmount * fogF * vShrink, 1.0);
  }
`;export function makePointsMat(uniforms,opacity,map){return new THREE.ShaderMaterial({uniforms:Object.assign({uOpacity:{value:opacity},uMap:{value:map}},uniforms),vertexShader:POINT_VERT,fragmentShader:POINT_FRAG,vertexColors:true,blending:THREE.AdditiveBlending,transparent:true,depthWrite:false})}export function makeBatch(){const pos=[],col=[],arc=[],rev=[],revIn=[],tw=[],boost=[],wave=[],size=[];const body=[];const c=new THREE.Color;return{seg(ax,ay,az,bx,by,bz,ta,tb,meta){const mul=meta.mul??1;pos.push(ax,ay,az,bx,by,bz);heat(ta,c);col.push(c.r*mul,c.g*mul,c.b*mul);heat(tb,c);col.push(c.r*mul,c.g*mul,c.b*mul);for(let k=0;k<2;k++){arc.push(meta.arc??0);rev.push(meta.reveal??-1);revIn.push(meta.revealIn??meta.reveal??-1);tw.push(meta.tw??0);boost.push(meta.boost??0);wave.push(meta.wave??0);body.push(meta.body??-1)}},pt(x,y,z,tone,psize,meta){const mul=meta.mul??1;pos.push(x,y,z);heat(tone,c);col.push(c.r*mul,c.g*mul,c.b*mul);arc.push(meta.arc??0);rev.push(meta.reveal??-1);revIn.push(meta.revealIn??meta.reveal??-1);tw.push(meta.tw??0);boost.push(meta.boost??0);wave.push(meta.wave??0);body.push(meta.body??-1);size.push(psize)},geo(withSize=false){const g=new THREE.BufferGeometry;g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));g.setAttribute("color",new THREE.Float32BufferAttribute(col,3));g.setAttribute("aArc",new THREE.Float32BufferAttribute(arc,1));g.setAttribute("aReveal",new THREE.Float32BufferAttribute(rev,1));g.setAttribute("aRevealIn",new THREE.Float32BufferAttribute(revIn,1));g.setAttribute("aTw",new THREE.Float32BufferAttribute(tw,1));g.setAttribute("aBoost",new THREE.Float32BufferAttribute(boost,1));g.setAttribute("aWave",new THREE.Float32BufferAttribute(wave,1));g.setAttribute("aBody",new THREE.Float32BufferAttribute(body,1));if(withSize)g.setAttribute("psize",new THREE.Float32BufferAttribute(size,1));return g},get segCount(){return pos.length/6},get ptCount(){return size.length}}}export const BATCH_LINE=[["position",3],["color",3],["aArc",1],["aReveal",1],["aRevealIn",1],["aTw",1],["aBoost",1],["aWave",1],["aBody",1]];export const BATCH_POINT=[["position",3],["color",3],["aArc",1],["aReveal",1],["aRevealIn",1],["aTw",1],["aBoost",1],["aWave",1],["aBody",1],["psize",1]];
