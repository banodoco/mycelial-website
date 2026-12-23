const SZ_MIN=.019,SZ_SPAN=.072,SZ_POW=1.8;const FOCAL_D=10.5,FOCAL_R=14;const SHED_GAIN=2.4;import*as THREE from"three";import{makeGlowTexture,capUnderPt,CAP_Y}from"../../anatomy.js";import{makeRng,gaussOf,heat}from"./world.js";import{breeze,SPORE_RETRACT_GLSL}from"./clones.js";const SHED_N=256;const LIFE=7;const BREEZE=new THREE.Vector3(1,.62,.17).normalize();export function createShed(uniforms){const rand=makeRng(368862);const gauss=()=>gaussOf(rand);const pos=new Float32Array(SHED_N*3);const vel=new Float32Array(SHED_N*3);const size=new Float32Array(SHED_N);const age=new Float32Array(SHED_N).fill(LIFE+1);const col=new Float32Array(SHED_N*3);const seed=new Float32Array(SHED_N);const owner=new Float32Array(SHED_N*4);const geo=new THREE.BufferGeometry;geo.setAttribute("position",new THREE.BufferAttribute(pos,3));geo.setAttribute("color",new THREE.BufferAttribute(col,3));geo.setAttribute("psize",new THREE.BufferAttribute(size,1));geo.setAttribute("aAge",new THREE.BufferAttribute(age,1));geo.setAttribute("aSeed",new THREE.BufferAttribute(seed,1));geo.setAttribute("aOwner",new THREE.BufferAttribute(owner,4));const mat=new THREE.ShaderMaterial({uniforms:{uMap:{value:makeGlowTexture()},uAmount:uniforms.uAmount,uFogNear:uniforms.uFogNear,uFogFar:uniforms.uFogFar,uTime:uniforms.uTime,uRevIn:uniforms.uRevIn,uPullRaw:uniforms.uPullRaw},vertexShader:`
      #define MIN_PT 1.7
      #define LIFE ${LIFE.toFixed(1)}
      uniform float uTime, uRevIn, uPullRaw;
      attribute float psize, aAge, aSeed;
      attribute vec4 aOwner;
      ${SPORE_RETRACT_GLSL}
      varying vec3 vColor;
      varying float vA, vFog, vShrink, vBlur, vTw;
      void main() {
        float u = aAge / LIFE;
        // in over the first breath, out over the last third
        vA = smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(0.62, 1.0, u));
        // leaving: swept out top-down ahead of the body it fell from
        if (uRevIn < 0.5) {
          float high = clamp((position.y - aOwner.z) / (aOwner.w * ${CAP_Y.toFixed(3)}), 0.0, 1.0);
          vA *= sporeRetract(aOwner.x, aOwner.y, high, uPullRaw);
        }
        vColor = color;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vFog = -mv.z;
        vA *= smoothstep(1.2, 2.8, length(mv.xyz));
        // The hero's own twinkle (organism.js makePoints: vTw), which rides
        // BOTH gl_PointSize and the fragment's brightness there, so it is
        // carried to both here — exactly as sky.js carries it.
        vTw = 0.85 + 0.15 * sin(uTime * 1.4 + aSeed * 7.0);
        // ...and the hero's depth-of-field on this chapter's focal band.
        vBlur = clamp(abs(vFog - ${FOCAL_D.toFixed(1)}) / ${FOCAL_R.toFixed(1)}, 0.0, 1.0);
        float sz = psize * vTw * (300.0 / -mv.z) * (1.0 + 1.35 * vBlur);
        vShrink = 1.0;
        if (sz < MIN_PT) { vShrink = (sz * sz) / (MIN_PT * MIN_PT); sz = MIN_PT; }
        gl_PointSize = sz;
        gl_Position = projectionMatrix * mv;
      }
    `,fragmentShader:`
      uniform sampler2D uMap;
      uniform float uAmount, uFogNear, uFogFar;
      varying vec3 vColor;
      varying float vA, vFog, vShrink, vBlur, vTw;
      void main() {
        vec4 t = texture2D(uMap, gl_PointCoord);
        float fogF = clamp((uFogFar - vFog) / (uFogFar - uFogNear), 0.0, 1.0);
        gl_FragColor = vec4(vColor * t.a * vTw * vA * uAmount * fogF * vShrink
                            * (1.0 - 0.55 * vBlur) * ${SHED_GAIN.toFixed(1)}, 1.0);
      }
    `,vertexColors:true,blending:THREE.AdditiveBlending,transparent:true,depthWrite:false});const points=new THREE.Points(geo,mat);points.frustumCulled=false;points.visible=false;const group=new THREE.Group;group.add(points);let cursor=0;let live=0;const c=new THREE.Color;function burst(bx,by,bz,s,reveal,width){const n=Math.max(10,Math.round(28*s));for(let k=0;k<n;k++){const i=cursor;cursor=(cursor+1)%SHED_N;if(age[i]>=LIFE)live++;const a=Math.PI*(1+.98*Math.pow(rand(),.45));const u=.92+Math.pow(rand(),.6)*.2;const e=capUnderPt(u,a);e.y-=.06+Math.pow(rand(),1.5)*.62;const i3=i*3;pos[i3]=bx+s*e.x+gauss()*.06*s;pos[i3+1]=by+s*e.y;pos[i3+2]=bz+s*e.z+gauss()*.06*s;const sp=.028+rand()*.055;vel[i3]=BREEZE.x*sp;vel[i3+1]=BREEZE.y*sp+rand()*.012;vel[i3+2]=BREEZE.z*sp+gauss()*.008;size[i]=SZ_MIN+Math.pow(rand(),SZ_POW)*SZ_SPAN;seed[i]=rand();age[i]=0;owner.set([reveal,width,by,s],i*4);heat(.64+Math.pow(rand(),1.9)*.36,c);col[i3]=c.r;col[i3+1]=c.g;col[i3+2]=c.b}geo.attributes.color.needsUpdate=true;geo.attributes.psize.needsUpdate=true;geo.attributes.aSeed.needsUpdate=true;geo.attributes.aOwner.needsUpdate=true;points.visible=true}function update(t,dt){if(!live)return;const step=Math.min(dt,.033);live=0;const k=step*60;const gust=.72+.28*breeze(t);const carry=gust*k;for(let i=0;i<SHED_N;i++){let a=age[i];if(a>=LIFE)continue;a+=step;age[i]=a;if(a>=LIFE)continue;live++;const i3=i*3;pos[i3]+=vel[i3]*.016*carry+Math.sin(t*.7+i*.37)*.0018*k;pos[i3+1]+=vel[i3+1]*.016*carry;pos[i3+2]+=vel[i3+2]*.016*carry+Math.cos(t*.5+i*.53)*.0013*k}geo.attributes.position.needsUpdate=true;geo.attributes.aAge.needsUpdate=true;if(!live)points.visible=false}function cool(){if(!live)return;age.fill(LIFE+1);live=0;points.visible=false;geo.attributes.aAge.needsUpdate=true}return{group,burst,update,cool,get live(){return live}}}
