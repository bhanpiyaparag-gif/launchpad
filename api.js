import {buildPushPayload} from '@block65/webcrypto-web-push'
const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
const fail=(message,status=400)=>json({message},status)
const enc=v=>btoa(String.fromCharCode(...v)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
const dec=v=>Uint8Array.from(atob(v.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
// No identity, permissions or billing fields belong to a student workspace.
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype
const textField=v=>typeof v==='string'&&v.length<=200000
const timestamp=v=>Number.isSafeInteger(v)&&v>=0
const flag=v=>typeof v==='boolean'
const itemIndex=k=>/^(?:0|[1-9]\d{0,5})$/.test(k)
const validLead=v=>[0,1,3,7,14].includes(v)
const stringList=v=>Array.isArray(v)&&v.length<=100&&v.every(t=>typeof t==='string'&&t.length<=100)
function shape(fields,required=[]){
 return v=>plain(v)&&required.every(k=>Object.hasOwn(v,k))&&
  Object.keys(v).every(k=>Object.hasOwn(fields,k)&&fields[k](v[k]))
}
const dict=(key,value)=>v=>plain(v)&&Object.keys(v).every(k=>key(k)&&value(v[k]))
const tuple=(size,check)=>v=>Array.isArray(v)&&v.length===size&&v.every(x=>check(x))
const profileShape=shape(Object.fromEntries('name contact phone edu school degree major year skills project action result more'.split(' ').map(k=>[k,textField])))
const messageShape=shape({email:textField,subject:textField,body:textField,manual:flag},['subject','body'])
const packetShape=shape({
 key:Number.isSafeInteger,generated:tuple(2,textField),edits:tuple(2,x=>x===null||textField(x)),stale:tuple(2,flag)
},['key','generated','edits'])
const itemShape=shape({
 saved:flag,lead:validLead,checks:tuple(6,flag),pausedChecks:tuple(6,flag),
 notes:textField,essay:textField,resume:textField,why:textField,give:textField,brief:textField,
 packet:packetShape,outreach:messageShape,mailDrafts:dict(k=>k.length<=320&&/^[-.\w+]+@[\w.-]+$/.test(k),messageShape)
})
const alertShape=shape({at:timestamp,index:x=>timestamp(x)&&x<=999999,title:textField,body:textField,reminder:flag},['at','index','title','body'])
const deadlineShape=shape({seen:dict(itemIndex,textField),alerts:v=>Array.isArray(v)&&v.length<=60&&v.every(x=>alertShape(x))},['seen','alerts'])
const backupShape=shape({
 p:profileShape,tags:stringList,items:dict(itemIndex,itemShape),base:timestamp,rankProfile:flag,readAt:timestamp,localDeadlines:deadlineShape
},['p','items','tags'])
const watchShape=shape({base:timestamp,tags:stringList,saved:dict(itemIndex,validLead)},['tags','saved'])
const emailShape=shape({enabled:flag},['enabled'])
const pushShape=shape({
 endpoint:textField,expirationTime:t=>t===null||timestamp(t),
 keys:shape({auth:x=>typeof x==='string'&&/^[\w-]{22}(?:==)?$/.test(x),p256dh:x=>typeof x==='string'&&/^[\w-]{87}=?$/.test(x)},['auth','p256dh'])
},['endpoint','keys'])
const emptyShape=shape({})
const bodyLimits={'/api/backup':800000,'/api/watch':80000,'/api/push':4096,'/api/email':256,'/api/erase':128}
async function readLimitedJSON(req,limit){
 const length=req.headers.get('content-length')
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>limit))return {error:fail('Request too large',413)}
 if(!req.body)return {error:fail('Missing body')}
 const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true})
 let received=0,raw=''
 try{
  for(;;){
   const {value,done}=await reader.read()
   if(done)break
   received+=value.byteLength
   if(received>limit){
    reader.cancel().catch(()=>{})
    return {error:fail('Request too large',413)}
   }
   raw+=decoder.decode(value,{stream:true})
  }
  return {value:JSON.parse(raw+decoder.decode())}
 }catch{return {error:fail('Invalid JSON')}}
 finally{reader.releaseLock()}
}
async function vapid(b,origin){
 let keys=await read(b,'vapid',null)
 if(!keys){
  const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify'])
  const j=await crypto.subtle.exportKey('jwk',pair.privateKey)
  keys={privateKey:j.d,publicKey:enc([4,...dec(j.x),...dec(j.y)]),subject:origin}
  await b.put('vapid',JSON.stringify(keys),{onlyIf:{etagDoesNotMatch:'*'}})
  keys=await read(b,'vapid',keys)
 }
 return keys
}
function validPush(s){
 if(!pushShape(s)||s.endpoint.length>2200)return false
 try{
 const u=new URL(s.endpoint)
 return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&!u.hash&&['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'].includes(u.hostname)&&u.pathname.length>12
 }catch{return false}
}
async function push(s,keys,body,ttl=21600){
 if(!validPush(s))throw Error('Invalid subscription')
 const payload=await buildPushPayload({data:body,options:{ttl}},s,keys)
 return fetch(s.endpoint,{...payload,redirect:'error',signal:AbortSignal.timeout(5000)})
}
function calendarFile(feed,saved){
 const date=v=>new Date(v).toISOString().replace(/[-:]/g,'').slice(0,15)+'Z'
 const clean=t=>String(t).replace(/[\r\n]/g,' ').replace(/([\\,;])/g,'\\$1')
 let lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Launchpad//Deadline Calendar//EN','X-WR-CALNAME:Launchpad deadlines','X-PUBLISHED-TTL:PT6H']
 for(const [id,lead] of Object.entries(saved)){
 const e=feed.entries[id],r=e?.row
 if(!r||!lead||until(r)<Date.now())continue
 lines.push('BEGIN:VEVENT','UID:lp-'+id+'@launchpad','DTSTAMP:'+date(feed.at),'SEQUENCE:'+Math.floor(Date.parse(feed.at)/1000),r[5].length===10?'DTSTART;VALUE=DATE:'+r[5].replaceAll('-',''):'DTSTART:'+date(r[5]),'SUMMARY:'+clean(r[0]+' - '+r[1]),'URL:'+r[9],'BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:Application deadline','TRIGGER:-P'+lead+'D','END:VALARM','END:VEVENT')
 }
 return [...lines,'END:VCALENDAR',''].join('\r\n')
}
async function tick(b,origin,env){
 const last=await read(b,'lastCheck',0)
 // Fixed four-day windows keep late checks from skipping the next scheduled run.
 const period=4*86400000,first=Date.parse('2026-12-30T13:00:00Z')
 const due=first+Math.floor((Date.now()-first)/period)*period
 if(last && (Date.now()<first||last>=due))return
 const lock=await b.put('lease','1',{onlyIf:{etagDoesNotMatch:'*'},customMetadata:{start:String(Date.now())}})
 if(!lock){
 const obj=await b.head('lease')
 if(obj&&Date.now()-Number(obj.customMetadata.start)>900000)await b.delete('lease')
 return
 }
 try{
 const old=(await read(b,'directory',{feed:seed})).feed
 await refresh(b,[])
 const feed=(await read(b,'directory',{})).feed
 await write(b,'lastCheck',Date.now())
 let cursor
 do{
 const list=await b.list({prefix:'watch/',cursor,limit:50})
 for(const obj of list.objects){
 const w=await read(b,obj.key,null)
 if(!w)continue
 const updates=[]
 feed.entries.forEach((e,i)=>{
 const r=e.row,prior=old.entries[i]?.row
 if(until(r)<=Date.now())return
 const changed=prior&&Object.hasOwn(w.saved,i)&&JSON.stringify(prior)!==JSON.stringify(r)
 if(changed||(!prior&&w.tags.some(t=>matchTopic(r,t))))updates.push({at:Date.now(),index:i,title:r[0],body:(changed?'Saved listing changed':'New match')+' · '+r[5]})
 })
 const key=obj.key.replace('watch/','inbox/'),box=await read(b,key,{alerts:[]})
 if(!updates.length)continue
 box.alerts=[...updates,...box.alerts].slice(0,60)
 await write(b,key,box)
 const mail=await read(b,obj.key.replace('watch/','mail/'),null)
 if(mail&&env.RESEND_API_KEY&&env.MAIL_FROM)try{
 await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:env.MAIL_FROM,to:[mail],subject:'Your Launchpad updates',text:updates.slice(0,12).map(a=>a.title+' — '+a.body).join('\n')+'\nReview or disable alerts at '+origin}),signal:AbortSignal.timeout(6000)})
 }catch{}
 const s=await read(b,obj.key.replace('watch/','push/'),null)
 if(s)try{
 const res=await push(s,await vapid(b,origin),updates.length+' new Launchpad alerts. Open to review.')
 if([404,410].includes(res.status))await b.delete(obj.key.replace('watch/','push/'))
 }catch{}
 }
 cursor=list.truncated?list.cursor:null
 }while(cursor)
 }finally{await b.delete('lease')}
}
export default {async fetch(req,env,ctx){
 const b=env.BUCKET,u=new URL(req.url),path=u.pathname,uid=req.headers.get('oai-authenticated-user-id')
 // Authenticated identity is supplied by the Sites gateway, never by the body or URL.
 if((path==='/api/me'||Object.hasOwn(bodyLimits,path))&&u.search)return fail('Unsupported parameters')
 if(uid&&(uid.length>512||/[\s\/\\?#\x00-\x1f\x7f]/.test(uid)))return fail('Invalid session',401)
 if(req.method==='GET'){
 const file=path==='/'?'/index.html':path
 if(Object.hasOwn(assets,file))return new Response(assets[file],{headers:{'Content-Type':file.endsWith('.js')?'text/javascript; charset=utf-8':'text/html; charset=utf-8','Cache-Control':'no-cache','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"frame-ancestors 'self' https://chatgpt.com; object-src 'none'; base-uri 'self'"}})
 if(path==='/api/reminders')return json(await runDeadlines(b,u.origin,env))
 if(path==='/api/reminders/status'){
 const x=await read(b,'clock/status',{})
 return json({checkedAt:x.checkedAt||null,more:!!x.cursor})
 }
 if(path==='/feed.js'||path==='/api/check'){
 if(path==='/api/check')await tick(b,u.origin,env)
 else if(ctx)ctx.waitUntil(tick(b,u.origin,env).catch(()=>{}))
 const state=await read(b,'directory',{feed:seed})
 if(path==='/api/check')return json(state.summary||{at:state.feed.at})
 return new Response('window.receiveFeed('+JSON.stringify(state.feed)+');',{headers:{'Content-Type':'text/javascript','Cache-Control':'no-store'}})
 }
 if(/^\/calendar\/[a-f0-9-]{36}\.ics$/.test(path)){
 const token=path.slice(10,-4),id=await read(b,'calendar/'+token,null)
 const w=id&&await read(b,'watch/'+id,null)
 if(!w||token!==w.token)return fail('Missing',404)
 return new Response(calendarFile((await read(b,'directory',{feed:seed})).feed,w.saved),{headers:{'Content-Type':'text/calendar; charset=utf-8','Cache-Control':'no-store'}})
 }
 if(path==='/api/me'){
 if(!uid)return json({signed:false})
 const w=await read(b,'watch/'+uid,null)
 return json({signed:true,mailAvailable:!!(env.RESEND_API_KEY&&env.MAIL_FROM),emailOn:!!await b.head('mail/'+uid),email:req.headers.get('oai-authenticated-user-email'),token:w?.token,alerts:await deadlineInbox(b,uid),key:(await vapid(b,u.origin)).publicKey,push:!!await b.head('push/'+uid),backup:!!await b.head('backup/'+uid)})
 }
 if(path==='/api/backup'){
  if(!uid)return fail('Please sign in',401)
  const saved=await read(b,'backup/'+uid,null)
  if(saved!==null&&!backupShape(saved))return fail('Unrecognized backup format',422)
  return json(saved)
 }
 return fail('Missing',404)
 }
 if(!uid)return fail('Please sign in',401)
 if(req.method!=='POST'||req.headers.get('origin')!==u.origin||req.headers.get('content-type')!=='application/json')return fail('Denied',403)
 if(!Object.hasOwn(bodyLimits,path))return fail('Missing',404)
 const {value:v,error}=await readLimitedJSON(req,bodyLimits[path])
 if(error)return error
 if(path==='/api/backup'&&backupShape(v)){
 await write(b,'backup/'+uid,v);return json({ok:true})
 }
 const key='watch/'+uid,w=await read(b,key,{})
 if(path==='/api/watch'&&watchShape(v)){
 const directory=await read(b,'directory',{feed:seed})
 if(!Object.keys(v.saved).every(k=>Object.hasOwn(directory.feed.entries,k)))return fail('Unknown listing')
 const token=w.token||crypto.randomUUID()
 await write(b,key,{token,tags:v.tags,saved:v.saved});await write(b,'calendar/'+token,uid)
 return json({token})
 }
 if(path==='/api/push'&&validPush(v)){
 try{
 const res=await push(v,await vapid(b,u.origin),'Launchpad test · Alerts are connected.')
 if(!res.ok)return fail('Push service rejected the test',502)
 await write(b,'push/'+uid,v);return json({ok:true})
 }catch{return fail('Push service unavailable',502)}
 }
 if(path==='/api/email'&&emailShape(v)&&env.RESEND_API_KEY&&env.MAIL_FROM){
 const email=req.headers.get('oai-authenticated-user-email')
 if(!email||email.length>320||!/^[^\s@,;]+@[^\s@,;]+$/.test(email))return fail('Invalid session',401)
 if(v.enabled)await write(b,'mail/'+uid,email)
 else await b.delete('mail/'+uid)
 return json({ok:true})
 }
 if(path==='/api/erase'&&emptyShape(v)){
 await b.delete([key,'deadlines/'+uid,'mail/'+uid,'backup/'+uid,'push/'+uid,'inbox/'+uid,...(w.token?['calendar/'+w.token]:[])])
 return json({ok:true})
 }
 return fail('Invalid request')
}}
