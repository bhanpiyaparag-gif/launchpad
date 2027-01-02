// Offline output-encoding regression. All text and contacts here are synthetic.
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict'),fs=require('node:fs')
async function run(){
 const browser=await chromium.launch({channel:'chrome'})
 try{
 const p=await browser.newPage(),errors=[]
 await p.addInitScript(()=>{try{localStorage.launchpadWelcomed='1'}catch{}})
 const txt='Accounting "A&B" <b data-sample>Example</b>'
 p.on('pageerror',e=>errors.push(e.message))
 const src=fs.readFileSync('index.html','utf8')
 await p.route('**/*',r=>r.request().url()==='https://launchpad.invalid/'?r.fulfill({contentType:'text/html',body:src}):r.abort())
 await p.goto('https://launchpad.invalid/')
 const result=await p.evaluate(txt=>{
 const test=[]
 const valid=(selector,expected)=>test.push(!document.querySelector('[data-sample]')&&document.querySelector(selector)?.textContent.includes(expected))
 const s=structuredClone(feed)
 s.at='2100-01-01'
 const e=s.entries[0]
 e.error=false
 e.row=[txt,txt,0,txt,0,'2099-01-01','Coding',txt,txt,'https://example.org/?a=x&b=y','http://example.org/']
 e.contacts=[{name:txt,scope:txt,greeting:'Student team',checked:new Date().toISOString(),source:'https://example.org/',profile:'https://name@example.org/',email:'test@example.org'}]
 receiveFeed(s)
 S.p={name:txt,contact:txt,project:txt,skills:'Coding'}
 S.tags=[txt]
 S.items={0:{saved:true,notes:txt,essay:txt,checks:Array(6).fill(false)}}
 interests();navigate(2)
 valid('#search',txt)
 valid('#cards .entrytitle',txt)
 show(0,0);valid('dialog h2',txt)
 test.push(document.querySelector('dialog a').href==='https://example.org/?a=x&b=y'&&document.querySelectorAll('dialog a').length===2)
 const report=new URL(document.querySelector('dialog a[href^="mailto:"]').href)
 test.push(report.pathname==='bhanpiyaparag@gmail.com'&&report.searchParams.get('body')===opportunityURL(0))
 show(0,1);valid('dialog textarea:not([readonly])',txt)
 show(0,2);valid('#editor',txt)
 outreach(0);valid('dialog .panel',txt)
 test.push(!document.querySelector('dialog a[href*="name@"]'))
 dlg.close();profile()
 test.push(document.querySelector('dialog input[placeholder="Your name"]').value===txt&&!document.querySelector('[data-sample]'))
 for(const u of ['data:text/plain,example','file:///example','//example.org','https://user@example.org/','https://example.org/\r\n','https://example.org/\\'])test.push(externalUrl(u)==='')
 return test
 },txt)
 assert.deepEqual(errors,[])
 assert(result.every(Boolean),JSON.stringify(result))
 console.log('Rendering and URL validation checks passed:',result.length)
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
