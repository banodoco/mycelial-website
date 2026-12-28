import*as THREE from"three";import*as H from"../../lib/helpers.js";import{isBaked,geometry,payload}from"../../lib/baked.js";import{REST_P}from"./leg.js";import{createPortraitDealer}from"./portrait-deal.js";import{paintPortraitAtlas}from"./portrait-atlas.js";import{createPortraitTextureOwner}from"./portrait-textures.js";import{PHOTO_GRADE,drawBust,drawAnonGlyph}from"./portrait-paint.js";import{rowLayout}from"../../layout/rail-geometry.js";import{createPortraitRemix,bustSeedsFor}from"./portrait-remix.js";import{canWarmOffThread,warmOffThread}from"./portrait-warm.js";const TAU=Math.PI*2;const clamp=THREE.MathUtils.clamp;const CELL=256;const COLS=8;export function prepareBusts(contributors){if(!contributors.length||!canWarmOffThread())return null;const busts=bustSeedsFor(contributors.map(content=>({content})),0);let ready=null;let stop;try{stop=warmOffThread({columns:COLS,cell:CELL,busts},(_,texture)=>{ready=texture},()=>{})}catch{return null}return seeds=>{stop();const texture=ready;ready=null;if(!texture)return null;if(seeds?.length===busts.length&&seeds.every((seed,i)=>seed===busts[i]))return texture;texture.dispose();texture.image.data=null;return null}}function makeNodeStrandMat(baseColor,pulseColor,opts={}){return new THREE.ShaderMaterial({uniforms:{uTime:{value:0},uPulse:{value:-1},uPulseOn:{value:0},uActive:{value:-999},uActiveAmt:{value:0},uFade:{value:0},uBase:{value:opts.baseOpacity??.135},uWidth:{value:opts.pulseWidth??.13},uFogDensity:{value:opts.fogDensity??.016},uColor:{value:new THREE.Color(baseColor)},uPulseColor:{value:new THREE.Color(pulseColor)},uWaveC:{value:new THREE.Vector3(0,0,0)},uWaveR:{value:-100},uWaveW:{value:2.5},uWaveAmt:{value:0}},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false,vertexShader:`
      attribute float aAlong;
      attribute float aStrand;
      attribute float aNode;
      attribute float aRailVis;
      uniform float uActive, uActiveAmt, uWaveR, uWaveW, uWaveAmt;
      uniform vec3 uWaveC;
      varying float vA, vS, vSel, vFog, vWv, vRailVis;
      void main() {
        vRailVis = aRailVis;
        vA = aAlong; vS = aStrand;
        vSel = step(abs(aNode - uActive), 0.5) * uActiveAmt;
        float wd = distance(position, uWaveC) - uWaveR;
        vWv = exp(-wd * wd / (uWaveW * uWaveW)) * uWaveAmt;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vFog = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,fragmentShader:`
      uniform float uTime, uPulse, uPulseOn, uBase, uWidth, uFogDensity, uFade;
      uniform vec3 uColor, uPulseColor;
      varying float vA, vS, vSel, vFog, vWv, vRailVis;
      void main() {
        float tw = 0.5 + 0.5 * sin(uTime * (0.41 + vS * 1.55) + vS * 51.3);
        float amb = uBase * (0.66 + 0.34 * tw) * (0.65 + 0.55 * vA);
        float d = vA - uPulse;
        float p = exp(-d * d / (uWidth * uWidth)) * uPulseOn * vSel;
        float trail = 0.26 * exp(min(d, 0.0) * 6.0) * step(d, 0.0) * uPulseOn * vSel;
        vec3 col = uColor * amb * (1.0 + 2.90 * vSel + 2.1 * vWv)
          + uPulseColor * (p + trail) * 1.25 + uPulseColor * vWv * amb * 1.4;
        col *= exp(-uFogDensity * uFogDensity * vFog * vFog);
        col *= smoothstep(1.1, 2.9, vFog);    // near-fade (see substrate note)
        gl_FragColor = vec4(col * uFade * vRailVis, vRailVis);
      }`})}export function buildPortraitField(options){const job=preparePortraitField(options);let step;do{step=job.next()}while(!step.done);return step.value}export function*preparePortraitField({leg,contributors,substrate,palette:P,nodeCount=48,exposure=1,photosEnabled=true,onCastCommit=null,takeBusts=null}){const V3=THREE.Vector3;const V=(x,y,z)=>new V3(x,y,z);const group=new THREE.Group;const NODE_COUNT=nodeCount;const C_COUNT=contributors.length;group.name="owned-portraits-"+NODE_COUNT;const{camDist,nearestCamPt,restFrame,projectInto,clampUnder,groundY}=leg;let{portraitField,portraitAspect,restFramePortrait}=leg;const{nearestCordPoint,inVoid}=substrate;const baked=(()=>{if(portraitField)return null;if(!isBaked("owned"))return null;try{const p=payload("owned");const P2=p&&p.portraits;if(!P2||!Array.isArray(P2.nodeIds)||!Array.isArray(P2.nodePos)||!Array.isArray(P2.nodeContentKeys)||!Array.isArray(P2.nodeRoutable)||!Array.isArray(P2.nodeSize)||!Array.isArray(P2.nodeAnchors)||typeof P2.swapMaxR!=="number"||typeof P2.strandCurves!=="number"){return null}return{g:{planes:geometry("owned/planes",[["position",3],["aCorner",2],["aCellA",2],["aCellB",2],["aNode",1],["aSeed",1],["aSize",1],["aTilt",1],["aAnonF",1],["aSwapD",1]]),rim:geometry("owned/rim",[["position",3],["aOff",2],["aNode",1],["aSeed",1],["aAlong",1]]),cores:geometry("owned/cores",[["position",3],["aSize",1],["aSeed",1],["aNode",1]]),halos:geometry("owned/halos",[["position",3],["aSize",1],["aSeed",1],["aNode",1]]),strands:geometry("owned/strands",[["position",3],["aAlong",1],["aStrand",1],["aNode",1]])},portraits:p.portraits}}catch{return null}})();const REST_SITES=[[-.7,.3,12.4,.38],[.72,.28,11.8,.38],[-.88,-.03,10.6,.39],[.88,-.06,10.2,.39],[-.58,.11,11.6,.38],[.56,.09,11.2,.38],[-.74,-.32,8.8,.42],[.76,-.3,8.4,.42],[-.26,-.19,9.8,.4],[.21,-.24,9.4,.41],[-.58,-.47,7.2,.44],[.56,-.45,7,.44],[-.05,-.5,8,.43],[-.86,-.52,7,.45],[.82,-.64,6,.46],[.4,-.76,5.6,.39]];const REST_SITES_PORTRAIT=[[-.82,.12,13.6,.34],[.94,-.28,12.8,.34],[-.55,-.2,11.8,.37],[.02,-.26,11.4,.37],[.6,-.21,11,.37],[-.85,-.44,9.6,.4],[-.3,-.47,9.2,.41],[.36,-.48,9,.41],[.87,-.43,9.4,.4],[-.58,-.64,7.4,.43],[.04,-.68,7,.44],[.62,-.65,7.2,.43],[-.84,-.8,6,.45],[-.28,-.87,5.6,.46],[.32,-.84,5.5,.47],[.82,-.79,5.9,.45]];function restRangeFor(portrait,aspect){if(!portrait)return null;const t=clamp((aspect-.4)/(.875-.4),0,1);return{minDepth:5,minFrac:.06,maxFrac:.125+.015*t}}let SITES=portraitField?REST_SITES_PORTRAIT:REST_SITES;let siteFrame=portraitField?restFramePortrait:restFrame;let siteAspect=portraitField?portraitAspect:1.6;let restRange=restRangeFor(portraitField,siteAspect);function navBandRefuses(pr,size){const hpx=siteAspect<1?932:900;const wpx=Math.round(hpx*siteAspect);const L=rowLayout(wpx,hpx);const px=(pr.x*.5+.5)*wpx;const py=(-pr.y*.5+.5)*hpx;const tanv=Math.tan(.5*siteFrame.fov*Math.PI/180);const rpx=size*(hpx*.5)/(Math.max(.05,pr.z)*tanv);const pad=24;const bl=L.left-pad;const br=L.left+L.width+pad;const bt=L.centreY-L.major/2-pad;const cx=Math.max(bl,Math.min(px,br));const cy=Math.max(bt,Math.min(py,hpx));return Math.hypot(px-cx,py-cy)<rpx+12}function restOk(nd){const pr=projectInto(siteFrame,nd.pos,siteAspect);return pr.z>2.6&&pr.z<16.5&&Math.abs(pr.x)<=.97&&Math.abs(pr.y)<=.9&&!navBandRefuses(pr,nd.size)}let nodes;if(baked){const P2=baked.portraits;nodes=Array.from({length:NODE_COUNT},(_,i)=>({id:P2.nodeIds[i]??null,i,pos:new V3(P2.nodePos[i*3],P2.nodePos[i*3+1],P2.nodePos[i*3+2]),content:contributors.find(c=>c.id===P2.nodeContentKeys[i])||contributors[i%C_COUNT],routable:!!P2.nodeRoutable[i],homeP:REST_P,size:P2.nodeSize[i],seed:0,tilt:0,strandCount:0,rand:null,anchors:(P2.nodeAnchors[i]||[]).map(([x,y,z])=>new V3(x,y,z))}))}else{nodes=placeNodes()}const byId=new Map;for(const node of nodes)if(!byId.has(node.id))byId.set(node.id,node);function placeNodes(){const nodes2=Array.from({length:NODE_COUNT},(_,i)=>{const c=contributors[i%C_COUNT];const routable=i<C_COUNT;const rand=H.rng(((c.seed??i+1)*7919+17+i*977|0)>>>0);const site=SITES[i%SITES.length];const f=siteFrame;const TANV=Math.tan(.5*f.fov*Math.PI/180);const ASPECT=siteAspect;const cx=site[0]+(rand()-.5)*.045;const cy=site[1]+(rand()-.5)*.04;const d=site[2]*(.96+rand()*.08);const pos=f.pos.clone().addScaledVector(f.fwd,d).addScaledVector(f.right,cx*TANV*ASPECT*d).addScaledVector(f.up,cy*TANV*d);pos.x=clamp(pos.x,-16.5,5);pos.z=clamp(pos.z,-9,9);clampUnder(pos,.9);for(let guard=0;guard<4&&inVoid(pos.x,pos.y,pos.z);guard++){pos.addScaledVector(f.right,(cx>=0?-1:1)*.34).addScaledVector(f.up,-.1);clampUnder(pos,.9)}return{id:routable?c.id:null,i,pos,content:c,routable,homeP:REST_P,size:site[3]*(.92+rand()*.2),seed:rand(),tilt:(rand()-.5)*.16,strandCount:4+Math.floor(rand()*3),rand}});for(let pass=0;pass<3;pass++){for(let i=0;i<nodes2.length;i++){for(let j=i+1;j<nodes2.length;j++){const a=nodes2[i].pos,b=nodes2[j].pos;const d=a.distanceTo(b);const min=1.7+(i*31+j*17)%7*.07;if(d<min&&d>.001){const push=a.clone().sub(b).normalize().multiplyScalar((min-d)*.5);a.add(push);b.sub(push);clampUnder(a,.9);clampUnder(b,.9)}}}}function enforceClearance(nd){for(let it=0;it<4;it++){const cd=camDist(nd.pos.x,nd.pos.y,nd.pos.z);if(cd>=3)return;const nearest=nearestCamPt(nd.pos);const away=nd.pos.clone().sub(nearest);if(away.lengthSq()<.001)away.set(0,-1,0);away.normalize();const lid=groundY(nd.pos.x,nd.pos.z)-(.35+nd.size);if(nd.pos.y+away.y*(3-cd)>lid){away.y=Math.min(away.y,0);if(away.lengthSq()<.05)away.set(0,-1,0);away.normalize()}nd.pos.addScaledVector(away,3.05-cd);clampUnder(nd.pos,.35+nd.size)}}for(const nd of nodes2)enforceClearance(nd);for(const nd of nodes2){if(!nd.routable||restOk(nd))continue;const site=SITES[nd.i%SITES.length];const TANV_R=Math.tan(.5*siteFrame.fov*Math.PI/180);for(let attempt=0;attempt<8;attempt++){const shrink=1-attempt*.06;const d=site[2]*(1-attempt*.05);const p=siteFrame.pos.clone().addScaledVector(siteFrame.fwd,d).addScaledVector(siteFrame.right,site[0]*shrink*TANV_R*siteAspect*d).addScaledVector(siteFrame.up,site[1]*shrink*TANV_R*d);clampUnder(p,.35+nd.size);if(camDist(p.x,p.y,p.z)<3)continue;nd.pos.copy(p);if(restOk(nd))break}enforceClearance(nd)}if(restRange){let fitSizes=function(){let fMin=Infinity,fMax=-Infinity;const seen=nodes2.map(nd=>{const pr=projectInto(siteFrame,nd.pos,siteAspect);const f=pr.z>.05?nd.size/(pr.z*TANV_REST):0;if(f>0){if(f<fMin)fMin=f;if(f>fMax)fMax=f}return{f,z:pr.z}});if(!(fMax-fMin>1e-6))return;const k=(restRange.maxFrac-restRange.minFrac)/(fMax-fMin);for(let i=0;i<nodes2.length;i++){const nd=nodes2[i],{f,z}=seen[i];if(!(f>0))continue;nd.size=(restRange.minFrac+(f-fMin)*k)*z*TANV_REST;clampUnder(nd.pos,.35+nd.size)}},separate=function(){for(let pass=0;pass<6;pass++){let moved=false;for(let i=0;i<nodes2.length;i++){for(let j=i+1;j<nodes2.length;j++){const a=screenOf(nodes2[i]),b=screenOf(nodes2[j]);if(!a||!b)continue;const want=SEP_RATIO*(a.dia+b.dia)*.5;const dx=a.x-b.x,dy=a.y-b.y;const d=Math.hypot(dx,dy);if(d>=want||d<1e-5)continue;const m=(want-d)*.5,ux=dx/d,uy=dy/d;slide(nodes2[i],a.z,ux*m,uy*m);slide(nodes2[j],b.z,-ux*m,-uy*m);moved=true}}if(!moved)return}};const TANV_REST=Math.tan(.5*siteFrame.fov*Math.PI/180);for(const nd of nodes2){const rel=nd.pos.clone().sub(siteFrame.pos);const z=rel.dot(siteFrame.fwd);if(!(z>.05)||z>=restRange.minDepth)continue;nd.pos.copy(siteFrame.pos).addScaledVector(rel,restRange.minDepth/z);clampUnder(nd.pos,.35+nd.size);enforceClearance(nd)}fitSizes();const SEP_RATIO=1.26;const screenOf=nd=>{const rel=nd.pos.clone().sub(siteFrame.pos);const z=rel.dot(siteFrame.fwd);if(!(z>.05))return null;const q=1/(z*TANV_REST);return{x:.5*rel.dot(siteFrame.right)*q,y:.5*rel.dot(siteFrame.up)*q,z,dia:nd.size*q}};const slide=(nd,z,dx,dy)=>{const before=nd.pos.clone();const w=2*z*TANV_REST;nd.pos.addScaledVector(siteFrame.right,dx*w).addScaledVector(siteFrame.up,dy*w);clampUnder(nd.pos,.35+nd.size);enforceClearance(nd);if(!restOk(nd))nd.pos.copy(before)};for(let round=0;round<3;round++){separate();fitSizes()}for(let pass=0;pass<4;pass++){let shrank=false;for(let i=0;i<nodes2.length;i++){for(let j=i+1;j<nodes2.length;j++){const a=screenOf(nodes2[i]),b=screenOf(nodes2[j]);if(!a||!b)continue;const want=SEP_RATIO*(a.dia+b.dia)*.5;const d=Math.hypot(a.x-b.x,a.y-b.y);if(d>=want||!(want>1e-9))continue;const s=d/want;for(const[nd,m]of[[nodes2[i],a],[nodes2[j],b]]){const floor=restRange.minFrac*m.z*TANV_REST;const next=Math.max(floor,nd.size*s);if(next<nd.size-1e-9){nd.size=next;shrank=true}}}}if(!shrank)break}}return nodes2}const ROWS=Math.ceil(NODE_COUNT/COLS);const cellUV=i=>[i%COLS/COLS,1-(Math.floor(i/COLS)+1)/ROWS];const seeds=bustSeedsFor(nodes,0);const atlasA=takeBusts?.(seeds)??(yield*paintPortraitAtlas(NODE_COUNT,COLS,CELL,drawBust,seeds));const anonSeeds=[11,23,37,53];const atlasB=yield*paintPortraitAtlas(4,2,CELL,drawAnonGlyph,anonSeeds);let nodeStrandSpecs=[];function growStrandSpecs(nodes2){const nodeStrandSpecs2=[];function addStrandCurve(startPt,target,nodeIdx,strandVal,seedA,seedB,amp){const segs=5;const pts=[];for(let j=0;j<=segs;j++){const t=j/segs;const e=H.easings.smooth(t);const p=startPt.clone().lerp(target,e);const hump=Math.sin(Math.PI*t);p.x+=H.fbm3(seedA*2.3,t*3.3,1.7,3)*amp*hump;p.y+=H.fbm3(3.9,t*3.1+seedA*1.4,seedB*5e-4,3)*amp*.75*hump;p.z+=H.fbm3(1.1,2.6,t*2.8+seedA*1.9,3)*amp*hump;clampUnder(p,.16);pts.push(p)}pts[segs].copy(target);nodeStrandSpecs2.push({pts,node:nodeIdx,strand:strandVal})}function addLocalStrands(target,nodeIdx,count,seed,minLen,maxLen,cordBias,anchors){const rand=H.rng(seed>>>0);for(let k=0;k<count;k++){let start=null;if(rand()<cordBias)start=nearestCordPoint(target,rand);if(start&&anchors)anchors.push(start.clone());if(!start){const a=rand()*TAU;const b=(rand()-.5)*Math.PI*.85;const rr=minLen+rand()*(maxLen-minLen);start=V(target.x+Math.cos(a)*Math.cos(b)*rr,target.y+Math.sin(b)*rr*.75,target.z+Math.sin(a)*Math.cos(b)*rr);clampUnder(start,.16)}addStrandCurve(start,target,nodeIdx,(k+1)/(count+1),k+seed*7e-4,seed,.95)}}for(const n of nodes2){n.anchors=[];addLocalStrands(n.pos,n.i,n.strandCount,8100+n.i*173,1.7,4.2,.45,n.anchors)}for(const n of nodes2){const byDist=nodes2.filter(m=>m.i!==n.i).sort((a,b)=>a.pos.distanceToSquared(n.pos)-b.pos.distanceToSquared(n.pos));const linkCount=n.rand()<.45?2:1;for(let k=0;k<linkCount;k++){const m=byDist[k];if(!m||m.pos.distanceTo(n.pos)>8.5)continue;addStrandCurve(m.pos.clone(),n.pos,n.i,.9-k*.25,n.i*1.7+k*3.1,7700+n.i,1.35)}}return nodeStrandSpecs2}if(!baked)nodeStrandSpecs=growStrandSpecs(nodes);const STRAND_SEGS=8;function strandArrays(specs){const pos=[],along=[],strand=[],nodeA=[];for(const s of specs){const curve=H.catmull(s.pts);let prev=curve.getPointAt(0);for(let j=1;j<=STRAND_SEGS;j++){const t=j/STRAND_SEGS;const p=curve.getPointAt(t);pos.push(prev.x,prev.y,prev.z,p.x,p.y,p.z);along.push((j-1)/STRAND_SEGS,t);strand.push(s.strand,s.strand);nodeA.push(s.node,s.node);prev=p}}return{pos,along,strand,nodeA}}function buildStrandGeometry(specs){const{pos,along,strand,nodeA}=strandArrays(specs);const geo=new THREE.BufferGeometry;geo.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));geo.setAttribute("aAlong",new THREE.Float32BufferAttribute(along,1));geo.setAttribute("aStrand",new THREE.Float32BufferAttribute(strand,1));geo.setAttribute("aNode",new THREE.Float32BufferAttribute(nodeA,1));return geo}const nodeStrands=(()=>{const mat=makeNodeStrandMat(P.gold,P.goldBright,{baseOpacity:.14*exposure,pulseWidth:.13,fogDensity:.016});let geo,verts;if(baked){geo=baked.g.strands;verts=geo.attributes.position.count}else{geo=buildStrandGeometry(nodeStrandSpecs);verts=geo.attributes.position.count}const lines=new THREE.LineSegments(geo,mat);lines.frustumCulled=false;lines.renderOrder=-3;group.add(lines);return{lines,mat,geo,driver:H.pulseDriver(1.35),verts}})();const portraitMat=new THREE.ShaderMaterial({uniforms:{uTime:{value:0},uMapA:{value:atlasA},uMapP:{value:atlasA},uMapB:{value:atlasB},uMapA2:{value:atlasA},uMapP2:{value:atlasA},uSwap:{value:0},uSwapSpan:{value:.34},uSwapFlare:{value:0},uArrive:{value:1},uArriveSpan:{value:.5},uAnon:{value:0},uPhoto:{value:0},uCellAP:{value:new THREE.Vector2(1/COLS,1/ROWS)},uRim:{value:new THREE.Color(P.ember)},uCore:{value:new THREE.Color(P.goldBright)},uHaze:{value:new THREE.Color(P.deepGold)},uHoverIdx:{value:-999},uHoverAmt:{value:0},uSelIdx:{value:-999},uSelAmt:{value:0},uDeSepia:{value:PHOTO_GRADE.hoverDeSepia},uMapH:{value:atlasA},uMapH2:{value:atlasA},uCoreMute:{value:PHOTO_GRADE.hoverCoreMute},uImgMute:{value:PHOTO_GRADE.hoverImgMute},uSolid:{value:PHOTO_GRADE.hoverSolid},uOpacity:{value:0},uExposure:{value:exposure},uWaveC:{value:new THREE.Vector3(0,0,0)},uWaveR:{value:-100},uWaveW:{value:2.5},uWaveAmt:{value:0}},transparent:true,depthWrite:false,blending:THREE.CustomBlending,blendEquation:THREE.AddEquation,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor,fog:false,vertexShader:`
      attribute vec2 aCorner;
      attribute vec2 aCellA;
      attribute vec2 aCellB;
      attribute float aNode;
      attribute float aSeed;
      attribute float aSize;
      attribute float aTilt;
      attribute float aAnonF;
      attribute float aSwapD;
      attribute float aRailVis;
      uniform float uTime, uHoverIdx, uHoverAmt, uSelIdx, uSelAmt;
      uniform float uWaveR, uWaveW, uWaveAmt;
      uniform float uSwap, uSwapSpan, uSwapFlare;
      uniform float uArrive, uArriveSpan;
      uniform vec3 uWaveC;
      uniform vec2 uCellAP;
      varying vec2 vUvA, vUvB, vUvH;
      varying vec2 vQ;
      varying float vSeed, vH, vSoft, vDepth, vWv, vAnonF, vSwap, vFlare, vRailVis;
      varying float vArr, vArrR;
      void main() {
        vRailVis = aRailVis;
        vQ = aCorner;
        // THE WAVE. aSwapD is this node's normalised place in the order the
        // swap travels (distance out from the crown, see SWAP ORDER below), so
        // every node's crossfade is the same uSwapSpan-long window, opened at
        // a different moment by the one clock. Span 1 = the whole field turns
        // over together, which is the reduced-motion setting.
        float span = max(uSwapSpan, 0.001);
        float d0 = aSwapD * (1.0 - span);
        vSwap = smoothstep(d0, d0 + span, uSwap);
        // …and a flare centred on the node's own crossing, so the change
        // happens INSIDE a flush of ember rather than being watched happening.
        float fq = (uSwap - (d0 + span * 0.5)) / (span * 0.5);
        vFlare = exp(-fq * fq * 2.4) * uSwapFlare;
        // FIRST ARRIVAL: the swap's own construction, on its own clock —
        // one uArrive, opened per node by the same aSwapD order, so the
        // people arrive on the wave the chapter already speaks (crown
        // outward, as drawn). Two windows per face: the ember ring's leads
        // the image's by ~0.2 s of the clock — the light is the cause, the
        // face condenses out of it — and both are monotone 0 -> 1 with no
        // overshoot, the entry-path lesson below applied from the start.
        // At uArrive = 1 (rest, snap(), every frozen path) both are exactly
        // 1.0 for every aSwapD, since az + aw <= 1.
        float aw = max(uArriveSpan, 0.001);
        float az = aSwapD * (1.0 - aw);
        vArrR = smoothstep(az, az + aw * 0.55, uArrive);
        vArr = smoothstep(az + aw * 0.30, az + aw, uArrive);
        vec2 half01 = aCorner * 0.5 + 0.5;
        vUvA = half01 * uCellAP + aCellA;
        vUvB = half01 * 0.5 + aCellB;
        vSeed = aSeed;
        vAnonF = aAnonF;
        float h = step(abs(aNode - uHoverIdx), 0.5) * uHoverAmt;
        float s = step(abs(aNode - uSelIdx), 0.5) * uSelAmt;
        vH = max(h, s * 0.88);
        // Canvas rows are flipped on upload: hover above, selection below.
        vUvH = vec2(half01.x, (half01.y + step(abs(aNode - uHoverIdx), 0.5)) * 0.5);
        float wd = distance(position, uWaveC) - uWaveR;
        vWv = exp(-wd * wd / (uWaveW * uWaveW)) * uWaveAmt;

        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        // HOVER STAYS IN PLACE (Hannah, 2026-08-06 — report B, and the cause
        // of report A). This line used to read "mv.z += vH * 0.62": the plane
        // stepped 0.62 view units toward the lens on hover. A view-space step
        // toward the camera is not a translation on screen of zero — it is a
        // RADIAL magnification about the frame centre, so the node slid
        // OUTWARD from where it was drawn, by an amount proportional to its
        // eccentricity: measured 13 px at ndc x 0.05 and 87 px at ndc x 0.89,
        // 1440x900. The hit target never moved with it, so the further out a
        // face sat the further the picture disagreed with the pointer — which
        // is exactly why the EDGE faces were the worst ones to hover.
        // The emphasis is now entirely in place: a centred scale (below), the
        // ember ring and the image/core terms in the fragment shader, and the
        // node's own local strands. Nothing about hover moves a node.
        float dist = max(-mv.z, 0.05);
        // defocus band (rev-2 retune): only true near passes (< ~5) soften;
        // the mid field reads crisp like the approved still.
        // A HOVERED face leaves the band ENTIRELY (0.45 -> 1.0, 2026-08-18:
        // "still blurred upon hover"): vSoft both mips the texture AND cuts
        // alpha by up to 85%, so the old 55% leftover kept the one face the
        // visitor is examining milky and half-transparent. The focus pull
        // rides vH's ease, so it cannot pop.
        float nb0 = 1.0 - smoothstep(2.2, 5.0, dist);
        float nearBlur = nb0 * (1.0 - vH);
        vSoft = nearBlur;
        // grown, not pinned: slight per-node tilt + slow micro-sway + breath.
        // Both LIVING terms damp out with vH (the static aTilt stays — it is
        // the pose, not the motion): a face being examined holds still, so
        // TAA stops smearing the one image the visitor is trying to read.
        float ang = aTilt + sin(uTime * (0.05 + fract(aSeed) * 0.06) + aSeed * 3.0) * 0.02 * (1.0 - vH);
        float ca = cos(ang), sa = sin(ang);
        vec2 c = vec2(aCorner.x * ca - aCorner.y * sa, aCorner.x * sa + aCorner.y * ca);
        float breath = 1.0 + 0.010 * sin(uTime * (0.14 + fract(aSeed) * 0.21) + aSeed * 7.0) * (1.0 - vH);
        // 0.13 -> 0.20: the retired depth step bought 8-12% of apparent growth
        // on its own (a node 0.62 nearer at depth 5.6-12.4). Folding that into
        // the CENTRED scale keeps the hover reading as strong as it was while
        // leaving the node's centre exactly where it is drawn at rest.
        // The bokeh-spread growth relaxes on the OLD 45% curve even though the
        // blur itself now leaves fully — condensing the footprint by the whole
        // spread read as the face shrinking away from the pointer.
        float size = aSize * breath * (1.0 + 0.20 * vH) * (1.0 + nb0 * (1.0 - vH * 0.45));
        mv.xy += c * size;
        vDepth = dist;
        gl_Position = projectionMatrix * mv;
      }`,fragmentShader:`
      uniform sampler2D uMapA, uMapP, uMapB, uMapA2, uMapP2, uMapH, uMapH2;
      uniform vec3 uRim, uCore, uHaze;
      uniform float uTime, uOpacity, uAnon, uPhoto, uExposure;
      uniform float uDeSepia, uCoreMute, uImgMute, uSolid;
      varying vec2 vUvA, vUvB, vUvH;
      varying vec2 vQ;
      varying float vSeed, vH, vSoft, vDepth, vWv, vAnonF, vSwap, vFlare, vRailVis;
      varying float vArr, vArrR;
      void main() {
        float r = length(vQ);
        if (r > 1.30) discard;
        // foreground defocus is a REAL blur: force lower mips as vSoft rises
        float lod = vSoft * 5.5;
        // and the swap dissolves THROUGH soft focus: both the outgoing and the
        // incoming image lose definition together at the middle of the node's
        // crossfade and the new one comes back sharp. A straight A/B mix of two
        // sharp faces reads as a jump cut; this reads as a focus pull.
        // FIRST ARRIVAL rides the same optics: a face arrives OUT of soft
        // focus (1 - vArr adds mip exactly as the flare does), never by
        // scaling or moving — nothing about arrival moves a node either.
        float slod = lod + (vFlare + (1.0 - vArr)) * 1.7;
        // three-way content: procedural bust -> real photo -> anonymous glyph
        // (vAnonF is the per-node consent gate: it forces the glyph even in
        // photo mode when enforcement is on)
        float anon = max(uAnon, vAnonF);
        vec4 tA = mix(texture2D(uMapA, vUvA, slod), texture2D(uMapA2, vUvA, slod), vSwap);
        vec4 tP = mix(texture2D(uMapP, vUvA, slod), texture2D(uMapP2, vUvA, slod), vSwap);
        // THE HOVER GRADE (2026-08-18) — a crossfade to the HOVER_GRADE bake
        // of the same source tile, so a hovered face shows the photograph's
        // actual colours because those are the bytes in the texture. This
        // replaced an analytic inverse + chroma expansion whose sum measured
        // MORE amber than doing nothing — see PHOTO_GRADE.hoverDeSepia for the
        // numbers. PHOTOS ONLY: applied to tP before the mix, so the
        // procedural busts (which the frozen goldens render) never see it.
        // Rides vH, which is 0 at rest and eased in both directions by
        // hoverAmt/selAmt — so this cannot pop on the way in or out. The same
        // vSwap mixes both pairs, so a face mid-remix de-sepias coherently.
        // The hover cells are double-res, so at typical hover sizes the GPU
        // is MINIFYING them (~0.6x at dpr 2) and trilinear filtering blends
        // toward the next mip — re-blurring the face this atlas exists to
        // sharpen. The negative bias rides vH: a held hover samples the
        // full-res mip, a distant or fading face keeps enough mip to stay
        // calm, and at vH 0 the term is multiplied away entirely.
        float hlod = slod - 1.25 * vH;
        vec4 tH = mix(texture2D(uMapH, vUvH, hlod), texture2D(uMapH2, vUvH, hlod), vSwap);
        tP = mix(tP, tH, uDeSepia * vH);
        vec4 tAP = mix(tA, tP, uPhoto);
        // the anonymous glyph is identity, not arrangement — a remix never
        // touches it, so it keeps the plain lod
        vec4 t = mix(tAP, texture2D(uMapB, vUvB, lod), anon);
        float soft = exp(-r * r * 1.7);
        float mask = mix(t.a, soft * 0.72, vSoft * 0.88);
        // independent flicker — two incommensurate rates, no shared loop
        float flick = 0.86 + 0.14 * (
            0.62 * sin(uTime * (0.29 + vSeed * 0.61) + vSeed * 17.3)
          + 0.38 * sin(uTime * (0.163 + vSeed * 0.37) + vSeed * 5.1));
        // pg is "this is a photograph AND it is hovered" — defined here
        // because the ring's width needs it below; 0 at rest and on busts.
        float pg = uPhoto * vH;
        // On a hovered photo the ring NARROWS (0.115 -> ~0.063) instead of
        // fattening under bloom: a fine bright line reads as focus, and the
        // ring's bloom energy — the gold fog that was washing dark avatars —
        // scales with its width.
        float rq = (r - 0.72) / (0.115 * (1.0 - 0.45 * pg));
        float rim = exp(-rq * rq);
        float boost = vH;
        // 0.88 -> 1.12 on the image term and 0.07 -> 0.20 on the resting rim
        // (root-network restage): the reference's people are "softly
        // ringed/haloed with light", i.e. the ring is part of the RESTING
        // read, not only the hover response. The hover deltas are unchanged,
        // so hover still moves the same distance from a higher floor.
        // The swap's own light: the ember RING answers first and hardest (it
        // is the node's edge, so the change reads as arriving from the network
        // around the face) with a much smaller lift in the core and almost
        // none in the image.
        //
        // These levels were cut from a first pass (0.22 / 0.85 / 0.26) after
        // shooting the swap at 375x812. The flare and the colony wave the
        // chapter fires are deliberately SIMULTANEOUS, so their contributions
        // add on the same pixels — and at phone size the only faces on screen
        // are the three or four NEAREST, which are already the largest and
        // brightest things in the frame. Measured on that shot, the image term
        // ran 1.12 -> 1.89 and the near faces bloomed to featureless orbs under
        // UnrealBloom: exactly the failure EXPOSURE_PLANES was tuned against
        // (see index.js). The RING is what should carry a swap anyway — the
        // face has to stay a face while it is being exchanged.
        // THE HOVER GRADE, second half (2026-08-14). pg is "this is a
        // photograph AND it is hovered" — 0 at rest and 0 on a bust, so the
        // resting frame and the procedural path are untouched by construction.
        //
        // What Hannah is looking at when she says the hovered image is sepia is
        // NOT mostly the bake: it is the two terms below that quadruple over a
        // face on hover. Measured at the Owned rest with the test photos loaded,
        // hovering the nearest contributor takes the CORE — uCore is goldBright,
        // and exp(-r*r*8) puts it straight over the middle of the head — from
        // 0.07 to 0.31, and the image term from 1.12 to 1.42, and then
        // UnrealBloom works on the result. The photograph that reads clearly at
        // rest becomes an amber lamp. So the pullback is applied where the amber
        // is actually arriving.
        //
        // THE RIM IS DELIBERATELY NOT TOUCHED. It still runs 0.20 -> 1.00 on
        // hover, it sits at r ~ 0.72 (the disc's EDGE, not the face), and it is
        // the whole of the "these discs read as lit nodes in the network rather
        // than as photographs laid over it" contract that 45f600b's §F.3 refused
        // to trade away. The node still answers, and answers as hard as it did;
        // it just stops answering ON the person's face.
        // ROUND 4 of the hover grade (2026-08-18, "still quite blurry and
        // sepia'd"), all of it gated by pg so rest, busts and goldens are
        // untouched by construction. Four residual warm/blurring terms over a
        // hovered photo, each pulled back at the source:
        //   img  x1.12 -> x0.95: a bright face FEEDS UnrealBloom, and the
        //        returned gold fog was reading as both blur and sepia. A
        //        slightly dimmer, higher-contrast face beats a brighter one
        //        under a veil.
        //   rim  hover growth 0.80 -> 0.52 on photos only: the ring is the
        //        node's answer and it stays, but at full send its bloom
        //        spilled a gold rim of fog inward across the person.
        //   haze the depth fog is amber; a hovered face pulls OUT of it —
        //        the same focus-pull statement the defocus band now makes.
        //   flick the living flicker under bloom reads as shimmering glow;
        //        a face being read holds a steady exposure instead.
        float flickH = mix(flick, 0.95, pg);
        // THE ENTRY PATH (2026-08-25, Hannah: the border "lights up and
        // disappears before it properly loads"). Round 4's three mutes used
        // to ride pg — the same clock as the boost each one corrects — so a
        // muted term was boost*(1 - mute*boost): a parabola along the hover
        // ramp. The endpoints were calibrated and correct; the PATH overshot
        // and handed the light back. Measured at 1440x900, first hover of a
        // near face: ring-band luma 123 -> 173 by 200 ms, then down through
        // its own resting value while the photo terms caught up — the
        // lit-then-dying border she is describing. The image term peaked at
        // vH 0.22 and the core lamp relit to double its endpoint at vH 0.5.
        // The mutes now ride uPhoto alone: on a photo each term runs
        // STRAIGHT from its resting value to its held-hover value (both
        // unchanged — pg equals uPhoto at vH 1, so the calibrated endpoints
        // are byte-identical), and every millisecond of the ramp buys
        // motion toward the state it lands in. Busts (uPhoto 0), rest
        // (boost 0) and the frozen goldens are untouched by construction.
        // FIRST ARRIVAL, applied per term: the ring rides its leading window
        // (vArrR), the image and the core lamp ride the trailing one (vArr).
        // Each term runs STRAIGHT from 0 to its calibrated resting value —
        // monotone, no overshoot, no handing light back — and at rest both
        // windows are exactly 1.0, so every number below is untouched.
        vec3 col = t.rgb * (1.12 - 0.17 * pg + 0.30 * boost * (1.0 - uImgMute * uPhoto) + 0.55 * vWv + 0.10 * vFlare) * vArr
          + uRim * rim * (0.20 + 0.80 * boost * (1.0 - 0.35 * uPhoto) + 0.60 * vWv + 0.62 * vFlare) * (1.0 - vSoft * 0.85) * vArrR
          + uCore * exp(-r * r * 8.0) * (0.07 + 0.24 * boost * (1.0 - uCoreMute * uPhoto) + 0.30 * vWv + 0.15 * vFlare) * vArr;
        // distant nodes emerge from amber haze rather than vanishing to black
        float haze = exp(-0.00135 * vDepth * vDepth);
        float hazeMix = mix(clamp(haze + 0.14, 0.0, 1.0), 1.0, pg * 0.85);
        col = mix(uHaze * 0.38, col, hazeMix) * flickH;
        // alpha follows the LEADING window: the disc exists from the moment
        // its ring does, and the image resolves inside it.
        float alpha = mask * (1.0 - vSoft * 0.85) * (0.35 + 0.75 * haze) * uOpacity * uExposure * vArrR;
        alpha = clamp(alpha * (1.0 + 0.22 * vWv + 0.12 * vFlare), 0.0, 1.0);
        // SOLIDITY (2026-08-18) — the written alpha under premultiplied
        // blending: how much this fragment OCCLUDES the layers drawn behind
        // it. Zero everywhere except a hovered photo face (pg), gated off the
        // anonymous glyph, and riding uOpacity so the chapter fade dissolves
        // the cover with the light. See PHOTO_GRADE.hoverSolid.
        // Shaped by t.a — the cell's own BAKED feathered disc — and NOT by
        // mask: mask widens with the defocus softening (vSoft), and during
        // the focus pull that put occlusion out to the quad's discard radius,
        // where it dimmed the strands in a visible rounded-square edge. The
        // baked disc ends where the image ends, at every hover amount.
        // (No backticks anywhere in this shader: it is a JS template literal.)
        float occ = uSolid * pg * t.a * (1.0 - anon) * uOpacity * vArr;
        gl_FragColor = vec4(col * alpha * vRailVis, occ * vRailVis);
      }`});const textureOwner=createPortraitTextureOwner({uniforms:portraitMat.uniforms,permanent:[atlasB]});const swapEpicentre=leg.CROWN?leg.CROWN.clone():nodes[0].pos.clone();function computeSwapDelays(nodes2){const crownNdc=projectInto(siteFrame,swapEpicentre,siteAspect);const d=nodes2.map(nd=>{const p=projectInto(siteFrame,nd.pos,siteAspect);return Math.hypot((p.x-crownNdc.x)*siteAspect,p.y-crownNdc.y)});const lo=Math.min(...d),hi=Math.max(...d);const spread=hi-lo||1;return nodes2.map((nd,i)=>clamp((d[i]-lo)/spread+(nd.seed-.5)*.11,0,1))}let swapDelays=baked?null:computeSwapDelays(nodes);let swapMaxR=baked?baked.portraits.swapMaxR:Math.max(...nodes.map(nd=>nd.pos.distanceTo(swapEpicentre)));const PLANE_CORNERS=[[-1,-1],[1,-1],[1,1],[-1,1]];function fillPlaneArrays(nodes2,swapDelays2,a){nodes2.forEach((nd,i)=>{const[ax,ay]=cellUV(i);const bcell=i%4;const bx=bcell%2*.5,by=1-(Math.floor(bcell/2)+1)*.5;for(let k=0;k<4;k++){const v=i*4+k;a.pos[v*3+0]=nd.pos.x;a.pos[v*3+1]=nd.pos.y;a.pos[v*3+2]=nd.pos.z;a.corner[v*2+0]=PLANE_CORNERS[k][0];a.corner[v*2+1]=PLANE_CORNERS[k][1];a.cellA[v*2+0]=ax;a.cellA[v*2+1]=ay;a.cellB[v*2+0]=bx;a.cellB[v*2+1]=by;a.nodeA[v]=i;a.seedA[v]=nd.seed*9.7+i*1.31;a.sizeA[v]=nd.size;a.tiltA[v]=nd.tilt;a.swapD[v]=swapDelays2[i]}})}const RIM_SEGS=3;function fillRimArrays(nodes2,a){let w=0;nodes2.forEach((nd,i)=>{const rand=H.rng(3300+i*97>>>0);for(let f=0;f<RIM_FIBRES;f++){const a0=f/RIM_FIBRES*TAU+(rand()-.5)*.42;const r0=nd.size*(.66+rand()*.1);const len=nd.size*(.34+rand()*.72);const bend=(rand()-.5)*.9;const sd=rand();const pts=[];for(let s=0;s<=RIM_SEGS;s++){const t=s/RIM_SEGS;const ang=a0+bend*t*t;const rr=r0+len*t;const jit=H.noise3(i*2.1+f*.7,t*4,sd*9)*nd.size*.1*t;pts.push([Math.cos(ang)*rr+jit,Math.sin(ang)*rr-jit*.6,t])}for(let s=0;s<RIM_SEGS;s++){for(const q of[pts[s],pts[s+1]]){a.pos[w*3+0]=nd.pos.x;a.pos[w*3+1]=nd.pos.y;a.pos[w*3+2]=nd.pos.z;a.off[w*2+0]=q[0];a.off[w*2+1]=q[1];a.nodeA[w]=i;a.seedA[w]=sd*7.3+f*.53;a.alongA[w]=q[2];w++}}}})}function fillGlowArrays(nodes2,sizeMul,a){nodes2.forEach((nd,i)=>{a.pos[i*3]=nd.pos.x;a.pos[i*3+1]=nd.pos.y;a.pos[i*3+2]=nd.pos.z;a.sizeA[i]=nd.size*sizeMul;a.seedA[i]=nd.seed*11.3+i*.77;a.nodeA[i]=i})}const portraits=(()=>{let geo;if(baked){geo=baked.g.planes}else{const n=NODE_COUNT;const pos=new Float32Array(n*4*3);const corner=new Float32Array(n*4*2);const cellA=new Float32Array(n*4*2);const cellB=new Float32Array(n*4*2);const nodeA=new Float32Array(n*4);const seedA=new Float32Array(n*4);const sizeA=new Float32Array(n*4);const tiltA=new Float32Array(n*4);const anonF=new Float32Array(n*4);const swapD=new Float32Array(n*4);const idx=new Uint16Array(n*6);fillPlaneArrays(nodes,swapDelays,{pos,corner,cellA,cellB,nodeA,seedA,sizeA,tiltA,swapD});for(let i=0;i<n;i++){const o=i*4;idx.set([o,o+1,o+2,o,o+2,o+3],i*6)}geo=new THREE.BufferGeometry;geo.setAttribute("position",new THREE.BufferAttribute(pos,3));geo.setAttribute("aCorner",new THREE.BufferAttribute(corner,2));geo.setAttribute("aCellA",new THREE.BufferAttribute(cellA,2));geo.setAttribute("aCellB",new THREE.BufferAttribute(cellB,2));geo.setAttribute("aNode",new THREE.BufferAttribute(nodeA,1));geo.setAttribute("aSeed",new THREE.BufferAttribute(seedA,1));geo.setAttribute("aSize",new THREE.BufferAttribute(sizeA,1));geo.setAttribute("aTilt",new THREE.BufferAttribute(tiltA,1));geo.setAttribute("aAnonF",new THREE.BufferAttribute(anonF,1));geo.setAttribute("aSwapD",new THREE.BufferAttribute(swapD,1));geo.setIndex(new THREE.BufferAttribute(idx,1))}const mesh=new THREE.Mesh(geo,portraitMat);mesh.frustumCulled=false;mesh.renderOrder=2;group.add(mesh);return{mesh,geo,planes:NODE_COUNT}})();const RIM_FIBRES=12;const rimMat=new THREE.ShaderMaterial({uniforms:{uTime:{value:0},uColor:{value:new THREE.Color(P.ember)},uHot:{value:new THREE.Color(P.goldBright)},uHoverIdx:{value:-999},uHoverAmt:{value:0},uSelIdx:{value:-999},uSelAmt:{value:0},uBase:{value:.3*exposure},uFade:{value:0},uWaveC:{value:new THREE.Vector3(0,0,0)},uWaveR:{value:-100},uWaveW:{value:2.5},uWaveAmt:{value:0}},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false,vertexShader:`
      attribute vec2 aOff;
      attribute float aNode;
      attribute float aSeed;
      attribute float aAlong;
      attribute float aRailVis;
      uniform float uTime, uHoverIdx, uHoverAmt, uSelIdx, uSelAmt;
      uniform float uWaveR, uWaveW, uWaveAmt;
      uniform vec3 uWaveC;
      varying float vA, vSeed, vH, vSoft, vDepth, vWv, vRailVis;
      void main() {
        vRailVis = aRailVis;
        vA = aAlong; vSeed = aSeed;
        float h = step(abs(aNode - uHoverIdx), 0.5) * uHoverAmt;
        float s = step(abs(aNode - uSelIdx), 0.5) * uSelAmt;
        vH = max(h, s * 0.88);
        float wd = distance(position, uWaveC) - uWaveR;
        vWv = exp(-wd * wd / (uWaveW * uWaveW)) * uWaveAmt;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        // in place, like the plane it rings — see the portrait shader's note
        float dist = max(-mv.z, 0.05);
        float nearBlur = (1.0 - smoothstep(2.2, 5.0, dist)) * (1.0 - vH * 0.45);
        vSoft = nearBlur; vDepth = dist;
        // moisture/substrate sway: per-fibre phase, tiny amplitude
        float ang = sin(uTime * (0.20 + aSeed * 0.47) + aSeed * 11.3) * 0.05;
        float ca = cos(ang), sa = sin(ang);
        vec2 o = vec2(aOff.x * ca - aOff.y * sa, aOff.x * sa + aOff.y * ca);
        mv.xy += o * (1.0 + 0.18 * vH) * (1.0 + nearBlur * 1.0);
        gl_Position = projectionMatrix * mv;
      }`,fragmentShader:`
      uniform vec3 uColor, uHot;
      uniform float uTime, uBase, uFade;
      varying float vA, vSeed, vH, vSoft, vDepth, vWv, vRailVis;
      void main() {
        float tw = 0.5 + 0.5 * sin(uTime * (0.37 + vSeed * 0.9) + vSeed * 23.1);
        float fall = 1.0 - vA;                    // hot at the rim, fading outward
        float a = uBase * fall * fall * (0.62 + 0.38 * tw) * (1.0 - vSoft * 0.9);
        a *= exp(-0.0013 * vDepth * vDepth) * (1.0 + 1.5 * vH + 1.7 * vWv);
        vec3 col = mix(uColor, uHot, clamp(vH * 0.7 + 0.15 + vWv * 0.5, 0.0, 1.0));
        gl_FragColor = vec4(col * vRailVis, clamp(a * uFade * vRailVis, 0.0, 1.0));
      }`});const rimFibres=(()=>{let geo,verts;if(baked){geo=baked.g.rim;verts=geo.attributes.position.count}else{const total=NODE_COUNT*RIM_FIBRES*RIM_SEGS*2;const pos=new Float32Array(total*3);const off=new Float32Array(total*2);const nodeA=new Float32Array(total);const seedA=new Float32Array(total);const alongA=new Float32Array(total);fillRimArrays(nodes,{pos,off,nodeA,seedA,alongA});geo=new THREE.BufferGeometry;geo.setAttribute("position",new THREE.BufferAttribute(pos,3));geo.setAttribute("aOff",new THREE.BufferAttribute(off,2));geo.setAttribute("aNode",new THREE.BufferAttribute(nodeA,1));geo.setAttribute("aSeed",new THREE.BufferAttribute(seedA,1));geo.setAttribute("aAlong",new THREE.BufferAttribute(alongA,1));verts=total}const lines=new THREE.LineSegments(geo,rimMat);lines.frustumCulled=false;lines.renderOrder=1;group.add(lines);return{lines,geo,verts}})();function makeGlowPoints(map,color,sizeMul,baseA,hoverA,order,bakedGeo){const mat=new THREE.ShaderMaterial({uniforms:{uMap:{value:map},uColor:{value:new THREE.Color(color)},uHoverIdx:{value:-999},uHoverAmt:{value:0},uScale:{value:220},uBaseA:{value:baseA*exposure},uHoverA:{value:hoverA},uFade:{value:0},uWaveC:{value:new THREE.Vector3(0,0,0)},uWaveR:{value:-100},uWaveW:{value:2.5},uWaveAmt:{value:0}},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false,vertexShader:`
        attribute float aSize;
        attribute float aSeed;
        attribute float aNode;
        attribute float aRailVis;
        uniform float uHoverIdx, uHoverAmt, uScale;
        uniform float uWaveR, uWaveW, uWaveAmt;
        uniform vec3 uWaveC;
        varying float vSeed, vH, vWv, vRailVis;
        void main() {
          vRailVis = aRailVis;
          vSeed = aSeed;
          vH = step(abs(aNode - uHoverIdx), 0.5) * uHoverAmt;
          float wd = distance(position, uWaveC) - uWaveR;
          vWv = exp(-wd * wd / (uWaveW * uWaveW)) * uWaveAmt;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          // in place — the core and halo grow about the node, they do not
          // travel toward the lens (see the portrait shader's note)
          gl_Position = projectionMatrix * mv;
          gl_PointSize = uScale * aSize * (1.0 + 0.42 * vH + 0.18 * vWv) / max(-mv.z, 0.1);
        }`,fragmentShader:`
        uniform sampler2D uMap;
        uniform vec3 uColor;
        uniform float uBaseA, uHoverA, uFade;
        varying float vSeed, vH, vWv, vRailVis;
        void main() {
          vec4 t = texture2D(uMap, gl_PointCoord);
          // HELD STILL (2026-08-11): this used to be a live flicker,
          // 0.80 + 0.20 sin(uTime * (0.33 + vSeed * 0.71) + vSeed * 13.7) —
          // a 12-28% brightness swing measured ON THE DOTS at the rest. The
          // clock is gone; the SAME expression at its t = 0 phase keeps every
          // node's individual level (no army of identical dots, and the frozen
          // goldens — which always rendered uTime = 0 — are byte-identical).
          float flick = 0.80 + 0.20 * sin(vSeed * 13.7);
          float a = t.a * (uBaseA + uHoverA * vH) * flick * (1.0 + 1.3 * vWv);
          gl_FragColor = vec4(uColor * vRailVis, clamp(a * uFade * vRailVis, 0.0, 1.0));
        }`});let geo=bakedGeo||null;if(!geo){const n=NODE_COUNT;const pos=new Float32Array(n*3);const sizeA=new Float32Array(n);const seedA=new Float32Array(n);const nodeA=new Float32Array(n);fillGlowArrays(nodes,sizeMul,{pos,sizeA,seedA,nodeA});geo=new THREE.BufferGeometry;geo.setAttribute("position",new THREE.BufferAttribute(pos,3));geo.setAttribute("aSize",new THREE.BufferAttribute(sizeA,1));geo.setAttribute("aSeed",new THREE.BufferAttribute(seedA,1));geo.setAttribute("aNode",new THREE.BufferAttribute(nodeA,1))}const pts=new THREE.Points(geo,mat);pts.frustumCulled=false;pts.renderOrder=order;group.add(pts);return{pts,mat,geo,sizeMul}}const cores=makeGlowPoints(H.softDisc(64),P.goldBright,.5,.085,.3,3,baked?.g.cores);const halos=makeGlowPoints(H.glowSprite(P.ember,64),P.ember,2.7,.058,.18,-2,baked?.g.halos);const dealer=createPortraitDealer({nodes,contributors,nodeCount:NODE_COUNT});const remixer=createPortraitRemix({uniforms:portraitMat.uniforms,nodes,atlasB,textureOwner,dealer,nodeCount:NODE_COUNT,cols:COLS,cell:CELL,photosEnabled,swapEpicentre,swapMaxR:()=>swapMaxR,onCastCommit});let hoverIdx=-999,selIdx=-999;let hoverAmt=0,selAmt=0;let anonTarget=0,photoTarget=0;let wave=null;let fade=0;const ARRIVE_S=1.4;const ARRIVE_S_REDUCED=.35;const ARRIVE_SPAN=.5;const arriveMotion=typeof matchMedia==="function"?matchMedia("(prefers-reduced-motion: reduce)"):{matches:false};let arrive=1;let arriveRate=0;const timeMats=[portraitMat,rimMat,nodeStrands.mat];const waveMats=[portraitMat,rimMat,cores.mat,halos.mat,nodeStrands.mat];const railBindings=[portraits.geo,rimFibres.geo,cores.geo,halos.geo,nodeStrands.geo].map(geo=>{const node=geo.getAttribute("aNode");const vis=new THREE.BufferAttribute(new Float32Array(node.count).fill(1),1);geo.setAttribute("aRailVis",vis);return{node,vis}});const railHidden=new Uint8Array(NODE_COUNT);let railMaskValid=false;function recompose(aspect){if(typeof leg.fieldFor!=="function")return false;const next=leg.fieldFor(aspect);const bandSame=next.portraitField===portraitField;if(bandSame&&(!portraitField||Math.abs(next.portraitAspect-portraitAspect)<1e-4)){return false}portraitField=next.portraitField;portraitAspect=next.portraitAspect;restFramePortrait=next.restFramePortrait;SITES=portraitField?REST_SITES_PORTRAIT:REST_SITES;siteFrame=portraitField?restFramePortrait:restFrame;siteAspect=portraitField?portraitAspect:1.6;restRange=restRangeFor(portraitField,siteAspect);const placed=placeNodes();for(let i=0;i<NODE_COUNT;i++){const a=nodes[i],b=placed[i];a.pos.copy(b.pos);a.size=b.size;a.seed=b.seed;a.tilt=b.tilt;a.strandCount=b.strandCount;a.rand=b.rand}nodeStrandSpecs=growStrandSpecs(nodes);swapDelays=computeSwapDelays(nodes);swapMaxR=Math.max(...nodes.map(nd=>nd.pos.distanceTo(swapEpicentre)));const pa=portraits.geo.attributes;fillPlaneArrays(nodes,swapDelays,{pos:pa.position.array,corner:pa.aCorner.array,cellA:pa.aCellA.array,cellB:pa.aCellB.array,nodeA:pa.aNode.array,seedA:pa.aSeed.array,sizeA:pa.aSize.array,tiltA:pa.aTilt.array,swapD:pa.aSwapD.array});const ra=rimFibres.geo.attributes;fillRimArrays(nodes,{pos:ra.position.array,off:ra.aOff.array,nodeA:ra.aNode.array,seedA:ra.aSeed.array,alongA:ra.aAlong.array});for(const glow of[cores,halos]){const ga=glow.geo.attributes;fillGlowArrays(nodes,glow.sizeMul,{pos:ga.position.array,sizeA:ga.aSize.array,seedA:ga.aSeed.array,nodeA:ga.aNode.array});for(const k of["position","aSize","aSeed","aNode"])ga[k].needsUpdate=true}for(const k of["position","aCorner","aCellA","aCellB","aNode","aSeed","aSize","aTilt","aSwapD"]){pa[k].needsUpdate=true}for(const k of["position","aOff","aNode","aSeed","aAlong"])ra[k].needsUpdate=true;const grown=buildStrandGeometry(nodeStrandSpecs);grown.setAttribute("aRailVis",new THREE.BufferAttribute(new Float32Array(grown.attributes.aNode.count).fill(1),1));const outgoing=nodeStrands.lines.geometry;nodeStrands.lines.geometry=grown;nodeStrands.geo=grown;nodeStrands.verts=grown.attributes.position.count;railBindings[4]={node:grown.getAttribute("aNode"),vis:grown.getAttribute("aRailVis")};outgoing.dispose();railMaskValid=false;return true}const api={group,nodes,orbLayers:[portraits.mesh,rimFibres.lines,cores.pts,halos.pts],approachTextures(){const u=portraitMat.uniforms;return[...new Set([u.uMapA.value,u.uMapB.value,u.uMapP.value])]},nextApproachTexture(seen){const u=portraitMat.uniforms;if(!seen.has(u.uMapA.value))return u.uMapA.value;if(!seen.has(u.uMapB.value))return u.uMapB.value;if(!seen.has(u.uMapP.value))return u.uMapP.value;return null},recompose,get portraitField(){return portraitField},photosReady:remixer.photosReady,prepareRemix:remixer.prepareRemix,setRemixWarming:remixer.setWarming,get photosAvailable(){return remixer.photosAvailable},setRailExcluded(ids){const excluded=ids instanceof Set?ids:new Set(ids||[]);let changed=!railMaskValid;for(const nd of nodes){const hidden=nd.routable&&excluded.has(nd.id)?1:0;if(railHidden[nd.i]===hidden)continue;railHidden[nd.i]=hidden;changed=true}if(!changed)return;railMaskValid=true;for(const{node,vis}of railBindings){const dst=vis.array;for(let i=0;i<dst.length;i++)dst[i]=railHidden[Math.round(node.array[i])]?0:1;vis.needsUpdate=true}},get railExcludedIndices(){if(!railMaskValid)return[];return Array.from(railHidden,(v,i)=>v?i:-1).filter(i=>i>=0)},dispose:remixer.dispose,counts:{nodeCount:NODE_COUNT,routable:C_COUNT,planes:portraits.planes,get strandVerts(){return nodeStrands.verts},rimVerts:rimFibres.verts,get strandCurves(){return nodeStrandSpecs.length||(baked?baked.portraits.strandCurves:0)},atlasPx:`${atlasA.image.width}x${atlasA.image.height} ×2 + ${atlasB.image.width}x${atlasB.image.height}`},geometries:{planes:portraits.geo,rim:rimFibres.geo,cores:cores.geo,halos:halos.geo,get strands(){return nodeStrands.geo}},bakePayload:{portraits:{nodeIds:nodes.map(n=>n.id),nodeRoutable:nodes.map(n=>n.routable),nodeContentKeys:nodes.map(n=>n.content?n.content.id:null),nodePos:nodes.flatMap(n=>[n.pos.x,n.pos.y,n.pos.z]),nodeSize:nodes.map(n=>n.size),nodeAnchors:nodes.map(n=>n.anchors.map(a=>[a.x,a.y,a.z])),swapMaxR,strandCurves:nodeStrandSpecs.length}},indexOf(id){const nd=byId.get(id);return nd?nd.i:-1},worldOf(id,out){const nd=byId.get(id);if(!nd)return null;return out?out.copy(nd.pos):nd.pos.clone()},radiusOf(id){const nd=byId.get(id);return nd?nd.size*.8:0},restVisible(){return nodes.filter(n=>n.routable&&restOk(n)).map(n=>n.id)},setHover(idx){if(idx===hoverIdx)return;hoverIdx=idx;if(idx>=0)nodeStrands.driver.fire()},setSelected(idx){if(idx===selIdx)return;selIdx=idx;if(idx>=0)nodeStrands.driver.fire()},setMode(m){photoTarget=m==="photo"?1:0;anonTarget=m==="anonymous"?1:0},get mode(){return anonTarget?"anonymous":photoTarget?"photo":"procedural"},setConsentEnforced(on){const attr=portraits.geo.attributes.aAnonF;nodes.forEach((nd,i)=>{const v=on&&nd.content.consent!==true?1:0;for(let k=0;k<4;k++)attr.setX(i*4+k,v)});attr.needsUpdate=true},wavePulse(center,{speed=3.6,width=2.8,maxR=30,amp=1}={}){wave={c:center.clone(),r:-width*.6,speed,width,maxR,amp}},remix:remixer.remix,tickSwap:remixer.tickSwap,get swapping(){return remixer.swapping},get arrangement(){return remixer.arrangement},snap(){const u=portraitMat.uniforms;u.uArrive.value=arrive=1;u.uAnon.value=anonTarget;hoverAmt=hoverIdx>=0?1:0;selAmt=selIdx>=0?1:0;remixer.syncActive(hoverIdx,selIdx);u.uHoverIdx.value=hoverIdx;u.uHoverAmt.value=hoverAmt;u.uSelIdx.value=selIdx;u.uSelAmt.value=selAmt},setFade(a){if(a>0&&fade<=0&&arrive<1){const reduced=!!arriveMotion.matches;portraitMat.uniforms.uArriveSpan.value=reduced?1:ARRIVE_SPAN;arriveRate=1/(reduced?ARRIVE_S_REDUCED:ARRIVE_S)}else if(a<=0){arrive=0}fade=a;portraitMat.uniforms.uOpacity.value=a;rimMat.uniforms.uFade.value=a;cores.mat.uniforms.uFade.value=a;halos.mat.uniforms.uFade.value=a;nodeStrands.mat.uniforms.uFade.value=a},get hoverIdx(){return hoverIdx},get selIdx(){return selIdx},get activeIdx(){return hoverIdx>=0?hoverIdx:selIdx},get activeAmt(){return Math.max(hoverAmt,selAmt*.85)},update(dt,time){if(fade<=0&&!wave)return;for(const m of timeMats)m.uniforms.uTime.value=time;if(arrive<1)arrive=Math.min(1,arrive+dt*arriveRate);portraitMat.uniforms.uArrive.value=arrive;if(wave){wave.r+=dt*wave.speed;const fadeW=1-clamp((wave.r/wave.maxR-.72)/.28,0,1);const amt=wave.amp*fadeW;for(const m of waveMats){m.uniforms.uWaveC.value.copy(wave.c);m.uniforms.uWaveR.value=wave.r;m.uniforms.uWaveW.value=wave.width;m.uniforms.uWaveAmt.value=amt}if(wave.r>wave.maxR){wave=null;for(const m of waveMats)m.uniforms.uWaveAmt.value=0}}hoverAmt+=((hoverIdx>=0?1:0)-hoverAmt)*Math.min(dt*5,1);selAmt+=((selIdx>=0?1:0)-selAmt)*Math.min(dt*3.2,1);const u=portraitMat.uniforms;remixer.syncActive(hoverIdx,selIdx);u.uHoverIdx.value=hoverIdx;u.uHoverAmt.value=hoverAmt;u.uSelIdx.value=selIdx;u.uSelAmt.value=selAmt;u.uAnon.value+=(anonTarget-u.uAnon.value)*Math.min(dt*2.6,1);const photosWaiting=remixer.swapping&&u.uMapP.value===u.uMapA.value;u.uPhoto.value+=((photosWaiting?0:photoTarget)-u.uPhoto.value)*Math.min(dt*2.6,1);rimMat.uniforms.uHoverIdx.value=hoverIdx;rimMat.uniforms.uHoverAmt.value=hoverAmt;rimMat.uniforms.uSelIdx.value=selIdx;rimMat.uniforms.uSelAmt.value=selAmt;const activeIdx=hoverIdx>=0?hoverIdx:selIdx;const activeAmt=Math.max(hoverAmt,selAmt*.85);cores.mat.uniforms.uHoverIdx.value=activeIdx;cores.mat.uniforms.uHoverAmt.value=activeAmt*(1-u.uPhoto.value*PHOTO_GRADE.hoverCoreMute);halos.mat.uniforms.uHoverIdx.value=activeIdx;halos.mat.uniforms.uHoverAmt.value=activeAmt;nodeStrands.driver.update(dt);nodeStrands.mat.uniforms.uActive.value=activeIdx;nodeStrands.mat.uniforms.uActiveAmt.value=Math.max(hoverAmt,selAmt*.9);nodeStrands.mat.uniforms.uPulse.value=nodeStrands.driver.value;nodeStrands.mat.uniforms.uPulseOn.value=nodeStrands.driver.active?1:0}};return api}
