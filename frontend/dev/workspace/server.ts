import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createReadStream, existsSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { loginFields, registrationFields, type AuthErrors } from '../../src/auth/contract.ts'
import { authMessages } from '../../src/auth/messages.ts'
import { identityMatches, normalizeEmail, normalizePhone, validateField } from '../../src/auth/validation.ts'
import {projectDefaults,projectTypes,projectStages,projectStatuses} from '../../src/admin/project-fields.ts'
import type { Material, Person, PlatformRole, Project, ProjectRole, Requirement, Task, User } from '../../src/admin/types.ts'
import { addQuestion, completeTasks, parseNext, previewFile, previewWord, python } from './jobs.ts'
import { id, matchesPassword, nextRequirement, now, passwordHash, save, state, uploads, userPublic } from './store.ts'
import { DeliveryError, isOfficeExport, officeFile, readDelivery, writeDelivery } from './delivery.ts'
import { DesignError, changeDesign, checkedExport, createDesign, getDesign, listDesigns, workbook } from './warehouse.ts'

const port = Number(process.env.PROJECTVISTA_API_PORT ?? 3101)
const sessions = new Map<string,{userId:string; expires:number}>()
const sessionAge = 8 * 60 * 60
const fileMime: Record<string,string> = {
  PDF: 'application/pdf',
  DOCX: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  XLSX: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}
if (['daily-doc','daily-sheet','daily-pdf','demo-word-layout'].some(name=>!existsSync(resolve(uploads,name)))) {
  const example = fileURLToPath(new URL('./fixtures.py',import.meta.url))
  const result = spawnSync(python,[example,uploads],{encoding:'utf8',timeout:15000})
  if (result.status !== 0) process.stderr.write('示例原件生成失败，请检查 PROJECTVISTA_PYTHON。\n')
}

class HttpError extends Error {
  status: number
  errors?: Record<string,string>
  constructor(status: number,message: string,errors?: Record<string,string>) {
    super(message)
    this.status=status
    this.errors=errors
  }
}
function reject(status: number, message: string, errors?: Record<string,string>): never { throw new HttpError(status,message,errors) }
type Body = Record<string,unknown>
const string = (body: Body,key: string) => typeof body[key]==='string' ? body[key] : ''
const trimmed = (body: Body,key: string) => string(body,key).trim()
const list = (value: unknown): string[] => Array.isArray(value) ? [...new Set(value.filter((item): item is string=>typeof item==='string'))] : []
const user = (userId: string) => state.users.find(u=>u.id===userId)
const person = (u: User): Person => ({id:u.id,name:u.name,account:u.account})
const membership = (project: Project,u: User) => project.members.find(m=>m.userId===u.id)?.role
const ownerName = (p: Project) => user(p.ownerId)?.name ?? '—'
const touch = (p: Project) => { p.updatedAt=now(); save() }

async function read(request: IncomingMessage): Promise<Body> {
  if (!/^application\/json(?:;|$)/i.test(request.headers['content-type'] ?? '')) reject(415,'请提交 JSON 请求。')
  let raw = ''
  request.setEncoding('utf8')
  for await (const chunk of request) {
    raw += chunk
    if (raw.length > 15*1024*1024) reject(413,'文件最大为 10 MB。')
  }
  let body: unknown
  try { body=JSON.parse(raw) } catch { reject(400,'请求格式无效。') }
  if (!body || typeof body !== 'object' || Array.isArray(body)) reject(400,'请求格式无效。')
  return body as Body
}
function json(response: ServerResponse, code: number, payload: unknown) {
  response.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'})
  response.end(JSON.stringify(payload))
}
function token(request: IncomingMessage) {
  return request.headers.cookie?.match(/(?:^|;\s*)pv_session=([a-f0-9-]+)(?:;|$)/)?.[1] ?? ''
}
function viewer(request: IncomingMessage) {
  const key = token(request)
  const session = sessions.get(key)
  if (!session || session.expires <= Date.now()) {
    sessions.delete(key)
    return undefined
  }
  const active = user(session.userId)
  return active?.enabled ? active : undefined
}
function closeSessions(userId: string) {
  for (const [key,value] of sessions) if (value.userId === userId) sessions.delete(key)
}
function requireRole(role: ProjectRole, level: 'owner'|'edit') {
  if (role === 'viewer' || (level === 'owner' && role !== 'owner')) reject(403,'你没有执行此项目操作的权限。')
}
const authText=authMessages['zh-CN']
const identityTaken=(value:string, except?:string)=>state.users.some(u=>u.id!==except && identityMatches(u,value))

function passwordValid(password: string) {
  const error=validateField('password',{account:'',name:'',email:'',password,confirmation:''},'register')
  if (error) reject(422,authText[error],{password:authText[error]})
}
function userIdentity(body: Body, except?: string) {
  const account=normalizeEmail(string(body,'account'))
  const email=normalizeEmail(string(body,'email'))
  const name=trimmed(body,'name')
  const phone=normalizePhone(string(body,'phone'))
  const previous=except?user(except):undefined
  const department=trimmed(body,'department')
  const role = string(body,'role')
  if (role !== 'admin' && role !== 'user') reject(422,'请选择平台角色。')
  const values={account,name,email,phone,password:string(body,'password'),confirmation:string(body,'confirmation')}
  const fields=except ? ['account','name','email','phone'] as const : ['account','name','email','phone','password'] as const
  const errors:Record<string,string>={}
  for (const field of fields) {
    const unchanged=field==='name' && previous?.name.trim()===name || field==='phone' && previous?.phone===phone
    const error=unchanged?undefined:validateField(field,values,'register')
    if (error) errors[field]=authText[error]
  }
  if (!errors.account && !/^[\p{L}\p{N}][\p{L}\p{N}._+@-]{1,63}$/u.test(account) && account!==email) {
    errors.account='账号须为 2–64 个字符，并以字母或数字开头。'
  }
  if (Object.keys(errors).length) reject(422,'请检查标出的字段。',errors)
  if (identityTaken(phone,except)) errors.phone=authText.duplicatePhone
  if (identityTaken(email,except)) errors.email=authText.duplicateEmail
  if (account==='demo' || account==='network-error' || identityTaken(account,except)) errors.account='账号已被使用。'
  if (Object.keys(errors).length) reject(409,'请检查标出的字段。',errors)
  return {account,email,name:previous?.name.trim()===name?previous.name:name,phone,phoneGenerated:!!previous?.phoneGenerated&&previous.phone===phone,department,role: role as PlatformRole}
}
function protectAdmin(target: User, current: User, remainsAdmin: boolean) {
  if (target.id===current.id && !remainsAdmin) reject(409,'不能停用或降级当前管理员。')
  if (target.enabled && target.role==='admin' && !remainsAdmin &&
      state.users.filter(u=>u.enabled && u.role==='admin').length<=1) reject(409,'必须保留至少一个已启用的管理员。')
}
function audit(actor: User, action: string, target: string, result = '成功') {
  state.audit.unshift({id:id(),actor:actor.name,action,target,at:now(),result})
  save()
}

async function authenticate(request: IncomingMessage,response: ServerResponse, mode: 'login'|'register') {
  const data = await read(request)
  const values = { account:string(data,'account'), name:string(data,'name'),email:string(data,'email'),phone:normalizePhone(string(data,'phone')),
    password:string(data,'password'),confirmation:string(data,'confirmation') }
  const errors:AuthErrors={}
  for (const field of mode==='login'?loginFields:registrationFields) {
    const invalid=validateField(field,values,mode)
    if (invalid) errors[field]=invalid
  }
  if (Object.keys(errors).length) return json(response,422,{success:false,code:'validation',errors})
  await delay(350)
  if (mode==='register') {
    const email=normalizeEmail(values.email)
    if (email==='network-error@projectvista.test') return json(response,503,{success:false,code:'request_failed'})
    if (identityTaken(email)) return json(response,409,{success:false,code:'email_taken'})
    if (identityTaken(values.phone)) return json(response,422,{success:false,code:'validation',errors:{phone:'duplicatePhone'}})
    state.users.push({id:id(),name:values.name.trim(),account:email,email,phone:values.phone,phoneGenerated:false,department:'',role:'user',enabled:true,createdAt:now(),...passwordHash(values.password)})
    save()
    return json(response,201,{success:true})
  }
  const account=normalizeEmail(values.account)
  if (account==='network-error') return json(response,503,{success:false,code:'request_failed'})
  const entry=state.users.find(u=>identityMatches(u,account) || (account==='demo' && u.id==='zhouning'))
  if (!entry?.enabled || !matchesPassword(values.password,entry)) return json(response,401,{success:false,code:'invalid_credentials'})
  sessions.delete(token(request))
  const key=id()
  sessions.set(key,{userId:entry.id,expires:Date.now()+sessionAge*1000})
  response.setHeader('Set-Cookie','pv_session='+key+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+sessionAge)
  return json(response,200,{success:true})
}

function addTask(project: Project,materialIds:string[], previous?:Task) {
  if (!materialIds.length || materialIds.some(mid=>!project.materials.some(m=>m.id===mid && m.status==='parsed'))) {
    reject(422,'仅可分析已经解析的资料。')
  }
  const key=[...materialIds].sort().join(',')
  const existing=project.tasks.find(t=>t.status==='running' && [...t.materialIds].sort().join(',')===key)
  if (existing) return existing
  const task:Task={id:id(),materialIds,status:'running',createdAt:now(), results:[],retryOf:previous?.id}
  project.tasks.unshift(task)
  touch(project)
  return task
}

function projectFields(body:Body, previous:Pick<Project,'type'|'stage'|'status'>=projectDefaults) {
  const values={type:body.type??previous.type??projectDefaults.type, stage:body.stage??previous.stage??projectDefaults.stage,
    status:body.status??previous.status??projectDefaults.status}
  if (!projectTypes.some(value=>value===values.type) || !projectStages.some(value=>value===values.stage) ||
      !projectStatuses.some(value=>value===values.status)) reject(422,'项目分类无效。')
  return {type:String(values.type),stage:String(values.stage),status:String(values.status)}
}

function projectAction(project: Project,role: ProjectRole,actor:User,section:string, item:string, action:string, body:Body) {
  if (section==='info') {
    requireRole(role,'owner')
    const name=trimmed(body,'name')
    if (!name) reject(422,'项目名称必填。')
    Object.assign(project,{...projectFields(body,project),name,customer:trimmed(body,'customer'),description:trimmed(body,'description')})
  } else if (section==='members') {
    requireRole(role,'owner')
    const target=user(item || trimmed(body,'userId'))
    if (!target) reject(404,'账号不存在。')
    const entry=project.members.find(m=>m.userId===target.id)
    if (entry?.role==='owner' || target.id===actor.id) reject(409,'不能移除或降级负责人。')
    if (action==='remove') {
      if (!entry) reject(404,'成员不存在。')
      project.members=project.members.filter(m=>m.userId!==target.id)
    } else {
      const next=string(body,'role')
      if (next!=='editor' && next!=='viewer') reject(422,'请选择编辑成员或查看成员。')
      if (item) {
        if (!entry) reject(404,'成员不存在。')
        entry.role=next
      } else {
        if (entry || !target.enabled) reject(409,'只能添加已启用且尚未加入的账号。')
        project.members.push({userId:target.id,role:next,joinedAt:now()})
      }
    }
  } else if (section==='materials') {
    requireRole(role,'edit')
    if (item) {
      const material=project.materials.find(m=>m.id===item)
      if (!material || action!=='retry' || material.status!=='failed' || !material.file) reject(422,'该资料无法重新解析。')
      material.status='pending'
      delete material.reason
    } else {
      const name=trimmed(body,'name').split(/[\\/]/).at(-1) ?? ''
      if (!name) reject(422,'请输入资料名称。')
      const type = string(body,'type')
      const material:Material={id:id(),name,type:'文字',uploadedBy:actor.name,uploadedAt:now(),status:'parsed',extracts:[]}
      if (type==='文字') {
        const text=string(body,'text')
        if (!text.trim()) reject(422,'请输入资料正文。')
        material.text=text
        material.extracts=text.trim().split(/\n\s*\n/).slice(0,100).map((part,i)=>({position:'第 '+(i+1)+' 段',text:part}))
      } else {
        const extension=name.split('.').at(-1)?.toUpperCase()
        if (!(extension==='DOCX'||extension==='XLSX'||extension==='PDF')) reject(422,'请上传 DOCX、XLSX 或 PDF。')
        const content=Buffer.from(string(body,'content'),'base64')
        if (!content.length || content.length>10*1024*1024) reject(422,'文件必须非空，且不超过 10 MB。')
        writeFileSync(resolve(uploads,material.id),content,{mode:0o600})
        Object.assign(material,{type:extension,status:'pending',file:true})
      }
      project.materials.unshift(material)
      touch(project)
      return material
    }
  } else if (section==='tasks') {
    requireRole(role,'edit')
    const previous=item?project.tasks.find(t=>t.id===item && t.status==='failed'):undefined
    if (item && !previous) reject(422,'仅失败任务可以重试。')
    return addTask(project,previous?.materialIds ?? list(body.materialIds),previous)
  } else if (section==='confirm') {
    requireRole(role,'owner')
    const confirmed:string[]=[], skipped:{code:string;reason:string}[]=[]
    const requested=new Set(list(body.ids))
    for (const requirement of project.requirements.filter(r=>requested.has(r.id))) {
      if (project.questions.some(q=>q.requirementId===requirement.id && !q.resolved)) {
        requirement.status='clarify'
        skipped.push({code:requirement.code,reason:'仍有关联问题待解决'})
      } else {
        requirement.status='confirmed'
        requirement.updatedAt=now()
        confirmed.push(requirement.id)
      }
    }
    touch(project)
    return {confirmed,skipped}
  } else if (section==='requirements') {
    requireRole(role,'edit')
    const title=trimmed(body,'title'),type=trimmed(body,'type'),description=trimmed(body,'description')
    if (!title || !type || !description) reject(422,'请填写需求名称、类型和业务描述。')
    let row:Requirement
    if (item) {
      const saved=project.requirements.find(r=>r.id===item)
      if (!saved) reject(404,'需求不存在。')
      row=saved
      Object.assign(row,{title,type,description,updatedAt:now(),status:row.status==='clarify'?'clarify':'review'})
    } else row=nextRequirement(project,{title,type,description,source:'manual',status:'review',citations:[]})
    const question=trimmed(body,'question')
    if (question) { addQuestion(project,row.id,question); row.status='clarify' }
    touch(project)
    return row
  } else if (section==='questions') {
    requireRole(role,'edit')
    const row=project.questions.find(q=>q.id===item)
    if (item && !row) reject(404,'问题不存在。')
    if (row) {
      const answer=trimmed(body,'answer')
      if (!answer) reject(422,'请输入答复。')
      row.answer=answer
      row.resolved=body.resolved===true || row.resolved
      const related=project.requirements.find(r=>r.id===row.requirementId)!
      related.status=project.questions.some(q=>q.requirementId===related.id && !q.resolved)?'clarify':'review'
      related.updatedAt=now()
    } else {
      const related=project.requirements.find(r=>r.id===string(body,'requirementId'))
      const title=trimmed(body,'title')
      if (!related || !title) reject(422,'请选择关联需求并填写问题。')
      addQuestion(project,related.id,title)
      related.status='clarify'
      related.updatedAt=now()
    }
  } else if (section==='versions') {
    requireRole(role,'owner')
    const key=trimmed(body,'key')
    if (!/^[a-zA-Z0-9-]{1,64}$/.test(key)) reject(422,'版本请求标识无效。')
    const saved=project.versions.find(v=>v.id===key)
    if (saved) return saved
    const items=project.requirements.filter(r=>r.status==='confirmed')
    if (!items.length) reject(422,'没有已确认的需求。')
    const version={id:key,label:'V'+(project.versions.length+1)+'.0',summary:trimmed(body,'summary'),createdAt:now(),author:actor.name,
      items:structuredClone(items),questions:structuredClone(project.questions.filter(q=>items.some(r=>r.id===q.requirementId)))}
    project.versions.unshift(version)
    touch(project)
    return version
  } else reject(404,'操作不存在。')
  touch(project)
  return {success:true}
}

async function route(request: IncomingMessage,response: ServerResponse) {
  const url=new URL(request.url ?? '/','http://127.0.0.1')
  const [,api,area,target='',section='',item='',action='']=url.pathname.split('/')
  const method=request.method
  if (api!=='api') reject(404,'接口不存在。')
  if (method==='POST' && request.headers.origin) {
    const origin=new URL(request.headers.origin)
    if (!['127.0.0.1','localhost'].includes(origin.hostname) || !['3100',String(port)].includes(origin.port)) reject(403,'请求来源不受信任。')
  }
  if (area==='meta' && method==='GET') return json(response,200,{mode:'mock'})
  if (area==='auth' && method==='POST' && (target==='login'||target==='register')) return authenticate(request,response,target)
  if (area==='auth' && target==='logout' && method==='POST') {
    sessions.delete(token(request))
    response.setHeader('Set-Cookie','pv_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0')
    return json(response,200,{success:true})
  }
  const actor=viewer(request)
  if (!actor) reject(401,'请先登录。')
  if (area==='auth' && target==='session' && method==='GET') return json(response,200,userPublic(actor))
  if (area==='projects') {
    if (!target && method==='GET') {
      return json(response,200,state.projects.flatMap(p=>{
        const myRole=membership(p,actor)
        if (!myRole) return []
        const {id,name,customer,description,ownerId,updatedAt,type,stage,status}=p
        return [{id,name,customer,description,ownerId,updatedAt,type,stage,status,myRole,ownerName:ownerName(p)}]
      }))
    }
    if (!target && method==='POST') {
      const body=await read(request)
      if (!viewer(request)) reject(401,'请先登录。')
      const name=trimmed(body,'name')
      if (!name) reject(422,'项目名称必填。')
      const project:Project={...projectFields(body),id:id(),name,customer:trimmed(body,'customer'),description:trimmed(body,'description'),
        ownerId:actor.id,updatedAt:now(),members:[{userId:actor.id,role:'owner',joinedAt:now()}],
        materials:[],requirements:[],questions:[],tasks:[],versions:[]}
      state.projects.push(project)
      save()
      return json(response,201,{id:project.id})
    }
    const project=state.projects.find(p=>p.id===target)
    const role=project && membership(project,actor)
    if (!project || !role) reject(403,'你没有权限访问这个项目。')
    if (section==='documents'||section==='quotes'||section==='time') {
      if (method==='GET') {
        const result=readDelivery(project,section,item,action,url.searchParams)
        if(!isOfficeExport(result))return json(response,200,result)
        const content=await officeFile(result.export,result.payload)
        const active=viewer(request)
        if(!active||!membership(project,active)) reject(403,'你没有权限访问这个项目。')
        response.writeHead(200,{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
          'Content-Type':result.export==='docx'?fileMime.DOCX:fileMime.XLSX,
          'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(result.name+'.'+result.export)})
        return response.end(content)
      }
      if (method==='POST') {
        const body=await read(request)
        const active=viewer(request)
        const activeRole=active&&membership(project,active)
        if(!active||!activeRole) reject(403,'你没有权限访问这个项目。')
        requireRole(activeRole,'edit')
        return json(response,200,writeDelivery(project,active,section,item,action,body,activeRole==='owner'))
      }
      reject(405,'请求方式不支持。')
    }
    if (section==='warehouse') {
      if (method==='GET') {
        if (!item) return json(response,200,listDesigns(project))
        const design=getDesign(project,item)
        if (!action) return json(response,200,design)
        if (action!=='sql' && action!=='xlsx') reject(404,'导出格式不支持。')
        const sql=checkedExport(design)
        const revision=design.revision
        const content=action==='sql'?Buffer.from(sql):await workbook(design)
        const active=viewer(request)
        if (!active || !membership(project,active)) reject(403,'你没有权限访问这个项目。')
        if (design.revision!==revision || checkedExport(design)!==sql) reject(409,'方案已更新，请重新导出。')
        response.writeHead(200,{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
          'Content-Type':action==='xlsx'?fileMime.XLSX:'text/plain; charset=utf-8',
          'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(design.name+'.'+action)})
        return response.end(content)
      }
      if (method==='POST') {
        const body=await read(request)
        const active=viewer(request), activeRole=active&&membership(project,active)
        if (!activeRole) reject(403,'你没有权限访问这个项目。')
        requireRole(activeRole,'edit')
        if (!item) return json(response,201,createDesign(project,body))
        return json(response,200,changeDesign(project,getDesign(project,item),action,body))
      }
      reject(405,'请求方式不支持。')
    }
    if (!section && method==='GET') {
      return json(response,200,{...project,myRole:role,ownerName:ownerName(project),
        people:project.members.map(m=>user(m.userId)).filter((u):u is NonNullable<typeof u>=>!!u).map(person),
        candidates:role==='owner'?state.users.filter(u=>u.enabled && !membership(project,u)).map(person):[]})
    }
    if (section==='materials' && action==='file' && method==='GET') {
      const material=project.materials.find(m=>m.id===item && Object.hasOwn(fileMime,m.type))
      const file=material && resolve(uploads,material.id)
      if (!material || !file || !existsSync(file)) reject(404,'未找到已保存的原件，请重新上传此文件。')
      const disposition=url.searchParams.has('inline') && material.type==='PDF'?'inline':'attachment'
      response.writeHead(200,{'Content-Type':fileMime[material.type],
        'Content-Disposition':disposition+"; filename*=UTF-8''"+encodeURIComponent(material.name),
        'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'})
      return createReadStream(file).pipe(response)
    }
    if (section==='materials' && action==='preview' && method==='GET') {
      const material=project.materials.find(m=>m.id===item)
      if (!material) reject(404,'该资料不存在。')
      if (!Object.hasOwn(fileMime,material.type)) reject(415,'该资料格式不支持在线预览。')
      const file=resolve(uploads,material.id)
      if (!existsSync(file)) reject(404,'未找到已保存的原件，请重新上传此文件。')
      if(material.type==='DOCX' && url.searchParams.get('layout')==='pdf'){
        const pdf=await previewWord(file).catch(()=>reject(422,'无法保留 Word 版式，请下载原件查看。'))
        const active=viewer(request)
        if(!active||!membership(project,active))reject(403,'你没有权限访问这个项目。')
        if(!pdf)reject(503,'预览正在转换，请稍后重试。')
        response.writeHead(200,{'Content-Type':'application/pdf','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
        return response.end(pdf)
      }
      const section=url.searchParams.has('page')?'page':url.searchParams.has('sheet')?'sheet':'metadata'
      const position=section==='metadata'?1:Number(url.searchParams.get(section))
      if (!Number.isSafeInteger(position) || position<1 ||
          (section==='page' && material.type!=='PDF') || (section==='sheet' && material.type!=='XLSX')) reject(400,'预览位置无效。')
      const content=await previewFile(material.type,file,section,position).catch((failure:unknown)=>{
        if (failure && typeof failure==='object' && 'code' in failure && failure.code===3) reject(404,'找不到指定的页面或工作表。')
        reject(422,'无法读取文件内容。文件可能损坏、受密码保护或超出在线预览容量。可下载原件查看。')
      })
      const active=viewer(request)
      if (!active || !membership(project,active)) reject(403,'你没有权限访问这个项目。')
      response.writeHead(200,{'Content-Type':section==='page'?'image/jpeg':'application/json; charset=utf-8',
        'X-Content-Type-Options':'nosniff','Cache-Control':'no-store','Content-Length':content.length})
      return response.end(content)
    }
    if (method==='POST') {
      const body=await read(request)
      const active=viewer(request), activeRole=active && membership(project,active)
      if (!active || !activeRole) reject(403,'你没有权限访问这个项目。')
      return json(response,200,projectAction(project,activeRole,active,section,item,action,body))
    }
  }
  if (area==='users' || area==='audit') {
    if (actor.role!=='admin') reject(403,'仅平台管理员可访问此页面。')
    if (method==='GET') return json(response,200,area==='audit'?state.audit:state.users.map(userPublic))
    if (area==='users' && method==='POST') {
      const body=await read(request)
      const active=viewer(request)
      if (active?.role!=='admin') reject(403,'仅平台管理员可执行此操作。')
      if (!target) {
        const identity=userIdentity(body), password=string(body,'password')
        const added={...identity,id:id(),createdAt:now(),enabled:true,...passwordHash(password)}
        state.users.push(added)
        audit(active,'创建用户',added.account)
        return json(response,201,userPublic(added))
      }
      const current=user(target)
      if (!current) reject(404,'账号不存在。')
      const actionName=section==='reset'?'重置密码':section==='status'?(body.enabled===true?'启用':'停用'):'编辑用户'
      try {
        if (section==='reset') {
          if (active.id===current.id) reject(409,'请勿在用户管理中重置当前管理员的密码。')
          const password=string(body,'password')
          passwordValid(password)
          Object.assign(current,passwordHash(password))
          closeSessions(current.id)
        } else if (section==='status') {
          const enabled=body.enabled===true
          protectAdmin(current,active,enabled && current.role==='admin')
          current.enabled=enabled
          if (!enabled) closeSessions(current.id)
        } else {
          const identity=userIdentity(body,current.id)
          protectAdmin(current,active,identity.role==='admin' && current.enabled)
          Object.assign(current,identity)
        }
      } catch (failure) {
        if (failure instanceof HttpError) audit(active,actionName,current.account,'未完成')
        throw failure
      }
      audit(active,actionName,current.account)
      return json(response,200,userPublic(current))
    }
  }
  reject(404,'接口不存在。')
}

const server=createServer((request,response)=>{
  void route(request,response).catch(error=>{
    if (response.headersSent || response.destroyed) return
    const status=error instanceof HttpError || error instanceof DesignError || error instanceof DeliveryError?error.status:500
    json(response,status,{success:false,message:status===500?'本地模拟服务处理失败，请重试。':error.message,errors:error instanceof HttpError?error.errors:undefined})
  })
})
server.listen(port,'127.0.0.1',()=>process.stdout.write('ProjectVista mock API: http://127.0.0.1:'+port+'\n'))
setInterval(()=>{ completeTasks(); void parseNext().catch(()=>undefined) },350).unref()
