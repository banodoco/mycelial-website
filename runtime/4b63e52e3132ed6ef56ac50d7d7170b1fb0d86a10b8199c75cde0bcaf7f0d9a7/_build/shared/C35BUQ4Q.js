import{INTROAT}from"./IAQHIFEZ.js";import*as THREE from"three";var CAP_Y=3.15;var CAP_R=2.35;var NEAR_LO="1.0";var NEAR_HI="3.0";var CAP_CLEARANCE_GLSL=`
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
        gl_PointSize = sz;`;var shared=new WeakMap;function capOcclusionFor(sceneApi){if(shared.has(sceneApi))return shared.get(sceneApi);const pts=sceneApi&&sceneApi.spores&&sceneApi.spores.sporePts;const sway=sceneApi&&sceneApi.groups&&sceneApi.groups.sway;const mushroom=sceneApi&&sceneApi.groups&&sceneApi.groups.mushroom;const mats=[];if(pts&&sway&&mushroom){pts.traverse(o=>{const m=o.material;if(!m||!m.isShaderMaterial||!m.vertexShader.includes("gl_PointSize = sz;"))return;m.uniforms.uCapOcc={value:0};m.uniforms.uCapCorePixelScale={value:0};m.uniforms.uCapWorldToLocal={value:new THREE.Matrix4};m.uniforms.uCapC={value:new THREE.Vector3};m.uniforms.uCapR={value:CAP_R};m.vertexShader=m.vertexShader.replace("void main() {",CAP_CLEARANCE_GLSL+"\nuniform float uCapCorePixelScale;\n      uniform mat4 uCapWorldToLocal;\n      uniform float uCapOcc;\n      uniform vec3 uCapC;\n      uniform float uCapR;\n      void main() {").replace("gl_PointSize = sz;",OCCLUDE_GLSL);m.needsUpdate=true;mats.push(m)})}const _c=new THREE.Vector3,_r=new THREE.Vector3;const worldToCap=new THREE.Matrix4;const bufferSize=new THREE.Vector2;const occ={set(amount){const a=amount>0?Math.min(1,amount):0;if(a>0){mushroom.updateWorldMatrix(true,false);worldToCap.copy(mushroom.matrixWorld).invert();sceneApi.renderer.getDrawingBufferSize(bufferSize);const e=worldToCap.elements;const localScale=Math.max(Math.hypot(e[0],e[1],e[2]),Math.hypot(e[4],e[5],e[6]),Math.hypot(e[8],e[9],e[10]));const corePixelScale=.5*localScale/(bufferSize.y*sceneApi.camera.projectionMatrix.elements[5]);for(const m of mats){m.uniforms.uCapWorldToLocal.value.copy(worldToCap);m.uniforms.uCapCorePixelScale.value=corePixelScale}sway.updateMatrixWorld();sway.localToWorld(_c.set(0,CAP_Y,0));const r=sway.localToWorld(_r.set(CAP_R,CAP_Y,0)).distanceTo(_c);for(const m of mats){m.uniforms.uCapC.value.copy(_c);m.uniforms.uCapR.value=r}}for(const m of mats)m.uniforms.uCapOcc.value=a}};shared.set(sceneApi,occ);return occ}import*as THREE2 from"three";function createIntroClock({now=()=>performance.now(),requestFrame=callback=>requestAnimationFrame(callback)}={}){let startedAt=null;let accelerated=false;let skew=0;let exact=null;function start(){if(startedAt!==null)return false;startedAt=now();return true}function elapsedMs(){if(startedAt===null)return 0;const elapsed=now()-startedAt;if(!exact)return elapsed+skew;const delta=Math.min(exact.duration,elapsed-exact.from);return elapsed+delta*(exact.scale-1)}function accelerate({totalMs,rampMs=480,exactDuration=false}){if(accelerated||startedAt===null)return false;const rampT0=now();const remaining=Math.max(0,totalMs-(rampT0-startedAt));if(!Number.isFinite(remaining)||remaining<=0||!exactDuration&&remaining<200||!Number.isFinite(rampMs))return false;accelerated=true;const duration=Math.max(80,rampMs);if(exactDuration){exact={from:rampT0-startedAt,duration,scale:remaining/duration};return true}(function ramp(){const f=Math.min((now()-rampT0)/duration,1);skew=remaining*(f*f*(3-2*f));if(f<1)requestFrame(ramp)})();return true}return{start,elapsedMs,accelerate,get started(){return startedAt!==null}}}function createGrowthStep(){let last=null,previous=0,older=0;return(t,dt,flying)=>{const interval=last===null?dt:t-last;last=t;const steady=Math.min(interval,previous,older,.2);older=previous;previous=interval;return flying||dt<.05?dt:Math.max(dt,steady)}}var GROWTH=Object.freeze({ground:[0,.64],stem:[.05,.4],gills:[.37,.56],rim:[.56,.66],dome:[.61,.82],spores:[.65,1]});function setupIntro(ctx){const{scene,renderer,mushroom,stemGroup,groundGroup,drawU,drawWin,animators,addAnimator,intro,deferIntro,stemJoinY=3.65}=ctx;const _capShells=mushroom.children.filter(o=>o.isMesh&&!o.material.userData.uWin);const _stemShells=stemGroup.children.filter(o=>o.isMesh&&!o.material.userData.uWin);const stemLids=[];const finalY=ctx.stemTopY==null?stemJoinY:ctx.stemTopY+.25;const shoulderY=ctx.stemShoulderY??finalY;renderer.localClippingEnabled=true;const _stemClip=[new THREE2.Plane(new THREE2.Vector3(0,-1,0),stemJoinY)];function _shellFade(shells,k,clip){for(const m of shells){m.material.transparent=k<1;m.material.opacity=k;m.material.clippingPlanes=clip;m.visible=k>0}}function shellsAt(p){const _clipP=Number.isFinite(p)?p:0;const[s0,s1]=GROWTH.stem;const closed=THREE2.MathUtils.smoothstep(_clipP,GROWTH.dome[1]-.1,GROWTH.dome[1]);const open=THREE2.MathUtils.smoothstep(_clipP,GROWTH.gills[0],GROWTH.gills[1]);const lid=stemJoinY+(shoulderY-stemJoinY)*open+(finalY-shoulderY)*closed;if(finalY>stemJoinY)for(const limit of stemLids)limit.value=lid;_stemClip[0].constant=Math.min(lid,Math.max(.02,(_clipP-s0)/(s1-s0)*stemJoinY*.98));_shellFade(_stemShells,Math.min(1,Math.max(0,(p-s0)/(s1-s0+.02))),_stemClip);const g0=GROWTH.gills[0];_shellFade(_capShells,Math.min(1,Math.max(0,(p-g0)/.12)),null)}function shellsRestore(){_shellFade(_stemShells,1,null);_shellFade(_capShells,1,null)}{let creepDraw=function(obj,reach=VISIBLE_R){const pos=obj.geometry.attributes.position;const a=obj.geometry.attributes.aDraw;let rMax=0;for(let i=0;i<pos.count;i++)rMax=Math.max(rMax,Math.hypot(pos.getX(i),pos.getZ(i)));const far=Math.max(reach*1.01,rMax*1.25);for(let i=0;i<pos.count;i++){const x=pos.getX(i),z=pos.getZ(i);const r=Math.hypot(x,z),th=Math.atan2(z,x);const finger=.5*Math.sin(3*th+.9+.35*r)+.3*Math.sin(5*th+2.1-.22*r)+.2*Math.sin(11*th+4+.6*r);const re=r*(1+.22*finger);const key=re<reach?.9*Math.pow(re/reach,.8):.9+.085*Math.min(1,(re-reach)/(far-reach));a.setX(i,key)}a.needsUpdate=true},riseDraw=function(obj){const pos=obj.geometry.attributes.position;const a=obj.geometry.attributes.aDraw;let yMin=Infinity;for(let i=0;i<pos.count;i++)yMin=Math.min(yMin,pos.getY(i));const span=stemJoinY-yMin||1;for(let i=0;i<pos.count;i++){a.setX(i,Math.min(.985,(pos.getY(i)-yMin)/span))}a.needsUpdate=true};const filt=list=>list.filter(o=>o.material&&(o.material.uniforms&&o.material.uniforms.uWin||o.material.userData.uWin));const[web,myc,mossPts,pools,roots,ribbon,beads]=filt(groundGroup.children);const[stemVerts,stemMesh,stemPts]=filt(stemGroup.children);const[capMesh,overlay,overlayPts,gills,gillCore,rim,rimPts,capBeads]=filt(mushroom.children);const[motes,spores]=filt(scene.children);const VISIBLE_R=9.5;for(const o of[web,myc,mossPts,pools,ribbon,beads])creepDraw(o);creepDraw(roots,5);for(const o of[stemVerts,stemMesh,stemPts])riseDraw(o);const G=GROWTH;const WINDOWS=[[web,G.ground[0],G.ground[1]],[myc,.015,G.ground[1]],[ribbon,.015,G.ground[1]],[roots,0,.42],[mossPts,.04,.68],[beads,.04,.68],[pools,.07,.68],[stemVerts,G.stem[0],G.stem[1]],[stemMesh,.12,.42],[stemPts,.16,.44],[gills,G.gills[0],G.gills[1]],[gillCore,.39,.58],[rim,G.rim[0],G.rim[1]],[rimPts,.58,.68],[capMesh,G.dome[0],G.dome[1]],[overlay,.635,.845],[overlayPts,.655,.86],[capBeads,.625,.85],[motes,.2,.55],[spores,G.spores[0],G.spores[1]]];for(const[obj,a,b]of WINDOWS)drawWin(obj).value.set(a,b);for(const o of[gills,gillCore])o.userData.capGrowth="out";for(const o of[capMesh,overlay,overlayPts,capBeads])o.userData.capGrowth="in";for(const o of[rim,rimPts])o.userData.capGrowth="round";for(const o of[stemVerts,stemMesh,stemPts]){o.material.uniforms.uClampY.value=stemJoinY;stemLids.push(o.material.uniforms.uClampY)}}const _introAt=INTROAT;const growthStep=createGrowthStep();let motionMs=0;let flying=false;let accelerationRaf=null;const introClock=createIntroClock({now:()=>motionMs,requestFrame(callback){accelerationRaf=requestAnimationFrame(()=>{accelerationRaf=null;callback()});return accelerationRaf}});let completed=false;function start(){if(_introAt!==null||!(intro>0)||introClock.started||completed)return false;return introClock.start()}function drawFrame(t,dt){if(!introClock.started)return;motionMs+=growthStep(t,dt,flying)*1e3;const lived=introClock.elapsedMs()/1e3;if(lived>=intro){const over=(lived-intro)/.7;if(over>=1){drawU.value=2;shellsRestore();completed=true;animators.delete("intro-draw");return}drawU.value=1+over;shellsAt(1);return}drawU.value=lived/intro;shellsAt(lived/intro)}function finish(){if(_introAt!==null)return false;animators.delete("intro-draw");drawU.value=2;shellsRestore();completed=true;return true}if(_introAt!==null){const p=Math.min(1,Math.max(0,parseFloat(_introAt)||0));drawU.value=p;shellsAt(p)}else if(intro>0){drawU.value=0;shellsAt(0);addAnimator("intro-draw",drawFrame);if(!deferIntro)start()}function accelerate({totalMs=intro*1e3,rampMs=480,exactDuration=false}={}){const accepted=introClock.accelerate({totalMs,rampMs,exactDuration});if(accepted&&exactDuration)flying=true;return accepted}function teardown(){let undid=animators.delete("intro-draw");if(accelerationRaf!==null){cancelAnimationFrame(accelerationRaf);accelerationRaf=null;undid=true}return undid}function eachShellVariant(fn){const all=[..._stemShells,..._capShells];const saved=all.map(m=>[m,m.visible,m.material.transparent,m.material.opacity,m.material.clippingPlanes]);const clipWas=_stemClip[0].constant;const lidWas=stemLids[0].value;try{shellsAt(.25);fn();shellsAt(GROWTH.gills[0]+.06);fn();shellsRestore();fn()}finally{for(const[m,visible,transparent,opacity,clip]of saved){m.visible=visible;m.material.transparent=transparent;m.material.opacity=opacity;m.material.clippingPlanes=clip}_stemClip[0].constant=clipWas;for(const limit of stemLids)limit.value=lidWas}}return{start,finish,accelerate,teardown,eachShellVariant,get growthProgress(){if(completed||!(intro>0))return 1;if(_introAt!==null)return Math.min(1,Math.max(0,parseFloat(_introAt)||0));return Math.min(1,Math.max(0,drawU.value))},get growthStage(){const p=this.growthProgress;if(p>=GROWTH.spores[0])return"spores";if(p>=GROWTH.gills[0])return"gills";return p>=GROWTH.stem[0]?"stem":"ground"},get capStartProgress(){return GROWTH.gills[0]},get started(){return introClock.started},get complete(){return completed}}}var EXIT_SLOT=Object.freeze({CENTER:0,LEFT:1,RIGHT:2});var EXIT_BY_ID=Object.freeze({tworp:Object.freeze({id:"tworp",slot:EXIT_SLOT.CENTER,az:5.83,riseMin:1.55,riseMax:2.35,lean:.52,tone:.66,knot:.58}),arca:Object.freeze({id:"arca",slot:EXIT_SLOT.LEFT,az:6.98,riseMin:1.13,riseMax:1.32,lean:.42,tone:.6,knot:.95}),artcompute:Object.freeze({id:"artcompute",slot:EXIT_SLOT.RIGHT,az:4.68,riseMin:1.87,riseMax:2.1,lean:.38,tone:.74,knot:1})});var exitsBySlot=new Array(Object.keys(EXIT_SLOT).length);for(const exit of Object.values(EXIT_BY_ID)){if(exitsBySlot[exit.slot])throw new Error(`Duplicate Inspire exit slot: ${exit.slot}`);exitsBySlot[exit.slot]=exit}if(exitsBySlot.some(exit=>!exit))throw new Error("Incomplete Inspire exit slots");var EXITS=Object.freeze(exitsBySlot);function exitIndexOf(id){return Object.prototype.hasOwnProperty.call(EXIT_BY_ID,id)?EXIT_BY_ID[id].slot:-1}export{EXIT_SLOT,EXITS,exitIndexOf,capOcclusionFor,GROWTH,setupIntro};
