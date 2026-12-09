import {newId, locate, layers, rules, type DesignInput, type Plan, type Table, type Field, type Mapping, type Ref, type Finding, type Engine} from './types.ts'

const field=(name:string,type:string,comment:string,nullable=false):Field=>({id:newId(),name,type,comment,nullable,defaultValue:''})
const normalized=(name:string)=>name.toLowerCase().replace(/[^a-z\d_]/g,'_')
const link=(table:Table,column:Field):Ref=>({tableId:table.id,fieldId:column.id})
export const safeName=/^[A-Za-z_][A-Za-z_0-9]{0,63}$/
const basicTypes=['BOOLEAN','BOOL','TINYINT','SMALLINT','INT','INTEGER','BIGINT','LARGEINT','FLOAT','DOUBLE','DOUBLE PRECISION','DATE','DATETIME','TIMESTAMP','TIME','STRING','TEXT','JSON']
const typePattern=/^([A-Z ]+?)(?:\(\s*(\d+)(?:\s*,\s*(\d+))?\s*\))?( UNSIGNED)?$/
function typeInfo(value:string) {
  const m=value.trim().toUpperCase().match(typePattern)
  if(!m) return
  const name=m[1], size=Number(m[2]??0), scale=Number(m[3]??0)
  if(['VARCHAR','CHAR','DECIMAL','NUMERIC'].includes(name)) {
    if(!size || (['VARCHAR','CHAR'].includes(name)?m[3]!==undefined||size>65533:size>65||scale>size||scale>30))return
  } else if (!basicTypes.includes(name) || m[3] || (m[2] && (!['DATETIME','TIMESTAMP','TIME'].includes(name)||size>6))) return
  if(m[4] && !['TINYINT','SMALLINT','INT','INTEGER','BIGINT','DECIMAL','NUMERIC','FLOAT','DOUBLE'].includes(name))return
  return {name,size,scale,unsigned:!!m[4]}
}
const sqlDefault=/^(?:NULL|TRUE|FALSE|CURRENT_TIMESTAMP(?:\([0-6]\))?|[+-]?\d+(?:\.\d+)?|'(?:[^'\\]|''|\\.)*')$/i
function liftType(type:string,engine:Engine) {
  if(typeInfo(type)) {
    if(engine==='StarRocks') {
      const clean=type.replace(/ UNSIGNED$/i,'').replace(/^TIMESTAMP(?:\(\d\))?$/i,'DATETIME').replace(/^TEXT$/i,'STRING')
      const t=typeInfo(clean)
      if(t && (['DECIMAL','NUMERIC'].includes(t.name) && t.size>38 || ['TIME','DATETIME','TIMESTAMP'].includes(t.name) && t.size>0)) return 'VARCHAR(255)'
      return clean.replace(/^NUMERIC/i,'DECIMAL')
    }
    return type.replace(/^STRING$/i,'TEXT').replace(/^LARGEINT$/i,'DECIMAL(38,0)')
  }
  return 'VARCHAR(255)'
}
function makeTable(name:string,title:string,layer:Table['layer'],grain:string,fields:Field[],keyNames:string[]):Table {
  const fieldsByName=new Map(fields.map(f=>[f.name,f]))
  const keys=keyNames.flatMap(key=>fieldsByName.get(key)?.id??[])
  return {id:newId(),name,title,schema:'',layer,grain,fields,keys,keyKind:'PRIMARY',distribution:keys[0]??'',definitions:[]}
}
export function generatePlan(input:DesignInput,sources:Table[]):Plan {
  const plan:Plan={tables:[],mappings:[],dependencies:[],notes:[]}
  const used=new Set<string>()
  const add=(table:Table)=>{plan.tables.push(table);return table}
  const map=(target:Table,f:Field,sources:Ref[],rule:Mapping['rule']='直接映射',expression='',join='',grain='',note='')=>
    plan.mappings.push({id:newId(),target:link(target,f),sources,rule,expression,join,grain,note})
  const ods=sources.map(source=>{
    const original=normalized(source.name).replace(/^ods_/,'') || 'source'
    const schema=normalized(source.schema)
    const base=schema&&!original.startsWith(schema+'_')?schema+'_'+original:original
    let name='ods_'+base
    if(used.has(name)) name='ods_'+normalized((source.schema||'source')+'_'+base)
    for(let i=2;used.has(name);i++) name='ods_'+base+'_'+i
    used.add(name)
    const columns=source.fields.map(f=>({...f,id:newId(),name:normalized(f.name),type:liftType(f.type,input.engine),
      defaultValue:sqlDefault.test(f.defaultValue)?f.defaultValue:'',nullable:source.keyKind==='PRIMARY'&&source.keys.includes(f.id)?false:f.nullable}))
    const keys=source.fields.flatMap((f,i)=>source.keys.includes(f.id)?columns[i].name:[])
    const table=add(makeTable(name,source.title||source.name,'ODS',keys.length?keys.join(' + '):'源表记录（唯一粒度待确认）',columns,keys))
    table.keyKind=source.keyKind
    columns.forEach((f,i)=>{
      const original=source.fields[i]
      const changed=f.type!==original.type
      map(table,f,[link(source,original)],changed?'类型转换':'直接映射',changed?'CAST 为 '+f.type:'','','',changed?'待确认：核对源类型转换及精度。':'')
    })
    return table
  })
  const find=(aliases:string[],preferred?:Table)=>{
    const tables=preferred?[preferred,...ods.filter(table=>table!==preferred)]:ods
    for(const name of aliases) for(const table of tables) {
      const candidate=table.fields.find(f=>f.name===name)
      if(candidate) return {table,candidate}
    }
  }
  const orders=ods.find(t=>/work_order/.test(t.name)), outputs=ods.find(t=>/output/.test(t.name))
  if(!ods.length) return plan
  const sample=!!find(['order_id','work_order_id']) && /产量|产出|工单|output|production/i.test(input.goal+' '+input.indicators)
  if(sample) {
    const mappingInputs=[
      {name:'order_id',aliases:['order_id','work_order_id'],title:'工单编号',type:'BIGINT',preferred:orders},
      {name:'stat_date',aliases:['stat_date','posting_time','output_time','created_at'],title:'统计日期',type:'DATE',preferred:outputs},
      {name:'factory_code',aliases:['factory_code','plant_code'],title:'工厂编码',type:'VARCHAR(32)',preferred:orders},
      {name:'line_code',aliases:['line_code','production_line_code'],title:'产线编码',type:'VARCHAR(32)',preferred:orders},
      {name:'planned_qty',aliases:['planned_qty','plan_qty','target_qty'],title:'计划产量',type:'DECIMAL(18,2)',preferred:orders},
      {name:'actual_qty',aliases:['output_qty','actual_qty','quantity'],title:'实际产量',type:'DECIMAL(18,2)',preferred:outputs},
    ]
    const detail=add(makeTable('dwd_prod_order_detail','工单产出明细','DWD','工单 + 统计日期 + 工厂 + 产线',
      mappingInputs.map(item=>field(item.name,item.type,item.title)),['order_id','stat_date','factory_code','line_code']))
    const join=orders&&outputs&&orders.fields.some(f=>f.name==='order_id')&&outputs.fields.some(f=>f.name==='order_id')
      ? orders.name+'.order_id = '+outputs.name+'.order_id':''
    detail.fields.forEach((f,i)=>{
      const found=find(mappingInputs[i].aliases,mappingInputs[i].preferred)
      if(!found) {map(detail,f,[],'直接映射','','','','待确认：缺少对应来源字段。');return}
      const changed=found.candidate.type!==f.type
      const rule=f.name==='stat_date' && found.candidate.type!=='DATE'?'提取日期':changed?'类型转换':'直接映射'
      const ref=found.table.name+'.'+found.candidate.name
      const expression=f.name==='actual_qty'?'SUM(CAST('+ref+' AS DECIMAL(18,2)))':
        rule==='提取日期'?'DATE('+ref+')':rule==='类型转换'?'CAST('+ref+' AS '+f.type+')':''
      map(detail,f,[link(found.table,found.candidate)],f.name==='actual_qty'?'自定义规则':rule,expression,join,detail.grain,
        f.name==='actual_qty'?'待确认：工单产出汇总范围及小数位。':'')
    })
    const factory=find(['factory_code','plant_code'],orders)
    if(factory) {
      const dimField=field('factory_code','VARCHAR(32)','工厂编码')
      const dim=add(makeTable('dim_factory','工厂维度','DIM','工厂',[dimField],['factory_code']))
      map(dim,dimField,[link(factory.table,factory.candidate)],'自定义规则','DISTINCT 工厂编码','','工厂')
      plan.dependencies.push({id:newId(),source:dim.id,target:detail.id,condition:'dim_factory.factory_code = dwd_prod_order_detail.factory_code'})
    }
    const grainColumns=[['日期','stat_date'],['工厂','factory_code'],['产线','line_code']].filter(([label,name])=>input.grain.includes(label)||input.grain.includes(name)).map(([,name])=>name)
    if(!grainColumns.length) plan.notes.push('待确认：统计粒度需要对应具体字段，可在模型中调整业务键。')
    const keys=grainColumns.length?grainColumns:['stat_date','factory_code','line_code']
    const summaryColumns=[...keys,'planned_qty','actual_qty','achievement_rate'].map(name=>{
      const from=detail.fields.find(f=>f.name===name)
      return from?{...from,id:newId()}:field(name,'DECIMAL(18,6)','产出达成率',true)
    })
    const summary=add(makeTable('dws_prod_order_daily','工单产出汇总','DWS',input.grain,summaryColumns,keys))
    for(const f of summary.fields) {
      const detailRef=(n:string)=>link(detail,detail.fields.find(item=>item.name===n)!)
      if(f.name==='achievement_rate') map(summary,f,[detailRef('actual_qty'),detailRef('planned_qty')],'自定义规则',
        'SUM(actual_qty) / NULLIF(SUM(planned_qty), 0)','',''+input.grain,'待确认：零计划处理及计划量跨日去重口径。')
      else if(keys.includes(f.name)) map(summary,f,[detailRef(f.name)])
      else map(summary,f,[detailRef(f.name)],'自定义规则',f.name==='planned_qty'?'按工单与汇总粒度归集计划量':'SUM(actual_qty)','',input.grain)
    }
    const application=add(makeTable('ads_prod_order_daily','工单产出日报','ADS',input.grain,summary.fields.map(f=>({...f,id:newId()})),keys))
    application.fields.forEach((f,i)=>map(application,f,[link(summary,summary.fields[i])]))
    if(!join && ods.length>1) plan.notes.push('待确认：两张工单源表的关联条件。')
  } else {
    const main=ods[0]
    const detail=add(makeTable('dwd_'+main.name.slice(4),'业务明细','DWD',
      main.grain,main.fields.map(f=>({...f,id:newId()})),main.fields.filter(f=>main.keys.includes(f.id)).map(f=>f.name)))
    detail.fields.forEach((f,i)=>map(detail,f,[link(main,main.fields[i])]))
    plan.notes.push('待确认：'+input.indicators+' 的来源与指标口径，请补充汇总层及字段映射。')
  }
  return plan
}

export const checkCategories=['表与字段命名','键与业务粒度','字段映射完整性','字段类型兼容性','循环依赖','目标引擎属性']
function edgePairs(plan:Plan) {
  return [...plan.dependencies.map(d=>[d.source,d.target]),...plan.mappings.flatMap(m=>m.sources.map(s=>[s.tableId,m.target.tableId]))]
}
export function checks(plan:Plan,sources:Table[],engine:Engine):Finding[] {
  const issues:Finding[]=[], all=[...sources,...plan.tables]
  const targets=new Map<string,Mapping[]>()
  const seenTables=new Set<string>(), seenIds=new Set(all.slice(0,sources.length).map(t=>t.id))
  const issue=(category:number,message:string,location:Partial<Finding>={},severity:Finding['severity']='阻断')=>
    issues.push({category:checkCategories[category],severity,message,...location})
  if(!plan.tables.length) issue(0,'没有模型表。')
  for(const t of plan.tables) {
    const at={tableId:t.id}
    const name=t.name.toLowerCase()
    if(!safeName.test(t.name)||seenTables.has(name)||seenIds.has(t.id)) issue(0,'表名不合规或重复：'+t.name,at)
    seenTables.add(name); seenIds.add(t.id)
    if(!t.fields.length) issue(0,'表没有字段。',at)
    const names=new Set<string>(),ids=new Set<string>()
    for(const f of t.fields) {
      const loc={...at,fieldId:f.id}, key=f.name.toLowerCase()
      if(!safeName.test(f.name)||names.has(key)||ids.has(f.id)) issue(0,'字段名不合规或重复：'+f.name,loc)
      names.add(key); ids.add(f.id)
      const type=typeInfo(f.type)
      if(!type) issue(3,'字段类型或长度不受支持：'+f.type,loc)
      if(f.defaultValue && (!sqlDefault.test(f.defaultValue)||(!f.nullable && /^NULL$/i.test(f.defaultValue)))) issue(3,'默认值不受支持：'+f.name,loc)
      if(engine==='MySQL'&& type && ['LARGEINT','STRING'].includes(type.name)) issue(5,'MySQL 需要适用的字段类型：'+f.name,loc)
      if(engine==='MySQL'&& type && ((type.name==='CHAR' && type.size>255)||(type.name==='VARCHAR' && type.size>16383))) issue(5,'字段长度超出 MySQL UTF-8 预设范围：'+f.name,loc)
      if(engine==='StarRocks'&&type&&(type.unsigned||['TEXT','TIME','TIMESTAMP','DOUBLE PRECISION','NUMERIC'].includes(type.name)||(type.name==='DATETIME'&&type.size>0)||(type.name==='DECIMAL'&&type.size>38))) issue(5,'StarRocks 需要适用的字段类型：'+f.name,loc)
    }
    if(!t.grain.trim()) issue(1,'请填写业务粒度。',at)
    if(!t.keys.length || new Set(t.keys).size!==t.keys.length || t.keys.some(id=>!ids.has(id))) issue(1,'请选择有效业务键。',at)
    if(t.keyKind==='PRIMARY' && t.fields.some(f=>t.keys.includes(f.id)&&f.nullable)) issue(1,'主键字段不能可空。',at)
    if(engine==='StarRocks' && (!t.distribution || !t.keys.includes(t.distribution))) issue(5,'请选择键字段作为分桶字段。',at)
    if(t.fields.some(f=>t.keys.includes(f.id)&&/^(?:JSON|STRING|TEXT|FLOAT|DOUBLE)/i.test(f.type))) issue(1,'键字段类型不受支持。',at)
  }
  for(const m of plan.mappings) {
    const target=locate(plan.tables,m.target)
    const at={tableId:m.target.tableId,fieldId:m.target.fieldId,mappingId:m.id}
    if(!target.field) {issue(2,'目标字段引用不存在。',at);continue}
    const key=m.target.tableId+'/'+m.target.fieldId
    targets.set(key,[...(targets.get(key)??[]),m])
    if(!m.sources.length) issue(2,'缺少映射来源：'+target.field.name,at)
    if(!rules.includes(m.rule)) issue(2,'未知转换规则。',at)
    if(['类型转换','自定义规则'].includes(m.rule)&&!m.expression.trim()) issue(2,'请填写转换表达式或业务规则。',at)
    if(new Set(m.sources.map(s=>s.tableId)).size>1&&!m.join.trim()) issue(2,'跨表计算缺少关联条件。',at)
    if(/\b(?:SUM|COUNT|AVG|MIN|MAX)\s*\(/i.test(m.expression)&&!m.grain.trim()) issue(2,'聚合映射缺少统计粒度。',at)
    for(const s of m.sources) {
      const source=locate(all,s)
      if(!source.field) {issue(2,'来源字段引用不存在。',at);continue}
      const from=typeInfo(source.field.type),to=typeInfo(target.field.type)
      if(!from || !to) {issue(3,'来源或目标类型需要确认。',at,'提示');continue}
      if(m.rule==='提取日期' && (to.name!=='DATE'||!['DATE','DATETIME','TIMESTAMP','CHAR','VARCHAR'].includes(from.name))) issue(3,'提取日期的来源或目标类型不兼容。',at)
      if(m.rule==='直接映射' && from.name!==to.name) issue(3,'直接映射类型不同，请确认转换。',at)
      if(from.name===to.name && ((from.size-from.scale)>(to.size-to.scale)||from.scale>to.scale) && !/\bNULLIF\b/i.test(m.expression))
        issue(3,'目标长度或精度小于来源。',at,m.rule==='直接映射'?'阻断':'提示')
    }
    if(m.note.trim()) issue(3,m.note,at,'提示')
  }
  for(const t of plan.tables) for(const f of t.fields) {
    const count=targets.get(t.id+'/'+f.id)?.length??0
    if(count!==1) issue(2,(count?'重复映射：':'未配置映射：')+f.name,{tableId:t.id,fieldId:f.id})
  }
  for(const d of plan.dependencies) {
    if(!all.some(t=>t.id===d.source)||!plan.tables.some(t=>t.id===d.target)) issue(2,'表依赖引用不存在。',{tableId:d.target})
    if(!d.condition.trim()) issue(2,'表依赖缺少关联条件。',{tableId:d.target})
  }
  const edges=edgePairs(plan), visiting=new Set<string>(),visited=new Set<string>()
  function visit(id:string):boolean {
    if(visiting.has(id))return true
    if(visited.has(id))return false
    visiting.add(id)
    const loop=edges.some(([source,target])=>source===id&&visit(target))
    visiting.delete(id);visited.add(id)
    return loop
  }
  for(const t of all) if(visit(t.id)){issue(4,'存在循环依赖，涉及 '+t.name,{tableId:t.id});break}
  for(const note of plan.notes) if(note.trim()) issue(3,note,{},'提示')
  return issues
}

const tick=String.fromCharCode(96)
const quote=(name:string)=>tick+name+tick
const string=(value:string)=>"'"+value.replaceAll('\\','\\\\').replaceAll("'","''")+"'"
export function buildSQL(plan:Plan,engine:Engine) {
  return plan.tables.map(table=>{
    const keys=table.keys.map(key=>table.fields.find(f=>f.id===key)!)
    const fields=engine==='StarRocks'?[...keys,...table.fields.filter(f=>!table.keys.includes(f.id))]:table.fields
    const columns=fields.map(f=>'  '+quote(f.name)+' '+f.type.trim().toUpperCase()+(f.nullable?' NULL':' NOT NULL')+
      (f.defaultValue?' DEFAULT '+f.defaultValue:'')+' COMMENT '+string(f.comment))
    const keyNames=keys.map(f=>quote(f.name)).join(', ')
    if(engine==='MySQL') {
      const keyType=table.keyKind==='PRIMARY'?'PRIMARY KEY':'KEY '+quote('idx_grain')
      return 'CREATE TABLE '+quote(table.name)+' (\n'+[...columns,'  '+keyType+' ('+keyNames+')'].join(',\n')+
        '\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='+string(table.title)+';'
    }
    const distribution=table.fields.find(f=>f.id===table.distribution)!
    return 'CREATE TABLE '+quote(table.name)+' (\n'+columns.join(',\n')+'\n) ENGINE=OLAP\n'+table.keyKind+
      ' KEY ('+keyNames+')\nCOMMENT '+string(table.title)+'\nDISTRIBUTED BY HASH('+quote(distribution.name)+
      ')\nPROPERTIES ("replication_num" = "1");'
  }).join('\n\n')+'\n'
}
