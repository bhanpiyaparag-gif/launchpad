// Isolated Chrome test of résumé parsing. Only synthetic documents, no live endpoints.
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const {PDFDocument}=require('pdf-lib')
const {chromium}=require('playwright-core')
const fs=require('node:fs')
const sample='Casey Morgan\nEducation\nComputer Science at Example College\nSkills\nPython, JavaScript'
const docMime='application/vnd.openxmlformats-officedocument.wordprocessingml.document'
function docx(mode='valid'){
 return execFileSync('python3',['-c',[
  'import zipfile,io,sys',
  'out=io.BytesIO()',
  'mode=sys.argv[1]',
  'doc=\'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Casey Morgan</w:t></w:r></w:p><w:p><w:r><w:t>Education and skills in Computer Science</w:t></w:r></w:p></w:body></w:document>\'',
  'with zipfile.ZipFile(out,"w",zipfile.ZIP_DEFLATED) as z:',
  ' if mode!="nometa": z.writestr("[Content_Types].xml",\'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>\')',
  ' if mode=="macro": z.writestr("word/vbaProject.bin",b"test")',
  ' if mode=="large": doc=" "*6000001',
  ' if mode=="badxml": doc="<unclosed>"',
  ' z.writestr("word/document.xml",doc)',
  'sys.stdout.buffer.write(out.getvalue())'
 ].join('\n'),mode])
}
async function run(){
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const page=await browser.newPage()
  await page.addInitScript(()=>{try{localStorage.launchpadWelcomed='1'}catch{}})
  const errors=[],outside=[]
  page.on('pageerror',e=>errors.push(String(e)))
  await page.route('**/*',route=>{
   const u=new URL(route.request().url())
   if(u.protocol==='blob:'||u.protocol==='data:')return route.continue()
   if(u.hostname!=='launchpad.invalid'){outside.push(u.hostname);return route.abort()}
   if(/^\/[a-zA-Z]+-[0-9a-f]{16}\.txt$/.test(u.pathname))return route.fulfill({path:'public'+u.pathname,contentType:'text/plain'})
   if(u.pathname==='/')return route.fulfill({body:fs.readFileSync('public/index.html'),contentType:'text/html'})
   return route.fulfill({status:404})
  })
  await page.goto('https://launchpad.invalid/')
  const pdf=await PDFDocument.create()
  pdf.addPage().drawText(sample,{x:35,y:780,size:12})
  const validPDF=Buffer.from(await pdf.save())
  for(let i=1;i<17;i++)pdf.addPage()
  const docs=[
   ['txt','text/plain',Buffer.from(sample),true],
   ['DOCX',docMime,docx(),true],
   ['pdf','application/pdf',validPDF,true],
   ['txt','',Buffer.from(sample),true],
   ['pdf','text/plain',validPDF,false],
   ['pdf','application/pdf',Buffer.from(sample),false],
   ['pdf','application/pdf',validPDF.subarray(0,48),false],
   ['pdf','application/pdf',Buffer.from(await pdf.save()),false],
   ['docx',docMime,docx('nometa'),false],
   ['docx',docMime,docx('macro'),false],
   ['docx',docMime,docx('large'),false],
   ['docx',docMime,docx('badxml'),false],
   ['txt','text/plain',Buffer.from('Test\u0000Student\n'+sample),false],
   ['txt','text/plain',Buffer.alloc(0),false],
   ['txt','text/plain',Buffer.alloc(5*1024*1024+1,65),false],
   ['txt','text/html',Buffer.from(sample),false],
   ['exe','text/plain',Buffer.from(sample),false]
  ]
  for(const [ext,mimeType,buffer,ok] of docs){
   await page.getByRole('button',{name:'Upload resume',exact:true}).first().click()
   await page.locator('#resumeFile').setInputFiles({name:'test.'+ext,mimeType,buffer})
   await page.waitForFunction(()=>document.querySelector('[data-field=name]')||/Select a nonempty|Please choose|Could not read|No usable/.test(document.querySelector('#resumeStatus')?.textContent||''),null,{timeout:8000})
   const name=page.locator('[data-field=name]')
   assert.equal(await name.count(),Number(ok),ext+' '+mimeType+' '+buffer.length)
   if(ok)assert.equal(await name.inputValue(),'Casey Morgan')
   await page.keyboard.press('Escape')
  }
  const click=name=>page.getByRole('button',{name,exact:true}).first().click()
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.launchpadReal1).p)
  const overrides={phone:'+1 (202) 555-0123',school:'Example University',degree:'BSc',major:'Engineering',year:'2028'}
  await click('Student profile')
  await page.getByPlaceholder('Your name',{exact:true}).fill('Robin Miller')
  await page.getByPlaceholder('Email · GitHub · website').fill('student@example.org')
  await page.getByPlaceholder('Include country code').fill(overrides.phone)
  for(const [i,value] of [overrides.school,overrides.degree,overrides.major,overrides.year].entries())
   await page.getByPlaceholder('Optional override').nth(i).fill(value)
  await click('Done')
  const before=await saved()
  const importSample=async()=>{
   await click('Upload resume')
   await page.locator('#resumeFile').setInputFiles({name:'profile.txt',mimeType:'text/plain',buffer:Buffer.from(sample)})
   await click('Save & find matches')
  }
  await importSample()
  const after=await saved()
  assert.equal(after.name,'Casey Morgan')
  for(const [key,value] of Object.entries(overrides))assert.equal(after[key],value,key)
  assert.equal(await page.evaluate(()=>pairText(0,0).split('\n')[1]),'student@example.org · '+overrides.phone)
  await click('Student profile')
  await click('Undo resume import')
  assert.deepEqual(await saved(),before)
  await importSample()
  await page.reload()
  assert.deepEqual(await page.evaluate(()=>S.p),after)
  assert.equal(await page.evaluate(()=>resumeContact({contact:'student@example.org · +1-202-555-0123',phone:S.p.phone})),'student@example.org · +1-202-555-0123')
  const review=async text=>{
   await click('Upload resume')
   await page.locator('#resumeFile').setInputFiles({name:'profile.txt',mimeType:'text/plain',buffer:Buffer.from(text)})
   await page.locator('[data-field=phone]').waitFor()
  }
  const field=key=>page.locator('[data-field='+key+']')
  await review('Sofía Núñez\nPune | +1 202-555-0135 | sofia+work@example.org\ngithub.com/sofia | linkedin.com/in/sofia | sofia.example.org\nSKILLS\nReact, SQL\nEXPERIENCE AND PROJECTS\nCampus Café\n• Built a menu planner.')
  assert.equal(await field('phone').inputValue(),'+1 202-555-0135')
  assert.equal(await field('contact').inputValue(),'sofia+work@example.org · github.com/sofia · linkedin.com/in/sofia · https://sofia.example.org/')
  assert.equal(await field('skills').inputValue(),'React, SQL')
  assert.equal(await field('project').inputValue(),'Campus Café')
  assert.deepEqual(await saved(),after)
  await field('phone').fill('+1 202-555-0167')
  await click('Save & find matches')
  await page.reload()
  const form=await page.evaluate(()=>formDataFor(0))
  assert.equal(form.phone,'+1 202-555-0167')
  assert.equal(form.portfolio,'https://sofia.example.org/')
  assert.equal(form.github,'https://github.com/sofia')
  assert.equal(form.linkedin,'https://linkedin.com/in/sofia')
  assert.equal(form.email,'sofia+work@example.org')
  assert.ok(form.cv.includes(form.phone))
  await review('Casey Morgan\nStudent ID: 123456789012\n2025-01-01 - 2026-01-01\ncasey@example.org | http://bad.example.org | javascript:bad.example.org | ftp://bad.example.org\nSkills\nPython')
  assert.equal(await field('contact').inputValue(),'casey@example.org')
  assert.equal(await field('phone').inputValue(),form.phone)
  await click('Save & find matches')
  assert.equal((await saved()).phone,form.phone)
  await review('Casey Morgan\nSkills\nPython\nProjects\nApp at https://project.example.org\nMobile:+91 98765 43210\nWebsite: https://student.example.org/work\ngithub.com/morgan')
  assert.equal(await field('phone').inputValue(),'+91 98765 43210')
  assert.equal(await field('contact').inputValue(),'github.com/morgan · https://student.example.org/work')
  const roundTrip=await page.evaluate(async()=>{
   const text='आरुषि सेन\naarohi.sen@example.org\n\nSELECTED RESULT\nCampus Café (SQL) · Reduced duplicate orders by 24% with SQL validation.\n\nEDUCATION\nB.Tech in Electronics, Example Institute\n\nSKILLS\nSQL • Git\n\nEXPERIENCE AND PROJECTS\nCampus Café\n• Built a menu planner.\n• Wrote a guide in Hindi — नमस्ते दुनिया.'
   const extracted=await pdfText(await buildDoc(text,0,'Campus Café'))
   return {extracted,profile:parseResume(extracted)}
  })
  assert.match(roundTrip.extracted,/नमस्ते दुनिया/)
  assert.equal(roundTrip.profile.name,'आरुषि सेन')
  assert.equal(roundTrip.profile.project,'Campus Café')
  assert.match(roundTrip.profile.result,/Reduced duplicate orders by 24%/)
  assert.deepEqual(errors,[])
  assert.deepEqual(outside,[])
  console.log('Resume import passed '+docs.length+' isolated Chrome cases plus profile preservation, undo, reload, phone, portfolio and project checks')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
