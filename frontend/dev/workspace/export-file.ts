import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {python} from './jobs.ts'
export function buildFile(script:'warehouse_export.py'|'delivery_export.py', data:unknown, args:string[]=[]):Promise<Buffer> {
  return new Promise((resolve,reject)=>{
    const child=spawn(python,[fileURLToPath(new URL('./'+script,import.meta.url)),...args],{stdio:['pipe','pipe','ignore']})
    const output:Buffer[]=[]
    const timer=setTimeout(()=>child.kill(),10000)
    child.stdout.on('data',(chunk:Buffer)=>output.push(chunk))
    child.stdin.on('error',()=>{})
    child.once('error',error=>{clearTimeout(timer);reject(error)})
    child.once('close',code=>{
      clearTimeout(timer)
      if(code===0)resolve(Buffer.concat(output))
      else reject(new Error('导出文件生成失败。'))
    })
    child.stdin.end(JSON.stringify(data))
  })
}
