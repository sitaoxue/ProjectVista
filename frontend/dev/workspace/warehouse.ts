import { buildFile } from './export-file.ts'
import { parseDDL } from '../../src/warehouse/parser.ts'
import { buildSQL, checks, generatePlan } from '../../src/warehouse/plan.ts'
import { sampleDDL } from '../../src/warehouse/sample.ts'
import { blankInput, emptyPlan, layers, refName, type Design, type DesignInput, type DesignSummary, type Plan } from '../../src/warehouse/types.ts'
import type { Project } from '../../src/admin/types.ts'
import { id, now, save, state } from './store.ts'

export class DesignError extends Error {
  readonly status:number
  constructor(status:number,message:string){super(message);this.status=status}
}
function reject(status:number,message:string):never { throw new DesignError(status,message) }
const text=(value:unknown,max=2000)=>typeof value==='string'?value.slice(0,max):''
type Body=Record<string,unknown>
const record=(value:unknown):Body=>{
  if(!value||typeof value!=='object'||Array.isArray(value)) reject(422,'数据结构无效。')
  return value as Body
}
const array=(value:unknown,max:number):unknown[]=>{
  if(!Array.isArray(value)||value.length>max) reject(422,'方案条目无效或超出容量。')
  return value
}
function inputData(raw:unknown,project:Project):DesignInput {
  const r=record(raw)
  if(!['MySQL','StarRocks'].includes(String(r.engine))||!['MySQL','StarRocks'].includes(String(r.sourceEngine))) reject(422,'请选择有效的源库和目标引擎。')
  const versionId=text(r.versionId)
  if(versionId && !project.versions.some(version=>version.id===versionId)) reject(422,'只能引用本项目的确认版本。')
  if(typeof r.ddl==='string'&&r.ddl.length>300000) reject(422,'DDL 超出 30 万字符。')
  return {goal:text(r.goal),indicators:text(r.indicators),grain:text(r.grain),cadence:text(r.cadence),ddl:text(r.ddl,300000),
    versionId,engine:r.engine as DesignInput['engine'],sourceEngine:r.sourceEngine as DesignInput['sourceEngine']}
}
function sourceData(input:DesignInput,old:Design['sources']) {
  try {
    const sources=parseDDL(input.ddl,old)
    if(sources.length>60 || sources.some(t=>t.fields.length>250)) reject(422,'源表最多 60 张，每表最多 250 个字段。')
    return sources
  } catch(error) { reject(422,error instanceof Error?error.message:'DDL 解析失败。') }
}
function planData(value:unknown):Plan {
  const body=record(value)
  const ref=(input:unknown)=>{const r=record(input);return {tableId:text(r.tableId,80),fieldId:text(r.fieldId,80)}}
  return {
    tables:array(body.tables,180).map(item=>{
      const t=record(item)
      if(!layers.includes(t.layer as typeof layers[number])) reject(422,'分层无效。')
      return {id:text(t.id,80),name:text(t.name,100),title:text(t.title,200),schema:'',layer:t.layer as typeof layers[number],
        grain:text(t.grain),distribution:text(t.distribution,80),keyKind:t.keyKind==='DUPLICATE'?'DUPLICATE':'PRIMARY',definitions:[],
        keys:array(t.keys,250).map(key=>text(key,80)),fields:array(t.fields,250).map(item=>{
          const f=record(item)
          return {id:text(f.id,80),name:text(f.name,100),type:text(f.type,120),nullable:f.nullable===true,defaultValue:text(f.defaultValue,500),comment:text(f.comment,500)}
        })}
    }),
    mappings:array(body.mappings,18000).map(item=>{
      const m=record(item)
      return {id:text(m.id,80),target:ref(m.target),sources:array(m.sources,80).map(ref),rule:text(m.rule,30) as Plan['mappings'][number]['rule'],
        expression:text(m.expression),join:text(m.join),grain:text(m.grain),note:text(m.note)}
    }),
    dependencies:array(body.dependencies,1000).map(item=>{
      const d=record(item)
      return {id:text(d.id,80),source:text(d.source,80),target:text(d.target,80),condition:text(d.condition)}
    }),
    notes:array(body.notes,1000).map(note=>text(note)),
  }
}

function designs(project:Project) {
  const list=state.designs
  if(project.id==='production-daily' && !list.some(d=>d.id==='work-order-demo')) {
    const input:DesignInput={...blankInput, goal:'统计计划产量、实际产量和产出达成率。', indicators:'计划产量、实际产量、产出达成率',
      grain:'日期 + 工厂 + 产线', ddl:sampleDDL, versionId:project.versions.find(v=>v.id==='daily-v1')?.id??''}
    const sources=sourceData(input,[])
    list.push({id:'work-order-demo',projectId:project.id,name:'工单产出数据模型',updatedAt:now(),revision:1,status:'设计中',
      input,sources,plan:generatePlan(input,sources),stage:'workbench'})
    save()
  }
  return list.filter(d=>d.projectId===project.id)
}
export function listDesigns(project:Project):DesignSummary[] {
  return designs(project).map(({id,name,updatedAt,status,stage,input})=>({id,name,updatedAt,status,stage,engine:input.engine}))
    .sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))
}
export function getDesign(project:Project,designId:string) {
  return designs(project).find(d=>d.id===designId)??reject(404,'本项目没有此数仓设计。')
}
export function createDesign(project:Project,body:Body) {
  const name=text(body.name,120).trim()
  if(!name) reject(422,'请填写设计名称。')
  if(designs(project).some(item=>item.name===name)) reject(409,'当前项目已有同名设计。')
  const design:Design={id:id(),projectId:project.id,name,updatedAt:now(),revision:0,status:'待补充',input:{...blankInput},sources:[],plan:emptyPlan(),stage:'input'}
  state.designs.push(design)
  save()
  return design
}
export function changeDesign(project:Project,design:Design,action:string,body:Body) {
  if(body.revision!==design.revision) reject(409,'当前设计已更新，请刷新后重试。')
  if(action==='parse'||action==='generate') {
    const input=inputData(body.input,project)
    const sources=sourceData(input,design.sources)
    if(action==='parse') return {sources}
    if(!input.goal.trim()||!input.indicators.trim()||!input.grain.trim()||!input.cadence.trim()||!sources.length) reject(422,'生成前请填写业务需求并导入至少一张源表。')
    return {sources,plan:generatePlan(input,sources)}
  }
  if(action==='save') {
    const input=inputData(body.input,project)
    const plan=planData(body.plan)
    let sources=design.sources
    let sourceError=''
    try {sources=sourceData(input,sourceDataForSave(design,body))}
    catch(error) { sourceError=(error as Error).message }
    const stage=body.stage==='workbench'?'workbench':'input'
    design.input=input
    design.sources=sources
    design.plan=plan
    design.stage=stage
    design.revision++
    design.updatedAt=now()
    design.status=sourceError||stage==='input'||!plan.tables.length?'待补充':'设计中'
    delete design.check
    save()
    return {design,sourceError}
  }
  if(action==='check') {
    const issues=checks(design.plan,design.sources,design.input.engine)
    try {
      if(!sourceData(design.input,design.sources).length) reject(422,'请导入有效源表。')
    } catch(error) {
      issues.push({category:'字段映射完整性',severity:'阻断',message:(error as Error).message})
    }
    if(!design.input.goal.trim()||!design.input.indicators.trim()||!design.input.grain.trim()||!design.input.cadence.trim())
      issues.push({category:'键与业务粒度',severity:'阻断',message:'请补全设计输入中的业务需求。'})
    const blocked=issues.some(issue=>issue.severity==='阻断')
    design.check={revision:design.revision,issues,sql:blocked?'':buildSQL(design.plan,design.input.engine)}
    design.status=blocked?'待补充':'已完成'
    design.stage='export'
    design.updatedAt=now()
    save()
    return design
  }
  reject(404,'数仓设计操作不存在。')
}

// The parser owns structure. IDs for a new candidate may be reused only for names
// independently parsed from its DDL, and never collide with other sources.
function sourceDataForSave(design:Design,body:Body):Design['sources'] {
  if(!Array.isArray(body.sources)) return design.sources
  const parsed=sourceData(body.input as DesignInput,design.sources)
  const ids=new Set<string>()
  for(const t of parsed) {
    const supplied=body.sources.find((item:unknown)=>item&&typeof item==='object'&&'name' in item&&'schema' in item&&item.name===t.name&&item.schema===t.schema)
    if(!supplied) continue
    const existing=design.sources.find(previous=>previous.id===t.id)
    const claim=(value:unknown,fallback:string)=>{
      const available=typeof value==='string'&&/^[a-f0-9-]{36}$/i.test(value)&&!ids.has(value)?value:fallback
      ids.add(available)
      return available
    }
    if(!existing) t.id=claim(supplied.id,t.id)
    else ids.add(t.id)
    const keyFields=t.fields.filter(f=>t.keys.includes(f.id))
    if(Array.isArray(supplied.fields)) for(const f of t.fields) {
      if(existing?.fields.some(field=>field.id===f.id)) {ids.add(f.id);continue}
      f.id=claim(supplied.fields.find((field:{name?:string}|null)=>field?.name===f.name)?.id,f.id)
    }
    t.keys=keyFields.map(f=>f.id)
  }
  return parsed
}
export function checkedExport(design:Design) {
  const check=design.check
  if(!check||check.revision!==design.revision||check.issues.some(item=>item.severity==='阻断')||!check.sql)
    reject(409,'请先检查当前保存版本并修复阻断项。')
  return check.sql
}
export function workbook(design:Design):Promise<Buffer> {
  checkedExport(design)
  const all=[...design.sources,...design.plan.tables]
  const data=[
    ['表清单',['分层','表名','中文名称','业务粒度','键','目标引擎'],design.plan.tables.map(t=>[t.layer,t.name,t.title,t.grain,t.fields.filter(f=>t.keys.includes(f.id)).map(f=>f.name).join(', '),design.input.engine])],
    ['字段清单',['分层','表名','字段名','类型','可空','键','默认值','中文注释'],design.plan.tables.flatMap(t=>t.fields.map(f=>[t.layer,t.name,f.name,f.type,f.nullable?'是':'否',t.keys.includes(f.id)?t.keyKind:'',f.defaultValue,f.comment]))],
    ['字段映射',['目标字段','来源字段','转换规则','表达式','关联条件','聚合粒度','待确认事项'],design.plan.mappings.map(m=>[refName(all,m.target),m.sources.map(s=>refName(all,s)).join(', '),m.rule,m.expression,m.join,m.grain,m.note])],
  ]
  return buildFile('warehouse_export.py',data)
}
