import type {Project,User} from '../../src/admin/types.ts'
import {
  blankContent,blankSettings,clone,conclusions,filterTimes,hundredths,kinds,multiply,outcomes,plain,templates,totals,versionLabel,
  type Acceptance,type Content,type DeliveryDocument,type DeliveryOptions,type DocumentVersion,type Kind,type Quote,type Settings,
  type Source,type Status,type Template,type TimeBook,type TimeEntry,type TimeFilters,
} from '../../src/delivery/model.ts'
import {getDesign,listDesigns} from './warehouse.ts'
import {buildFile} from './export-file.ts'
import {id,now,save,state} from './store.ts'

export interface DeliveryData {
  documents:DeliveryDocument[]
  templates:Template[]
  quote:Quote
  time:TimeBook
}
type Body=Record<string,unknown>
export class DeliveryError extends Error {
  readonly status:number
  constructor(status:number,message:string){super(message);this.status=status}
}
function fail(status:number,message:string):never {throw new DeliveryError(status,message)}
const str=(value:unknown,max=3000)=>typeof value==='string'?value.slice(0,max):''
function object(value:unknown):Body {
  if(!value||typeof value!=='object'||Array.isArray(value)) fail(422,'输入结构无效。')
  return value as Body
}
function items(value:unknown,max=200):Body[]{
  if(!Array.isArray(value)||value.length>max)fail(422,'明细格式无效或数量超限。')
  return value.map(object)
}
function required(value:unknown,label:string,max=180) {
  const result=str(value,max).trim()
  if(!result)fail(422,'请填写'+label+'。')
  return result
}
function numeric(value:unknown,label:string,positive=false) {
  const decimal=hundredths(str(value))
  if(decimal===undefined||(positive&&decimal===0n))fail(422,label+'须为'+(positive?'正数':'非负数')+'，最多两位小数。')
  return plain(decimal)
}
function validDate(date:string) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return false
  const stamp=new Date(date+'T00:00:00Z')
  return Number.isFinite(+stamp)&&stamp.toISOString().slice(0,10)===date
}
const member=(project:Project,userId:string)=>project.members.some(row=>row.userId===userId)
  ?state.users.find(row=>row.id===userId)
  :undefined
const latest=(document:DeliveryDocument)=>document.versions.at(-1)!
const requireRevision=(value:unknown,expected:number)=>{
  if(value!==expected)fail(409,'该数据已更新，请刷新后重新提交。')
}
// Excel numeric cells retain 15 significant digits. Preserve larger exact values as text.
const excelAmount=(amount:bigint)=>amount<=999_999_999_999_999n?Number(plain(amount)):plain(amount)

function documentsFor(project:Project) {
  const existing=state.delivery[project.id]
  if(existing)return existing
  const data:DeliveryData={documents:[],templates:[],quote:{revision:0,lines:[],note:''},
    time:{revision:0,planned:'0',budget:'0',entries:[]}}
  if(project.id==='production-daily'){
    data.quote={revision:1,lines:[['需求调研','4'],['数仓设计','5'],['报表开发','7'],['上线与交接','4']]
      .map(([name,days],i)=>({id:'quote-'+i,name,days,price:'2000'})),note:'按当前项目范围估算，范围变更后重新评估。'}
    data.time={revision:1,planned:'160',budget:'24000',
      entries:[['zhouning','需求调研','32','2026-12-02'],['chenjia','数仓设计','40','2026-12-05'],['linyue','报表开发','24','2026-12-08']]
        .map(([memberId,work,hours,date],i)=>({id:'work-'+i,memberId,memberName:member(project,memberId)?.name??memberId,work,hours,date,rate:'150'}))}
    kinds.forEach((kind,i)=>{
      const settings={...blankSettings(templates[i].id), requirementId:kind==='交接文档'?'':project.versions[0]?.id??'',
        designId:kind==='验收单'?'':'work-order-demo',environment:kind==='上线报告'?'生产环境':'',
        lead:i===1?'chenjia':i===0?'zhouning':'',includeModel:i===1,includeDictionary:i===1,includeRelease:i===1,
        releaseKey:i===1?'daily-release:1':''}
      const doc:DeliveryDocument={id:['daily-release','daily-handover','daily-acceptance'][i],kind,name:project.name+kind,versions:[]}
      const generated=generate(project,data,doc,settings)
      doc.versions.push({revision:1,status:i===0?'已确认':'草稿',actor:member(project,settings.lead)?.name??'周宁',
        leadName:member(project,settings.lead)?.name,templateName:templates[i].name,
        updatedAt:'2026-12-09T01:15:00.000Z',settings,...generated})
      data.documents.push(doc)
    })
  }
  state.delivery[project.id]=data
  save()
  return data
}
function availableTemplates(project:Project,data:DeliveryData) {
  return [...templates,...data.templates.filter(t=>!t.projectId||t.projectId===project.id)]
}
function options(project:Project,data:DeliveryData):DeliveryOptions {
  return {templates:availableTemplates(project,data),designs:listDesigns(project).map(d=>({id:d.id,label:d.name+' · '+d.engine})),
    releases:data.documents.filter(d=>d.kind==='上线报告').flatMap(d=>d.versions.filter(v=>v.status==='已确认')
      .map(v=>({id:d.id+':'+v.revision,label:d.name+' '+versionLabel(v.revision)})))}
}
function settingsFrom(project:Project,data:DeliveryData,document:DeliveryDocument,raw:unknown):Settings {
  const body=object(raw)
  const setting=blankSettings(str(body.templateId))
  for(const field of ['environment','date','lead','receiver','requirementId','designId','releaseKey'] as const)setting[field]=str(body[field],180)
  for(const field of ['includeModel','includeDictionary','includeRelease'] as const)setting[field]=body[field]===true
  if(!availableTemplates(project,data).some(t=>t.id===setting.templateId&&t.kind===document.kind))fail(422,'当前文档模板不可用。')
  if(setting.date){
    const valid=document.kind==='上线报告'?validDate(setting.date.slice(0,10))&&/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(setting.date):validDate(setting.date)
    if(!valid)fail(422,'请填写有效日期。')
  }
  if([setting.lead,setting.receiver].some(person=>person&&!member(project,person)))fail(422,'请选择本项目成员。')
  return setting
}
function lookup(project:Project,data:DeliveryData,document:DeliveryDocument,setting:Settings,previous:Source[]=[]){
  const references:Source[]=[]
  const requirement=project.versions.find(v=>v.id===setting.requirementId)
  if(setting.requirementId&&!requirement)fail(422,'只能引用本项目的需求确认版本。')
  if(requirement)references.push({kind:'requirements',id:requirement.id,version:requirement.label,label:'需求确认版 '+requirement.label})
  const design=setting.designId?getDesign(project,setting.designId):undefined
  const dictionary=design?.check?.revision===design?.revision&&!!design?.check?.sql
  if(design&&(document.kind==='上线报告'||setting.includeModel||setting.includeDictionary)){
    const source=(kind:'warehouse'|'dictionary',label:string)=>previous.find(entry=>entry.kind===kind&&entry.id===design.id)||
      {kind,id:design.id,version:'#'+design.revision,label}
    if(document.kind==='上线报告'||setting.includeModel)references.push(source('warehouse',design.name))
    if(setting.includeDictionary&&dictionary)references.push(source('dictionary','数据字典.xlsx'))
    else if(setting.includeDictionary) {
      const old=previous.find(entry=>entry.kind==='dictionary'&&entry.id===design.id)
      if(old)references.push(old)
    }
  }
  const release=options(project,data).releases.find(row=>row.id===setting.releaseKey)
  if(setting.releaseKey&&!release)fail(422,'只能引用本项目已确认的上线记录。')
  if(setting.includeRelease&&release){
    const [id,revision]=release.id.split(':')
    references.push({kind:'release',id,version:versionLabel(Number(revision)),label:release.label})
  }
  return {requirement,design,release,references,dictionary}
}
function generate(project:Project,data:DeliveryData,doc:DeliveryDocument,settings:Settings){
  const {requirement,design,release,references,dictionary}=lookup(project,data,doc,settings)
  const content=blankContent()
  const pending='待补充'
  if(doc.kind==='上线报告'){
    const candidates=[
      project.description,
      requirement?.items.length?'确认范围：'+requirement.items.map(item=>item.title).join('、')+'。':'',
      design?.plan.tables.some(t=>t.layer==='ADS')?'交付模型：'+design.plan.tables.filter(t=>t.layer==='ADS').map(t=>t.name).join('、')+'。':'',
    ].filter(Boolean)
    content.sections=[{title:'上线范围',text:candidates.join('\n')||pending},{title:'上线步骤',text:pending},{title:'回滚方案',text:pending}]
  }else if(doc.kind==='交接文档'){
    if(settings.includeModel){
      const tables=design?.plan.tables.filter(t=>t.layer==='ADS')??[]
      content.deliverables=tables.length?tables.map(table=>({name:table.name,purpose:table.title||pending,source:design!.name+' #'+design!.revision})):
        [{name:'数仓模型',purpose:pending,source:pending}]
    }
    if(settings.includeDictionary)content.deliverables.push({name:'数据字典.xlsx',purpose:dictionary?'字段与业务口径':pending,source:dictionary?design!.name+' #'+design!.revision:pending})
    if(settings.includeRelease)content.deliverables.push({name:'上线记录',purpose:release?'部署与验证记录':pending,source:release?.label??pending})
    content.sections=[{title:'更新频率',text:design?.input.cadence||pending},{title:'异常处理',text:pending}]
  }else{
    content.acceptance=requirement?.items.map(item=>({id:id(),name:item.title,basis:requirement.label+' / '+item.code+' '+item.description,result:'待确认'}))??[]
  }
  const template=availableTemplates(project,data).find(t=>t.id===settings.templateId)
  for(const title of template?.sections??[])if(!content.sections.some(row=>row.title===title))content.sections.push({title,text:pending})
  return {content,references}
}
function contentFrom(raw:unknown):Content {
  const input=object(raw)
  const conclusion=conclusions.find(value=>value===input.conclusion)
  if(!conclusion)fail(422,'请选择验收结论。')
  return {
    sections:items(input.sections).map(row=>({title:required(row.title,'章节标题'),text:str(row.text,10000)})),
    deliverables:items(input.deliverables).map(row=>({name:required(row.name,'交付物名称'),purpose:str(row.purpose),source:str(row.source)})),
    acceptance:items(input.acceptance).map(row=>{
      const result=outcomes.find(value=>value===row.result)
      if(!result)fail(422,'请选择验收结果。')
      return {id:str(row.id,80)||id(),name:required(row.name,'验收项'),basis:required(row.basis,'验收依据',3000),result} satisfies Acceptance
    }),
    conclusion,opinion:str(input.opinion,10000),
  }
}
function filters(params:URLSearchParams):TimeFilters {
  const filter={from:params.get('from')??'',to:params.get('to')??'',member:params.get('member')??'',work:params.get('work')??''}
  if((filter.from&&!validDate(filter.from))||(filter.to&&!validDate(filter.to))||(filter.from&&filter.to&&filter.from>filter.to))fail(422,'登记日期范围无效。')
  return filter
}

export function readDelivery(project:Project,section:string,item:string,action:string,params:URLSearchParams) {
  const data=documentsFor(project)
  if(section==='documents'){
    if(!item)return data.documents.map(doc=>{
      const {revision,status,actor,updatedAt}=latest(doc)
      return {id:doc.id,kind:doc.kind,name:doc.name,revision,status,actor,updatedAt}
    }).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))
    if(item==='options')return options(project,data)
    const doc=data.documents.find(doc=>doc.id===item)??fail(404,'本项目没有此交付文档。')
    if(!action)return doc
    if(action!=='docx')fail(404,'导出格式不支持。')
    const version=params.has('revision')?doc.versions.find(v=>String(v.revision)===params.get('revision')):latest(doc)
    if(!version)fail(404,'文档版本不存在。')
    const setting=version.settings
    const meta=[
      ['文档状态',version.status],['版本',versionLabel(version.revision)],
      ['模板',version.templateName??setting.templateId],
      ...(doc.kind==='上线报告'?[['上线环境',setting.environment],['上线时间',setting.date.replace('T',' ')],['上线负责人',version.leadName??'']]:
        doc.kind==='交接文档'?[['交付负责人',version.leadName??''],['接收负责人',version.receiverName??'']]:
          [['验收日期',setting.date],['验收人',version.leadName??'']]),
    ]
    return {export:'docx',name:doc.name+'-'+versionLabel(version.revision),payload:{name:doc.name,kind:doc.kind,meta,...version.content,references:version.references}}
  }
  if(section==='quotes'){
    if(!item)return data.quote
    if(item!=='xlsx')fail(404,'导出格式不支持。')
    if(params.has('revision'))requireRevision(Number(params.get('revision')),data.quote.revision)
    const sum=totals(data.quote.lines,row=>row.days,row=>row.price)
    return {export:'xlsx',name:project.name+'报价单',payload:{sheet:'报价明细',headers:['工作项','预计人天','单价（元／人天）','小计（元）'],
      rows:data.quote.lines.map(row=>[row.name,+row.days,+row.price,excelAmount(multiply(row.days,row.price))]),
      total:['合计',excelAmount(sum.quantity),null,excelAmount(sum.amount)],note:data.quote.note,label:'报价说明',amountColumns:[3,4]}}
  }
  if(!item)return data.time
  if(item!=='xlsx')fail(404,'导出格式不支持。')
  if(params.has('revision'))requireRevision(Number(params.get('revision')),data.time.revision)
  const rows=filterTimes(data.time.entries,filters(params))
  const sum=totals(rows,row=>row.hours,row=>row.rate)
  return {export:'xlsx',name:project.name+'工时明细',payload:{sheet:'工时明细',headers:['登记日期','成员','工作项','工时（小时）','小时成本（元）','人工成本（元）'],
    rows:rows.map(row=>[row.date,row.memberName,row.work,+row.hours,+row.rate,excelAmount(multiply(row.hours,row.rate))]),
    total:['合计',null,null,excelAmount(sum.quantity),null,excelAmount(sum.amount)],amountColumns:[5,6]}}
}
export function isOfficeExport(value:ReturnType<typeof readDelivery>):value is Extract<ReturnType<typeof readDelivery>,{export:string}> {
  return value!==null&&typeof value==='object'&&'export' in value
}
export const officeFile=(format:string,payload:unknown)=>buildFile('delivery_export.py',payload,[format])
export function writeDelivery(project:Project,actor:User,section:string,item:string,action:string,body:Body,owner:boolean) {
  const data=documentsFor(project)
  if(section==='documents'){
    if(!item){
      const kind=kinds.find(k=>k===body.kind)??fail(422,'请选择文档类型。')
      const doc:DeliveryDocument={id:id(),kind,name:str(body.name,180).trim()||project.name+kind,versions:[]}
      const settings=settingsFrom(project,data,doc,blankSettings(str(body.templateId)))
      doc.versions.push({revision:1,status:'草稿',actor:actor.name,updatedAt:now(),settings,content:blankContent(),references:[],
        templateName:availableTemplates(project,data).find(t=>t.id===settings.templateId)?.name})
      data.documents.push(doc);save();return doc
    }
    const doc=data.documents.find(doc=>doc.id===item)??fail(404,'本项目没有此交付文档。')
    const last=latest(doc)
    requireRevision(body.revision,last.revision)
    if(action==='generate'){
      if(last.status==='已确认')fail(409,'请先新建文档版本。')
      return generate(project,data,doc,settingsFrom(project,data,doc,body.settings))
    }
    const revision=last.revision+1
    const next={...clone(last),revision,actor:actor.name,updatedAt:now()}
    if(action==='confirm'||action==='submit'||action==='revise'){
      const transitions={confirm:['待确认','已确认'],submit:['草稿','待确认'],revise:['已确认','草稿']} as const
      if(action==='confirm'&&!owner)fail(403,'仅项目负责人可确认。')
      if(last.status!==transitions[action][0])fail(409,'当前状态无法执行该操作。')
      next.status=transitions[action][1]
      if(action==='confirm'&&doc.kind==='验收单'&&(last.content.conclusion==='待验收'||!last.content.acceptance.length||last.content.acceptance.some(row=>row.result==='待确认')))
        fail(422,'请完成验收结果和结论后再确认。')
    }else if(action==='save'){
      if(last.status==='已确认')fail(409,'已确认版本只读，请新建版本。')
      next.settings=settingsFrom(project,data,doc,body.settings)
      next.content=contentFrom(body.content)
      next.references=lookup(project,data,doc,next.settings,body.refreshSources===true?[]:last.references).references
      if(body.refreshSources===true&&JSON.stringify(body.references)!==JSON.stringify(next.references))
        fail(409,'引用资料已更新，请重新生成草稿。')
      next.leadName=member(project,next.settings.lead)?.name
      next.receiverName=member(project,next.settings.receiver)?.name
      next.templateName=availableTemplates(project,data).find(t=>t.id===next.settings.templateId)?.name
      next.status='草稿' satisfies Status
    }else fail(404,'文档操作不存在。')
    doc.versions.push(next);save()
    return doc
  }
  if(section==='quotes'){
    if(item!=='save')fail(404,'报价操作不存在。')
    requireRevision(body.revision,data.quote.revision)
    const lines=items(body.lines,500).map(row=>({id:str(row.id,80)||id(),name:required(row.name,'工作项'),days:numeric(row.days,'预计人天'),price:numeric(row.price,'单价')}))
    if(new Set(lines.map(row=>row.id)).size!==lines.length)fail(422,'工作项 ID 重复。')
    data.quote={revision:data.quote.revision+1,lines,note:str(body.note,10000)}
    save();return data.quote
  }
  requireRevision(body.revision,data.time.revision)
  if(item==='tuning'){
    if(!owner)fail(403,'仅项目负责人可编辑计划与预算。')
    const planned=numeric(body.planned,'计划工时'),budget=numeric(body.budget,'成本预算')
    Object.assign(data.time,{planned,budget})
  }else if(item==='entries'){
    const target=action?data.time.entries.find(row=>row.id===action):undefined
    if(action&&!target)fail(404,'工时记录不存在。')
    const date=str(body.date,15), selected=member(project,str(body.memberId,80))
    if(!validDate(date))fail(422,'请填写有效的登记日期。')
    if(!selected)fail(422,'请选择本项目成员。')
    const entry:TimeEntry={id:target?.id??id(),date,memberId:selected.id,memberName:selected.name,work:required(body.work,'工作项'),
      hours:numeric(body.hours,'工时',true),rate:numeric(body.rate,'适用小时成本')}
    if(target)Object.assign(target,entry)
    else data.time.entries.push(entry)
  }else fail(404,'工时操作不存在。')
  data.time.revision++
  save();return data.time
}
