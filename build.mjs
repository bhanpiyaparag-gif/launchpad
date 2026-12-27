import {build} from 'esbuild'
import {readFileSync as read,writeFileSync as write,mkdirSync,copyFileSync as cp,existsSync} from 'node:fs'
const get=f=>read(f,'utf8')
for(let p of ['dist/server','dist/.openai','public'])mkdirSync(p,{recursive:true})
if(existsSync('.openai/hosting.json'))cp('.openai/hosting.json','dist/.openai/hosting.json')
await build({entryPoints:['studio.tsx'],bundle:true,minify:true,outfile:'public/studio.js'})
const assets={}
for(let f of ['index.html','ai.js','push.js','feed.js','studio.js','transformers.min.js']){
 if(f!=='studio.js')cp(f==='transformers.min.js'?'node_modules/@huggingface/transformers/dist/'+f:f,'public/'+f)
 if(f!=='feed.js')assets['/'+f]=get('public/'+f)
}
const seed=JSON.parse(get('feed.js').slice('window.receiveFeed('.length).split(');\n')[0])
const code='const assets='+JSON.stringify(assets)+',seed='+JSON.stringify(seed)+';\n'+get('directory.js')+'\n'+get('deadlines.js')+'\n'+get('api.js')
await build({stdin:{contents:code,resolveDir:process.cwd()},format:'esm',platform:'browser',bundle:true,outfile:'dist/server/index.js',target:'es2022'})
