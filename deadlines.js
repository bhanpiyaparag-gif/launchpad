// The clock reads one snapshot. It must never fetch a listing or update the directory.
// A separate per-account record prevents the four-day discovery run from overwriting it.
const HOUR=3600000
async function deadlineInbox(b,uid){
 const [other,box]=await Promise.all([read(b,'inbox/'+uid,{}),read(b,'deadlines/'+uid,{})])
 return [...(box.alerts||[]),...(other.alerts||[])].sort((a,b)=>b.at-a.at).slice(0,150)
}
async function accountDeadlines(b,uid,feed,origin,env,ts){
 const key='deadlines/'+uid
 const [w,previous]=await Promise.all([read(b,'watch/'+uid,null),read(b,key,null)])
 if(!w)return
 const old=previous||{alerts:[],reminded:(await read(b,'inbox/'+uid,{})).reminded||{}}
 const state={feed,reminded:old.reminded},fresh=[]
 reminders(state,w,fresh,ts)
 // A change of deadline, a cancellation or expiry invalidates any pending delivery.
 const pending=(old.pending||[]).filter(a=>state.reminded[a.index]===a.token)
 if(!fresh.length&&!old.pending?.length&&JSON.stringify(old.reminded)===JSON.stringify(state.reminded))return
 const [sub,mail]=await Promise.all([read(b,'push/'+uid,null),env.RESEND_API_KEY&&env.MAIL_FROM?read(b,'mail/'+uid,null):null])
 const linked=(await b.list({prefix:'linked/'+uid+'/',limit:1})).objects.length>0
 for(const a of fresh){
  if(linked||sub||mail)pending.push({...a,linked,token:state.reminded[a.index],push:!!sub,mail:!!mail})
 }
 const next={reminded:state.reminded,alerts:[...fresh,...old.alerts].slice(0,100),pending}
 // Record in-app delivery before contacting any optional provider.
 const current=await read(b,'watch/'+uid,null)
 if(current?.token!==w.token||JSON.stringify(current.saved)!==JSON.stringify(w.saved))return
 await write(b,key,next)
 if(!pending.length)return
 const byDate=(a,b)=>until(feed.entries[a.index].row)-until(feed.entries[b.index].row)
 const p=pending.filter(a=>a.push).sort(byDate)
 if(p.length&&sub){
  try{
   const seconds=Math.max(1,Math.min(86400,Math.floor((until(feed.entries[p[0].index].row)-Date.now())/1000)))
   const message=p.length===1?'One application deadline is approaching. Open Launchpad to review.':p.length+' application deadlines are approaching. Open Launchpad to review.'
   const response=await push(sub,await vapid(b,origin),message,seconds)
   if(response.ok||[404,410].includes(response.status)){
    p.forEach(a=>a.push=false)
    if(!response.ok&&(await read(b,'push/'+uid,null))?.endpoint===sub.endpoint)await b.delete('push/'+uid)
   }
  }catch{/* retry transient push failures on the next pass */}
 }
 const mobile=pending.filter(a=>a.linked).sort(byDate)
 if(mobile.length&&linked){
  const ttl=Math.max(1,Math.min(86400,Math.floor((until(feed.entries[mobile[0].index].row)-Date.now())/1000)))
  const message=mobile.length===1?'One application deadline is approaching. Open Launchpad to review.':mobile.length+' application deadlines are approaching.'
  if(await deliverDevices(b,uid,origin,message,ttl,'due-'+mobile[0].at))mobile.forEach(a=>a.linked=false)
 }
 const e=pending.filter(a=>a.mail).sort(byDate)
 if(e.length&&mail){
  try{
   const res=await fetch('https://api.resend.com/emails',{method:'POST',
    headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'deadlines-'+w.token+'-'+e[0].at+'-'+e[0].index},
    body:JSON.stringify({from:env.MAIL_FROM,to:[mail],subject:'Upcoming application deadlines',text:e.map(a=>a.title+' — '+a.body+'\n'+a.url).join('\n\n')+'\n\nReview reminders at '+origin}),signal:AbortSignal.timeout(5000)})
   if(res.ok)e.forEach(a=>a.mail=false)
  }catch{/* retry email independently */}
 }
 next.pending=pending.filter(a=>(a.linked&&linked)||(a.mail&&mail)||(a.push&&sub))
 if((await read(b,'watch/'+uid,null))?.token===w.token)await write(b,key,next)
 else await b.delete(key)
}
// Only health information is public. A limited batch can be resumed without
// exposing a storage cursor or accepting account identifiers from the caller.
async function runDeadlines(b,origin,env){
 const ts=Date.now(),lock='clock/lock',status='clock/status'
 const lease=await b.put(lock,'1',{onlyIf:{etagDoesNotMatch:'*'},customMetadata:{start:String(ts)}})
 if(!lease){
  const held=await b.head(lock)
  if(held&&ts-Number(held.customMetadata?.start)>180000)await b.delete(lock)
  return {busy:true,more:true}
 }
 try{
  const job=await read(b,status,{})
  if(!job.cursor&&job.checkedAt&&ts-Date.parse(job.checkedAt)<10*60000)return {checkedAt:job.checkedAt,more:false}
  const {feed}=await read(b,'directory',{feed:seed})
  const page=await b.list({prefix:'watch/',cursor:job.cursor||undefined,limit:10})
  let failed=false
  for(let i=0;i<page.objects.length;i+=3){
   const results=await Promise.allSettled(page.objects.slice(i,i+3).map(obj=>accountDeadlines(b,obj.key.slice(6),feed,origin,env,ts)))
   if(results.some(r=>r.status==='rejected'))failed=true
  }
  const incomplete=failed||job.failed
  if(page.truncated){
   await write(b,status,{cursor:page.cursor,failed:!!incomplete})
   return {more:true}
  }
  const checkedAt=new Date(ts).toISOString()
  await write(b,status,incomplete?{}:{checkedAt})
  return {checkedAt,more:false,failed:!!incomplete}
 }finally{await b.delete(lock)}
}
