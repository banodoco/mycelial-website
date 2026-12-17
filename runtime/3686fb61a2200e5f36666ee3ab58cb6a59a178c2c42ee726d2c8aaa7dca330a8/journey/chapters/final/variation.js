import{makeRng,CAP_Y,CAP_R,CAP_H}from"../../anatomy.js";const TAU=Math.PI*2;export function bodyVariation(seed){const r=makeRng(seed^11038);const broad=2*r()-1;const capW=1+.16*broad;const capH=1-.2*broad+.07*(2*r()-1);const lanky=2*r()-1;const stemH=1+.16*lanky;const stemW=1-.14*lanky+.06*(2*r()-1);const flare=.05+.24*Math.pow(r(),1.4);const twist=.32*(2*r()-1);const rimLobes=3+Math.floor(r()*5);const rimAmp=.035+.07*r();const rimDrop=.03+.08*r();const rimPhase=r()*TAU;const crumpLobes=3+Math.floor(r()*7);const crumpAmp=.055+.135*r();const crumpPhase=r()*TAU;const leanK=.8+.8*r();return{capW,capH,stemH,stemW,flare,twist,rimLobes,rimAmp,rimDrop,rimPhase,crumpLobes,crumpAmp,crumpPhase,leanK}}export const IDENTITY={capW:1,capH:1,stemH:1,stemW:1,flare:0,twist:0,rimLobes:3,rimAmp:0,rimDrop:0,rimPhase:0,crumpLobes:4,crumpAmp:0,crumpPhase:0,leanK:1};const RIM_INV=1/CAP_R;const CAPH_INV=1/CAP_H;export const VARY_GLSL=`
  uniform vec4 uVarA;   // capW, capH, stemH, stemW
  uniform vec4 uVarB;   // flare, twist, rimAmp, rimDrop
  uniform vec4 uVarC;   // rimLobes, rimPhase, crumpLobes, crumpPhase
  uniform vec4 uVarD;   // crumpAmp, -, -, -
  uniform mat4 uVarM;   // this layer's geometry frame -> the BODY frame
  uniform mat4 uVarMI;  // and back
  vec3 varyBody(vec3 p) {
    float r = length(p.xz);
    float a = atan(p.z, p.x + 1e-9);
    float mr = smoothstep(0.55, 1.20, r);
    float mv = max(mr, smoothstep(3.55, 3.95, p.y));
    // vertical: stalk stretch below, dome scale above, pinned at the rim
    float yS = p.y * uVarA.z;
    float yC = ${CAP_Y.toFixed(4)} * uVarA.z + (p.y - ${CAP_Y.toFixed(4)}) * uVarA.y;
    float y2 = mix(yS, yC, mv);
    // radial: stipe thickness + base flare below, cap width above
    float rS = uVarA.w + uVarB.x * exp(-p.y * 1.9);
    float rk = mix(rS, uVarA.x, mr);
    // the rim wave — one harmonic, radial and vertical together, windowed on
    // to the outer cap so the top and the underside scallop as one edge
    float edge = smoothstep(0.35, 1.00, r * ${RIM_INV.toFixed(6)});
    float wav = sin(uVarC.x * a + uVarC.y);
    float r2 = r * rk * (1.0 + uVarB.z * wav * edge);
    y2 += ${CAP_H.toFixed(4)} * uVarB.w * wav * edge;
    // the squiggles: an angular ripple over the dome, zero at apex and rim
    float u = clamp((p.y - ${CAP_Y.toFixed(4)}) * ${CAPH_INV.toFixed(6)}, 0.0, 1.0);
    y2 += uVarD.x * sin(uVarC.z * a + uVarC.w) * sin(3.14159265 * u);
    // and a gentle twist up the stalk, carried rigidly into the cap
    float t = clamp(p.y * ${(1/CAP_Y).toFixed(6)}, 0.0, 1.0);
    float aa = a + uVarB.y * t * t * (3.0 - 2.0 * t);
    return vec3(r2 * cos(aa), y2, r2 * sin(aa));
  }
  // THE FRAME HOP, and why it is not optional. The clone walk copies the
  // hero's spine verbatim, and that spine is NOT flat: the mushroom group
  // carries the
  // authored cap tilt and a throat offset, so a cap leaf's vertices live in a
  // tilted, translated frame while a stem leaf's live in the body frame. A map
  // applied to raw local coordinates would therefore mean two different things
  // on the two halves of one mushroom — the exact outline-vs-solid disagreement
  // this whole design exists to prevent. Each layer instead carries the exact
  // matrix from ITS geometry frame to the body frame, hops in, deforms, and
  // hops back. Identity for the stem side, the cap's own pose for the cap side.
  vec3 varyPt(vec3 p) {
    return (uVarMI * vec4(varyBody((uVarM * vec4(p, 1.0)).xyz), 1.0)).xyz;
  }
`;const sstep=(e0,e1,x)=>{const t=Math.max(0,Math.min(1,(x-e0)/(e1-e0)));return t*t*(3-2*t)};export function varyPoint(V,x,y,z,out){const r=Math.hypot(x,z);const a=Math.atan2(z,x+1e-9);const mr=sstep(.55,1.2,r);const mv=Math.max(mr,sstep(3.55,3.95,y));const yS=y*V.stemH;const yC=CAP_Y*V.stemH+(y-CAP_Y)*V.capH;let y2=yS+(yC-yS)*mv;const rS=V.stemW+V.flare*Math.exp(-y*1.9);const rk=rS+(V.capW-rS)*mr;const edge=sstep(.35,1,r*RIM_INV);const wav=Math.sin(V.rimLobes*a+V.rimPhase);const r2=r*rk*(1+V.rimAmp*wav*edge);y2+=CAP_H*V.rimDrop*wav*edge;const u=Math.max(0,Math.min(1,(y-CAP_Y)*CAPH_INV));y2+=V.crumpAmp*Math.sin(V.crumpLobes*a+V.crumpPhase)*Math.sin(Math.PI*u);const t=Math.max(0,Math.min(1,y/CAP_Y));const aa=a+V.twist*t*t*(3-2*t);out[0]=r2*Math.cos(aa);out[1]=y2;out[2]=r2*Math.sin(aa);return out}export function varyUniforms(V){return{uVarA:{value:[V.capW,V.capH,V.stemH,V.stemW]},uVarB:{value:[V.flare,V.twist,V.rimAmp,V.rimDrop]},uVarC:{value:[V.rimLobes,V.rimPhase,V.crumpLobes,V.crumpPhase]},uVarD:{value:[V.crumpAmp,0,0,0]}}}export const capRadiusK=V=>V.capW*(1+V.rimAmp);export const heightK=V=>(CAP_Y*V.stemH+CAP_H*V.capH)/(CAP_Y+CAP_H);export const baseRadiusK=V=>V.stemW+V.flare;
