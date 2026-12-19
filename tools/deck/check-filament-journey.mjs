// Real-deck browser evidence for the existing slide 1 -> 2 -> 3 -> 2 -> 1 journey.
// No mock deck: serve.py loads the same mycelial/index.html and its actual assets.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const output=join(process.cwd(),'.artifacts','slide2-filaments');
mkdirSync(output,{recursive:true});
const executablePath=[
  process.env.CHROME_PATH,'/usr/bin/google-chrome','/usr/bin/google-chrome-stable',
  '/usr/bin/chromium','/opt/google/chrome/chrome'
].filter(Boolean).find(x=>existsSync(x));
if(!executablePath)throw Error('Chromium/Chrome missing for live deck QA');
const server=spawn('python3',['serve.py'],{cwd:process.cwd(),env:{...process.env,PORT:'8138'},stdio:'ignore'});
const base='http://127.0.0.1:8138/mycelial/index.html';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let browser=null;
const errors=[],observations=[];
const checkPage=(page,label)=>{
  page.on('pageerror',e=>errors.push(label+': '+e.message));
  page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('favicon'))errors.push(label+' console: '+m.text())});
};
const settled=(page,index)=>page.waitForFunction(i=>window.deckNav?.to===i&&window.deckNav.terminal&&
  document.querySelector('.slide.on[data-settled]:not([data-deck-failed])'),index);
const checkFlow=async(page,kind)=>{
  const geometry=await page.evaluate(()=>{
    const box=s=>document.querySelector(s).getBoundingClientRect();
    const question=box('#goal'),copy=box('.sf-host .split'),ring=box('#route');
    const note=box('.wf-copy'),illustration=box('.study'),headline=box('.sf-host h1');
    const snapshot=window.FilamentField.snapshot();
    return {
      centered:Math.abs(question.x+question.width/2-ring.x-ring.width/2)<2,
      clear:note.top>=headline.bottom&&note.bottom<=copy.bottom+1&&
        (illustration.top>copy.bottom||illustration.left>copy.right||illustration.right<copy.left)&&
        illustration.height>0&&illustration.bottom<=question.top&&box('#example').bottom<=innerHeight-50,
      flanked:box('.wf-prev').right<question.left && box('.wf-next').left>question.right,
      named:snapshot.named.length,dust:snapshot.dust.length,
    };
  });
  assert.deepEqual(geometry,{centered:true,clear:true,flanked:true,named:60,dust:260},kind+' workflow geometry');
  observations.push({step:kind+'-flow',...geometry});
};
const installFlashWatch=page=>page.addInitScript(()=>{
  const samples={legacy:[],failures:[],arrivals:0,frames:0,reverseFrames:0,forwardFrames:0};
  window.__filamentFlashWatch=samples;
  for(const name of ['deck-failure','deck-watchdog'])addEventListener(name,()=>samples.failures.push(name));
  const visible=el=>{
    const s=getComputedStyle(el);
    return s.visibility==='visible'&&s.display!=='none'&&Number(s.opacity)>.001;
  };
  const frame=()=>{
    const slide=document.querySelector('.sf-host.ff-layout');
    if(slide){
      samples.frames++;
      const reverse=slide.classList.contains('dt-rewind'),forward=slide.classList.contains('dt-leaving');
      if(reverse)samples.reverseFrames++;
      if(forward)samples.forwardFrames++;
      for(const el of slide.querySelectorAll('.sf-legend,.sf-key,.sf-whisper,.sf-card'))
        if(visible(el)&&samples.legacy.length<20)samples.legacy.push({target:el.className,reverse,forward});
      if(window.FilamentField?.state().mode==='enter'&&slide.querySelector('.ff-canvas')?.width>1)samples.arrivals++;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
});
const assertNoFlash=async(page,label)=>{
  const result=await page.evaluate(()=>window.__filamentFlashWatch);
  if(!result||!result.frames||result.legacy.length||result.failures.length)throw Error(label+' leaked retired UI or failed to settle: '+JSON.stringify(result));
  observations.push({step:label,...result});return result;
};
try{
  for(let i=0;i<100;i++){
    try {const r=await fetch(base,{signal:AbortSignal.timeout(1000)});if(r.ok)break;}catch{}
    if(i===99)throw Error('Local deck server not reachable');
    await sleep(200);
  }
  browser=await chromium.launch({headless:true,executablePath,args:[
    '--no-sandbox','--disable-dev-shm-usage','--enable-webgl','--use-gl=angle',
    '--use-angle=swiftshader','--ignore-gpu-blocklist'
  ]});
  // Direct entry and mobile static-mode share the actual deck's initialization.
  const mobile=await browser.newPage({
    viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true,
    reducedMotion:'reduce'
  });
  checkPage(mobile,'mobile');
  await installFlashWatch(mobile);
  await mobile.goto(base+'#2',{waitUntil:'domcontentloaded'});
  await mobile.waitForFunction(()=>window.deckNav?.to===1&&window.FilamentField?.ready(),{timeout:15000});
  await sleep(900);
  await mobile.evaluate(()=>document.fonts.ready);
  await sleep(200);
  await settled(mobile,1);
  await checkFlow(mobile,'mobile');
  assert.equal(await mobile.locator('.step.active button').innerText(),'Missing plug-in');
  assert.equal(await mobile.locator('#progress').evaluate(el=>el.style.strokeDashoffset),'0');
  await mobile.screenshot({path:join(output,'mobile-slide2.png'),animations:'disabled'});
  // Check all twelve static endpoints, including wrapping in both directions.
  const cases = [];
  for(let i=0;i<12;i++){
    const current=await mobile.evaluate(()=>({
      summary:document.querySelector('.wf-copy').innerText,
      study:document.querySelector('.study > g.show').getAttribute('class'),
      outcome:document.querySelector('#route').dataset.result,
      stage:window.FilamentField.state().stageIndex,
      progress:document.querySelector('#progress').style.strokeDashoffset,
      mark:[...document.querySelectorAll('.result-mark')].filter(el=>getComputedStyle(el).opacity==='1').length
    }));
    assert.ok(current.summary.length>30);
    assert.ok(['blocked','success'].includes(current.outcome));
    assert.equal(current.stage,current.outcome==='success'?3:2);
    assert.equal(current.progress,'0');
    assert.equal(current.mark,1);
    cases.push(current);
    assert.equal(await mobile.locator('.step.active .wf-detail:visible').count(),1);
    assert.equal(await mobile.locator('.step .wf-detail').evaluateAll(notes=>
      notes.filter(note=>note.textContent.trim() && note.parentNode.querySelector('button').getAttribute('aria-describedby')===note.id).length),4);
    if(i===1){
      await mobile.screenshot({path:join(output,'mobile-success.png')});
      await mobile.tap('.step.sw button');
      assert.match(await mobile.locator('.step.active .wf-detail').innerText(),/FlashVSR/);
      assert.equal(await mobile.locator('.wf-copy').innerText(),current.summary);
    }
    await mobile.tap('.wf-next');
  }
  assert.equal(new Set(cases.map(s=>s.summary)).size,12);
  assert.equal(new Set(cases.map(s=>s.study)).size,12);
  assert.equal(new Set(cases.map(s=>s.outcome)).size,2);
  assert.equal(await mobile.locator('.wf-copy').innerText(),cases[0].summary);
  await mobile.tap('.wf-prev');
  assert.equal(await mobile.locator('.wf-copy').innerText(),cases[11].summary);
  await mobile.tap('.step.sw button');
  assert.equal(await mobile.locator('.wf-copy').innerText(),cases[11].summary);
  assert.equal(await mobile.locator('.step.active button').innerText(),'Hold map');
  assert.equal(await mobile.evaluate(()=>window.FilamentField.state().cycle),false);
  await mobile.screenshot({path:join(output,'mobile-slide2-selected.png'),animations:'disabled'});
  await mobile.keyboard.press('ArrowLeft');
  await settled(mobile,0);
  assert.equal(new URL(mobile.url()).hash,'');
  const opening=mobile.locator('.vc-copy .body');
  const creative=await opening.innerText();
  const lines=new Set([creative]);
  let economicGlobe;
  assert.equal(await mobile.locator('.vc-copy sup').count(),0);
  // The forward button walks the lenses once: creative -> economic -> cultural -> slide 2.
  for(const word of ['economic','cultural']){
    assert.match(await mobile.locator('.lens-next').innerText(),new RegExp(word));
    await mobile.tap('.lens-next');
    await mobile.waitForFunction(w=>document.querySelector('.lens-trigger').textContent===w,word);
    assert.equal(await mobile.evaluate(()=>window.deckNav.to),0);
    assert.equal(await mobile.locator('.vc-flight').count(),0);
    lines.add(await opening.innerText());
    const globe=await mobile.locator('.world').boundingBox();
    assert.ok(globe.width>mobile.viewportSize().width*.75);
    if(word==='economic')economicGlobe=globe;
    else assert.deepEqual(globe,economicGlobe,'both perspectives keep the same sphere');
    await mobile.locator('.pin:enabled').first().tap();
    if(word==='economic'){
      assert.ok(await mobile.locator('.world-tip').isVisible());
      const tip=await mobile.locator('.world-tip').boundingBox();
      assert.ok(tip.x>=0 && tip.x+tip.width<=mobile.viewportSize().width);
      assert.ok(tip.y>=globe.y-40 && tip.y+tip.height<mobile.viewportSize().height-50);
    }else{
      await mobile.waitForSelector('.vc-box.is-on video');
      assert.ok(await mobile.locator('.vc-box.is-on').isVisible());
      await mobile.keyboard.press('Escape');
      await mobile.waitForFunction(()=>!document.querySelector('.vc-box.is-on'));
    }
    assert.equal(await mobile.locator('.world-forecast').isVisible(),word==='economic');
    await mobile.screenshot({path:join(output,'mobile-'+word+'.png')});
  }
  // The last lens announces the handoff to slide 2 instead of looping back to creative.
  assert.equal(await mobile.locator('.lens-next').innerText(),'See the problem');
  await mobile.tap('.lens-next');
  await settled(mobile,1);
  await mobile.keyboard.press('ArrowLeft');
  await settled(mobile,0);
  // Returning to creative is the lens menu's job; the forward button never loops.
  await mobile.tap('.lens-trigger');
  await mobile.getByRole('menuitem',{name:'creative'}).tap();
  await mobile.waitForFunction(()=>document.querySelector('.lens-trigger').textContent==='creative');
  assert.equal(await mobile.evaluate(()=>window.deckNav.to),0);
  assert.equal(await mobile.locator('.vc-flight').count(),0);
  assert.equal(await opening.innerText(),creative);
  assert.equal(lines.size,3);
  assert.equal(await mobile.locator('.world').isVisible(),false);
  await assertNoFlash(mobile,'mobile-no-flash');
  await mobile.close();
  const context=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1,
    recordVideo:{dir:output,size:{width:1280,height:720}}});
  const page=await context.newPage();
  checkPage(page,'desktop');
  await installFlashWatch(page);
  await page.goto(base+'#1',{waitUntil:'domcontentloaded'});
  await settled(page,0);
  assert.equal(await page.evaluate(()=>typeof window.createDeckGlobe),'undefined');
  await page.keyboard.press('ArrowRight');
  await settled(page,1);
  await checkFlow(page,'desktop');
  await page.screenshot({path:join(output,'desktop-slide2.png')});
  const summary=await page.locator('.wf-copy').innerText();
  await page.locator('.step.sw button').hover();
  assert.equal(await page.locator('.wf-copy').innerText(),summary);
  assert.equal(await page.locator('.step.active button').innerText(),'Pose workflow');
  await sleep(450);
  await page.screenshot({path:join(output,'desktop-slide2-selected.png')});
  await page.mouse.move(900,620);
  await page.waitForFunction(()=>window.FilamentField.state().stageIndex===2,null,{timeout:15000});
  assert.equal(await page.locator('.step.active button').innerText(),'Missing plug-in');
  assert.equal(await page.locator('#progress').evaluate(el=>el.style.strokeDashoffset),'0');
  await sleep(450);
  await page.screenshot({path:join(output,'desktop-conclusion.png')});
  await page.waitForFunction(()=>window.FilamentField.state().example===1);
  assert.match(await page.locator('#goal').textContent(),/old film/);
  assert.equal(await page.locator('#route').getAttribute('data-result'),'pending');
  await page.waitForFunction(()=>document.querySelector('#route').dataset.result==='success');
  assert.equal(await page.locator('.step.active button').innerText(),'Restored film');
  assert.equal(await page.locator('#progress').evaluate(el=>el.style.strokeDashoffset),'0');
  // A background click continues the deck, and the ring supplies the chart's origin.
  await page.mouse.click(900,620);
  await settled(page,2);
  observations.push({step:'slide3',slide:await page.evaluate(()=>window.deckNav?.to+1)});
  await page.screenshot({path:join(output,'desktop-slide3.png'),animations:'disabled'});
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(()=>window.deckNav?.to===1,{timeout:15000});
  await settled(page,1);
  const reverse=await page.evaluate(()=>({
    slide:window.deckNav?.to+1,ready:window.FilamentField?.ready(),
    named:document.querySelector('[data-scatter-field]').snapshot().named.length
  }));
  if(reverse.slide!==2||!reverse.ready||reverse.named!==60)
    throw Error('3 -> 2 reverse filament not restored: '+JSON.stringify(reverse));
  observations.push({step:'slide3-back-to-2',...reverse});
  await page.screenshot({path:join(output,'desktop-return-slide2.png'),animations:'disabled'});
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(()=>window.deckNav?.to===0,{timeout:15000});
  await settled(page,0);
  observations.push({step:'slide2-back-to-1',slide:await page.evaluate(()=>window.deckNav?.to+1)});
  await page.screenshot({path:join(output,'desktop-return-slide1.png'),animations:'disabled'});
  const flashes=await assertNoFlash(page,'desktop-full-handoff-no-flash');
  if(!flashes.arrivals||!flashes.reverseFrames||!flashes.forwardFrames)throw Error('Flash check did not exercise actual presentation grants');
  const recording=page.video();
  await page.close();await context.close();
  if(recording)await recording.saveAs(join(output,'real-deck-1-2-3-2-1.webm'));
  // Interrupt a live artwork handoff. No abandoned frame or decoder may survive.
  const quick=await browser.newPage({viewport:{width:1280,height:720}});
  checkPage(quick,'early-exit');
  await installFlashWatch(quick);
  await quick.goto(base);
  await settled(quick,0);
  assert.equal(new URL(quick.url()).hash,'');
  await quick.hover('.lens-trigger');
  await quick.getByRole('menuitem',{name:'cultural'}).click();
  await quick.waitForSelector('.vis.is-crossing canvas.vc-flight');
  await quick.waitForSelector('.world[data-mode="2"] .radiating');
  assert.equal(await quick.locator('.pin.radiating').count(),1);
  await quick.keyboard.press('ArrowRight');
  await settled(quick,1);
  await quick.keyboard.press('ArrowLeft');
  await quick.waitForFunction(()=>document.querySelector('.vc-host.dt-return')&&document.querySelector('.earth').width>1);
  await settled(quick,0);
  const sphere=quick.locator('.world');
  assert.ok(await quick.locator('.world[data-mode="2"]').isVisible());
  const cultural=await sphere.boundingBox();
  await quick.hover('.lens-trigger');
  await quick.getByRole('menuitem',{name:'economic'}).click();
  await quick.waitForSelector('.world[data-mode="1"] .pin:enabled');
  assert.equal(await quick.locator('.world video,.vc-flight').count(),0);
  assert.deepEqual(await sphere.boundingBox(),cultural,'the forecast must not move the globe');
  const forecast=await quick.locator('.world-forecast').boundingBox();
  const footer=await quick.locator('.chrome').boundingBox();
  assert.ok(forecast.y>=cultural.y+cultural.height && forecast.y+forecast.height<=footer.y);
  assert.ok(Math.abs(((cultural.y+forecast.y+forecast.height)/2)-quick.viewportSize().height/2)<12,'globe+caption lockup centred vertically');
  await quick.locator('.lens-next').click();
  await quick.waitForSelector('.world[data-mode="2"]');
  assert.equal(await quick.locator('.lens-next').innerText(),'See the problem');
  // The final lens hands off to slide 2 rather than looping back to creative.
  await quick.locator('.lens-next').click();
  await quick.waitForFunction(()=>window.FilamentField.state().mode==='enter');
  await settled(quick,1);
  await quick.evaluate(()=>{location.hash='#3'});
  await settled(quick,2);
  assert.equal(await quick.evaluate(()=>window.FilamentField.state().mode),'inactive');
  assert.equal(await quick.locator('.sf-host .ff-canvas').evaluate(el=>el.width),1);
  assert.equal(await quick.locator('.vc-flight,.world video').count(),0);
  await assertNoFlash(quick,'early-2-to-3-no-flash');
  await quick.close();
  writeFileSync(join(output,'observations.json'),JSON.stringify({observations,errors},null,2));
  if(errors.length)throw Error('Browser errors: '+errors.join('; '));
  process.stdout.write(JSON.stringify({passed:true,observations},null,2)+'\n');
}finally{
  await browser?.close();
  server.kill('SIGTERM');
}
