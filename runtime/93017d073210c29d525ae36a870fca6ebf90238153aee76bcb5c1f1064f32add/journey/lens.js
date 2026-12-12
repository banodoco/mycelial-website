import*as THREE from"three";import{visibleViewport}from"../visible-viewport.js";import{ShaderPass}from"three/addons/postprocessing/ShaderPass.js";import{startOf,endOf,restProgress}from"./route.js";import{SEAM_FOG_DIPS}from"./constants.js";import{smooth01}from"./lib/ease.js";const GradeShader={name:"SpikeGradePass",uniforms:{tDiffuse:{value:null},uTime:{value:0},uResolution:{value:null},uGrainSeed:{value:0},uGrainAmt:{value:.03},uLift:{value:new THREE.Vector3(.006,.0037,.0017)},uGain:{value:1},uHalation:{value:1},uAberration:{value:1},uVignette:{value:.34},uFocusOn:{value:0},uFocusUv:{value:null},uAmount:{value:1}},vertexShader:`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,fragmentShader:`
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uResolution;
    uniform float uGrainSeed;
    uniform float uGrainAmt;
    uniform vec3 uLift;
    uniform float uGain;
    uniform float uHalation;
    uniform float uAberration;
    uniform float uVignette;
    uniform float uFocusOn;
    uniform vec2 uFocusUv;
    uniform float uAmount;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453123);
    }
    float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

    void main() {
      vec2 uv = vUv;
      vec2 centered = uv - 0.5;
      float dist2 = dot(centered, centered);

      // --- restrained edge-weighted RGB aberration: zero in the central ~45% ---
      vec3 base;
      {
        float amt = uAberration * smoothstep(0.16, 0.55, dist2) * 1.4;
        vec2 dir = (dist2 > 1e-7) ? normalize(centered) : vec2(0.0);
        vec2 off = dir * amt / max(uResolution.y, 1.0);
        base = vec3(
          texture2D(tDiffuse, uv + off).r,
          texture2D(tDiffuse, uv).g,
          texture2D(tDiffuse, uv - off).b);
      }

      // --- selective warm halation: red-orange bleed around hot cores only,
      //     with a slight +x asymmetry (a lens artifact, not a bloom) ---
      vec3 halation = vec3(0.0);
      if (uHalation > 0.01) {
        vec2 px = 1.0 / uResolution;
        vec2 bias = vec2(3.0, 0.0) * px;
        vec3 acc = vec3(0.0);
        acc += texture2D(tDiffuse, uv + vec2( 9.0,  0.0) * px + bias).rgb;
        acc += texture2D(tDiffuse, uv + vec2(-7.0,  4.0) * px + bias).rgb;
        acc += texture2D(tDiffuse, uv + vec2( 0.0,  9.0) * px + bias).rgb;
        acc += texture2D(tDiffuse, uv + vec2( 0.0, -9.0) * px + bias).rgb;
        acc += texture2D(tDiffuse, uv + vec2( 6.5,  6.5) * px + bias).rgb;
        acc += texture2D(tDiffuse, uv + vec2(-6.5, -6.5) * px + bias).rgb;
        acc /= 6.0;
        // linear-HDR knee: only genuinely hot cores (post-bloom) contribute
        float excess = max(luma(acc) - 0.55, 0.0);
        float focusBoost = 1.0;
        if (uFocusOn > 0.5) {
          focusBoost += smoothstep(0.35, 0.0, distance(uv, uFocusUv)) * 0.7;
        }
        halation = excess * vec3(1.0, 0.42, 0.15) * 0.55 * uHalation * focusBoost;
      }

      vec3 color = base + halation;

      // --- grade: lifted warm near-black, warm gain in the lows ---
      color = uLift + color * (1.0 - uLift.r);
      float lum = luma(color);
      vec3 gain = vec3(1.055, 1.015, 0.945); // amber-led, restrained cool
      color *= mix(vec3(1.0), gain, 1.0 - clamp(lum * 1.6, 0.0, 1.0));

      // --- per-leg exposure gain (1.0 everywhere except the Final leg,
      //     where the grade supplies the still's missing luminosity) ---
      color *= uGain;

      // --- highlight roll-off toward ember (never clip to white) ---
      // In linear HDR, pull very hot values toward the ember axis BEFORE the
      // OutputPass tonemap, so ACES receives colour, not white.
      {
        vec3 ember = vec3(1.0, 0.72, 0.42);
        float roll = smoothstep(0.85, 3.2, lum);
        vec3 emberised = ember * lum;
        color = mix(color, emberised, roll * 0.42);
      }

      // --- luminance-weighted fine animated grain (post-TAA, pre-tonemap) ---
      {
        float gl = clamp(luma(color) * 2.2, 0.0, 1.0);
        float n = hash(uv * uResolution + vec2(uGrainSeed, uGrainSeed * 1.7)) - 0.5;
        // strongest in shadow/midtone, suppressed in the hot cores
        float weight = mix(1.0, 0.12, smoothstep(0.35, 0.85, gl));
        color += n * uGrainAmt * weight * (0.25 + luma(color));
      }

      // --- soft vignette, clean centre ---
      {
        float vd = length(centered);
        float vig = smoothstep(0.42, 0.95, vd);
        color *= (1.0 - vig * uVignette);
      }

      // master crossfade back to the untouched hero frame
      vec3 raw = texture2D(tDiffuse, vUv).rgb;
      color = mix(raw, color, clamp(uAmount, 0.0, 1.0));

      gl_FragColor = vec4(max(color, 0.0), 1.0);
    }
  `};const LOOK_BASE={gain:1,lift:1,warm:0,hal:1,vig:.34,grain:.03};const LOOK_KEYS=[{p:0,...LOOK_BASE},{p:endOf("inspire"),...LOOK_BASE},{p:endOf("equip"),...LOOK_BASE},{p:startOf("connect")+.06,gain:1,lift:1,warm:.1,hal:.62,vig:.35,grain:.031},{p:endOf("connect"),gain:1,lift:1,warm:.1,hal:.62,vig:.35,grain:.031},{p:startOf("owned")+.08,gain:1.02,lift:1.35,warm:.55,hal:.85,vig:.36,grain:.035},{p:endOf("owned"),gain:1.02,lift:1.35,warm:.55,hal:.85,vig:.36,grain:.035},{p:restProgress("final")+.005,gain:1.14,lift:1.18,warm:.3,hal:1.25,vig:.29,grain:.03},{p:1,gain:1.14,lift:1.18,warm:.3,hal:1.25,vig:.29,grain:.03}];const LIFT_BASE=new THREE.Vector3(.006,.0037,.0017);const LIFT_WARM=new THREE.Vector3(.0068,.0034,9e-4);const LOOK_CHANNELS=["gain","lift","warm","hal","vig","grain"];function lookAt(p,out){let a=LOOK_KEYS[0],b=LOOK_KEYS[LOOK_KEYS.length-1];for(let i=0;i<LOOK_KEYS.length-1;i++){if(p>=LOOK_KEYS[i].p&&p<=LOOK_KEYS[i+1].p){a=LOOK_KEYS[i];b=LOOK_KEYS[i+1];break}}const t=smooth01((p-a.p)/Math.max(b.p-a.p,1e-6));for(const k of LOOK_CHANNELS)out[k]=a[k]+(b[k]-a[k])*t;for(const d of SEAM_FOG_DIPS){const bell=smooth01(1-Math.abs(p-d.c)/d.w);if(bell>0){out.grain+=.014*bell;out.lift*=1+.55*bell;out.warm=Math.min(1,out.warm+.4*bell);out.vig+=.045*bell;out.hal*=1-.3*bell}}return out}function hardenTAA(composer){const taa=composer.passes.find(ps=>ps&&ps.history&&ps.blendMat);if(!taa){console.warn("[journey-lens] TAA pass not found — history sanitise NOT installed");return false}if(/sanitise/.test(taa.blendMat.fragmentShader))return true;taa.blendMat.fragmentShader=`
    uniform sampler2D tDiffuse; uniform sampler2D tHistory; uniform float uW;
    varying vec2 vUv;
    void main() {
      // W5 history sanitise: on this ANGLE/Metal stack a NaN pixel in the
      // feedback loop is otherwise held forever (mix(x, NaN, 0.0) is NaN).
      // Non-finite history is replaced by the current frame; a non-finite
      // blend result flushes to black for one frame. Either way the loop
      // re-converges instead of blacking the composer permanently.
      vec4 c = texture2D(tDiffuse, vUv);
      vec4 h = texture2D(tHistory, vUv);
      float hs = h.r + h.g + h.b + h.a;
      if (isnan(hs) || isinf(hs)) h = c;
      vec4 o = mix(c, h, uW);
      float os = o.r + o.g + o.b + o.a;
      if (isnan(os) || isinf(os)) o = vec4(0.0, 0.0, 0.0, 1.0);
      gl_FragColor = o;
    }`;taa.blendMat.needsUpdate=true;console.info("[journey-lens] TAA history sanitise installed");return true}let _lens=null;export function createLens(sceneApi){if(_lens)return _lens;const{composer,renderer,camera}=sceneApi;hardenTAA(composer);const pass=new ShaderPass(GradeShader);const db=renderer.getDrawingBufferSize(new THREE.Vector2);pass.uniforms.uResolution.value=new THREE.Vector2(db.width,db.height);pass.uniforms.uFocusUv.value=new THREE.Vector2(.5,.5);const outIdx=composer.passes.length-1;composer.insertPass(pass,outIdx);visibleViewport.subscribe(()=>{const d=renderer.getDrawingBufferSize(new THREE.Vector2);pass.uniforms.uResolution.value.set(d.width,d.height)});const reduceMotion=typeof matchMedia==="function"?matchMedia("(prefers-reduced-motion: reduce)"):{matches:false,addEventListener(){}};const GRAIN_FROZEN_SEED=137;let tier=1;let userEnabled=true;let amount=1;const look={...LOOK_BASE};let override=null;let focusWorld=null;const _fv=new THREE.Vector3;sceneApi.addAnimator("journey-lens",t=>{pass.uniforms.uTime.value=t;pass.uniforms.uGrainSeed.value=reduceMotion.matches?GRAIN_FROZEN_SEED:t*97.13%1e3;if(focusWorld){_fv.copy(focusWorld).project(camera);pass.uniforms.uFocusUv.value.set((_fv.x+1)/2,(_fv.y+1)/2);pass.uniforms.uFocusOn.value=1}else{pass.uniforms.uFocusOn.value=0}});function applyLook(){const u=pass.uniforms;u.uGain.value=look.gain;u.uGrainAmt.value=look.grain;u.uVignette.value=look.vig;u.uHalation.value=tier>=2?0:look.hal;u.uAberration.value=tier>=2?0:1;u.uLift.value.lerpVectors(LIFT_BASE,LIFT_WARM,look.warm).multiplyScalar(look.lift)}applyLook();function syncEnabled(){pass.enabled=userEnabled&&amount>.002}syncEnabled();_lens={setEnabled(on){userEnabled=!!on;syncEnabled()},get enabled(){return pass.enabled},update(p){if(override)for(const k of LOOK_CHANNELS)look[k]=override[k];else lookAt(p,look);applyLook()},get look(){return{...look,tier}},lookOf(p){return lookAt(p,{})},setLookOverride(o){override=o||null},get amount(){return amount},setFocusHint(pos){if(!pos){focusWorld=null;return}(focusWorld||(focusWorld=new THREE.Vector3)).copy(pos)}};return _lens}
