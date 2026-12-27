import*as THREE from"three";import{TAU,RING_C,cutVal,groundY}from"./world.js";export function createPrimordia({uniforms,glowTex,bakedGeo,rand,gauss}){const PRIM_DELAY=6,PRIM_GROW=9;const primUniforms={uDwell:{value:0},uAmount:uniforms.uAmount,uFogNear:uniforms.uFogNear,uFogFar:uniforms.uFogFar,uTime:uniforms.uTime,uMap:{value:glowTex}};const primPos=[],primCol=[],primDelay=[],primTw=[],primSize=[];let primGeo;if(bakedGeo){primGeo=bakedGeo}else{{const c=new THREE.Color;const spots=[[100,5.6],[160,5.2],[300,5.9],[335,6],[20,6.4]];let di=0;for(const[azDeg,r0]of spots){const a=azDeg*Math.PI/180;let r=r0;let x=RING_C.x+Math.cos(a)*r,z=RING_C.z+Math.sin(a)*r;let guard=0;while(cutVal(x,z)<.4&&guard++<30){r-=.15;x=RING_C.x+Math.cos(a)*r;z=RING_C.z+Math.sin(a)*r}if(Math.hypot(x,z)<3.2)continue;primPos.push(x+gauss()*.2,groundY(x,z)+.05,z+gauss()*.2);c.setRGB(1,.72,.38);primCol.push(c.r,c.g,c.b);primDelay.push(di*2.2+rand()*1.2);primTw.push(rand()*TAU);primSize.push(.1+rand()*.06);di++}}primGeo=new THREE.BufferGeometry;primGeo.setAttribute("position",new THREE.Float32BufferAttribute(primPos,3));primGeo.setAttribute("color",new THREE.Float32BufferAttribute(primCol,3));primGeo.setAttribute("aDelay",new THREE.Float32BufferAttribute(primDelay,1));primGeo.setAttribute("aTw",new THREE.Float32BufferAttribute(primTw,1));primGeo.setAttribute("psize",new THREE.Float32BufferAttribute(primSize,1))}const primMat=new THREE.ShaderMaterial({uniforms:primUniforms,vertexShader:`
      #define MIN_PT 1.7
      attribute float aDelay, aTw, psize;
      uniform float uDwell, uTime;
      varying vec3 vColor;
      varying float vA;
      varying float vFog;
      varying float vShrink;
      void main() {
        float grow = smoothstep(0.0, 1.0, (uDwell - ${PRIM_DELAY.toFixed(1)} - aDelay) / ${PRIM_GROW.toFixed(1)});
        vA = grow * (0.55 + 0.30 * sin(uTime * 0.35 + aTw * 1.7));
        vColor = color;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vFog = -mv.z;
        float sz = psize * (0.2 + 0.8 * grow) * (300.0 / -mv.z);
        vShrink = 1.0;
        if (sz < MIN_PT) { vShrink = (sz * sz) / (MIN_PT * MIN_PT); sz = MIN_PT; }
        gl_PointSize = sz;
        gl_Position = projectionMatrix * mv;
      }
    `,fragmentShader:`
      uniform sampler2D uMap;
      uniform float uAmount, uFogNear, uFogFar;
      varying vec3 vColor;
      varying float vA;
      varying float vFog;
      varying float vShrink;
      void main() {
        vec4 t = texture2D(uMap, gl_PointCoord);
        float fogF = clamp((uFogFar - vFog) / (uFogFar - uFogNear), 0.0, 1.0);
        gl_FragColor = vec4(vColor * t.a * vA * uAmount * fogF * vShrink, 1.0);
      }
    `,vertexColors:true,blending:THREE.AdditiveBlending,transparent:true,depthWrite:false});const primordia=new THREE.Points(primGeo,primMat);primordia.frustumCulled=false;return{points:primordia,geo:primGeo,count:primSize.length,uniforms:primUniforms}}
