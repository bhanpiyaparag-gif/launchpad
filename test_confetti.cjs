// Regression tests for the six-step reward. Uses local fixtures and blocks external requests.
const assert=require('node:assert/strict'),fs=require('node:fs')
const {chromium}=require('playwright-core')
async function verify(browser,width,height,motion){
 const p=await browser.newPage({viewport:{width,height},reducedMotion:motion})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.route('**/*',async route=>{
  const u=new URL(route.request().url())
  if(u.protocol==='blob:'||u.protocol==='data:')return route.continue()
  if(u.hostname!=='launchpad.invalid')return route.abort()
  if(u.pathname==='/feed.js')return route.fulfill({path:'fixture.js',contentType:'text/javascript'})
  if(u.pathname==='/studio.js')return route.fulfill({path:'public/studio.js',contentType:'text/javascript'})
  if(u.pathname!=='/')return route.fulfill({status:404})
  const fixture=fs.readFileSync('fixture.js','utf8')
  const html=fs.readFileSync('public/index.html','utf8').replace(/\/\*feed-start\*\/[\s\S]*?\/\*feed-end\*\//,()=>fixture.trim().slice(19,-2))
  return route.fulfill({body:html,contentType:'text/html'})
 })
 await p.clock.setFixedTime(new Date('2026-12-26T09:00:00Z'))
 await p.goto('https://launchpad.invalid/')
 await p.locator('.entrytitle').first().click()
 await p.getByRole('button',{name:'Start application',exact:true}).click()
 const inputs=p.locator('dialog input[type=checkbox]'),reward=p.locator('dialog .step-reward')
 assert.equal(await inputs.count(),6)
 assert(await inputs.last().isDisabled())
 for(let i=0;i<5;i++){await inputs.nth(i).check();assert.equal(await reward.count(),0)}
 await inputs.last().click()
 if(motion==='reduce'){
  assert.equal(await reward.count(),0)
  assert.equal(await inputs.last().evaluate(el=>el.getAnimations().length),0)
 }
 else{
  assert.equal(await reward.locator('span').count(),18)
  const info=await p.evaluate(()=>{
   const el=document.querySelector('.step-reward'),box=document.querySelectorAll('dialog input[type=checkbox]')[5],panel=el.closest('dialog')
   const a=el.getBoundingClientRect(),b=box.getBoundingClientRect(),r=panel.getBoundingClientRect()
   return {dist:Math.hypot(a.left-(b.left+b.right)/2,a.top-(b.top+b.bottom)/2),visible:a.top>r.top&&a.top<r.bottom,overflow:panel.scrollWidth-panel.clientWidth,anims:el.getAnimations({subtree:true}).length,bounce:box.getAnimations().length}
  })
  assert.equal(await reward.getAttribute('aria-hidden'),'true')
  assert(info.dist<4&&info.visible&&info.overflow===0&&info.anims===18&&info.bounce===1, JSON.stringify({width,info}))
  await reward.waitFor({state:'detached',timeout:2000})
 }
 await inputs.last().uncheck()
 assert.equal(await reward.count(),0)
 assert.deepEqual(errors,[])
 await p.close()
}
;(async()=>{
 const b=await chromium.launch({channel:'chrome'})
 try{await Promise.all([[320,568,'no-preference'],[390,844,'no-preference'],[1366,900,'no-preference'],[390,844,'reduce']].map(args=>verify(b,...args)));console.log('Reward checks passed')}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
