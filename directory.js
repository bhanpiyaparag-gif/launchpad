const read=async(b,k,d)=>{const x=await b.get(k);return x?x.json():d}
const write=(b,k,x)=>b.put(k,JSON.stringify(x))
const now=()=>new Date().toISOString()
const clean=x=>String(x||'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,240)
const link=u=>/^https:\/\/[^"'<>\s\\]+$/.test(u||'')
const until=r=>Date.parse(r[5]+(r[5].length===10?'T23:59:59Z':''))
const active=e=>!e.error&&until(e.row)>Date.now()
const area=p=>({India:'India',Singapore:'Asia',Japan:'Asia',China:'Asia',Thailand:'Asia',Vietnam:'Asia',Taiwan:'Asia',Canada:'North America',USA:'North America','United States':'North America',Brazil:'South America',Argentina:'South America',Australia:'Oceania','New Zealand':'Oceania','South Africa':'Africa',Online:'Remote',Germany:'Europe',UK:'Europe',France:'Europe',Italy:'Europe',Netherlands:'Europe',Spain:'Europe',Sweden:'Europe',Austria:'Europe',Belgium:'Europe',Ireland:'Europe',Poland:'Europe'})[p.split(', ').pop()]
async function fetchText(u){
 const res=await fetch(u,{signal:AbortSignal.timeout(12000)})
 if(!res.ok)throw Error('HTTP '+res.status)
 return res.text()
}
function unstop(x,cat,old){
 const req=x.regnRequirements||{},d=req.end_regn_dt,id=String(x.id)
 if(!/^\d+$/.test(id)||!new RegExp('^[a-z-]+/[a-zA-Z0-9-]+-'+id+'$').test(x.public_url)||!Number.isFinite(Date.parse(d))||!d.endsWith('+05:30'))return
 if(!x.regn_open||x.status!=='LIVE'||req.reg_status!=='STARTED'){if(old)old.error=true;return}
 const k=cat==='internships'?0:cat==='conferences'?2:1
 const mode=k?x.region:x.jobDetail?.type
 const remote=['wfh','online'].includes(mode)
 const places=k?[x.address_with_country_logo]:(x.locations||[])
 const place=remote?'Remote':places.map(p=>clean(p?.city)).filter(Boolean).join(', ')
 if(!old&&(!place||(!remote&&places.some(p=>(p?.country?.name||p?.country)!=='India'))))return
 const title=clean(x.title),org=clean(x.organisation?.name)
 if(!title||!org)return
 const free=!x.isPaid&&!x.payment_services&&!/participation fee|registration fees?|payment instructions|convenience fee|\bfee\b.{0,15}(₹|INR|Rs\.)/i.test(clean(x.details)+' '+String(x.details))
 if(!old&&(!free||/campus ambassador|paid course|win a phone/i.test(title)))return
 const tags=(x.required_skills||[]).map(t=>clean(t.skill_name)).filter(t=>t&&t.length<28).slice(0,3)
 if(/\bAI\b|machine learning|agentic/i.test(title))tags.unshift('AI')
 tags.push(({hackathons:'Technology,Coding',competitions:'Competition',workshops:'Workshop',internships:'Internship',conferences:'Conference'})[cat])
 const url='https://unstop.com/'+x.public_url
 const row=old?[...old.row]:[title,org,k,place,0,d,tags.join(','),(k?'Prepare for ':'Apply for ')+title,'Check eligibility, participation costs and instructions on the organizer page.',url+'/register',url+'/amp']
 row[0]=title;row[1]=org;row[5]=d.slice(0,16)+':00+05:30';row[4]=free?0:null
 if(!old)row[9]='https://unstop.com/competitions/'+id+'/register'
 return {ref:id,row,area:remote?'Remote':'India',mode,revision:x.updated_at}
}
function papers(s){
 const list=[]
 for(const part of s.split(/^- title: /m).slice(1)){
 const ab=part.split('\n')[0].trim()
 if(!/^[\w .+-]{2,40}$/.test(ab))continue
 for(const v of part.split(/^  - year: /m).slice(1)){
 const y=v.slice(0,4);if(+y<new Date().getUTCFullYear()-1)continue
 const field=k=>(v.match(new RegExp('^    '+k+': (.+)','m'))?.[1]||'').replace(/^'|'$/g,'').trim()
 const z=field('timezone'),offset=z==='AoE'?-12:Number(z.replace(/^UTC/,''))
 const d=[...v.matchAll(/^    (?:- |  )(?:abstract_)?deadline: '(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)'/gm)].map(m=>m[1]).sort()[0]
 const u=field('link'),place=field('place')
 if(!d||!link(u)||!z||!Number.isInteger(offset)||Math.abs(offset)>14||!place)continue
 const deadline=d.replace(' ','T')+(offset<0?'-':'+')+String(Math.abs(offset)).padStart(2,'0')+':00'
 const ref=ab+'-'+y
 list.push({ref,paper:ab,area:area(place),row:[ab+' '+y,clean(part.match(/^  description: (.+)/m)?.[1]||ab),2,place,null,deadline,'Research,Computer Science','Submit original work to '+ab,'First listed abstract or paper deadline. Check track rules and fees. '+field('date'),u,'https://ccfddl.com/#'+encodeURIComponent(ref)]})
 }}
 return list
}
function matchTopic(row,t){
 const q=t.trim().toLowerCase(),aliases={ai:'artificial intelligence machine learning',technology:'tech coding programming software engineering computer science',design:'ux ui graphic product',business:'entrepreneurship commerce',web:'frontend javascript',health:'medicine medical',climate:'sustainability environment'}
 if(!q)return false
 const tokens=text=>' '+text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu,' ').trim()+' '
 const match=text=>/^[\p{L}\p{N}]{1,2}$/u.test(q)?tokens(text).includes(tokens(q)):text.toLowerCase().includes(q)
 return match(row[0]+' '+row[1])||match(row[6])||row[6].toLowerCase().split(',').some(tag=>{
  const k=tag.trim()
  return Object.hasOwn(aliases,k)&&match(aliases[k])
 })
}
function reminders(state,watch,alerts,ts){
 const sent={}
 for(const [key,lead] of Object.entries(watch.saved)){
  const e=state.feed.entries[key]
  if(!e||!lead)continue
  const r=e.row,when=until(r),token=r[5]+'@'+lead
  if(when<=ts||!Number.isFinite(when))continue
  if(state.reminded?.[key]===token){sent[key]=token;continue}
  // An all-day listing has no time. Remind at the start of its lead day in UTC.
  const base=r[5].length===10?Date.parse(r[5]+'T00:00:00Z'):when
  if(ts>=base-lead*86400000){
   sent[key]=token
   alerts.unshift({at:ts,index:Number(key),title:r[0],body:'Deadline reminder · '+r[5]+(e.error?' · Recheck the official page':''),url:r[9],saved:true,reminder:true})
  }
 }
 state.reminded=sent
}
async function reviewContacts(es){
 // Allow only already reviewed program pages from this bundled release.
 const known=seed.entries.filter(e=>e.contacts?.length)
 await Promise.all(known.map(async entry=>{
  const current=es.find(e=>e.row[10]===entry.row[10])
  if(!current||until(current.row)<Date.now())return
  const fresh=[]
  for(const c of entry.contacts){
   const old=current.contacts?.find(x=>x.email===c.email)
   const cached=old&&old.checked>c.checked?old:c
   if(Date.now()-Date.parse(cached.checked)<86400000){fresh.push(cached);continue}
   try{
    const content=(await fetchText(c.source)).toLowerCase().replace(/&#64;|&#x40;/g,'@')
    if(content.includes(c.email.toLowerCase()))fresh.push({...c,checked:now()})
   }catch{if(Date.now()-Date.parse(cached.checked)<604800000)fresh.push(cached)}
  }
  current.contacts=fresh
  current.contact=fresh[0]
 }))
}
async function refresh(b,updates){
 const state=await read(b,'directory',{feed:structuredClone(seed),alerts:[]})
 const watch=await read(b,'watch',{tags:[],saved:{}})
 const feed=state.feed,es=feed.entries,stamp=now(),alerts=[],issues=[],sources={}
 const existing=new Map(es.map((e,i)=>[String(e.ref),i]))
 const urls=new Set(es.flatMap(e=>e.row.slice(9)))
 const names=new Set(es.map(e=>e.row.slice(0,2).join('|').toLowerCase()))
 const before=es.length,cutoff=Date.now()+172800000
 let buffered=es.filter(e=>active(e)&&until(e.row)>cutoff).length
 const checked=new Set()
 function apply(c){
 if(!c)return
 let i=existing.get(c.ref),e=es[i],r=c.row
 if(!Number.isFinite(until(r))||!link(r[9])||!link(r[10]))return
 const key=r.slice(0,2).join('|').toLowerCase()
 let changes=[]
 if(!e){
 if(until(r)<=cutoff||urls.has(r[9])||urls.has(r[10])||names.has(key)||!c.area)return
 if(buffered>=220&&es.length-before>=8)return
 i=es.length;es.push(c);e=c;existing.set(e.ref,i);names.add(key);urls.add(r[9]);urls.add(r[10]);changes=['New listing'];buffered++
 }else{
 if(c.paper){r[6]=e.row[6];r[10]=e.row[10];r[8]=e.row[8]}
 if(e.row[5]!==r[5])changes.push('Deadline · '+e.row[5]+' → '+r[5])
 if(e.row[4]!==r[4])changes.push('Fee updated')
 if(e.row[8]!==r[8]||e.row[0]!==r[0]||e.row[9]!==r[9]||(c.revision&&e.revision&&e.revision!==c.revision))changes.push('Listing details updated')
 if(!active(e)&&until(r)>cutoff)buffered++
 }
 delete e.lastCheckFailed; Object.assign(e,{row:r,error:false,checked:stamp,revision:c.revision});checked.add(i)
 if(!changes.length)return
 e.history=[{at:stamp,changes},...(e.history||[])].slice(0,6)
 const saved=Object.hasOwn(watch.saved,i),match=!watch.tags.length||watch.tags.some(t=>matchTopic(r,t))
 if(saved||(i>=before&&match))alerts.push({at:Date.now(),index:i,title:r[0],body:changes.join(' · ')+' · '+r[3]+' · '+r[5],url:r[9],saved})
 }
 async function run(name,url,handle){
 try{const rows=handle(await fetchText(url));if(!rows.length)throw Error('Empty');sources[name]=rows.length;for(const c of rows)apply(c)}
 catch(err){issues.push(name+' '+err.message.slice(0,55))}
 }
 // Supplement the indexes with dated public calls verified by the linked task.
 for(const x of updates.slice(0,60)){
 if(!link(x.source)||!link(x.apply)||!x.title||!x.organizer||!x.location||!x.tags||!['India','Asia','Europe','North America','South America','Oceania','Remote','Africa'].includes(x.region)||![0,1,2].includes(x.kind)||!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2})?$/.test(x.deadline)||!Number.isFinite(Date.parse(x.deadline)))continue
 if([x.apply,x.source].some(u=>{try{const url=new URL(u);return !!url.username||!url.hostname.includes('.')||!/[a-z]$/i.test(url.hostname)}catch{return true}}))continue
 const hit=es.find(e=>e.row[10]===x.source||e.row[9]===x.apply)
 if(hit){
 const row=[...hit.row]
 if(x.deadline.length>10||row[5].slice(0,10)!==x.deadline)row[5]=x.deadline
 if(x.free===true)row[4]=0
 if(x.free===false&&row[4]===0)row[4]=null
 if(x.requirements&&hit.ref?.startsWith('official-'))row[8]=clean(x.requirements)
 if(hit.ref)apply({...hit,ref:String(hit.ref),row})
 }else{
 apply({ref:'official-'+x.source,area:x.region,row:[clean(x.title),clean(x.organizer),x.kind,clean(x.location),x.free===true?0:null,x.deadline,clean(x.tags),clean(x.focus||x.title),clean(x.requirements||'Check the official call for requirements and costs.'),x.apply,x.source]})
 }
 }
 await run('CCFDDL','https://ccfddl.com/conference/allconf.yml',papers)
 const cats=['internships','competitions','conferences','hackathons','workshops']
 for(let page=1;page<=5;page++){
 await Promise.all(cats.map(cat=>run(cat+' '+page,'https://unstop.com/api/public/opportunity/search-result?opportunity='+cat+'&per_page=50&page='+page,
 s=>JSON.parse(s).data.data.map(x=>unstop(x,cat,es[existing.get(String(x.id))])))))
 if(page===1&&!Object.keys(sources).some(x=>x.endsWith(' 1')))break
 if(page>=2&&buffered>=220)break
 }
 const queue=es.map((e,i)=>({e,i})).filter(({e,i})=>!checked.has(i)&&!e.paper&&until(e.row)>Date.now()-2592000000&&/^(https:\/\/unstop.com\/|https:\/\/careers.cern\/jobs\/)/.test(e.row[10])).sort((a,b)=>Number(Object.hasOwn(watch.saved,b.i))-Number(Object.hasOwn(watch.saved,a.i))||String(a.e.attempt||'').localeCompare(b.e.attempt||'')).slice(0,14)
 for(let n=0;n<queue.length;n+=5)await Promise.all(queue.slice(n,n+5).map(async({e,i})=>{
 const u=e.row[10];e.attempt=stamp
 try{
 const s=(await fetchText(u)).replace(/<[^>]*>/g,' ').replace(/\s+/g,' ')
 const r=[...e.row],m=s.match(/(\d+) (\w{3})'(\d\d), (\d+):(\d+) (AM|PM) IST Registration Deadline/),g=s.match(/Before (\d+)\/(\d+)\/(\d{4}) at (\d+:\d+)/)
 if(m)r[5]='20'+m[3]+'-'+String(1+'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(m[2])/3).padStart(2,'0')+'-'+m[1].padStart(2,'0')+'T'+String(+m[4]%12+(m[6]==='PM'?12:0)).padStart(2,'0')+':'+m[5]+':00+05:30'
 else if(g)r[5]=g[3]+'-'+g[2].padStart(2,'0')+'-'+g[1].padStart(2,'0')+'T'+g[4]+':00'+r[5].slice(-6)
 else throw Error('No deadline')
 apply({ref:String(e.ref),row:r,revision:e.revision})
 }catch{e.lastCheckFailed=stamp;issues.push('Listing '+i)}
 }))
 await reviewContacts(es)
 const summary={at:stamp,checked:checked.size,added:es.length-before,active:es.filter(active).length,sources,issues,alerts}
 Object.assign(feed,{at:stamp,issues,coverage:{added:summary.added,buffered:es.filter(e=>active(e)&&until(e.row)>cutoff).length,target:220,floor:200}})
 state.alerts=[...alerts,...state.alerts].slice(0,100);state.summary=summary
 await write(b,'directory',state)
 return summary
}
