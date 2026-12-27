// Optional end-to-end local fixture. No profile or application sent to any service.
const {chromium}=require('playwright-core'),path=require('path'),assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({channel:'chrome'})
 try{
 const p=await b.newPage()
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
 await p.locator('.writing summary').click()
 await p.locator('.writing input[type=number]').fill('55')
 await p.getByRole('button',{name:'Generate essay',exact:true}).click()
 await p.waitForFunction(()=>/check names|could not|unavailable/i.test(document.querySelector('.writing').innerText),null,{timeout:180000})
 console.log(await p.locator('.writing [role=status]').innerText())
 const v=await p.locator('.writing textarea').inputValue({timeout:1000})
 assert(v.length>30); console.log(v.slice(0,380))
 await p.locator('.writing textarea').fill('I built a solar sensor using Python.')
 p.once('dialog',d=>d.accept())
 await p.getByText('Use this draft',{exact:true}).click()
 assert.match(await p.inputValue('#editor'),/solar sensor/)
 }finally{await b.close()}
})()
