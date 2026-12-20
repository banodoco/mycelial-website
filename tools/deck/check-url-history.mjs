// Real-browser URL/history contract. Desktop WebKit is not a physical iOS test.
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
const base = process.argv[2] || 'http://127.0.0.1:8240/mycelial/index.html';
const root = new URL(base); root.search = '?url-check=keep%20me&unrelated=1'; root.hash = '';
const results = [];
for (const [name, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  const browser = await engine.launch(name === 'chromium' ? (process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {channel:'chrome'}) : {});
  const context = await browser.newContext({viewport:{width:390,height:669},deviceScaleFactor:3,isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  const errors = [], cases = [];
  let page;
  // Isolate independent loads from the previous document's history and media.
  const load = async url => {
    if (page) await page.close();
    page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url);
  };
  const settled = n => page.waitForFunction(n => {
    const active=document.querySelector('.slide.on');
    return active === document.querySelectorAll('.slide')[n-1] && active.hasAttribute('data-settled');
  }, n, {timeout:30000});
  const read = () => page.evaluate(() => ({hash:location.hash,search:location.search,state:history.state,length:history.length,index:window.deckNav.to+1,generation:window.deckNav.generation}));
  const check = async (n, hash, label) => {
    await settled(n); const current=await read();
    assert.equal(current.hash,hash,label);assert.equal(current.index,n,label);assert.equal(current.state.deckSlide,n,label);
    assert.equal(current.search,root.search,`${label}: query preserved`);cases.push(label);return current;
  };
  try {
    // An inbound integer fragment navigates to that slide, then is consumed so the
    // address bar stays clean (empty fragment). A non-integer fragment is a
    // foreign anchor (#help) and keeps its own meaning.
    for (const [hash,n,wanted] of [['#2',2,''],['#0',1,''],['#-4',1,''],['#99',11,''],['#999999999999999999999999',11,''],['#002',2,''],['#2.5',1,'#2.5'],['#2-notes',1,'#2-notes'],['#help',1,'#help'],['',1,'']]) {
      await load(root.href+hash);
      await check(n,wanted,`load ${hash||'bare'} -> clean ${wanted||'(empty)'}, slide ${n}`);
    }
    await load(root.href+'#2');await check(2,'','deep link #2 consumed');
    await page.evaluate(()=>{history.replaceState({...history.state,unrelatedState:'kept'},'',location.href);window.__urlEvents=[];for(const kind of ['popstate','hashchange'])addEventListener(kind,()=>window.__urlEvents.push(kind));});
    const initial=await read();for(const n of [3,4]){await page.keyboard.press('ArrowRight');await check(n,'',`arrow to ${n}`);}
    assert.equal((await read()).length,initial.length,'arrows add no history stops');assert.equal((await read()).state.unrelatedState,'kept');
    assert.deepEqual(await page.evaluate(()=>window.__urlEvents),[],'replaceState causes no URL event loop');cases.push('arrows keep the URL clean and add no events/history entries');
    await page.evaluate(()=>location.hash='#7');await check(7,'','external #7 consumed');const linked=await read();assert.equal(linked.length,initial.length+1,'an inbound fragment adds exactly one stop');
    await page.goBack();await check(4,'','browser Back');await page.goForward();await check(7,'','browser Forward');await page.reload();await check(7,'','refresh retains selected slide');
    await load(root.href+'#help');await check(1,'#help','foreign anchor on load');await page.keyboard.press('ArrowRight');await check(2,'#help','foreign anchor preserved through arrow');
    await page.evaluate(()=>location.hash='#2-notes');await check(2,'#2-notes','foreign anchor does not partially parse or navigate');
    await page.evaluate(()=>{history.replaceState({deckSlide:4,unrelatedState:'kept'},'',location.pathname+location.search);dispatchEvent(new PopStateEvent('popstate'));});await check(4,'','legacy hashless state restored');
    assert.deepEqual(errors,[]);await context.close();
    // Duplicate URL notifications must not restart either a live turn or its replacement.
    const moving=await browser.newContext({viewport:{width:390,height:669}});const live=await moving.newPage();
    live.on('pageerror', error => errors.push(error.message));
    await live.goto(root.href+'#2');await live.waitForFunction(()=>document.querySelectorAll('.slide')[1].hasAttribute('data-settled'));
    for (const n of [3,4]) {
      await live.keyboard.press('ArrowRight');
      const [before,after]=await live.evaluate(()=>{
        const read=()=>({hash:location.hash,slide:history.state.deckSlide,target:window.deckNav.to+1,
          pace:window.deckPace(),generation:window.deckNav.generation,direct:window.deckNav.direct});
        const start=read();
        dispatchEvent(new PopStateEvent('popstate'));dispatchEvent(new HashChangeEvent('hashchange'));
        return [start,read()];
      });
      assert.equal(before.target,n);
      assert.equal(before.hash,'');
      assert.equal(before.slide,n);
      assert.equal(before.direct,n===4);
      assert.deepEqual(after,before,'duplicate current URL notifications preserve selection, pace and generation');
    }
    await live.waitForFunction(()=>document.querySelectorAll('.slide')[3].hasAttribute('data-settled'),null,{timeout:30000});
    cases.push('duplicate URL events preserve both the active turn and the latest target');await moving.close();
    assert.deepEqual(errors,[]);
    results.push({engine:name,version:await browser.version(),passed:true,cases,errors});
  } finally { await browser.close(); }
}
console.log(JSON.stringify({passed:true,actualIOS:false,results},null,2));
