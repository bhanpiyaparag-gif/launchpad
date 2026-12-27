import http from 'node:http'
import fs from 'node:fs'
import {spawn} from 'node:child_process'
const server=http.createServer((req,res)=>{
 if(!req.url.endsWith('/model_q4.onnx'))return res.writeHead(404).end()
 res.writeHead(200,{'Access-Control-Allow-Origin':'*','Content-Length':786156820})
 fs.createReadStream(process.env.MODEL_DIR+'/onnx/model_q4.onnx').pipe(res)
}).listen(0,'127.0.0.1',()=>{
 const job=spawn('node',['inference.cjs'],{stdio:'inherit',env:{...process.env,PORT:String(server.address().port)}})
 job.on('exit',code=>{server.close();process.exitCode=code})
})
