import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp,copyFile,readFile,rm,stat,writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import type { Extract } from '../../src/admin/types.ts'
import { id, nextRequirement, now, save, state, uploads } from './store.ts'

const run = promisify(execFile)
const extractor = fileURLToPath(new URL('./extract.py',import.meta.url))
const bundled = resolve(homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3')
export const python = process.env.PROJECTVISTA_PYTHON ?? (existsSync(bundled) ? bundled : 'python3')
let working = false

export async function previewFile(type:string,file:string,section:'metadata'|'page'|'sheet',position:number) {
  const {stdout}=await run(python,[extractor,type,file,section,String(position)],{
    encoding:'buffer',timeout:10000,maxBuffer:8*1024*1024,
  })
  return stdout
}

let convertingWord = false
export async function previewWord(file:string) {
  if(convertingWord) return undefined
  convertingWord=true
  let scratch:string|undefined
  try {
    scratch=await mkdtemp(resolve(tmpdir(),'pv-word-'))
    const source=resolve(scratch,'preview.docx')
    await copyFile(file,source)
    const environment={...process.env}
    if(process.platform==='darwin'&&!environment.FONTCONFIG_FILE&&existsSync('/Library/Fonts/Arial Unicode.ttf')){
      const config=resolve(scratch,'fonts.conf')
      await writeFile(config,`<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">
        <fontconfig><dir>/Library/Fonts</dir><dir>/System/Library/Fonts</dir><cachedir>${scratch}/cache</cachedir></fontconfig>`)
      environment.FONTCONFIG_FILE=config
      environment.SAL_FONTPATH='/Library/Fonts'
    }
    await run(process.env.PROJECTVISTA_SOFFICE??'soffice',
      ['-env:UserInstallation='+pathToFileURL(resolve(scratch,'office')).href,'--headless',
        '--convert-to','pdf:writer_pdf_Export','--outdir',scratch,source],{timeout:20000,env:environment})
    const pdf=resolve(scratch,'preview.pdf')
    if((await stat(pdf)).size>30*1024*1024)throw new Error('Preview exceeds size limit')
    return await readFile(pdf)
  } finally {
    if(scratch) await rm(scratch,{recursive:true,force:true})
    convertingWord=false
  }
}

for (const project of state.projects) {
  for (const material of project.materials) if (material.status === 'running') material.status = 'pending'
}

export function completeTasks() {
  let changed = false
  for (const project of state.projects) {
    for (const task of project.tasks) {
      if (task.status !== 'running' || Date.now() - Date.parse(task.createdAt) < 1200) continue
      task.finishedAt = now()
      changed = true
      const materials = project.materials.filter(m=>task.materialIds.includes(m.id))
      const injectedFailure = materials.some(m=>m.extracts.some(e=>e.text.includes('模拟分析失败') &&
        !project.tasks.some(prior=>prior.id!==task.id && prior.status==='done' && prior.materialIds.includes(m.id))))
      if (!task.retryOf && injectedFailure) {
        task.status = 'failed'
        task.reason = '模拟服务首次处理失败，可重试。'
        continue
      }
      for (const material of materials) {
        for (const extract of material.extracts.slice(0,3)) {
          const key = material.id + ':' + extract.position
          const old = project.requirements.find(r => r.originKey === key)
          if (old) { task.results.push(old.id); continue }
          const excerpt = extract.text.replace(/^模拟分析失败[：:\s]*/,'').trim() || extract.text
          const title = excerpt.split(/[。！？；\n]/)[0].slice(0,28)
          const requirement = nextRequirement(project, {
            title, type:'业务规则', description:excerpt, source:'ai', status:'review',
            citations:[{materialId:material.id,...extract}], originKey:key,
          })
          task.results.push(requirement.id)
        }
      }
      task.status = 'done'
      project.updatedAt = now()
    }
  }
  if (changed) save()
}

export async function parseNext() {
  if (working) return
  const project = state.projects.find(p=>p.materials.some(m=>m.status==='pending'))
  const material = project?.materials.find(m=>m.status==='pending')
  if (!material || !project) return
  working = true
  material.status = 'running'
  save()
  try {
    const {stdout} = await run(python,[extractor,material.type,resolve(uploads,material.id)],{timeout:15000,maxBuffer:1024*1024})
    material.extracts = JSON.parse(stdout) as Extract[]
    material.status = 'parsed'
    delete material.reason
  } catch {
    material.status = 'failed'
    material.reason = '未能提取文本，文件可能损坏、受保护或仅含扫描图像。原件仍可下载。'
  } finally {
    project.updatedAt = now()
    working = false
    save()
  }
}

export function addQuestion(project: (typeof state.projects)[number], requirementId: string, title: string) {
  const question = {id:id(),requirementId,title,answer:'',resolved:false}
  project.questions.push(question)
  return question
}
