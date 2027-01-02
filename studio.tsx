import React,{useState,useEffect,useRef} from 'react'
import {createRoot} from 'react-dom/client'
let worker:Worker|null=null
const wordCount=(text:string)=>(text.match(/\S+/g)||[]).length
// Shorten generated previews only. A student can always inspect the untouched text.
function fitDraft(text:string,limit:number){
 const words=Array.from(text.matchAll(/\S+/g))
 if(words.length<=limit)return text
 const prefix=text.slice(0,words[limit].index).trimEnd()
 const boundaries=[...prefix.matchAll(/[.!?][”"’')\]]*(?=\s|$)|\n+/g)]
 const end=boundaries.at(-1)
 if(end){
  const complete=prefix.slice(0,end.index+end[0].length).trimEnd()
  if(wordCount(complete)>=Math.min(12,Math.floor(limit/3)))return complete
 }
 // For a run-on sentence, make the cut visible rather than inventing an ending.
 return prefix.replace(/[,;:–—-]+$/,'')+'…'
}
// Only filter high-confidence, unsupported biographical claims from generated
// essays. Manual edits never pass through this check. Keep the model output.
function essayPreview(text:string,student:string,p:typeof S.p,max:number){
 const facts=student.toLowerCase()
 const unsupported=/\b(?:\d+(?:[.,]\d+)*%?|(?:one|two|three|four|five|six|seven|eight|nine|ten) (?:years?|semesters?|months?)|degree(?: in [\p{L} -]+)?|bachelor['’]?s?|master['’]?s? degree|ph\.?d|graduated|enrolled|scholarship|employed|(?:worked|interned|studied|volunteered) (?:at|for|with) [\p{L}\d&-]+|attended [\p{L}\d&-]+|won (?:a|an|the))\b/giu
 const sentences=text.split(/(?<=[.!?])\s+|\n+/)
 const safe=sentences.filter(sentence=>!(sentence.match(unsupported)||[]).some(claim=>!facts.includes(claim.toLowerCase())))
 let preview=safe.length===sentences.length?text:safe.join(' ')
 const first=p.action?.trim().split(/(?<=[.!?])\s+|\n/)[0]||''
 const details=(first.toLowerCase().match(/[\p{L}]{5,}/gu)||[]).filter(w=>!['built','worked','using','developed','created','designed'].includes(w))
 const shown=fitDraft(preview,max).toLowerCase()
 if(/^I\s/i.test(first)&&wordCount(first)<=max*.4&&details.length&&!details.some(word=>shown.includes(word))){
  preview=(first.replace(/([^.!?])$/,'$1.')+' '+preview).trim()
 }
 const starter=[first,p.project,p.skills&&'My skills include '+p.skills,p.more].find(v=>v?.trim())?.trim()||student.trim()
 return {text:preview||starter.replace(/([^.!?])$/,'$1.'),warning:safe.length!==sentences.length,starter:!safe.length}
}
function Writer(){
 const field=dlg.querySelector('#mailBody,#pairEditor,#editor')
 const kind=field.id==='mailBody'?'email':field.id==='editor'?'essay':tab===3?'resume':'cover letter'
 const readProfile=()=>[S.p.edu,S.p.skills,S.p.project,S.p.action,S.p.result,S.p.more,item(currentId).why,item(currentId).give].filter(Boolean).join('\n')
 const profile=readProfile()
 const [status,msg]=useState(''),[result,set]=useState(''),[busy,lock]=useState(false)
 const [consent,allowDownload]=useState(!!worker)
 const [goal,prompt]=useState(''),[limit,cap]=useState('220'),[original,keep]=useState('')
 const max=Number(limit),valid=Number.isInteger(max)&&max>=40&&max<=500
 const owner=useRef<Worker|null>(null)
 const previousPreview=useRef(''),automatic=useRef('')
 function stop(){
  if(owner.current){owner.current.terminate();worker=owner.current=null;set(previousPreview.current)}
  lock(false)
 }
 useEffect(()=>()=>{if(owner.current)stop()},[])
 async function write(){
 if(owner.current||busy||!valid||!consent)return
 const p=S.p,i=currentId,r=item(i),a=data[i],c=kind==='email'?contactFor(i):null
 if(!p.project&&!p.skills&&!p.more)return msg('Add your skills or a project to Student profile first.')
 const input={
  kind,words:max,title:a[0].slice(0,240),organization:a[1].slice(0,240),
  requirements:[a[7],a[8],r.brief].join(' ').slice(0,1150),
  student:readProfile().slice(0,2400),question:goal.slice(0,700),
  recipient:(c?.name||'').slice(0,150),program:(c?.scope||'').slice(0,300)
 }
 previousPreview.current=result
 set('');msg('Loading Qwen on this device…');lock(true)
 try{
 worker??=new Worker('./ai.js',{type:'module'});owner.current=worker
 const active=worker
 worker.onerror=()=>{if(owner.current!==active)return;msg('AI unavailable on this device. Try a current desktop browser or use the template.');stop()}
 worker.onmessage=({data:d})=>{
 if(owner.current!==active)return
 if(d.error){msg(d.error);stop();return}
 if(d.progress)msg(d.progress)
 if(d.chunk)set(x=>x+d.chunk)
 if('result' in d){
 let text=String(d.result||'').replace(/\*\*/g,'').trim()
 if(!text){msg('The draft was empty. Try a shorter question or use the template.');stop();return}
 if(kind==='resume')text=[p.name,p.contact,p.phone,text].filter(Boolean).join('\n')
 const checked=kind==='essay'?essayPreview(text,input.student,p,max):{text,warning:false,starter:false}
 const preview=fitDraft(checked.text,max)
 automatic.current=preview;keep(text);set(preview)
 msg((checked.starter?'Unverified claims were set aside. Start with your profile or review the full draft. ':checked.warning?'Some claims could not be verified against your profile. ':'')+(preview!==checked.text?'Shortened to fit. Review the ending. ':'')+'Check names, facts and requirements before using this draft.');lock(false);owner.current=null
 }}
 worker.postMessage(input)
 }catch{stop();msg('Could not start AI on this device.')}
 }
 const facts=(profile+' '+data[currentId].slice(0,9).join(' ')+' '+S.p.name+' '+S.p.contact+' '+S.p.phone).toLowerCase()
 const claims=Array.from(new Set(result.match(/\b(?:\d+(?:[.,]\d+)*%?|[A-Z]{2,}|[Aa]spiring [a-z]+|[A-Za-z]+ (?:degree|expert|engineer|specialist|scientist)|[Pp]articipant|[Ff]ellow|[Pp]revious|[Hh]oned|[Pp]articipated|[Ee]mployed|expertise|[Pp]assion for [a-z]+)\b/g)||[])).filter((x:string)=>!facts.includes(x.toLowerCase())).slice(0,12)
 const count=wordCount(result),over=valid&&count>max
 function useDraft(){
  if(busy||!count||!field.isConnected)return
  if(field.value.trim()&&field.value!==result&&!confirm('Replace the current editor text with this draft?'))return
  field.value=result
  field.dispatchEvent(new Event('input',{bubbles:true}))
  msg(over?'Copied to the editor. Shorten it before submitting.':'Copied to the editor. Review before sending.')
  field.focus({preventScroll:true})
  field.scrollIntoView({block:'center',behavior:'instant'})
 }
 return <details><summary><strong>Write with AI</strong> · {kind}</summary>
 <p>Runs locally. The first use downloads Qwen 0.5B and its runtime from Hugging Face and jsDelivr. Allow about 820 MB and several minutes on desktop. Your profile stays on this device during writing.</p>
 <label><input type="checkbox" checked={consent} disabled={busy} onChange={e=>allowDownload(e.target.checked)}/> I agree to download about 820 MB if needed when I generate a draft.</label>
 <label>Prompt or instructions<input disabled={busy} maxLength={700} value={goal} onChange={e=>prompt(e.target.value)} placeholder="Paste the question or describe the tone"/></label>
 <label>Word limit<input disabled={busy} type="number" min="40" max="500" value={limit} onChange={e=>cap(e.target.value)}/></label>
 {!valid&&<p>Choose a whole number from 40 to 500 to generate a draft.</p>}
 {busy?<button onClick={()=>{stop();msg('Generation stopped.')}}>Cancel</button>:<button className="primary" disabled={!valid||!consent} onClick={write}>Generate {kind}</button>}
 <div role="status">{status}</div>
 {!!result&&<><label>AI preview · {count} words<textarea readOnly={busy} value={result} onChange={e=>set(e.target.value)}/></label>
 {!busy&&over&&<p role="status">{count-max} words over your limit. You can shorten this here or in the editor.</p>}
 <button className="primary" disabled={busy||!count} onClick={useDraft}>{busy?'Writing…':'Use this draft'}</button>
 {!busy&&over&&<button onClick={()=>{keep(result);automatic.current=fitDraft(result,max);set(automatic.current);msg('Shortened to fit. Review the ending and check names and facts.')}}>Fit to {max} words</button>}
 {!busy&&original&&result!==original&&<button onClick={()=>{
  if(result!==automatic.current&&!confirm('Restore the full draft and replace your preview edits?'))return
  set(original);msg('Full draft restored. Check names, facts and the word count.')
 }}>Show full draft</button>}
 <div className="proof"><strong>{claims.length?'Check these phrases against your records':'Check every claim, including education and experience'}</strong><p>{claims.join(' · ')}</p>
 <details><summary>Compare with your profile</summary><p style={{whiteSpace:'pre-wrap'}}>{profile}</p></details>
 <small>Automated checks can miss unsupported details. Follow the organiser’s AI policy.</small></div></>}
 </details>
}
let mounted,root
function mount(){
 const el=dlg.open&&dlg.querySelector('.writing')
 if(mounted===el)return
 root?.unmount();root=null;mounted=el
 if(el){root=createRoot(el);root.render(<Writer/>)}
}
new MutationObserver(mount).observe(dlg,{childList:true,attributes:true,attributeFilter:['open']})
mount()
const pagesHome='https://bhanpiyaparag-gif.github.io/launchpad/'
const cloudHome='https://launchpad-open.supplecypress128.chatgpt.site'
const onPages=location.origin+location.pathname.replace(/index\.html$/,'')===pagesHome
const requestLink=new URLSearchParams(location.search).get('connect')
const validKey=(x:string)=>/^[a-zA-Z0-9_-]{43}$/.test(x||'')
const encodeKey=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
async function connectPages(){
 const verifier=encodeKey(crypto.getRandomValues(new Uint8Array(32)))
 sessionStorage.setItem('lp-proof',verifier)
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))
 location.assign(cloudHome+'/?connect='+encodeKey(new Uint8Array(hash)))
}
function ApproveDevice(){
 const [account,setAccount]=useState(null),[note,msg]=useState('Checking sign-in…')
 useEffect(()=>{api('me').then(v=>{setAccount(v);msg('')}).catch(()=>msg('Sign-in unavailable. Please try again.'))},[])
 async function approve(){
  msg('Connecting…')
  try{
   const grant=await api('link',{challenge:requestLink})
   location.replace(pagesHome+'#connect='+grant.code)
  }catch(e){msg(e.message)}
 }
 return <div className="cloudBox">
  <p>Connect <strong>bhanpiyaparag-gif.github.io/launchpad</strong> to your Launchpad account on this personal browser for 30 days.</p>
  <p>This lets the app read and sync your profile, drafts, bookmarks and reminder settings. Only connect on a trusted device. You can revoke linked devices in Cloud &amp; alerts.</p>
  {account?.signed?<><p>{account.email||'Signed in'}</p><button className="primary" disabled={note==='Connecting…'} onClick={approve}>Connect this device</button></>:account&&<p><a href={'/signin-with-chatgpt?return_to='+encodeURIComponent('/?connect='+requestLink)} target="_top">Sign in with ChatGPT</a></p>}
  <p role="status">{note}</p><a href={pagesHome}>Cancel and return to Launchpad</a>
 </div>
}
if(location.origin===cloudHome&&validKey(requestLink)){
 dlg.innerHTML='<h2>Connect Launchpad</h2><div id="approve"></div>'
 createRoot(document.getElementById('approve')).render(<ApproveDevice/>)
 if(!dlg.open)dlg.showModal()
}

let me=null,previous='',timer,enabled=false
// GitHub Pages and guests also have a foreground reminder clock. It consumes
// already loaded dates only. No account or remote data lookup is needed.
function localDeadlines(){
 if(enabled)return
 const ts=Date.now()
 const old=S.localDeadlines||{seen:{},alerts:[]}
 const seen={},fresh=[]
 for(const [index,lead] of Object.entries(preferences().saved)){
  const row=data[index]
  if(!row||!lead||+deadline(+index)<=ts)continue
  const due=dayOnly(+index)?Date.parse(row[5]+'T00:00:00Z'):+deadline(+index)
  if(!Number.isFinite(due)||ts<due-Number(lead)*86400000)continue
  const key=row[5]+'@'+lead
  seen[index]=key
  if(old.seen[index]!==key)fresh.push({index:+index,title:row[0],body:'Deadline reminder · '+row[5],at:ts,reminder:true})
 }
 if(fresh.length||JSON.stringify(seen)!==JSON.stringify(old.seen)){
  S.localDeadlines={alerts:[...fresh,...old.alerts].slice(0,60),seen}
  persist()
 }
 alertList=[...(S.localDeadlines?.alerts||[]),...(me?.alerts||[])].sort((a,b)=>b.at-a.at)
 refreshAlertUI()
}
async function api(path:string,value?:unknown){
 const res=await fetch('./api/'+path,value===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)})
 if(!res.headers.get('Content-Type')?.includes('application/json'))throw Error('Cloud tools require the hosted edition. Your local drafts and AI editor still work here.')
 const v=await res.json()
 if(!res.ok)throw Error(v.message||'Please try again.')
 return v
}
async function identify(){
 me=await api('me')
 alertList=me.alerts||[]
 enabled=!!me.token&&localStorage.getItem('lp-watch')===me.token
 bridgeState=enabled?'Cloud reminders checked hourly · '+(me.push?'Push enabled':'Enable push for device notifications'):'Local reminders while this page is open. Sync in Cloud & alerts for hourly checks while closed.'
 if(!enabled)localDeadlines()
 refreshAlertUI()
}
if(!onPages)identify().then(()=>{previous=JSON.stringify(preferences())}).catch(()=>{bridgeState='Local alerts while this page is open. Export an .ics for a calendar alarm.';localDeadlines()})
function checkInbox(){
 if(onPages)return
 if(!enabled)localDeadlines()
 if(me?.signed)identify().catch(()=>{})
}
setInterval(checkInbox,300000)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkInbox()})
async function watch(){
 const state=preferences()
 const {token}=await api('watch',state)
 me.token=token;enabled=true;localStorage.setItem('lp-watch',token)
 previous=JSON.stringify(state);bridgeState='Cloud reminders checked hourly.';refreshAlertUI()
}
window.syncWatch=()=>{
 if(!enabled){localDeadlines();return}
 if(JSON.stringify(preferences())===previous)return
 clearTimeout(timer)
 timer=setTimeout(async()=>{try{await identify();if(enabled)await watch()}catch{bridgeState='Could not sync reminders. Open Cloud & alerts to retry.';refreshAlertUI()}},800)
}
async function subscribe(){
 if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))throw Error('Push unavailable here. Try a supported browser or install the app on your home screen.')
 if(await Notification.requestPermission()!=='granted')throw Error('Allow notifications in browser settings to connect.')
 await navigator.serviceWorker.register('./push.js')
 const reg=await navigator.serviceWorker.ready
 const sub=await reg.pushManager.getSubscription()||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:me.key})
 await api('push',sub.toJSON())
}
// The existing cloud API accepts only the original profile and application fields.
function cloudWorkspace({preferences,...workspace}){return workspace}
function Cloud(){
 const [note,msg]=useState('Checking connection…'),[user,update]=useState(null),[busy,lock]=useState(false)
 async function run(fn){
 lock(true);msg('Working…')
 try{const text=await fn();await identify();update({...me});msg(text)}
 catch(e){msg(e.message)}finally{lock(false)}
 }
 useEffect(()=>{run(async()=>'')},[])
 const link=user?.token?location.origin+'/calendar/'+user.token+'.ics':''
 return <div className="cloudBox">
 <p>Drafts and profile details stay in this browser until you choose to save a cloud copy. Use a personal device.</p>
 {user&&!user.signed&&<><a href={'/signin-with-chatgpt?return_to='+encodeURIComponent('/?account=1')} target="_top">Sign in with ChatGPT</a><p>Optional for backups, calendar subscriptions and push alerts. Anyone can use the directory and AI writer without signing in.</p></>}
 {user?.signed&&<><strong>{user.email||'Signed in'}</strong>
 <h3>My workspace</h3>
 <p>Save a snapshot of your profile, notes, interests, applications and drafts. Restore it on another device before editing. Snapshots replace earlier copies.</p>
 <button className="primary" disabled={busy} onClick={()=>{if(!user.backup||confirm('Replace your previous cloud copy?'))run(async()=>{await api('backup',cloudWorkspace(S));return 'Saved a private snapshot.'})}}>Save cloud copy</button>
 <button disabled={busy||!user.backup} onClick={()=>{if(confirm('Replace this browser’s workspace with your saved copy?'))run(async()=>{const v=await api('backup');if(!v?.p)throw Error('No backup found.');S={...v,preferences:S.preferences};persist();interests();render();return 'Restored your workspace.'})}}>Restore copy</button>
 <h3>Deadlines and new matches</h3>
 <p>Sync topic tags, saved listing IDs and reminder settings from this device. Listings refresh every four days. Synced reminders run hourly from the latest saved dates, even with this page closed. Select a lead time for each listing. Enable push or subscribe to your calendar for alerts outside the app.</p>
 <p><strong>{Object.values(preferences().saved).filter(Boolean).length} reminders enabled on this device</strong></p>
 <button disabled={busy} onClick={()=>run(async()=>{await watch();return 'Reminder settings synced.'})}>{enabled?'Sync now':'Sync reminders'}</button>
 {link&&<><label>Private calendar URL<input readOnly value={link} onFocus={e=>e.target.select()}/></label>
 <small>Anyone with this URL can see your reminder events. In Google Calendar choose Other calendars, From URL. Updates depend on your calendar provider’s refresh interval.</small><br/>
 <button onClick={()=>run(async()=>{await navigator.clipboard.writeText(link);return 'Calendar link copied.'})}>Copy URL</button>
 <button disabled={busy} onClick={()=>run(async()=>{await subscribe();return 'Test accepted by push service. Check this device for delivery.'})}>{user.push?'Reconnect and test push':'Enable and test push'}</button></>}
 <p><button disabled={busy} onClick={()=>{if(confirm('Delete the backup and alerts and revoke the calendar URL?'))run(async()=>{enabled=false;clearTimeout(timer);await api('erase',{});localStorage.removeItem('lp-watch');return 'Cloud data deleted.'})}}>Delete cloud data</button></p>
 {user.mailAvailable&&<button disabled={busy||!link} onClick={()=>run(async()=>{await api('email',{enabled:!user.emailOn});return user.emailOn?'Email alerts off.':'Email alerts enabled for your signed-in address.'})}>{user.emailOn?'Disable email alerts':'Enable email alerts'}</button>}
 <p><button disabled={busy} onClick={()=>{if(confirm('Disconnect all GitHub Pages devices and stop their push alerts?'))run(async()=>{await api('revoke',{});return 'GitHub Pages devices disconnected.'})}}>Revoke GitHub devices</button></p>
 <a target="_top" href="/signout-with-chatgpt?return_to=/" onClick={e=>{if(!confirm('Sign out and remove this browser’s workspace? Save a cloud copy first to keep your work.')){e.preventDefault();return}enabled=false;clearTimeout(timer);localStorage.removeItem('lp-watch');localStorage.removeItem('launchpadReal1')}}>Sign out and clear device</a></>}
 <p role="status">{note}</p>{!user&&!busy&&<p><a href="https://launchpad-open.supplecypress128.chatgpt.site/" target="_blank" rel="noopener">Open the hosted edition</a> · Browser data does not transfer between sites.</p>}
 <button disabled={busy} onClick={()=>{if(confirm('Remove all locally stored Launchpad drafts and profile details?')){localStorage.removeItem('lp-watch');localStorage.removeItem('launchpadReal1');location.reload()}}}>Clear local data</button>
 </div>
}
window.openCloud=()=>{
 dlg.innerHTML='<div class="row between"><h2>Cloud &amp; alerts</h2>'+closeBtn+'</div><div id="account"></div>'
 createRoot(document.querySelector('#account')).render(<Cloud/>)
 if(!dlg.open)dlg.showModal();dlg.scrollTop=0
}
// GitHub Pages runs the app, service worker and AI locally. Only the optional
// account service lives on the Site. Its login cookies never cross origins.
if(onPages&&unreadableWorkspace){
 bridgeState='Temporary session · Allow site storage to use cloud sync.'
 window.openCloud=()=>{
  dlg.innerHTML='<div class="row between"><h2>Cloud &amp; alerts</h2>'+closeBtn+'</div><p>Launchpad cannot read this browser’s saved data. Allow site storage and reload to reconnect. Export any drafts first.</p>'
  if(!dlg.open)dlg.showModal()
 }
 localDeadlines()
 setInterval(localDeadlines,60000)
}else if(onPages)startPagesCloud()
function startPagesCloud(){
 const storage=localStorage
 const deviceKey='launchpad-device-v1',syncKey='launchpad-sync-v1',feedKey='launchpad-directory-v1'
 function readSync(raw){
  try{
   const value=JSON.parse(raw||'null')
   return value&&typeof value==='object'&&Number.isSafeInteger(value.base)&&typeof value.dirty==='boolean'?value:null
  }catch{return null}
 }
 let device=storage.getItem(deviceKey)||'',snapshot=readSync(storage.getItem(syncKey))
 let server=null,ready=false,paused=false,conflict=false,busy=false,scheduled=0,notice='',status='',last=JSON.stringify(S),pending=null
 let redraw=()=>{},cloudRoot=null
 const button=document.querySelector('button[onclick="openCloud()"]')
 const update=()=>{
  bridgeState=status
  if(button){
   button.title=status
   button.textContent=conflict?'Review sync':paused?'Retry sync':'Cloud & alerts'
  }
  refreshAlertUI();redraw()
 }
 const setStatus=s=>{status=s;update()}
 const current=()=>JSON.stringify(S)
 const remember=rev=>{
  snapshot={rev,base:S.base,dirty:false}
  last=current()
  storage.setItem(syncKey,JSON.stringify(snapshot))
 }
 const hasWork=()=>Object.keys(S.items).length||S.tags.length||Object.values(S.p).some(Boolean)
 const staticReceive=window.receiveFeed
 window.receiveFeed=next=>{if(!device&&!storage.getItem(feedKey)){staticReceive(next);original=feed}}
 let original=feed
 function applyFeed(next){
  if(!next)return
  const ids=new Map(next.entries.map((e,i)=>[String(e.ref),i]))
  const map=i=>ids.get(String(feed.entries[i]?.ref))
  const items={}
  for(const [i,item] of Object.entries(S.items)){
   const j=map(i)
   if(j==null){
    if(!Object.keys(item).length)continue
    throw Error('A saved listing is missing from the cloud directory. Your work stays on this device.')
   }
   items[j]=item
  }
  if(device)storage.setItem(feedKey,JSON.stringify(next))
  feed=next;data=listings(feed);S.items=items
  // The cloud inbox supplies current indices and deduplicates reminders.
  storage.setItem('launchpadReal1',current())
 }
 try{
  const cache=storage.getItem(feedKey)
  if(cache){
   const next=JSON.parse(cache)
   if(!Array.isArray(next?.entries)||!next.entries.length||!next.entries.every(e=>Array.isArray(e?.row)&&e.row.length>=11))throw Error('Invalid directory')
   const rows=listings(next)
   feed=next;data=rows;render()
  }
 }catch{feed=original;data=listings(original);storage.removeItem(feedKey);render()}
 function forget(){
  device='';snapshot=null;ready=false;enabled=false;conflict=false;paused=false
  clearTimeout(scheduled)
  storage.removeItem(deviceKey);storage.removeItem(syncKey)
  server=null;alertList=[]
  try{applyFeed(original);storage.removeItem(feedKey)}catch{}
 }
 async function request(op,fields={},keepalive=false){
  const token=device
  const body=JSON.stringify({op,token,...fields})
  const res=await fetch(cloudHome+'/api/pages',{
   method:'POST',mode:'cors',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
   headers:{'Content-Type':'text/plain;charset=UTF-8'},body,
   keepalive:keepalive&&new Blob([body]).size<60000,signal:AbortSignal.timeout(25000)
  })
  if(token!==device||storage.getItem(deviceKey)!==(device||null))throw Error('This device changed. Reopen Launchpad.')
  const answer=await res.json()
  if(res.status===401&&op!=='exchange'){forget();throw Error('Your device link expired. Connect again to resume.')}
  if(!res.ok)throw Object.assign(Error(answer.message||'Unable to sync.'),{code:res.status})
  return answer
 }
 function refreshWorkspace(){
  interests();render();refreshAlertUI()
 }
 function applyWorkspace(value){
  if(!value?.p||!value.items)throw Error('Cloud copy unavailable.')
  const raw=JSON.stringify({...value,preferences:S.preferences})
  storage.setItem('launchpadReal1',raw)
  S=JSON.parse(raw);remember(server.rev);conflict=false;enabled=true;ready=true
  refreshWorkspace()
 }
 function syncSoon(delay=850){
  clearTimeout(scheduled)
  if(!ready||conflict||!device)return
  scheduled=setTimeout(()=>perform(()=>save()),delay)
 }
 window.syncWatch=()=>{
  if(!device){localDeadlines();return}
  // Record edits even while the initial revision check is offline or pending.
  if(!snapshot||current()===last)return
  if(!snapshot.dirty){snapshot.dirty=true;storage.setItem(syncKey,JSON.stringify(snapshot))}
  syncSoon()
 }
 function remindersFor(workspace){
  const saved={}
  for(const [id,item] of Object.entries(workspace.items))if(item.saved)saved[id]=item.lead||0
  return {tags:workspace.tags,saved}
 }
 function remindersDiffer(){
  if(!server?.workspace||!server.watch)return false
  const expected=remindersFor(server.workspace),active=server.watch
  return JSON.stringify([...expected.tags].sort())!==JSON.stringify([...active.tags].sort())||
   JSON.stringify(expected.saved)!==JSON.stringify(active.saved)
 }
 async function save(replace=false){
  if(!device||!server||conflict&&!replace)return
  if(!replace&&current()===last&&!snapshot?.dirty)return
  const raw=current(),value=cloudWorkspace(JSON.parse(raw))
  const refs=Object.fromEntries(Object.keys(value.items).map(i=>[i,String(feed.entries[i]?.ref)]))
  setStatus('Saving changes…')
  const result=await request('save',{workspace:value,refs,rev:replace?server.rev:snapshot.rev},true)
  server={...server,...result,workspace:value,watch:remindersFor(value)}
  conflict=false;enabled=true;ready=true;paused=false
  remember(result.rev);last=raw
  if(current()!==raw)window.syncWatch()
  setStatus('Synced · Deadline checks run hourly.')
 }
 function useRemote(){
  const cloud=server.workspace
  if(!cloud)throw Error('No cloud copy found.')
  const syncReminders=!server.calendar||!server.watch||remindersDiffer()
  applyWorkspace(cloud)
  if(syncReminders)return save(true)
  setStatus('Synced · Deadline checks run hourly.')
 }
 async function pull(force=false){
  if(!device)return
  const prev=server
  const state=await request('state',{rev:force||!prev?null:prev.rev,at:storage.getItem(feedKey)?feed.at:null})
  if(dlg.open&&!dlg.querySelector('#pagesCloud')&&(state.directory||state.changed)){pending=true;return}
  pending=false
  const dirty=snapshot?.dirty||current()!==last
  if(state.directory){
   applyFeed(state.directory)
   if(!dlg.open||dlg.querySelector('#pagesCloud'))render()
  }
  server={...state,workspace:state.changed?state.workspace:prev?.workspace}
  alertList=state.alerts||[]
  paused=false
  if(conflict){update();return}
  const first=!snapshot||snapshot.base!==S.base
  const remoteChanged=!first&&snapshot.rev!==state.rev
  // The hosted app can update reminders independently of the backup revision.
  if(remindersDiffer()){
   conflict=true
   setStatus('Active reminders differ from the cloud copy. Review before replacing them.')
   return
  }
  if(first||remoteChanged){
   if(server.workspace&&((!dirty&&(!first||!hasWork()))||JSON.stringify(server.workspace)===JSON.stringify(cloudWorkspace(S)))){
    return useRemote()
   }
   if(!server.workspace&&first&&!state.watch){await save(true);return}
   if(!server.workspace&&state.watch&&first&&!dirty&&!hasWork()){
    S.tags=state.watch.tags
    for(const [k,lead] of Object.entries(state.watch.saved))S.items[k]={saved:true,lead}
    refreshWorkspace();await save(true);return
   }
   conflict=true
   setStatus('Changes are paused. Choose which workspace to keep.')
   return
  }
  enabled=true;ready=true
  if(dirty){await save();return}
  if(server.workspace&&(!server.calendar||!server.watch))return save(true)
  remember(state.rev)
  setStatus('Synced · Deadline checks run hourly.')
 }
 async function perform(fn){
  if(busy){if(snapshot?.dirty)syncSoon(1200);return}
  busy=true;notice='';update()
  try{await fn()}
  catch(e){
   if(e.code===409){
    conflict=true
    try{await pull(true)}catch{server=null;conflict=false;paused=true}
    setStatus('Another device made changes. Choose a copy in Cloud & alerts.')
   }else{
    paused=!!device
    setStatus(e instanceof TypeError||e.name==='TimeoutError'?'Connection interrupted. Local work is safe. Retry when online.':e.message)
   }
  }finally{busy=false;update()}
 }
 const refresh=()=>{if(device&&!busy&&!document.hidden&&!conflict)perform(()=>pull());else if(!device)localDeadlines()}
 window.addEventListener('online',refresh)
 document.addEventListener('visibilitychange',()=>{
  if(!document.hidden)refresh()
  else if(snapshot?.dirty&&!busy&&!conflict&&ready)perform(()=>save())
 })
 window.addEventListener('pagehide',()=>{if(ready&&snapshot?.dirty&&!busy&&!conflict)perform(()=>save())})
 window.addEventListener('storage',e=>{
  if(e.key===deviceKey&&e.newValue!==device){device='';ready=false;location.reload()}
  if(e.key===syncKey&&e.newValue){
   const next=readSync(e.newValue)
   if(!next)return
   snapshot=next
   if(!snapshot.dirty)last=current()
  }
 })
 dlg.addEventListener('close',()=>{redraw=()=>{};if(pending)refresh()})
 setInterval(refresh,60000)
 async function pushTest(){
  if(!isSecureContext||!('serviceWorker' in navigator)||!('Notification' in window)||!('PushManager' in window))
   throw Error('Use a push-compatible browser. On iPhone, add Launchpad to your Home Screen and open it there.')
  if(await Notification.requestPermission()!=='granted')throw Error('Notifications are off. Allow them for this site in browser settings.')
  await navigator.serviceWorker.register('./push.js',{scope:'./'})
  const worker=await navigator.serviceWorker.ready
  const sub=await worker.pushManager.getSubscription()||await worker.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:server.key})
  await request('push',{sub:sub.toJSON()})
  server.push=true;notice='The push service accepted the test. Check this device for delivery.'
 }
 function Dashboard(){
  const [,set]=useState(0)
  useEffect(()=>{redraw=()=>set(n=>n+1);return()=>{redraw=()=>{}}},[])
  const calendar=server?.calendar?cloudHome+'/calendar/'+server.calendar+'.ics':''
  const webcal=calendar.replace('https:','webcal:')
  const done=fn=>()=>perform(fn)
  return <div className="cloudBox">
   <p role="status">{notice||status}</p>
   {!device?<><h3>Take your workspace with you</h3>
    <p>Connect with ChatGPT to sync this browser’s profile, drafts, applications and reminder settings for 30 days. Use a personal browser. Resume files stay on your device.</p>
    <button className="primary" disabled={busy} onClick={done(connectPages)}>Connect cloud</button>
    <p>Without sync, alerts appear while Launchpad is open. You can still export calendar alarms.</p></>:
    <>
     {conflict&&server?<><h3>Choose your workspace</h3>
      <p>Keep this device’s work or load your cloud copy. This replaces the other copy, including its reminder settings.</p>
      {!server.workspace&&<p>Reminder settings from an earlier session are already on this account. Keep this device to replace them, or disconnect to leave them unchanged.</p>}
      {remindersDiffer()&&<p>Active reminders may be newer than the backup. Either choice replaces them. Disconnect to leave them unchanged.</p>}
      {server.workspace&&<button disabled={busy} onClick={done(()=>{if(confirm('Replace this browser’s work and the account’s active reminders with the cloud copy?'))return useRemote()})}>Use cloud copy</button>}
      <button disabled={busy} onClick={done(()=>{if(confirm('Use this device and overwrite the cloud copy and reminder settings?'))return save(true)})}>Keep this device’s copy</button></>:
      <button disabled={busy} onClick={done(()=>pull(true))}>{paused?'Retry connection':'Sync now'}</button>}
     {calendar&&!conflict&&<>
      <h3>Background notifications</h3>
      <p>Get new matches, saved updates and due dates on this device. Pick a reminder time in each listing. On iPhone, install Launchpad on your Home Screen first.</p>
      <button className="primary" disabled={busy} onClick={done(pushTest)}>{server.push?'Send test notification':'Enable & test notifications'}</button>
      {server.push&&<button disabled={busy} onClick={done(async()=>{await request('unpush');server.push=false;notice='Device notifications disabled.'})}>Turn off push</button>}
      <h3>Calendar subscription</h3>
      <p>{Object.values(preferences().saved).filter(Boolean).length} active reminders. Subscribe once. Your calendar checks for new dates and removals on its own schedule.</p>
      <p><a href={webcal}>Subscribe in calendar app</a> · <a href={'https://calendar.google.com/calendar/render?cid='+encodeURIComponent(webcal)} rel="noopener noreferrer" target="_blank">Google Calendar</a></p>
      <label>Private subscription URL<input readOnly value={calendar} onFocus={e=>e.target.select()}/></label>
      <small>Anyone with this link can read your reminder events. Add it by URL, not by importing a file. Some calendars need their own alert settings.</small>
      <p><button onClick={done(async()=>{await navigator.clipboard.writeText(calendar);notice='Subscription URL copied.'})}>Copy calendar URL</button></p>
     </>}
     <button disabled={busy} onClick={done(async()=>{if(!confirm('Disconnect this browser and stop its push alerts? Your cloud and local copies will remain.'))return;await request('disconnect');forget();location.reload()})}>Disconnect device</button>
     <p><a href={cloudHome+'/?account=1'} target="_blank" rel="noopener noreferrer">Manage linked devices and cloud data</a></p>
    </>}
   <button disabled={busy} onClick={done(async()=>{
    if(!confirm('Clear this browser’s local Launchpad workspace? Cloud copies stay available.'))return
    let failed=false
    if(device)try{await request('disconnect')}catch{failed=true}
    forget();storage.removeItem('launchpadReal1');storage.removeItem(feedKey)
    if(failed)alert('Local data cleared. The device link may still be active. To stop push alerts, open the hosted app when online and choose Revoke GitHub devices in Cloud & alerts.')
    location.reload()
   })}>Clear local data</button>
  </div>
 }
 window.openCloud=()=>{
  cloudRoot?.unmount()
  dlg.innerHTML='<div class="row between"><h2>Cloud &amp; alerts</h2>'+closeBtn+'</div><div id="pagesCloud"></div>'
  cloudRoot=createRoot(document.querySelector('#pagesCloud'));cloudRoot.render(<Dashboard/>)
  if(!dlg.open)dlg.showModal()
  dlg.scrollTop=0
 }
 const code=new URLSearchParams(location.hash.slice(1)).get('connect')
 if(code){
  history.replaceState(null,'',location.pathname)
  const verifier=sessionStorage.getItem('lp-proof')
  sessionStorage.removeItem('lp-proof')
  setStatus('Connecting your device…')
  window.openCloud()
  perform(async()=>{
   if(!validKey(code)||!validKey(verifier))throw Error('Start the connection again from this browser.')
   const result=await request('exchange',{code,verifier})
   device=result.token;storage.setItem(deviceKey,device)
   snapshot=null;storage.removeItem(syncKey)
   await pull(true)
  })
 }else if(device){setStatus('Checking cloud workspace…');refresh()}
 else{setStatus('Local reminders while Launchpad is open.');localDeadlines()}
}
if(location.origin===cloudHome&&location.search==='?account=1')window.openCloud()
