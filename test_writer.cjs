// Exercise the built writer in isolated Chrome. The local worker stub never loads a model.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {chromium}=require('playwright-core')
const words=text=>(text.match(/\S+/g)||[]).length
const generated=Array(37).fill('I calibrated the sensor prototype.').join(' ')
const worker=`
self.onmessage=({data})=>{
 if(data.kind!=='essay'||data.words!==70||!data.student.includes('Robotics')){
  self.postMessage({error:'Unexpected essay request'})
  return
 }
 self.postMessage({chunk:'Partial response'})
 if(data.question==='No model')return self.postMessage({error:'Model unavailable offline.'})
 if(data.question==='Empty')return self.postMessage({result:'   '})
 if(data.question==='Mixed')return self.postMessage({result:'I won a scholarship. I calibrated the sensor prototype. I worked at NASA for 11 years.'})
 if(data.question==='All claims')return self.postMessage({result:'I won a scholarship. I worked at NASA for 11 years.'})
 if(data.question!=='Hold this response')self.postMessage({result:${JSON.stringify(generated)}})
}`
async function run(){
 assert.equal(words(generated),185)
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const page=await browser.newPage({serviceWorkers:'block'})
  await page.addInitScript(()=>{try{localStorage.launchpadWelcomed='1'}catch{}})
  page.setDefaultTimeout(6000)
  const errors=[],outside=[],confirmations=[]
  let accept=true,offline=false
  page.on('pageerror',err=>errors.push(err.message))
  page.on('dialog',dialog=>{
   confirmations.push({type:dialog.type(),message:dialog.message()})
   return accept?dialog.accept():dialog.dismiss()
  })
  await page.route('**/*',route=>{
   const url=new URL(route.request().url())
   if(url.protocol==='data:'||url.protocol==='blob:')return route.continue()
   if(url.origin!=='https://launchpad.invalid'){outside.push(url.href);return route.abort()}
   if(url.pathname==='/')return route.fulfill({body:fs.readFileSync('index.html'),contentType:'text/html'})
   if(url.pathname==='/studio.js')return route.fulfill({path:'public/studio.js',contentType:'text/javascript'})
   if(url.pathname==='/ai.js')return offline?route.abort('internetdisconnected'):route.fulfill({body:worker,contentType:'text/javascript'})
   return route.fulfill({status:404})
  })
  await page.clock.setFixedTime(new Date('2026-12-26T09:00:00Z'))
  await page.goto('https://launchpad.invalid/')
  const click=name=>page.getByRole('button',{name,exact:true}).first().click()
  const writer=page.locator('.writing')
  const preview=writer.locator('textarea'),editor=page.locator('#editor')
  const use=writer.getByRole('button',{name:'Use this draft',exact:true})
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.launchpadReal1).items[currentId].essay)
  async function generate(){
   await page.locator('.writing > details > summary').click()
   const consent=writer.getByRole('checkbox')
   if(!await consent.isChecked()){
    assert(await writer.getByRole('button',{name:'Generate essay'}).isDisabled())
    await consent.check()
   }
   await writer.getByRole('spinbutton').fill('70')
   await click('Generate essay')
   await writer.locator('textarea:not([readonly])').waitFor()
   const result=await preview.inputValue()
   assert.match(result,/sensor prototype/)
   assert.ok(words(result)<=70,'Expected at most 70 words, received '+words(result))
   assert.ok(await use.isEnabled(),'The fitted preview must be usable')
   return result
  }
  async function reopen(expected){
   await page.keyboard.press('Escape')
   await page.reload()
   await click('Applications')
   await page.locator('.entrytitle').click()
   await click('Essay')
   assert.equal(await editor.inputValue(),expected)
   assert.equal(await saved(),expected)
  }
  await page.locator('.entrytitle').first().click()
  await click('Essay')
  await page.getByPlaceholder('Separate with commas',{exact:true}).fill('Robotics')
  const fitted=await generate()
  assert.equal(await editor.inputValue(),'')
  await click('Show full draft')
  assert.equal(await preview.inputValue(),generated)
  await click('Fit to 70 words')
  assert.equal(await preview.inputValue(),fitted)
  await use.click()
  assert.deepEqual(confirmations,[],'An empty editor needs no overwrite confirmation')
  assert.equal(await editor.inputValue(),fitted)
  assert.equal(await saved(),fitted)
  await reopen(fitted)

  await generate()
  const manual=generated+' I reviewed this myself.'
  await preview.fill('   ')
  assert.ok(await use.isDisabled(),'Whitespace alone must not replace a saved draft')
  await preview.fill(manual)
  accept=false
  await click('Show full draft')
  assert.match(confirmations.at(-1).message,/replace your preview edits/i)
  assert.equal(await preview.inputValue(),manual)
  accept=true
  assert.ok(words(manual)>70)
  await writer.getByText(/119 words over your limit/).waitFor()
  assert.ok(await use.isEnabled(),'Manual edits over the target must remain transferable')
  // Cancelling a second generation should recover the previous editable preview.
  const ask=async question=>{
   await writer.getByRole('textbox').first().fill(question)
   await click('Generate essay')
  }
  await ask('Hold this response')
  await writer.locator('textarea[readonly]').waitFor()
  assert.ok(await writer.getByRole('button',{name:'Writing…',exact:true}).isDisabled(),'Partial responses must stay out of the editor')
  assert.equal(await use.count(),0)
  assert.ok(await writer.getByRole('spinbutton').isDisabled())
  assert.equal(await preview.inputValue(),'Partial response')
  assert.equal(await editor.inputValue(),fitted)
  await writer.getByRole('button',{name:'Cancel',exact:true}).click()
  assert.equal(await preview.inputValue(),manual)
  assert.equal(await editor.inputValue(),fitted)
  assert.equal(await saved(),fitted)

  for(const [question,notice] of [
   ['Network',/AI unavailable on this device/],
   ['No model',/Model unavailable offline/],
   ['Empty',/The draft was empty/]
  ]){
   offline=question==='Network'
   await ask(question)
   await writer.getByText(notice).waitFor()
   assert.equal(await preview.inputValue(),manual)
   assert.equal(await editor.inputValue(),fitted)
   assert.equal(await saved(),fitted)
   assert.ok(await use.isEnabled())
  }

  confirmations.length=0
  accept=false
  await use.click()
  assert.equal(confirmations.length,1)
  assert.equal(confirmations[0].type,'confirm')
  assert.match(confirmations[0].message,/replace|overwrite/i)
  assert.equal(await preview.inputValue(),manual)
  assert.equal(await editor.inputValue(),fitted)
  assert.equal(await saved(),fitted)
  accept=true
  await use.click()
  assert.equal(confirmations.length,2)
  assert.equal(await editor.inputValue(),manual)
  assert.equal(await saved(),manual)
  await ask('Mixed')
  await writer.getByText(/Some claims could not be verified/).waitFor()
  assert.equal(await preview.inputValue(),'I calibrated the sensor prototype.')
  await click('Show full draft')
  assert.equal(await preview.inputValue(),'I won a scholarship. I calibrated the sensor prototype. I worked at NASA for 11 years.')
  await ask('All claims')
  await writer.getByText(/Unverified claims were set aside/).waitFor()
  assert.match(await preview.inputValue(),/Robotics/)
  assert.doesNotMatch(await preview.inputValue(),/scholarship|NASA|11/)
  await click('Show full draft')
  assert.equal(await preview.inputValue(),'I won a scholarship. I worked at NASA for 11 years.')
  await ask('Hold this response')
  await writer.locator('textarea[readonly]').waitFor()
  await reopen(manual)
  assert.equal(await preview.count(),0)
  assert.equal(await generate(),fitted)
  assert.equal(await writer.getByRole('textbox').first().inputValue(),'')
  assert.equal(await editor.inputValue(),manual)
  assert.equal(await saved(),manual)
  assert.deepEqual(errors,[])
  assert.deepEqual(outside,[])
  console.log('Writer passed in offline Chrome: 185 to '+words(fitted)+' words, cancellation, offline and empty recovery, claim checks, manual overwrite and reload')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
