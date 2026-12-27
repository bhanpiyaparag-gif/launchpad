import React,{useState,useEffect,useRef} from 'react'
import {createRoot} from 'react-dom/client'
let worker:Worker|null=null
function Writer(){
 const field=dlg.querySelector('#mailBody,#pairEditor,#editor')
 const kind=field.id==='mailBody'?'email':field.id==='editor'?'essay':tab===3?'resume':'cover letter'
 const profile=[S.p.edu,S.p.skills,S.p.project,S.p.action,S.p.result,S.p.more,item(currentId).why,item(currentId).give].filter(Boolean).join('\n')
 const [status,msg]=useState(''),[result,set]=useState(''),[busy,lock]=useState(false)
 const [goal,prompt]=useState(''),[max,cap]=useState(220)
 const owner=useRef<Worker|null>(null)
 const previousPreview=useRef('')
 function stop(){
  if(owner.current){owner.current.terminate();worker=owner.current=null;set(previousPreview.current)}
  lock(false)
 }
 useEffect(()=>()=>{if(owner.current)stop()},[])
 async function write(){
 if(owner.current||busy||!Number.isInteger(max)||max<40||max>500)return
 const p=S.p,i=currentId,r=item(i),a=data[i],c=kind==='email'?contactFor(i):null
 if(!p.project&&!p.skills&&!p.more)return msg('Add your skills or a project to Student profile first.')
 const input={
  kind,words:max,title:a[0].slice(0,240),organization:a[1].slice(0,240),
  requirements:[a[7],a[8],r.brief].join(' ').slice(0,1150),
  student:profile.slice(0,2400),question:goal.slice(0,700),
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
 let text=d.result.replace(/\*\*/g,'')
 if(kind==='essay'&&p.action&&!text.toLowerCase().includes(p.action.toLowerCase().slice(0,30)))text=p.action.trim().replace(/([^.?!])$/,'$1.')+'\n\n'+text
 if(kind==='resume')text=[p.name,p.contact,p.phone,text].filter(Boolean).join('\n')
 set(text);msg('Check names, facts and requirements before using this draft.');lock(false);owner.current=null
 }}
 worker.postMessage(input)
 }catch{stop();msg('Could not start AI on this device.')}
 }
 const facts=(profile+' '+data[currentId].slice(0,9).join(' ')+' '+S.p.name+' '+S.p.contact+' '+S.p.phone).toLowerCase()
 const claims=Array.from(new Set(result.match(/\b(?:\d+(?:[.,]\d+)*%?|[A-Z]{2,}|[Aa]spiring [a-z]+|[A-Za-z]+ (?:degree|expert|engineer|specialist|scientist)|[Pp]articipant|[Ff]ellow|[Pp]revious|[Hh]oned|[Pp]articipated|[Ee]mployed|expertise|[Pp]assion for [a-z]+)\b/g)||[])).filter((x:string)=>!facts.includes(x.toLowerCase())).slice(0,12)
 let count=result.trim()?result.trim().split(/\s+/).length:0
 return <details><summary><strong>Write with AI</strong> · {kind}</summary>
 <p>Runs locally. The first use downloads Qwen 0.5B and its runtime from Hugging Face and jsDelivr. Allow about 820 MB and several minutes on desktop. Your profile stays on this device during writing.</p>
 <label>Prompt or instructions<input maxLength={700} value={goal} onChange={e=>prompt(e.target.value)} placeholder="Paste the question or describe the tone"/></label>
 <label>Word limit<input type="number" min="40" max="500" value={max} onChange={e=>cap(+e.target.value)}/></label>
 {busy?<button onClick={stop}>Cancel</button>:<button className="primary" disabled={!Number.isInteger(max)||max<40||max>500} onClick={write}>Generate {kind}</button>}
 <div role="status">{status}</div>
 {!!result&&<><label>AI preview · {count} words{count>max?' · shorten before use':''}<textarea readOnly={busy} value={result} onChange={e=>set(e.target.value)}/></label>
 <div className="proof"><strong>Compare with your profile</strong><p style={{whiteSpace:'pre-wrap'}}>{profile}</p>
 <strong>{claims.length?'Check these phrases against your records':'Check every claim, including education and experience'}</strong><p>{claims.join(' · ')}</p>
 <small>Automated checks can miss unsupported details. Follow the organiser’s AI policy.</small></div>
 <button disabled={busy||count>max||!Number.isInteger(max)||max<40||max>500} onClick={()=>{if(!confirm('Have you verified the claims and want to use this preview in the editor?'))return;field.value=result;field.dispatchEvent(new Event('input',{bubbles:true}));msg('Saved to the editor. Review before sending.')}}>Use this draft</button></>}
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
identify().then(()=>{previous=JSON.stringify(preferences())}).catch(()=>{bridgeState='Local alerts while this page is open. Export an .ics for a calendar alarm.';localDeadlines()})
function checkInbox(){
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
 {user&&!user.signed&&<><a href="/signin-with-chatgpt?return_to=/" target="_top">Sign in with ChatGPT</a><p>Optional for backups, calendar subscriptions and push alerts. Anyone can use the directory and AI writer without signing in.</p></>}
 {user?.signed&&<><strong>{user.email||'Signed in'}</strong>
 <h3>My workspace</h3>
 <p>Save a snapshot of your profile, notes, interests, applications and drafts. Restore it on another device before editing. Snapshots replace earlier copies.</p>
 <button className="primary" disabled={busy} onClick={()=>{if(!user.backup||confirm('Replace your previous cloud copy?'))run(async()=>{await api('backup',S);return 'Saved a private snapshot.'})}}>Save cloud copy</button>
 <button disabled={busy||!user.backup} onClick={()=>{if(confirm('Replace this browser’s workspace with your saved copy?'))run(async()=>{const v=await api('backup');if(!v?.p)throw Error('No backup found.');S=v;persist();interests();render();return 'Restored your workspace.'})}}>Restore copy</button>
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
