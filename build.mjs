import {createHash} from 'node:crypto'
import {build} from 'esbuild'
import {readFileSync as read,writeFileSync as write,mkdirSync,copyFileSync as cp,existsSync} from 'node:fs'
import {writeOpportunityPages} from './opportunities.mjs'
const get=f=>read(f,'utf8')
for(let p of ['dist/server','dist/.openai','public'])mkdirSync(p,{recursive:true})
if(existsSync('.openai/hosting.json'))cp('.openai/hosting.json','dist/.openai/hosting.json')
await build({entryPoints:['studio.tsx'],bundle:true,minify:true,outfile:'public/studio.js'})
const assets={}
// Keep the source file usable offline. The published page only needs these
// local PDF libraries and fonts when a student opens or creates a document.
const expected=new Set(['pdfModule','pdfWorker','pdfWriter','fontKit','latoRegular','latoBold'])
const html=get('index.html').replace(/<script type="application\/octet-stream" id="(\w+)">([A-Za-z0-9+/=]+)<\/script>/g,(tag,id,body)=>{
 if(!expected.delete(id))return tag
 const digest=createHash('sha256').update(body).digest()
 const file=id+'-'+digest.toString('hex').slice(0,16)+'.txt'
 assets['/'+file]=body
 write('public/'+file,body)
 return '<script type="application/octet-stream" id="'+id+'" data-src="./'+file+'" data-integrity="sha256-'+digest.toString('base64')+'"></script>'
})
if(expected.size)throw new Error('Missing embedded document assets: '+Array.from(expected).join(', '))
assets['/index.html']=html
write('public/index.html',html)
for(let f of ['ai.js','push.js','feed.js','studio.js','transformers.min.js']){
 if(f!=='studio.js')cp(f==='transformers.min.js'?'node_modules/@huggingface/transformers/dist/'+f:f,'public/'+f)
 if(f!=='feed.js')assets['/'+f]=get('public/'+f)
}
const seed=JSON.parse(get('feed.js').trim().slice('window.receiveFeed('.length,-2))
// GitHub Pages serves these previews directly. Keep them out of the worker bundle.
cp('icon-512.png','public/icon-512.png')
writeOpportunityPages(seed.entries)
const code='const assets='+JSON.stringify(assets)+',seed='+JSON.stringify(seed)+';\n'+get('directory.js')+'\n'+get('deadlines.js')+'\n'+get('api.js')
await build({stdin:{contents:code,resolveDir:process.cwd()},format:'esm',platform:'browser',bundle:true,outfile:'dist/server/index.js',target:'es2022'})
