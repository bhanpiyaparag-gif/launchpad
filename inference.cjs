// Optional end-to-end local fixture. No profile or application sent to any service.
const {chromium}=require('playwright-core'),path=require('path'),assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({channel:'chrome'})
 try{
 const p=await b.newPage({serviceWorkers:'block'})
 await p.addInitScript(()=>{try{localStorage.launchpadWelcomed='1'}catch{}})
 p.on('pageerror',e=>console.error(e.message))
 p.on('console',m=>console.log(m.text().slice(0,200)))
 await p.route('**/*',async route=>{
 const u=new URL(route.request().url()),file=u.pathname.split('/').pop()
 if(file==='me')return route.fulfill({json:{signed:false}});if(u.hostname==='127.0.0.1'&&file==='model_q4.onnx')return route.continue()
 if(file==='model_q4.onnx')return route.fulfill({status:302,headers:{location:'http://127.0.0.1:'+process.env.PORT+'/model_q4.onnx','Access-Control-Allow-Origin':'*'}})
 if(u.hostname==='127.0.0.1')return route.fulfill({path:path.resolve('public',file||'index.html')})
 let f=u.hostname==='huggingface.co'?path.resolve(process.env.MODEL_DIR,file.endsWith('.onnx')?'onnx':'',file):u.hostname==='cdn.jsdelivr.net'?path.resolve('node_modules/@huggingface/transformers/dist',file):''
 if(!f||!require('fs').existsSync(f))return route.abort()
 return route.fulfill({path:f,headers:{'Access-Control-Allow-Origin':'*','Content-Type':file.endsWith('wasm')?'application/wasm':file.endsWith('mjs')?'text/javascript':'application/octet-stream'}})
 })
 await p.goto('http://127.0.0.1:'+process.env.PORT)
 await p.evaluate(()=>{S.p={name:'Test Student',project:'Solar sensor',action:'I built a Python data logger for a solar sensor.',skills:'Python'};show(0,2)})
 const writer=p.locator('.writing'),limit=70
 await writer.locator('summary').click()
   const consent=writer.getByRole('checkbox')
   if(!await consent.isChecked()){
    assert(await writer.getByRole('button',{name:'Generate essay'}).isDisabled())
    await consent.check()
   }
 await writer.getByLabel('Prompt or instructions').fill('what changed your perspective on technology')
 await writer.getByLabel('Word limit').fill(String(limit))
 await p.getByRole('button',{name:'Generate essay',exact:true}).click()
 await writer.getByRole('button',{name:'Generate essay',exact:true}).waitFor({timeout:180000})
 const status=await writer.getByRole('status').first().innerText()
 assert.match(status,/check names/i)
 const v=await writer.locator('textarea').inputValue({timeout:1000})
 const count=(v.match(/\S+/g)||[]).length
 assert(v.length>30 && count>0 && count<=limit,'Unexpected preview length: '+count+' words')
 assert.match(v,/solar|python|sensor/i,'Preview should include actual project details')
 assert.doesNotMatch(v,/degree|employed|worked at CERN|six semesters/i)
 assert.equal(await writer.getByRole('textbox',{name:'AI preview · '+count+' words',exact:true}).count(),1)
 await writer.getByRole('button',{name:'Use this draft',exact:true}).click()
 assert.equal(await p.inputValue('#editor'),v)
 assert.equal(await p.locator('#count').innerText(),count+' words')
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.launchpadReal1).items[currentId].essay),v)
 await p.reload()
 await p.evaluate(()=>show(0,2))
 assert.equal(await p.inputValue('#editor'),v)
 console.log('Local Qwen passed: '+count+'/'+limit+' words, saved and restored after reload.',status,v)
 }finally{await b.close()}
})()
