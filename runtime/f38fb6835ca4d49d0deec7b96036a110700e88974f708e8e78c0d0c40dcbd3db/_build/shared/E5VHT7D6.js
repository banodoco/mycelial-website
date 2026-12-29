import*as THREE from"three";var CAP_Y=3.15;var CAP_R=2.35;var NEAR_LO="1.0";var NEAR_HI="3.0";var CAP_CLEARANCE_GLSL=`
      float capRimRadius(float a) {
        return 2.35 * (1.0 + 0.09 * cos(a - 3.6)
          + 0.045 * cos(2.0 * a - 1.1) + 0.018 * sin(3.0 * a + 4.1));
      }
      vec2 capCoordinates(vec3 p, float offset) {
        float u = 0.0, a = 0.0;
        for (int i = 0; i < 4; i++) {
          vec2 q = p.xz + vec2(offset * (1.0 - min(u * u, 1.0)), 0.0);
          a = atan(q.y, q.x);
          u = length(q) / capRimRadius(a);
        }
        return vec2(u, a);
      }
      float capRimHeight(float a) {
        float angle = atan(sin(a - 5.3), cos(a - 5.3));
        float fold = angle / 0.35;
        return -0.16 * cos(a - 3.6) + 0.05 * cos(2.0 * a + 0.7) - 0.13 * exp(-fold * fold);
      }
      vec2 capUnderside(vec3 p) {
        vec2 ua = capCoordinates(p, 0.075);
        float u = ua.x, a = ua.y;
        float v = clamp(u, 0.0, 1.0);
        float rim = capRimHeight(a);
        float margin = max(0.0, (v - 0.78) / 0.22);
        float edge = max(0.0, (v - 0.8) / 0.2);
        float throat = v / 0.22;
        float y = 3.15 + 0.5 * pow(1.0 - v, 1.8) + 0.03
          + rim * pow(v, 1.6) - (0.11 + 0.05 * cos(a - 3.6)) * margin * margin
          - 0.11 * edge * edge - 0.36 * exp(-throat * throat);
        return vec2(u, y);
      }
      float capTopHeight(vec3 p) {
        vec2 ua = capCoordinates(p, 0.15);
        float u = clamp(ua.x, 0.0, 1.0), a = ua.y;
        float margin = max(0.0, (u - 0.78) / 0.22);
        float lump = (0.038 * sin(u * 6.3 + a * 2.1 + 1.0)
          + 0.026 * sin(u * 9.7 - a * 3.3 + 2.0)) * sin(3.14159265 * u);
        return 3.15 + 1.22 * pow(max(0.0, cos(u * 1.57079633)), 1.15)
          + capRimHeight(a) * pow(u, 1.6)
          - (0.11 + 0.05 * cos(a - 3.6)) * margin * margin + lump;
      }
      float capTissueMask(vec3 p, float coreRadius) {
        // Most plume particles are far from the cap: reject them before
        // evaluating the curved surfaces (these bounds enclose the form).
        if (p.y < 2.5 - coreRadius || p.y > 4.55 || dot(p.xz, p.xz) > 8.41) return 0.0;
        vec2 surface = capUnderside(p);
        // Lamella tips extend .012 + .044*sin(pi*t) below capUnderPt.
        // Use their lower envelope, then allow for the luminous sprite core.
        float clearance = surface.y - 0.056 - p.y - coreRadius;
        if (surface.x <= 0.07 || surface.x >= 1.0 || clearance >= 0.04) return 0.0;
        float footprint = smoothstep(0.07, 0.10, surface.x)
          * (1.0 - smoothstep(0.97, 1.0, surface.x));
        // Fade in clear air before reaching the flesh; nothing at or
        // above the underside can bloom through its illuminated surface.
        float belowTop = 1.0 - smoothstep(0.0, 0.08, p.y - capTopHeight(p));
        return footprint * belowTop * (1.0 - smoothstep(0.0, 0.04, clearance));
      }
`;var OCCLUDE_GLSL=`
        if (uCapOcc > 0.0) {
          vec3 wpOcc = (modelMatrix * vec4(placed, 1.0)).xyz;
          vec3 capLocal = (uCapWorldToLocal * vec4(wpOcc, 1.0)).xyz;
          vShrink *= 1.0 - uCapOcc * capTissueMask(capLocal, sz * max(0.0, -mv.z) * uCapCorePixelScale);
          if (cameraPosition.y < uCapC.y && wpOcc.y > uCapC.y) {
            float tOcc = (uCapC.y - cameraPosition.y) / (wpOcc.y - cameraPosition.y);
            vec2 hitOcc = mix(cameraPosition.xz, wpOcc.xz, tOcc);
            float dOcc = distance(hitOcc, uCapC.xz);
            vShrink *= 1.0 - uCapOcc * (1.0 - smoothstep(uCapR * 0.94, uCapR * 1.03, dOcc));
          }
          // Falling spores under the cap are physically right, but the ones
          // within a few units of the lens bloom into frame-filling bokeh
          // (the shader's fake depth of field grows them up to 2.35x): fade
          // those out instead of letting them lead the frame.
          vShrink *= 1.0 - uCapOcc * (1.0 - smoothstep(${NEAR_LO}, ${NEAR_HI}, -mv.z));
        }
        gl_PointSize = sz;`;var shared=new WeakMap;function capOcclusionFor(sceneApi){if(shared.has(sceneApi))return shared.get(sceneApi);const pts=sceneApi&&sceneApi.spores&&sceneApi.spores.sporePts;const sway=sceneApi&&sceneApi.groups&&sceneApi.groups.sway;const mushroom=sceneApi&&sceneApi.groups&&sceneApi.groups.mushroom;const mats=[];if(pts&&sway&&mushroom){pts.traverse(o=>{const m=o.material;if(!m||!m.isShaderMaterial||!m.vertexShader.includes("gl_PointSize = sz;"))return;m.uniforms.uCapOcc={value:0};m.uniforms.uCapCorePixelScale={value:0};m.uniforms.uCapWorldToLocal={value:new THREE.Matrix4};m.uniforms.uCapC={value:new THREE.Vector3};m.uniforms.uCapR={value:CAP_R};m.vertexShader=m.vertexShader.replace("void main() {",CAP_CLEARANCE_GLSL+"\nuniform float uCapCorePixelScale;\n      uniform mat4 uCapWorldToLocal;\n      uniform float uCapOcc;\n      uniform vec3 uCapC;\n      uniform float uCapR;\n      void main() {").replace("gl_PointSize = sz;",OCCLUDE_GLSL);m.needsUpdate=true;mats.push(m)})}const _c=new THREE.Vector3,_r=new THREE.Vector3;const worldToCap=new THREE.Matrix4;const bufferSize=new THREE.Vector2;const occ={set(amount){const a=amount>0?Math.min(1,amount):0;if(a>0){mushroom.updateWorldMatrix(true,false);worldToCap.copy(mushroom.matrixWorld).invert();const viewHeight=sceneApi.sceneTarget?.viewport.height??sceneApi.renderer.getDrawingBufferSize(bufferSize).y;const e=worldToCap.elements;const localScale=Math.max(Math.hypot(e[0],e[1],e[2]),Math.hypot(e[4],e[5],e[6]),Math.hypot(e[8],e[9],e[10]));const corePixelScale=.5*localScale/(viewHeight*sceneApi.camera.projectionMatrix.elements[5]);for(const m of mats){m.uniforms.uCapWorldToLocal.value.copy(worldToCap);m.uniforms.uCapCorePixelScale.value=corePixelScale}sway.localToWorld(_c.set(0,CAP_Y,0));const r=_r.set(CAP_R,CAP_Y,0).applyMatrix4(sway.matrixWorld).distanceTo(_c);for(const m of mats){m.uniforms.uCapC.value.copy(_c);m.uniforms.uCapR.value=r}}for(const m of mats)m.uniforms.uCapOcc.value=a}};shared.set(sceneApi,occ);return occ}var W=.12;var JIT=.06;var SPAN=1.58;var RISE=.18;var TAIL=.9;function clamp01(x){return Math.max(0,Math.min(1,x))}function smoothstep01(x){const t=clamp01(x);return t*t*(3-2*t)}function ignitionFront(x){return SPAN*x*(1.1+x*(.8-.9*x))}function ignitionAge(x,arc,riseStart,stagger){const offset=clamp01((arc-riseStart)/(1-riseStart));return ignitionFront(x)-offset-stagger*JIT}function ignitionLight(age){return smoothstep01(age/W)}function ignitionCrest(x,offset=0,stagger=0){const lag=offset+stagger*JIT;const age=ignitionFront(x)-lag;if(age<=RISE)return smoothstep01(age/RISE);const room=SPAN-lag;const peak=Math.sqrt(room-RISE);const end=Math.sqrt(Math.max(0,room-RISE-TAIL));const u=clamp01((peak-Math.sqrt(Math.max(0,room-age)))/(peak-end));const v=1-u;return v*v*v*(1+3*u)}var EXIT_SLOT=Object.freeze({CENTER:0,LEFT:1,RIGHT:2});var EXIT_BY_ID=Object.freeze({artcompute:Object.freeze({id:"artcompute",slot:EXIT_SLOT.CENTER,az:5.83,riseMin:1.55,riseMax:2.35,lean:.52,tone:.66,knot:.58}),arca:Object.freeze({id:"arca",slot:EXIT_SLOT.LEFT,az:6.98,riseMin:1.13,riseMax:1.32,lean:.42,tone:.6,knot:.95}),tworp:Object.freeze({id:"tworp",slot:EXIT_SLOT.RIGHT,az:4.68,riseMin:1.87,riseMax:2.1,lean:.38,tone:.74,knot:1})});var exitsBySlot=new Array(Object.keys(EXIT_SLOT).length);for(const exit of Object.values(EXIT_BY_ID)){if(exitsBySlot[exit.slot])throw new Error(`Duplicate Inspire exit slot: ${exit.slot}`);exitsBySlot[exit.slot]=exit}if(exitsBySlot.some(exit=>!exit))throw new Error("Incomplete Inspire exit slots");var EXITS=Object.freeze(exitsBySlot);function exitIndexOf(id){return Object.prototype.hasOwnProperty.call(EXIT_BY_ID,id)?EXIT_BY_ID[id].slot:-1}function createTerritories({eye,target,left,right,gap,feather}){const fwd=target.clone().sub(eye).normalize();const across=fwd.clone().cross({x:0,y:1,z:0}).normalize();const down=fwd.clone().cross(across);return{eye:eye.clone(),fwd,across,down,left,right,gap,feather,owner:-1}}function pastBorder(border,x,y){const drop=Math.max(0,y-border.y);const slope=2*border.bend*drop;return(x-border.x+border.bend*drop*drop)/Math.sqrt(1+slope*slope)}function claimSpore(territories,px,py,pz,grain){const{eye,fwd,across,down,left,right,gap,feather}=territories;const dx=px-eye.x,dy=py-eye.y,dz=pz-eye.z;const depth=dx*fwd.x+dy*fwd.y+dz*fwd.z;const x=(dx*across.x+dy*across.y+dz*across.z)/depth;const y=(dx*down.x+dy*down.y+dz*down.z)/depth;const wander=.005*Math.sin(y*42)+.01*(grain-.5);const fromLeft=pastBorder(left,x,y)+wander;const fromRight=pastBorder(right,x,y)+wander;let inside;if(fromRight>0){territories.owner=EXIT_SLOT.RIGHT;inside=fromRight}else if(fromLeft>0){territories.owner=EXIT_SLOT.CENTER;inside=Math.min(fromLeft,-fromRight)}else{territories.owner=EXIT_SLOT.LEFT;inside=Math.min(-fromLeft,-fromRight)}const t=Math.max(0,Math.min(1,(inside-gap)/feather));return t*t*(3-2*t)}export{ignitionAge,ignitionLight,ignitionCrest,EXIT_SLOT,EXITS,exitIndexOf,createTerritories,claimSpore,capOcclusionFor};
