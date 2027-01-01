import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

const home='https://bhanpiyaparag-gif.github.io/launchpad/'
const directory=home+'opportunities/'
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const dateFormat=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
const style=`<style>body{margin:0;background:#faf8ef;color:#20231e;font:1rem/1.55 system-ui,sans-serif}main{max-width:43rem;margin:4vh auto;padding:1.5rem;overflow-wrap:anywhere}h1{font:normal clamp(2rem,5vw,3rem)/1.08 Georgia,serif}a{color:#ab341e}nav a:first-child{display:inline-block;background:#20231e;color:#fff;padding:.7rem 1rem;text-decoration:none;margin:0 1rem 1rem 0;border-radius:.3rem}ul{list-style:none;padding:0}li{padding:1rem 0;border-top:1px solid #deded3}li a{font:bold 1.2rem Georgia,serif}li small{display:block;margin-top:.3rem}</style>`

// The standalone HTML also needs this function without imports. test_share.cjs
// compares every generated path to the browser implementation.
export function opportunitySlug(ref){
 const key=String(ref)
 let hash=2166136261
 for(let i=0;i<key.length;i++)hash=Math.imul(hash^key.charCodeAt(i),16777619)
 const label=key.toLowerCase().replace(/^https?:\/\//,'').split('?')[0].replace(/[^a-z0-9]+/g,'-').slice(0,54).replace(/^-|-$/g,'')
 return (label||'listing')+'-'+(hash>>>0).toString(36)
}

function sourceLink(value){
 try{
  const u=new URL(value)
  if(u.protocol==='https:'&&!u.username&&!u.password)return `<a href="${esc(u.href)}" rel="noreferrer">View source ↗</a>`
 }catch{}
 return ''
}
function preview(entry,slug,canonical,open){
 const [title,org,kind,place,cost,iso,tags,focus,requirements,,source]=entry.row
 const app='../../?opportunity='+slug
 const name=esc(title)+' · '+esc(org)+' | Launchpad'
 const day=new Date(String(iso).slice(0,10)+'T12:00:00Z')
 const offset=String(iso).endsWith('Z')?'':String(iso).slice(-6)
 const when=Number.isNaN(+day)?'unconfirmed':dateFormat.format(day)+(iso.length===10?' (time unspecified)':' at '+iso.slice(11,16)+' UTC'+offset)
 const due=entry.paper?'Abstract or paper deadline':/Speaker call/.test(org)?'Speaker proposal deadline':'Deadline'
 const fee=cost==null?'Fee not listed':!cost?(kind?'Free registration':'Free to apply'):source?.includes('unstop.com/')?'₹'+cost:'US$'+cost.toLocaleString('en-US')+' off-site'
 const warning=open?'':'This opportunity may have closed. '
 const summary=esc(`${warning}${due} ${when}. ${org} · ${place}. ${focus}`)
 return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">${open?'':'<meta name="robots" content="noindex,follow">'}
<title>${name}</title>
<link rel="canonical" href="${canonical}">
<meta name="description" content="${summary}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Launchpad">
<meta property="og:url" content="${canonical}">
<meta property="og:title" content="${name}">
<meta property="og:description" content="${summary}">
<meta property="og:image" content="${home}icon-512.png">
<meta property="og:image:width" content="512">
<meta property="og:image:height" content="512">
<meta property="og:image:alt" content="Launchpad">
<meta name="twitter:card" content="summary">
${style}
</head><body><main>
<small>Launchpad · ${['Internship','Event','Conference'][kind]||'Opportunity'}</small>
<h1>${esc(title)}</h1>
<p><strong>${esc(org)}</strong> · ${esc(place)} · ${esc(fee)}</p>
<p>${warning}${due} <time datetime="${esc(iso)}">${esc(when)}</time></p>
<p>${esc(focus)}</p><p>${esc(requirements)}</p>
<p>Topics · ${esc(tags)}</p>
<nav><a href="${app}">Open in Launchpad</a>${sourceLink(source)}</nav>
</main><script>location.replace("${app}")</script></body></html>`
}

export function writeOpportunityPages(entries,out='public',now=Date.now()){
 const links=[home,directory],seen=new Set(),list=[]
 const folder=join(out,'opportunities')
 mkdirSync(folder,{recursive:true})
 for(const e of entries){
  const slug=opportunitySlug(e.ref),[title,org,,place,,iso]=e.row
  if(e.ref==null||!String(e.ref).trim()||seen.has(slug))throw Error('Missing or duplicate opportunity reference for '+slug)
  seen.add(slug)
  const dir=join(folder,slug),url=directory+slug+'/'
  const due=Date.parse(iso+(iso?.length===10?'T23:59:59Z':''))
  const open=!e.error&&due>now
  if(open){
   links.push(url)
   list.push({due,link:`<li><a href="./${slug}/">${esc(title)}</a><small>${esc(org)} · ${esc(place)} · Deadline ${esc(iso.slice(0,10))}</small></li>`})
  }
  mkdirSync(dir,{recursive:true})
  writeFileSync(join(dir,'index.html'),preview(e,slug,url,open))
 }
 writeFileSync(join(folder,'index.html'),`<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Open student internships, events and conferences | Launchpad</title>
<link rel="canonical" href="${directory}">
<meta name="description" content="Browse student opportunities by deadline, check requirements and open the official source for each listing.">
${style}</head><body><main><a href="../">← Launchpad</a><h1>Open opportunities</h1>
<p>Sorted by deadline at the last update. Check the official source before applying.</p>
<ul>${list.sort((a,b)=>a.due-b.due).map(x=>x.link).join('\n')}</ul></main></body></html>`)
 // A removed listing can still have a public link in someone's messages.
 // Only redirect recognised listing paths, never arbitrary request parameters.
 writeFileSync(join(out,'404.html'),`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,follow">
<meta name="referrer" content="no-referrer"><title>Page unavailable | Launchpad</title>
${style}<main><h1>Page unavailable</h1><a href="${home}">Browse open opportunities</a></main>
<script>const match=location.pathname.match(/^\\/launchpad\\/opportunities\\/([a-z0-9-]{1,62})(?:\\/(?:index\\.html)?)?$/)
if(match)location.replace('/launchpad/?opportunity='+match[1])</script></html>`)
 writeFileSync(join(out,'sitemap.xml'),`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${links.map(url=>'<url><loc>'+esc(url)+'</loc></url>').join('\n')}
</urlset>\n`)
}
