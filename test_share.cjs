// Exercise the generated GitHub Pages site without contacting any external service.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {chromium}=require('playwright-core')
const home='https://bhanpiyaparag-gif.github.io/launchpad/',directory=home+'opportunities/'
const read=file=>fs.readFileSync(file,'utf8')
const feed=JSON.parse(read('feed.js').trim().slice(19,-2))
const expiry=e=>Date.parse(e.row[5]+(e.row[5].length===10?'T23:59:59Z':''))

async function run(){
 const {opportunitySlug,writeOpportunityPages}=await import('./opportunities.mjs')
 const slug=e=>opportunitySlug(e.ref),url=e=>directory+slug(e)+'/'
 const sitemap=read('public/sitemap.xml'),list=read('public/opportunities/index.html')
 assert.ok(sitemap.includes('<loc>'+home+'</loc>')&&sitemap.includes('<loc>'+directory+'</loc>'))
 assert.ok(read('public/index.html').includes('href="'+directory+'"'))
 const paths=feed.entries.map(url)
 assert.equal(paths.length,new Set(paths).size)
 let indexed=0
 for(const e of feed.entries){
  const page=read('public/opportunities/'+slug(e)+'/index.html')
  const open=!page.includes('noindex')
  if(open)indexed++
  if(e.error)assert.ok(!open)
  assert.equal(sitemap.includes('<loc>'+url(e)+'</loc>'),open)
  assert.equal(list.includes('href="./'+slug(e)+'/"'),open)
  assert.ok(page.includes('<link rel="canonical" href="'+url(e)+'">'))
  assert.ok(page.includes('<meta property="og:url" content="'+url(e)+'">'))
  assert.match(page,/<meta property="og:title" content="[^"]+ · [^"]+ \| Launchpad">/)
  assert.match(page,/<meta property="og:description" content="[^"]*deadline [^"]+">/i)
  assert.ok(page.includes('location.replace("../../?opportunity='+slug(e)+'")'))
 }
 assert.equal((sitemap.match(/<loc>/g)||[]).length,indexed+2)

 // Set the exact build time for boundary cases, independent of the release clock.
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'launchpad-previews-'))
 try{
  const sample=(ref,iso,error=false)=>({ref,error,row:['One <em> "A&B"','Club & Co',1,'Remote',0,iso,'Design','Focus','Requirements','','https://user@example.org/']})
  const entries=[sample('A/B','2027-01-02'),sample('a b','2027-01-02T01:00:00+01:00'),sample('c','2027-01-03',true)]
  writeOpportunityPages(entries,tmp,Date.parse('2027-01-02T00:00:00Z'))
  const map=read(path.join(tmp,'sitemap.xml'))
  assert.ok(map.includes(url(entries[0]))&&!map.includes(url(entries[1]))&&!map.includes(url(entries[2])))
  const html=read(path.join(tmp,'opportunities',slug(entries[0]),'index.html'))
  assert.ok(html.includes('One &lt;em&gt; &quot;A&amp;B&quot;')&&html.includes('Club &amp; Co'))
  assert.ok(html.includes('2 Jan 2027 (time unspecified)')&&!html.includes('user@example.org'))
  assert.throws(()=>writeOpportunityPages([entries[0],entries[0]],tmp),/duplicate/)
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}

 const browser=await chromium.launch({channel:'chrome'}),errors=[]
 try{
  const p=await browser.newPage({viewport:{width:320,height:780},serviceWorkers:'block'})
  p.setDefaultTimeout(5500)
  p.on('pageerror',e=>errors.push(e.message))
  await p.route('**/*',route=>{
   const u=new URL(route.request().url())
   if(!u.href.startsWith(home))return route.abort()
   let file='public/'+u.pathname.slice('/launchpad/'.length)
   if(file.endsWith('/'))file+='index.html'
   if(!fs.existsSync(file))return route.fulfill({status:404,path:'public/404.html',contentType:'text/html'})
   return route.fulfill({path:file})
  })
  await p.addInitScript(()=>{
   window.sent=[]
   window.open=(...args)=>sent.push(args)
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>sent.push(text)}})
   Object.defineProperty(navigator,'share',{configurable:true,value:async payload=>sent.push(payload)})
  })
  const entry=feed.entries.find(e=>!e.error&&expiry(e)>Date.parse(feed.at))
  const [title,org]=entry.row
  await p.clock.setFixedTime(new Date(feed.at))
  const visit=async e=>{
   await p.goto(url(e),{waitUntil:'commit'})
   await p.waitForURL(home+'?opportunity='+slug(e))
   await p.locator('dialog[open] h2').first().waitFor()
  }
  await visit(entry)
  assert.equal(await p.locator('#welcome').count(),0)
  assert.equal(await p.locator('dialog h2').first().textContent(),title)
  assert.equal(await p.locator('link[rel=canonical]').getAttribute('href'),url(entry))
  assert.deepEqual(await p.evaluate(()=>feed.entries.map((_,i)=>opportunityURL(i))),paths)
  assert.equal(await p.evaluate(()=>dlg.scrollWidth<=dlg.clientWidth),true)
  await p.evaluate(()=>{
   S.p.name='Private sample'
   record(currentId).notes='Private notes'
   history.replaceState(null,'',location.href+'&other=Private')
   window.events=[]
   window.metric=(...args)=>events.push(args)
  })
  const press=name=>p.getByRole('button',{name,exact:true}).click()
  await press('Share');await press('WhatsApp');await press('Copy link')
  const [native,wa,copy]=await p.evaluate(()=>sent)
  assert.equal(native.url,url(entry));assert.equal(native.title,title)
  assert.ok(native.text.includes(org)&&/deadline/i.test(native.text))
  assert.equal(new URL(wa[0]).origin,'https://wa.me')
  assert.equal(new URL(wa[0]).searchParams.get('text'),native.text+'\n'+url(entry))
  assert.deepEqual(wa.slice(1),['_blank','noopener,noreferrer'])
  assert.equal(copy,url(entry))
  assert.ok(!JSON.stringify([native,wa,copy]).includes('Private'))
  await p.evaluate(()=>Object.defineProperty(navigator,'share',{configurable:true,value:async()=>{throw new DOMException('Cancelled','AbortError')}}))
  await press('Share')
  assert.equal(await p.evaluate(()=>sent.length),3)
  await p.evaluate(()=>Object.defineProperty(navigator,'share',{value:undefined}))
  await press('Share')
  assert.equal(await p.evaluate(()=>sent[3]),native.text+'\n'+url(entry))
  await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:undefined}))
  await press('Copy link')
  assert.equal(await p.getByLabel('Opportunity link',{exact:true}).inputValue(),url(entry))
  assert.deepEqual(await p.evaluate(()=>events),Array.from({length:4},()=>['share']))
  await p.keyboard.press('Escape')
  await p.waitForURL(home)
  assert.equal(await p.locator('link[rel=canonical]').getAttribute('href'),home)
  assert.ok(!(await p.title()).includes(title))
  await p.clock.setFixedTime(new Date(expiry(entry)))
  await visit(entry)
  assert.match(await p.locator('dialog').innerText(),/deadline has passed/i)
  assert.equal(await p.locator('dialog a.primary, .shareActions').count(),0)
  await p.keyboard.press('Escape')
  await p.waitForURL(home)
  await visit({ref:'unknown retired test reference'})
  assert.match(await p.locator('dialog').innerText(),/no longer available/i)
  await press('Browse open listings')
  await p.waitForURL(home)
  await p.locator('#welcome').waitFor()
  await p.click('#skipWelcome')
  assert.equal(await p.locator('meta[name=robots]').count(),0)
  assert.deepEqual(errors,[])
  console.log('Sharing passed for '+paths.length+' stable URLs, '+indexed+' indexed listings, native and WhatsApp previews, clipboard fallback, expired and retired links.')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
