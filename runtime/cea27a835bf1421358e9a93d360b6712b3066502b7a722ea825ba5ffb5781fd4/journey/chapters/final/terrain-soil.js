import*as THREE from"three";import{CUT_N,CUT_S_MIN,CUT_S_MAX,cutEdgePoint,groundY}from"./world.js";export function buildSoilSlab({sceneApi,group,counts,baked}){let soilDissolve;let soilBuried;let soil;{let g;if(baked){g=baked.g.soil}else{const pos=[],idx=[];const S_N=44,S0=CUT_S_MIN-8,S1=CUT_S_MAX+8;const DROWS=[.02,.35,.9,1.7,3,5,8,12,18,27];for(let i=0;i<=S_N;i++){const s=S0+i/S_N*(S1-S0);const e=cutEdgePoint(s);for(const d of DROWS){const x=e.x+CUT_N.x*d,z=e.z+CUT_N.z*d;pos.push(x,groundY(x,z)-.06,z)}}const cols=DROWS.length;for(let i=0;i<S_N;i++){for(let j=0;j<cols-1;j++){const a=i*cols+j,b=a+cols;idx.push(a,b,a+1,b,b+1,a+1)}}const base=pos.length/3;const F_N=60,YR=[0,-1.2,-2.8,-4.6,-7];for(let i=0;i<=F_N;i++){const s=S0+i/F_N*(S1-S0);const e=cutEdgePoint(s);const x=e.x+CUT_N.x*.1,z=e.z+CUT_N.z*.1;const gy=groundY(x,z)-.05;for(const dy of YR)pos.push(x,gy+dy,z)}for(let i=0;i<F_N;i++){for(let j=0;j<YR.length-1;j++){const a=base+i*YR.length+j,b=a+YR.length;idx.push(a,b,a+1,b,b+1,a+1)}}g=new THREE.BufferGeometry;g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);counts.soilTris=idx.length/3}const soilMat=new THREE.ShaderMaterial({uniforms:{uSoilOn:{value:0},uBuried:{value:0},uSoilCol:{value:new THREE.Color(sceneApi.scene.fog&&sceneApi.scene.fog.color||0)}},vertexShader:`
        void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,fragmentShader:`
        uniform float uSoilOn;
        uniform float uBuried;
        uniform vec3 uSoilCol;
        void main() {
          float h = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
          // ONE stipple window, two edges: uSoilOn builds the occlusion on
          // arm (D16), uBuried takes it away again as the lens goes under.
          if (h > uSoilOn) discard;
          if (h < uBuried) discard;
          gl_FragColor = vec4(uSoilCol, 1.0);
        }`,side:THREE.DoubleSide});soil=new THREE.Mesh(g,soilMat);soil.frustumCulled=false;soil.renderOrder=-10;group.add(soil);soilDissolve=soilMat.uniforms.uSoilOn;soilBuried=soilMat.uniforms.uBuried}return{soil,soilDissolve,soilBuried}}
