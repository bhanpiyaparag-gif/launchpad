// Chrome end-to-end test on an isolated network with a simulated Sites gateway.
// No login, model, calendar provider or push service is contacted.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import worker from './dist/server/index.js'
const pages='https://bhanpiyaparag-gif.github.io/launchpad/'
const site='https://launchpad-open.supplecypress128.chatgpt.site'
const objects=new Map(),errors=[]
let conflicts=0
const analyticsPages=[]
const b={
 async get(k){const o=objects.get(k);return o?{etag:o.etag,json:()=>JSON.parse(o.data)}:null},
 async head(k){return objects.get(k)},
 async put(k,data,o){
  const cond=o?.onlyIf,current=objects.get(k)
  if(cond?.etagMatches&&current?.etag!==cond.etagMatches||cond?.etagDoesNotMatch==='*'&&current)return null
  const value={data,etag:randomUUID()};objects.set(k,value);return value
 },
 async delete(keys){for(const k of [keys].flat())objects.delete(k)},
 async list({prefix}){return {objects:[...objects.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}))}}
}
const browser=await chromium.launch({channel:'chrome'})
const clock=Date.now
Date.now=()=>Date.parse('2026-12-26T09:00:00Z')
async function open(storageCase){
 const p=await browser.newPage({viewport:{width:390,height:844}})
 await p.addInitScript(()=>{try{localStorage.launchpadWelcomed='1'}catch{}})
 p.setDefaultTimeout(5500)
 await p.clock.setFixedTime(new Date(Date.now()))
 p.on('pageerror',e=>errors.push(e.message))
 p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('409 (Conflict)'))errors.push(m.text().slice(0,120))})
 await p.route('**/*',async r=>{
  const request=r.request(),url=new URL(request.url())
  // Exercise the live analytics loader without contacting Google.
  if(url.origin==='https://www.googletagmanager.com'&&url.pathname==='/gtag/js'){
   analyticsPages.push(request.frame().url())
   return r.fulfill({contentType:'application/javascript',body:''})
  }
  if(request.url().startsWith(pages)){
   const file=url.pathname.slice('/launchpad/'.length)||'index.html'
   if(!['index.html','studio.js','push.js','feed.js','ai.js'].includes(file))return r.abort()
   return r.fulfill({path:'public/'+file,contentType:file.endsWith('.js')?'text/javascript':'text/html'})
  }
  if(url.origin!==site)return r.abort()
  const headers={...request.headers()}
  if(url.pathname!=='/api/pages')headers['oai-authenticated-user-id']='student'
  const res=await worker.fetch(new Request(url,{method:request.method(),headers,body:request.postData()||undefined}),{BUCKET:b})
  if(res.status===409)conflicts++
  return r.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())})
 })
 if(storageCase)await p.addInitScript(mode=>{
  if(mode==='denied'){
   Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Unavailable','SecurityError')}})
  }else{
   localStorage.setItem('launchpad-sync-v1','{broken')
   localStorage.setItem('launchpad-directory-v1','{"entries":[]}')
   localStorage.setItem('launchpadReal1',JSON.stringify({p:{name:'Kiran'},items:null,tags:null}))
  }
 },storageCase)
 await p.goto(pages)
 if(storageCase==='denied')await p.click('#skipWelcome')
 await p.waitForSelector('article')
 return p
}
const btn=(p,name)=>p.getByRole('button',{name,exact:true})
async function link(p){
 await btn(p,'Cloud & alerts').click()
 await btn(p,'Connect cloud').click()
 await btn(p,'Connect this device').click()
 await p.waitForURL(pages+'**')
 await btn(p,'Copy calendar URL').waitFor()
 assert.equal(p.url(),pages)
 return p.locator('#pagesCloud input').inputValue()
}
const backup=()=>objects.get('backup/student')?.data||'{}'
const wait=async fn=>{for(let i=0;i<75;i++){if(await fn())return;await new Promise(r=>setTimeout(r,100))}throw Error('Timed out waiting for '+fn.toString())}
try{
 for(const mode of ['denied','damaged']){
  const guest=await open(mode)
  assert.equal(await guest.locator('article').count(),24)
  await btn(guest,'Cloud & alerts').click()
  if(mode==='denied'){
   await guest.getByText(/Allow site storage and reload/).waitFor()
   assert.ok(await guest.locator('#storageWarning').isVisible())
  }else{
   await btn(guest,'Connect cloud').waitFor()
   assert.equal(await guest.evaluate(()=>S.p.name),'Kiran')
  }
  await guest.close()
 }
 const p=await open()
 await p.evaluate(()=>{S.p.name='Sample student';S.preferences={status:'skipped'};record(0).saved=true;record(0).lead=3;render()})
 assert.equal(objects.size,0)
 const calendar=await link(p)
 assert(calendar.startsWith(site+'/calendar/'))
 const alarm=async()=>(await worker.fetch(new Request(calendar),{BUCKET:b})).text()
 assert.match(await alarm(),/TRIGGER:-P3D/)
 assert.equal(JSON.parse(backup()).p.name,'Sample student')
 assert.ok(!('preferences' in JSON.parse(backup())))
 const q=await open()
 await q.evaluate(()=>{S.preferences={status:'skipped'};persist()})
 assert.equal(await link(q),calendar)
 assert.equal(await q.evaluate(()=>S.p.name),'Sample student')
 assert.equal(await q.evaluate(()=>S.preferences.status),'skipped')
 await p.keyboard.press('Escape')
 await p.evaluate(()=>{record(0).lead=7;S.p.project='A project';render()})
 await wait(()=>JSON.parse(backup()).p?.project==='A project')
 assert.match(await alarm(),/TRIGGER:-P7D/)
 await q.evaluate(()=>{S.p.project='Conflicting edit';persist()})
 await btn(q,'Use cloud copy').waitFor()
 assert.equal(JSON.parse(backup()).p.project,'A project')
 q.once('dialog',d=>d.accept())
 await btn(q,'Use cloud copy').click()
 await wait(()=>q.evaluate(()=>S.p.project==='A project'))
 // Hold the initial revision check so an edit lands before sync is ready.
 const check=Promise.withResolvers()
 await p.route(site+'/api/pages',async r=>{await check.promise;await r.fallback()},{times:1})
 const [request]=await Promise.all([p.waitForRequest(site+'/api/pages'),p.reload()])
 assert.equal(request.postDataJSON().op,'state')
 await p.waitForSelector('article')
 const dirty=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('launchpad-sync-v1')).dirty)
 assert.equal(await dirty(),false)
 await p.evaluate(()=>{S.p.project='Edited during startup';persist()})
 assert.equal(await dirty(),true)
 assert.equal(JSON.parse(backup()).p.project,'A project')
 check.resolve()
 await wait(()=>JSON.parse(backup()).p.project==='Edited during startup')
 await wait(async()=>!(await dirty()))
 await btn(p,'Cloud & alerts').click()
 await btn(p,'Copy calendar URL').waitFor()
 await p.evaluate(()=>{record(0).saved=false;record(0).lead=0;persist()})
 await wait(async()=>!(await alarm()).includes('BEGIN:VEVENT'))
 assert.equal(conflicts,1)
 assert.ok(analyticsPages.length>0)
 assert.ok(analyticsPages.every(url=>url===pages),'Analytics loaded on a sign-in or cloud page')
 assert.deepEqual(errors,[])
 console.log('Pages handoff, opt-in, two browsers, conflict handling, edits during reload and subscribed alarms passed.')
}catch(e){
 for(const c of browser.contexts())for(const p of c.pages())console.log(p.url().split('?')[0].split('#')[0],(await p.locator('dialog').innerText({timeout:500}).catch(()=>'' )).slice(0,240))
 console.log(errors)
 throw e
}finally{Date.now=clock;await browser.close()}
