import*as THREE from"three";import{TAU,RING_C,SPORE_SOURCES,makeRng,gaussOf,heat,groundY,makeBatch,makeStrandMat,REVEAL_W,BATCH_LINE}from"./world.js";import{makeGlowTexture,capUnderPt,CAP_Y,CAP_R}from"../../anatomy.js";import{scaleFor}from"./species.js";import{bodyVariation,varyPoint}from"./variation.js";import{isBaked,geometry,payload}from"../../lib/baked.js";import{LOCAL_REST_KEY}from"./camera.js";import{SPORE_RETRACT_GLSL}from"./clones.js";import{COLONY_RETIREMENT_GLSL,COLONY_SEAT_RETIREMENT_GLSL,COLONY_SEAT_ARRIVAL_GLSL}from"../../manifesto/retirement.js";const REST=(()=>{const k=LOCAL_REST_KEY;return{x:k.pos.x,y:k.pos.y,z:k.pos.z,headingDeg:Math.atan2(k.tgt.z-k.pos.z,k.tgt.x-k.pos.x)*180/Math.PI}})();const BREEZE=new THREE.Vector3(1,.62,.17).normalize();const SZ_MIN=.019,SZ_SPAN=.072,SZ_POW=1.8;const FOCAL_D=10.5,FOCAL_R=14;const TONE_MIN=.64,TONE_SPAN=.36,TONE_POW=1.9;const SPORE_GAIN=2.4;export function createFinalSky(sceneApi,uniforms,bodyAmount=uniforms.uAmount){const aerialSeatAmount={value:0};const seatRetiring={value:0},seatRetirementStart={value:1};const aerialSeatStagger={value:0};const purposeAerial={value:0};const originalRingPresence={value:1};const rand=makeRng(88417);const gauss=()=>gaussOf(rand);const group=new THREE.Group;const glowTex=makeGlowTexture();const counts={};const baked=(()=>{if(!isBaked("final"))return null;try{const S=payload("final")?.sky;if(!S||typeof S.spores!=="number"||typeof S.treeSegs!=="number"||!Array.isArray(S.sprites)){throw new Error("final sky payload mismatch")}return{g:{spores:geometry("final/spores",[["position",3],["color",3],["aSeed",1],["aCycle",4],["aClump",2],["aGate",3]]),trees:geometry("final/trees",BATCH_LINE)},counts:{spores:S.spores,treeSegs:S.treeSegs},sprites:S.sprites}}catch{return null}})();const N_SPORE=5200;const N_PLUME_X=2600;counts.spores=N_SPORE+N_PLUME_X;const SRC_NEAR=SPORE_SOURCES.slice().sort((a,b)=>Math.hypot(a.x-REST.x,a.gy+a.h-REST.y,a.z-REST.z)-Math.hypot(b.x-REST.x,b.gy+b.h-REST.y,b.z-REST.z));const bodyCache=new Map;function bodyOf(m){let b=bodyCache.get(m.i);if(b)return b;const seed=24301+m.i*7919;const V=bodyVariation(seed);const r=makeRng(seed);const azFacing=r()*TAU;const leanDir=r()*TAU;const leanAmt=(.03+r()*.06)*(.6+.6*m.m)*V.leanK;b={s:scaleFor(m.h,seed),V,azFacing,ca:Math.cos(azFacing),sa:Math.sin(azFacing),cd:Math.cos(leanDir),sd:Math.sin(leanDir),cF:Math.cos(leanAmt),sF:Math.sin(leanAmt)};bodyCache.set(m.i,b);return b}const _vp=[0,0,0];const prand=makeRng(594800);const pgauss=()=>gaussOf(prand);let sporeGeo;if(baked){sporeGeo=baked.g.spores}else{sporeGeo=(()=>{const N_ALL=N_SPORE+N_PLUME_X;const position=new Float32Array(N_ALL*3);const color=new Float32Array(N_ALL*3);const aSeed=new Float32Array(N_ALL);const aCycle=new Float32Array(N_ALL*4);const aClump=new Float32Array(N_ALL*2);const aGate=new Float32Array(N_ALL*3);const c=new THREE.Color;for(let i=0;i<N_ALL;i++){const ext=i>=N_SPORE;const R=ext?prand:rand;const G=ext?pgauss:gauss;const highBand=ext?false:R()<.46;let x,y,z,revealT,revealInT;if(highBand){const a=R()*TAU,r=Math.pow(R(),.6)*13;const leftHalf=R()<.34;x=RING_C.x+Math.cos(a)*r+(leftHalf?.5+R()*4:2+R()*6.5);z=RING_C.z+Math.sin(a)*r*.9+(leftHalf?-4.5+R()*3.5:.5+R()*4.5);y=leftHalf?1.9+Math.pow(R(),.85)*3.4:2.2+Math.pow(R(),.85)*6.2;revealT=-1;revealInT=-1}else{const src=SRC_NEAR[Math.min(SRC_NEAR.length-1,Math.floor(Math.pow(R(),2)*SRC_NEAR.length))];const B=bodyOf(src);const aW=Math.PI*(1+.98*Math.pow(R(),.45));const uu=.92+Math.pow(R(),.6)*.2;const e=capUnderPt(uu,aW-B.azFacing);varyPoint(B.V,e.x,e.y,e.z,_vp);let lx=_vp[0]*B.ca-_vp[2]*B.sa;let ly=_vp[1]-(.06+Math.pow(R(),1.5)*.62);let lz=_vp[0]*B.sa+_vp[2]*B.ca;lx+=pgauss()*.06;lz+=pgauss()*.06;lx*=B.s;ly*=B.s;lz*=B.s;const l=lx*B.cd+lz*B.sd,tt=-lx*B.sd+lz*B.cd;const l2=l*B.cF+ly*B.sF,y2=-l*B.sF+ly*B.cF;x=src.x+(l2*B.cd-tt*B.sd);y=src.gy+y2;z=src.z+(l2*B.sd+tt*B.cd);revealT=src.reveal;revealInT=src.revealIn??src.reveal}position[i*3]=x;position[i*3+1]=y;position[i*3+2]=z;aSeed[i]=R()*1e3;aCycle[i*4]=highBand?26+R()*22:95+R()*70;aCycle[i*4+1]=R();aCycle[i*4+2]=SZ_MIN+Math.pow(R(),SZ_POW)*SZ_SPAN;aCycle[i*4+3]=highBand?7+R()*7:4.4+R()*3;heat(TONE_MIN+Math.pow(R(),TONE_POW)*TONE_SPAN,c);color[i*3]=c.r;color[i*3+1]=c.g;color[i*3+2]=c.b;const clump=Math.floor(R()*14);aClump[i*2]=clump*2.399+G()*.15;aClump[i*2+1]=R()<.18?1:0;aGate[i*3]=revealT;aGate[i*3+1]=highBand?1:0;aGate[i*3+2]=revealInT}const g=new THREE.BufferGeometry;g.setAttribute("position",new THREE.BufferAttribute(position,3));g.setAttribute("color",new THREE.BufferAttribute(color,3));g.setAttribute("aSeed",new THREE.BufferAttribute(aSeed,1));g.setAttribute("aCycle",new THREE.BufferAttribute(aCycle,4));g.setAttribute("aClump",new THREE.BufferAttribute(aClump,2));g.setAttribute("aGate",new THREE.BufferAttribute(aGate,3));return g})()}{const outOf=new Map(SPORE_SOURCES.map(m=>[Math.fround(m.reveal),m.revealOut??m.reveal]));const gate=sporeGeo.getAttribute("aGate");const out=new Float32Array(gate.count);for(let i=0;i<gate.count;i++)out[i]=outOf.get(gate.getX(i))??gate.getX(i);sporeGeo.setAttribute("aOut",new THREE.BufferAttribute(out,1))}const sporeMat=new THREE.ShaderMaterial({uniforms:{uTime:uniforms.uTime,uPull:uniforms.uPull,uPullRaw:uniforms.uPullRaw,uRevIn:uniforms.uRevIn,uAmount:uniforms.uAmount,uBodyAmount:bodyAmount,uFogNear:uniforms.uFogNear,uFogFar:uniforms.uFogFar,uMap:{value:glowTex},uWind:{value:BREEZE.clone()}},vertexShader:`
      #define MIN_PT 1.7
      attribute float aSeed;
      attribute vec4 aCycle;   // period, phase, size, carry
      attribute vec2 aClump;   // clump phase, peel flag
      attribute vec3 aGate;    // reveal threshold, mode, arrival threshold
      attribute float aOut;    // the owner's departure rung
      uniform float uTime, uPull, uPullRaw, uRevIn, uAmount, uBodyAmount;
      ${SPORE_RETRACT_GLSL}
      uniform vec3 uWind;
      varying vec3 vColor;
      varying float vAlpha, vFog, vShrink, vBlur, vTw;
      float hash(float n) { return fract(sin(n) * 43758.5453); }

      // Mirror of organism.js §10b breeze() — a chapter-owned copy, the same
      // one clones.js keeps in JS for the bodies' sway (organism is read-only
      // and its instance is private to that closure). Three modes under one
      // ~48 s gust swell. If the hero's wind ever changes, both mirrors move.
      float breeze(float t) {
        float g = 0.55 + 0.45 * sin(t * 0.13 + 0.6);
        return g * (0.62 * sin(t * 1.20)
                  + 0.26 * sin(t * 1.83 + 1.3)
                  + 0.07 * sin(t * 2.60 + 2.7));
      }
      // ...and its antiderivative, which is what a stateless shader needs.
      // organism/spores.js applies the gust to the drift as a SPEED law
      // (carry *= 0.72 + 0.28*breeze(t)) and integrates it one frame at a
      // time. Here there are no frames — position must be a closed form in
      // uTime — so the speed law is integrated once, analytically. The gust
      // swell G is ~40x slower than the three sway modes, so carrying it as a
      // factor and integrating only the modes (amplitude/omega each) is exact
      // to a few percent, which is well inside the amplitude's own taste
      // band. Peak |breezeInt| ~= 0.686 s; d/dt of this IS breeze(t), so the
      // SPEED modulation a viewer sees is the hero's, to the digit.
      float breezeInt(float t) {
        float g = 0.55 + 0.45 * sin(t * 0.13 + 0.6);
        return -g * (0.516667 * cos(t * 1.20)
                   + 0.142077 * cos(t * 1.83 + 1.3)
                   + 0.026923 * cos(t * 2.60 + 2.7));
      }

      void main() {
        float mode = aGate.y;
        // the same threshold set the body's own strokes read (world.js
        // uRevIn): the depth-dealt arrival rung while the field kindles out
        // of the dark, the authored rung on every departure — so a plume
        // kindles WITH its body under either deal, never over a dark one.
        float th = uRevIn > 0.5 ? aGate.z : aOut;
        float reveal = aGate.x < -0.5 ? 1.0
                     : smoothstep(th, th + ${REVEAL_W.toFixed(2)}, uPull);
        // the broad band forms as the sky opens
        // band window 0.30-0.72 -> 0.34-0.96 (2026-08-10, Hannah's brief
        // item 3): the broad band used to be fully formed by uPull 0.72 —
        // well before the town had half-kindled — which front-loaded the
        // sky and made the whole arrival read abrupt. It now forms across
        // the entire kindle ladder and finishes with the last bodies
        // (REV_HI 0.90), still saturated well before the rest's 1.12, so
        // the rest frame (and final@* goldens) are untouched.
        float bandGate = mode > 0.5 ? smoothstep(0.34, 0.96, uPull) : 1.0;
        float t = fract(uTime / aCycle.x + aCycle.y);
        float h1 = hash(aSeed * 12.9898), h2 = hash(aSeed * 78.233 + 1.0);
        vec3 p = position;
        // THE CARRY. One wind, one vector, for both cohorts — the separate
        // rise term is gone into uWind's own 0.62 y/x lean, which is the
        // diagonal the hero's plume climbs.
        //
        // The gust: the hero's 0.72 + 0.28*breeze speed law, integrated.
        // The 1/0.72 renormalises the MEAN back to the shipped drift rate, so
        // this adds a surge (+-38% of speed, coherent across the whole field)
        // and does not quietly slow the cloud down.
        float spd = aCycle.w / aCycle.x;                 // world units / second
        // The plume's travel is BOTTOM-WEIGHTED like the hero's standing
        // cloud (organism/spores.js seeds travel = age^1.3 * 5.2 — half its
        // dots sit within ~2 u of the gills, which is why the hero's plume
        // reads as a body exhaling and not as sky dust). Warping the carry
        // rather than the phase keeps the recycle cadence and the alpha
        // window untouched: the dot spends most of its LIFE near the seat
        // and commits to the climb late, so the time-average density is the
        // hero's own bottom-heavy cone. The band keeps its linear drift.
        float tc = mix(pow(t, 1.35), t, mode);
        float carry = (aCycle.w * tc + 0.28 * spd * breezeInt(uTime)) / 0.72;
        // Cluster-coherent eddies: whole clumps wheel together. Halved from
        // (1.5, 0.75, 1.35) — they used to be the ONLY motion in this layer
        // with any character and had grown into a slow lava-lamp swirl; now
        // the wind carries the cloud and these are its texture. The PLUMES
        // get a quarter of even that: the hero's shed spreads by
        // 0.07 + age*0.8 around its drift and stays a legible stream for
        // its whole length, and a plume is only a plume while it is tighter
        // than the air it is crossing.
        float tight = mix(0.25, 1.0, mode);
        float e = aClump.x;
        vec3 eddy = vec3(
          sin(uTime * 0.10 + e) * 0.75,
          cos(uTime * 0.083 + e * 1.3) * 0.38,
          sin(uTime * 0.067 + e * 2.1) * 0.68
        ) * (0.35 + 0.65 * t) * tight;
        // peel-away cohort: diverges after mid-life
        float peel = aClump.y * smoothstep(0.45, 0.9, t);
        vec3 peelV = vec3(-1.2 - h1 * 1.6, 0.9, (h2 - 0.5) * 4.0) * peel * tight;
        p += uWind * carry + eddy + peelV;
        // scatter across the drift. The PLUME cohort takes the hero's own
        // widening-with-age cone (organism/spores.js: spread = 0.07 + age*0.8,
        // gaussian on x, x0.72 on y, x0.6 on z — approximated at +-1 sigma by
        // the uniform hashes): with the seat now a tight margin crescent, the
        // cone is what makes a member's plume the hero's slow diffuse fan
        // rather than a thin fast stream. The band keeps its shipped scatter.
        float h3 = hash(aSeed * 45.164 + 2.0);
        float spread = 0.07 + 0.80 * tc;   // the hero's cone widens with TRAVEL
        vec3 cone = vec3((h1 - 0.5) * 2.0 * spread,
                         (h3 - 0.5) * 2.0 * spread * 0.72,
                         (h2 - 0.5) * 2.0 * spread * 0.6);
        vec3 bandSc = vec3((h1 - 0.5) * 1.2 * t, 0.0, (h2 - 0.5) * 1.6 * t);
        p += mix(cone, bandSc, mode);
        // ONE life window, both cohorts, on the particle's own phase. The
        // band used to fade on a sinusoid unrelated to its drift phase, which
        // teleported it back to its birth point mid-cycle while visible —
        // survivable while it drifted flat, a visible FALL now that the wind
        // lifts it. The band's window is wider (it is the long-lived mass).
        float life = mode > 0.5
          ? smoothstep(0.0, 0.10, t) * (1.0 - smoothstep(0.80, 1.0, t))
          : smoothstep(0.0, 0.07, t) * (1.0 - smoothstep(0.72, 1.0, t));
        // The 0.55-1.0 per-particle dimmer is the BAND's (broken-haze texture);
        // the hero's shed has no such term, so the plume cohort runs at full
        // alpha like the hero's own dots — the twinkle is the only shimmer.
        // Body-born plumes retire with their owners. Only the independent
        // drift band belongs to the sky's deliberately longer fade.
        vAlpha = life * reveal * bandGate * mix(1.0, 0.55 + 0.45 * h2, mode)
          * mix(uBodyAmount, uAmount, mode);
        // leaving: the plume is swept out top-down ahead of its own body
        if (mode < 0.5 && uRevIn < 0.5) {
          float high = clamp((p.y - position.y + 0.5) / 3.5, 0.0, 1.0);
          vAlpha *= sporeRetract(aOut, departWidth(aOut), high, uPullRaw);
        }
        vColor = color;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vFog = -mv.z;
        // near-camera fade: receding through the cloud must not blow out
        vAlpha *= smoothstep(1.6, 3.4, length(mv.xyz));
        // The hero's own twinkle (organism.js makePoints: vTw). It rides BOTH
        // gl_PointSize and the fragment's brightness there, so it is carried to
        // both here too: on the size it pumps the MIN_PT floor's vShrink, on
        // the light it is the shimmer itself. The faint half of the cloud
        // sparkles; the sparks hold steady.
        vTw = 0.85 + 0.15 * sin(uTime * 1.4 + aSeed * 7.0);
        float tw = vTw;
        // ...and its depth-of-field, on this chapter's own focal band (see
        // FOCAL_D). Outside the band a sprite grows and dims by the hero's
        // exact coefficients, which is what keeps the far field's spores the
        // same APPARENT size as the near ones instead of vanishing under
        // MIN_PT. vBlur goes to the fragment as the matching dim.
        vBlur = clamp(abs(vFog - ${FOCAL_D.toFixed(1)}) / ${FOCAL_R.toFixed(1)}, 0.0, 1.0);
        float sz = aCycle.z * tw * (300.0 / -mv.z) * (1.0 + 1.35 * vBlur);
        vShrink = 1.0;
        if (sz < MIN_PT) { vShrink = (sz * sz) / (MIN_PT * MIN_PT); sz = MIN_PT; }
        gl_PointSize = sz;
        gl_Position = projectionMatrix * mv;
      }
    `,fragmentShader:`
      uniform sampler2D uMap;
      uniform float uFogNear, uFogFar;
      varying vec3 vColor;
      varying float vAlpha, vFog, vShrink, vBlur, vTw;
      void main() {
        vec4 t = texture2D(uMap, gl_PointCoord);
        float fogF = clamp((uFogFar - vFog) / (uFogFar - uFogNear), 0.0, 1.0);
        gl_FragColor = vec4(vColor * t.a * vTw * vAlpha * fogF * vShrink
                            * (1.0 - 0.55 * vBlur) * ${SPORE_GAIN.toFixed(1)}, 1.0);
      }
    `,vertexColors:true,blending:THREE.AdditiveBlending,transparent:true,depthWrite:false});const hiddenReveals=new Set(SPORE_SOURCES.filter(m=>m.omitOnPhone).map(m=>Math.fround(m.reveal)));const fullIndex=sporeGeo.index;let phoneIndex;function showPhonePlumes(phone){if(phone&&!phoneIndex){const gate=sporeGeo.getAttribute("aGate");const keep=[];for(let i=0;i<gate.count;i++){if(!hiddenReveals.has(gate.getX(i)))keep.push(i)}sporeGeo.setIndex(keep);phoneIndex=sporeGeo.index}const index=phone?phoneIndex:fullIndex;if(sporeGeo.index!==index)sporeGeo.setIndex(index)}const sporePts=new THREE.Points(sporeGeo,sporeMat);sporePts.frustumCulled=false;group.add(sporePts);const trees=makeBatch();if(!baked){const head=REST.headingDeg*Math.PI/180;for(const[band,distLo,distHi,n,toneB]of[[0,26,34,11,.17],[1,36,46,15,.125]]){for(let i=0;i<n;i++){const rel=-.62+i/(n-1)*1.5+gauss()*.05;if(rel>.08&&rel<.32)continue;if(rel<-.24&&i%3===1)continue;const leftDim=.6+.4*Math.min(1,Math.max(0,(rel+.46)/.3));const th=head+rel;const dist=distLo+rand()*(distHi-distLo);const x=REST.x+Math.cos(th)*dist;const z=REST.z+Math.sin(th)*dist;const gy=groundY(x,z);const h=(rel<-.3?2.6:4)+rand()*(band?4.5:3);const tw=rand()*TAU;const meta={tw,reveal:-1};const tone=toneB*leftDim;trees.seg(x,gy,z,x+gauss()*.1,gy+h,z+gauss()*.1,tone,tone*1.3,meta);const NB=4+Math.floor(rand()*2);const face=Math.atan2(REST.z-z,REST.x-x)+Math.PI/2;for(let b=0;b<NB;b++){const u=b/NB;const by=gy+h*(.18+.78*u);const bw=(1-u*.85)*(1.3+rand()*1.2);for(const sgn of[-1,1]){trees.seg(x,by,z,x+Math.cos(face)*bw*sgn,by-bw*.55,z+Math.sin(face)*bw*sgn,tone*1.25,tone*.55,meta)}}trees.seg(x,gy+h,z,x+gauss()*.05,gy+h+.5+rand()*.4,z+gauss()*.05,tone*1.3,tone*.6,meta)}}}const treeMat=makeStrandMat(uniforms,.7);const treeLines=new THREE.LineSegments(baked?baked.g.trees:trees.geo(),treeMat);treeLines.frustumCulled=false;counts.treeSegs=trees.segCount;const sprites=[];const addSprite=(x,y,z,sx,sy,tone,base,drift)=>{const mat=new THREE.SpriteMaterial({map:glowTex,color:heat(tone,new THREE.Color).clone(),transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending});const s=new THREE.Sprite(mat);s.position.set(x,y,z);s.scale.set(sx,sy,1);group.add(s);sprites.push({mat,base,drift,spr:s,x0:x});return s};{const head=REST.headingDeg*Math.PI/180;const bakedSprites=baked?baked.sprites:null;let si=0;for(const[rel,dist,sx,sy,tone,base]of[[-.3,30,16,5,.34,.065],[.05,33,22,6,.36,.07],[.42,28,18,5.5,.34,.065],[.75,36,20,6,.32,.055]]){const x=REST.x+Math.cos(head+rel)*dist;const z=REST.z+Math.sin(head+rel)*dist;const y=bakedSprites?bakedSprites[si].y:1.6+rand()*1.2;const drift=bakedSprites?bakedSprites[si].drift:rand()*TAU;si++;addSprite(x,y,z,sx,sy,tone,base,drift)}const m1x=REST.x+Math.cos(head-.34)*15;const m1z=REST.z+Math.sin(head-.34)*15;{const y=bakedSprites?bakedSprites[si].y:1.9;const drift=bakedSprites?bakedSprites[si].drift:rand()*TAU;si++;addSprite(m1x,y,m1z,15,3.6,.36,.052,drift)}const m2x=REST.x+Math.cos(head+.3)*19;const m2z=REST.z+Math.sin(head+.3)*19;{const y=bakedSprites?bakedSprites[si].y:2.3;const drift=bakedSprites?bakedSprites[si].drift:rand()*TAU;si++;addSprite(m2x,y,m2z,18,4.2,.34,.045,drift)}const gx=REST.x+Math.cos(head+.1)*40;const gz=REST.z+Math.sin(head+.1)*40;{const y=bakedSprites?bakedSprites[si].y:4.5;const drift=bakedSprites?bakedSprites[si].drift:rand()*TAU;si++;addSprite(gx,y,gz,42,11,.5,.06,drift)}const lx=REST.x+Math.cos(head-.46)*38;const lz=REST.z+Math.sin(head-.46)*38;{const y=bakedSprites?bakedSprites[si].y:3.6;const drift=bakedSprites?bakedSprites[si].drift:rand()*TAU;addSprite(lx,y,lz,26,8,.44,.042,drift)}}function addHorizonPlumes(bodies){const hr=makeRng(594046);const head=REST.headingDeg*Math.PI/180;const relOf=b=>{const a=Math.atan2(b.z-REST.z,b.x-REST.x)-head;return Math.atan2(Math.sin(a),Math.cos(a))};const distOf=b=>Math.hypot(b.x-REST.x,b.z-REST.z);const sources=bodies.filter(b=>b.tier>=4&&Number.isFinite(b.reveal)).filter(b=>{const rel=relOf(b);return rel>-.22&&rel<.85&&!(rel>.06&&rel<.34)}).sort((a,b)=>distOf(b)-distOf(a)).slice(0,12);const FALL=70,LOFT=40;const N=sources.length*(FALL+LOFT);const position=new Float32Array(N*3),aShed=new Float32Array(N*4);const aGate=new Float32Array(N*3),aBody=new Float32Array(N);let i=0;sources.forEach(b=>{for(let k=0;k<FALL+LOFT;k++,i++){position[i*3]=b.x;position[i*3+1]=b.gy;position[i*3+2]=b.z;const loft=k>=FALL;aShed[i*4]=hr()*1e3;aShed[i*4+1]=loft?60+hr()*50:20+hr()*14;aShed[i*4+2]=hr();aShed[i*4+3]=loft?1:0;aBody[i]=b.s;aGate[i*3]=b.reveal;aGate[i*3+1]=0;aGate[i*3+2]=b.revealIn??b.reveal}});const g=new THREE.BufferGeometry;g.setAttribute("position",new THREE.BufferAttribute(position,3));g.setAttribute("aShed",new THREE.BufferAttribute(aShed,4));g.setAttribute("aBody",new THREE.BufferAttribute(aBody,1));g.setAttribute("aGate",new THREE.BufferAttribute(aGate,3));const mat=new THREE.ShaderMaterial({uniforms:{uTime:uniforms.uTime,uPull:uniforms.uPull,uRevIn:uniforms.uRevIn,uBodyAmount:bodyAmount,uAerialSeatAmount:aerialSeatAmount,uAerialSeatStagger:aerialSeatStagger,uColonyRetiring:seatRetiring,uColonyRetirementStart:seatRetirementStart,uColonySeatRetiring:seatRetiring,uColonySeatRetirementStart:seatRetirementStart,uPurposeAerial:purposeAerial,uPullRaw:uniforms.uPullRaw,uOriginalRingPresence:originalRingPresence,uFogNear:uniforms.uFogNear,uFogFar:uniforms.uFogFar},vertexShader:`
        ${COLONY_RETIREMENT_GLSL}
        ${COLONY_SEAT_RETIREMENT_GLSL}
        ${COLONY_SEAT_ARRIVAL_GLSL}
        attribute vec4 aShed;    // seed, period, phase, cohort (0 drop, 1 lofted)
        attribute float aBody;   // the owner's scale
        attribute vec3 aGate;    // reveal threshold, mode, arrival threshold
        uniform float uTime, uPull, uPullRaw, uRevIn, uFogNear, uFogFar, uBodyAmount, uPurposeAerial, uOriginalRingPresence;
        uniform float uAerialSeatAmount, uAerialSeatStagger;
        varying float vAlpha;
        varying vec3 vColor;
        ${SPORE_RETRACT_GLSL}
        float hash(float n) { return fract(sin(n) * 43758.5453); }
        void main() {
          float th = uRevIn > 0.5 ? aGate.z : aGate.x;
          float reveal = smoothstep(th, th + ${REVEAL_W.toFixed(2)}, uPull);
          // Mobile Purpose uses the detailed aerial seats with their authored
          // .14-wide raw-pull reveal, rather than the ring's alternate deal.
          reveal = mix(reveal, smoothstep(aGate.x, aGate.x + 0.14, uPullRaw), uPurposeAerial);
          float t = fract(uTime / aShed.y + aShed.z);
          float h1 = hash(aShed.x * 12.9898), h2 = hash(aShed.x * 78.233 + 1.), h3 = hash(aShed.x * 45.164 + 2.);
          float s = aBody;
          vec3 wind = normalize(vec3(${BREEZE.x.toFixed(4)}, 0.0, ${BREEZE.z.toFixed(4)}));
          vec3 side = vec3(-wind.z, 0., wind.x);
          float ang = h2 * 6.2832, rr = ${CAP_R.toFixed(2)} * s * (0.18 + 0.72 * sqrt(h1));
          vec3 p = position + vec3(cos(ang) * rr, ${CAP_Y.toFixed(2)} * s * 0.80, sin(ang) * rr);
          float fall = p.y - position.y;
          float life, glow;
          if (aShed.w < 0.5) {
            float tf = 0.30;
            float k = clamp(t / tf, 0., 1.);
            p.y -= fall * k;
            p += wind * (0.25 + 1.6 * h3) * s * 3.0 * k + side * (h1 - 0.5) * 1.2 * s * k;
            p.y = max(p.y, position.y + 0.03);
            glow = mix(1.0, 0.45, step(tf, t));
            life = smoothstep(0., 0.04, t) * (1. - smoothstep(0.55, 1., t));
          } else {
            float lift = smoothstep(0., 0.12, t);
            p.y += (0.4 + 0.8 * h1) * s * 3.0 * lift;
            float carry = smoothstep(0.06, 1., t);
            p += wind * (8. + 10. * h3) * carry + vec3(0., (1.0 + 1.8 * h2) * carry, 0.);
            p += (side * sin(uTime * 0.07 + aShed.x) + vec3(0., 0.4 * cos(uTime * 0.05 + aShed.x * 1.7), 0.)) * 1.2 * carry;
            life = smoothstep(0., 0.06, t) * (1. - smoothstep(0.65, 1., t));
            glow = 0.75;
          }
          vec4 mv = modelViewMatrix * vec4(p, 1.);
          float depth = -mv.z;
          float fogF = clamp((uFogFar - depth) / max(1., uFogFar - uFogNear), 0., 1.);
          float tw = 0.8 + 0.2 * sin(uTime * 1.4 + aShed.x * 7.);
          // Both representations share one plume. Sum their complementary
          // contributions so it stays alight through the midpoint.
          // THE AERIAL SEATS READ THE COLONY'S OWN SEAT LAW (manifesto/
          // colony.js): the same per-seat spiral arrival and the same
          // retirement continuity gate, so a plume can never stand over a
          // mushroom that has not arrived, nor outlive one that has gone.
          float seatBase = mix(uAerialSeatAmount,
            colonySeatArrival(uAerialSeatAmount, position.xz), uAerialSeatStagger);
          float seatRetire = uAerialSeatAmount > 0.000001
            ? colonySeatPresence(uAerialSeatAmount, position.xz) / uAerialSeatAmount : 0.0;
          if (uRevIn < 0.5) {
            float high = clamp((p.y - position.y) / (s * 5.0), 0., 1.);
            reveal *= sporeRetract(aGate.x, ${REVEAL_W.toFixed(2)}, high, uPullRaw);
          }
          float owner = min(1., reveal * uBodyAmount * max(uOriginalRingPresence, uPurposeAerial) +
            seatBase * seatRetire);
          vAlpha = life * glow * owner * fogF * tw;
          vColor = mix(vec3(1.0, 0.70, 0.36), vec3(1.0, 0.86, 0.60), h2);
          // one apparent size at any depth: the colony's pixel band
          gl_PointSize = clamp(0.22 * 300. / max(depth, 1.), 1.6, 2.8) * mix(1., 0.8, 1. - glow);
          gl_Position = projectionMatrix * mv;
          if (vAlpha < 0.002) gl_Position = vec4(2., 2., 2., 1.);
        }
      `,fragmentShader:`
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.;
          float a = pow(max(0., 1. - d * d), 1.5);
          gl_FragColor = vec4(vColor * a * vAlpha, 1.);
        }
      `,blending:THREE.AdditiveBlending,transparent:true,depthWrite:false});const pts=new THREE.Points(g,mat);pts.frustumCulled=false;group.add(pts);counts.horizonPlumes=sources.length;return pts}if(baked)Object.assign(counts,baked.counts);return{group,counts,geometries:{spores:sporePts.geometry,trees:treeLines.geometry},bakePayload:{spores:counts.spores,treeSegs:counts.treeSegs,sprites:sprites.map(s=>({y:s.spr.position.y,drift:s.drift}))},addHorizonPlumes,setAerialSeatAmount(amount,retreat=0,stagger=false){const next=Math.max(0,Math.min(1,amount));const mode=Math.max(0,Math.min(1,retreat));if(mode>0&&!seatRetiring.value)seatRetirementStart.value=Math.max(next,aerialSeatAmount.value);seatRetiring.value=mode;aerialSeatAmount.value=next;aerialSeatStagger.value=stagger?1:0},setPurposeAerial(on){purposeAerial.value=on?1:0},setOriginalRingPresence(amount){originalRingPresence.value=Math.max(0,Math.min(1,amount))},update(t,amount){showPhonePlumes(typeof window!=="undefined"&&window.innerWidth<=620&&window.innerHeight>window.innerWidth);for(const s of sprites){s.mat.opacity=s.base*amount*(.8+.2*Math.sin(t*.05+s.drift));s.spr.position.x=s.x0+Math.sin(t*.03+s.drift)*.6}}}}
