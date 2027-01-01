// Exercise first visits in isolated Chrome contexts with a fixed, offline directory.
const assert=require('node:assert/strict'),fs=require('node:fs'),{chromium}=require('playwright-core')
const at='2027-01-01T00:00:00Z'
const entries=[]
function add(title,{kind=0,place='Remote',cost=0,date='2027-02-01',topics='Physics,Python',req='Undergraduate students. GPA 3.0 required.',category,error=false,host='example.org'}={}){
 const ref='test-'+entries.length,url='https://'+host+'/'+ref
 entries.push({ref,category,error,checked:at,row:[title,'Example',kind,place,cost,date,topics,'Join a student project',req,url,url]})
}
add('Partner internship',{host:'unstop.com',date:'2027-01-02'})
add('Lab internship',{category:'Research internship'})
add('Summer placement',{topics:'Physics'})
add('Advanced programme',{req:'At least 6 semesters of study',category:'Student programme'})
add('Local grant',{place:'Geneva',category:'Scholarship'})
add('Design grant',{topics:'Design',category:'Fellowship'})
add('Workshop',{kind:1})
add('Conference',{kind:2})
add('Paid listing',{cost:50})
add('Unknown fee',{cost:null})
add('Expired',{date:'2026-12-31'})
add('Failed listing',{error:true})
const feed=JSON.stringify({at,entries,issues:[]})
const html=fs.readFileSync('index.html','utf8').replace(/\/\*feed-start\*\/[\s\S]*?\/\*feed-end\*\//,()=>feed)
async function run(){
 const browser=await chromium.launch({channel:'chrome'}),errors=[]
 try{
  async function visit(width){
   const p=await browser.newPage({viewport:{width,height:width===320?568:860}})
   p.setDefaultTimeout(4000)
   p.on('pageerror',e=>errors.push(e.message))
   await p.route('**/*',r=>{
    const path=new URL(r.request().url()).pathname
    if(path==='/')return r.fulfill({contentType:'text/html',body:html})
    if(path==='/feed.js')return r.fulfill({contentType:'text/javascript',body:'window.receiveFeed('+feed+');'})
    return r.fulfill({status:404})
   })
   await p.clock.setFixedTime(new Date(at))
   await p.goto('https://launchpad.invalid/')
   await p.locator('dialog[open] #welcome').waitFor()
   await p.evaluate(()=>{window.events=[];window.metric=(...args)=>window.events.push(args)})
   return p
  }
  for(const [step,width] of [[1,1366],[2,390],[3,320]]){
   const p=await visit(width)
   await p.fill('[name=course]','Unsaved draft')
   for(let n=1;n<step;n++)await p.click('#welcomeNext')
   assert.equal(await p.textContent('#welcomeProgress'),'Step '+step+' of 3')
   if(step===2)await p.keyboard.press('Escape')
   else await p.click('#skipWelcome')
   assert.equal(await p.locator('dialog[open]').count(),0)
   assert.equal(await p.locator('.entry').count(),10)
   assert.deepEqual(await p.evaluate(()=>[S.p,S.tags,S.preferences,localStorage.launchpadWelcomed,events]),[{},[],{status:'skipped'},'1',[['onboarding_skip']]])
   await p.reload()
   await p.click('nav button:first-child')
   assert.equal(await p.locator('#welcome').count(),0)
   await p.close()
  }
  const p=await visit(320)
  const next=()=>p.click('#welcomeNext'),titles=()=>p.locator('.entrytitle').allTextContents()
  const sizing=async()=>assert(await p.evaluate(()=>{
   const modal=document.querySelector('dialog')
   return modal.scrollWidth<=modal.clientWidth&&document.documentElement.scrollWidth<=innerWidth&&
    [...modal.querySelectorAll('input[type=checkbox]')].every(el=>el.offsetWidth<=24)
  }))
  await sizing()
  await p.fill('[name=course]','BSc Physics')
  await p.selectOption('[name=year]','Second year')
  await p.fill('[name=skills]','Python')
  await next();await sizing()
  await p.fill('[name=interests]','Physics, Physics')
  await p.check('[name=kind][value="0"]')
  await next();await sizing()
  await p.check('[name=remote]');await p.check('[name=freeOnly]')
  await p.click('#welcomeBack')
  assert(await p.isChecked('[name=kind][value="0"]'))
  await next();await next()
  const choices={status:'complete',course:'BSc Physics',year:'Second year',skills:'Python',interests:['Physics'],types:[0],location:'',remote:true,freeOnly:true}
  assert.deepEqual(await p.evaluate(()=>[S.preferences,S.tags,S.p,localStorage.launchpadWelcomed,events]),[choices,['Physics'],{edu:'BSc Physics · Second year',skills:'Python'},'1',[['onboarding_complete']]])
  const matches=['Lab internship','Partner internship','Summer placement']
  assert.deepEqual(await titles(),matches)
  assert.match(await p.locator('.whyMatch').first().innerText(),/Physics.*Python.*Internship.*Remote/)
  assert.match(await p.locator('.fitChecks').first().innerText(),/Check eligibility.*GPA/)
  await p.reload()
  assert.equal(await p.locator('dialog[open]').count(),0)
  assert.deepEqual(await titles(),matches)
  await p.click('#browseMatches')
  assert.equal((await titles()).length,10)
  for(const [category,listing] of [['Research internships','Lab internship'],['Fellowships','Design grant'],['Scholarships','Local grant'],['Student programmes','Advanced programme']]){
   await p.getByRole('button',{name:category,exact:true}).click()
   assert.deepEqual(await titles(),[listing])
  }
  await p.click('#clear')
  await p.setViewportSize({width:1366,height:860})
  await p.click('.avatar')
  await p.getByLabel('Rank by my profile').check()
  await p.getByRole('button',{name:'Done',exact:true}).click()
  assert.equal((await titles()).at(-1),'Partner internship')
  await p.selectOption('[aria-label=Recommended]',{label:'Soonest deadline'})
  assert.equal((await titles())[0],'Partner internship')
  await p.click('.avatar')
  await p.getByRole('button',{name:'Edit matching preferences'}).click()
  assert.equal(await p.inputValue('[name=course]'),'BSc Physics')
  await next()
  assert.equal(await p.inputValue('[name=interests]'),'Physics')
  await next()
  await p.uncheck('[name=remote]');await p.fill('[name=place]','Geneva');await next()
  assert.equal((await titles())[0],'Local grant')
  assert.match(await p.innerText('#matchNote'),/closest open options/)
  assert(await p.locator('.whyMatch').filter({hasText:'Closest option'}).count())
  assert.doesNotMatch(await p.innerText('#cards'),/Unknown fee|Paid listing|Expired|Failed listing/)
  await p.click('#prefSummary button:last-child')
  await p.fill('[name=course]','Discarded edit');await p.click('#skipWelcome')
  assert.deepEqual(await p.evaluate(()=>S.preferences),{...choices,remote:false,location:'Geneva'})
  assert.equal((await titles()).length,10)
  assert.deepEqual(errors,[])
  console.log('Onboarding passed: skip, Escape, reload, mobile layout, profile edits, categories, ranking, fees and closest matches')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
