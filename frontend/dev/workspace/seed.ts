import type { AuditEntry, Member, Project, Requirement, User } from '../../src/admin/types.ts'

const dated = (date: string, time = '09:00') => new Date(date + 'T' + time + ':00+08:00').toISOString()
const dec7 = dated('2026-12-07')
const dec8 = dated('2026-12-08', '14:20')

export function seed(credential: { salt: string; hash: string }) {
  const people = [
    ['zhouning', '周宁', '交付部', '2026-11-24'],
    ['chenjia', '陈佳', '数据开发部', '2026-11-25'],
    ['linyue', '林悦', '业务部', '2026-12-01'],
    ['xuzhou', '许舟', '数据开发部', '2026-12-02'],
    ['zhaoxin', '赵欣', '交付部', '2026-12-03'],
  ]
  const users = people.map(([id, name, department, date], i): User & typeof credential => ({
    id, account: id, email: i === 0 ? 'demo@projectvista.test' : id + '@projectvista.test',
    name, department, role: i === 0 ? 'admin' : 'user', enabled: i !== 4,
    createdAt: dated(date), ...credential,
  }))
  const records = [
    ['production-daily', '生产工单日报', '恒远制造', 'zhouning', 'owner', '2026-12-08', '14:20'],
    ['supply-chain', '供应链二期', '东川科技', 'zhouning', 'owner', '2026-12-08', '11:45'],
    ['business-analysis', '经营分析看板', '海岳实业', 'chenjia', 'editor', '2026-12-07', '16:10'],
    ['inventory', '库存周转分析', '嘉禾电子', 'linyue', 'viewer', '2026-12-07', '10:30'],
    ['quality', '生产质量追溯', '恒远制造', 'xuzhou', 'editor', '2026-12-04', '16:05'],
  ] as const
  const projects = records.map(([id, name, customer, ownerId, role, date, time]): Project => ({
    id, name, customer, ownerId, updatedAt: dated(date, time),
    description: id === 'production-daily' ? '按日期、工厂和生产线汇总计划与实际产出。' : '',
    members: [{ userId: ownerId, role: 'owner', joinedAt: dec7 }, ...(
      ownerId !== 'zhouning' ? [{ userId: 'zhouning', role, joinedAt: dec7 }] : []
    )], materials: [], requirements: [], questions: [], tasks: [], versions: [],
  }))
  const demo = projects[0]
  demo.members.push(...(['chenjia','linyue','xuzhou'] as const).map((userId,i): Member => ({
    userId, role:i===1?'viewer':'editor', joinedAt:i===0?dec7:dec8,
  })))
  demo.materials = [
    {id:'daily-doc',name:'工单日报需求说明.docx', type:'DOCX', uploadedBy:'陈佳', uploadedAt:dec8,status:'parsed',file:true, extracts:[{position:'第 4 段',text:'按日期、工厂、生产线汇总工单产量。'}]},
    {id:'daily-sheet',name:'工单指标清单.xlsx', type:'XLSX', uploadedBy:'陈佳', uploadedAt:dec8,status:'parsed',file:true, extracts:[{position:'工作表 指标口径 · 第 2 行',text:'计划产量：工单下达的计划数量。'},{position:'工作表 指标口径 · 第 3 行',text:'实际产量：工单实际完成数量。'}]},
    {id:'daily-pdf',name:'现场访谈纪要.pdf',type:'PDF',uploadedBy:'林悦',uploadedAt:dec7,status:'parsed',file:true,extracts:[{position:'第 1 页',text:'跨班次工单的统计日期需要业务确认。'}]},
    {id:'daily-note',name:'客户补充说明',type:'文字',uploadedBy:'周宁',uploadedAt:dec7,status:'parsed',extracts:[{position:'第 1 段',text:'工厂与产线可筛选；需核对合格品产出口径。'}]},
  ]
  const entries = [
    ['统计粒度','报表功能','ai','clarify','按日期、工厂、生产线汇总工单产量。','daily-doc'],
    ['工厂与产线筛选','筛选条件','ai','clarify','先选工厂，再联动选择工厂下的生产线。','daily-note'],
    ['计划产量','指标','manual','confirmed','汇总工单的计划生产数量。',''],
    ['实际产量','指标','ai','confirmed','汇总工单实际完成数量。','daily-sheet'],
    ['报表日期筛选','筛选条件','manual','review','默认展示当天，可选择统计日期范围。',''],
    ['班次显示','报表功能','manual','review','按业务班次显示工单归属。',''],
    ['工单状态范围','业务规则','manual','review','核对纳入日报的工单状态。',''],
    ['统计单位','业务规则','manual','confirmed','产量展示统一使用工单计量单位。',''],
    ['计划达成率','指标','manual','confirmed','实际产量与计划产量的比值。',''],
    ['明细导出','报表功能','manual','confirmed','按当前筛选条件导出工单明细。',''],
    ['产线汇总','报表功能','manual','confirmed','按生产线展示计划与实际产出。',''],
  ] as const
  demo.requirements = entries.map(([title,type,source,status,description,materialId], i): Requirement => ({
    id:'daily-req-'+(i+1),code:'REQ-'+String(i+1).padStart(3,'0'),title,type,source,status,description,
    updatedAt:i<2?dec8:dec7, citations: materialId ? [{
      materialId, ...demo.materials.find(m=>m.id===materialId)!.extracts[0],
    }] : [],
  }))
  demo.questions = [
    {id:'daily-question-1',requirementId:'daily-req-1',title:'跨班次工单按哪一天统计？',answer:'',resolved:false},
    {id:'daily-question-2',requirementId:'daily-req-2',title:'确认合格品产出口径',answer:'',resolved:false},
  ]
  demo.tasks = [{id:'daily-task-failed',materialIds:['daily-pdf'],status:'failed',createdAt:dec7,finishedAt:dec7,reason:'演示任务超时，请重试。',results:[]}]
  demo.versions = [{id:'daily-v1',label:'V1.0',author:'周宁',createdAt:dated('2026-12-07','16:30'),summary:'首批工单日报口径',items:structuredClone(demo.requirements.filter(r=>r.status==='confirmed')),questions:[]}]
  return { users, projects, audit: [] as AuditEntry[] }
}

export function demoProjects(users: User[]): Project[] {
  const ownerIds=['zhouning','chenjia','linyue','xuzhou'].filter(id=>users.some(user=>user.id===id))
  if (!ownerIds.length || !ownerIds.includes('zhouning')) return []
  const categories=['delivery','data','research','other']
  const stages=['planning','design','implementation','acceptance']
  const statuses=['active','paused','completed']
  const topics=['供应链','经营分析','设备巡检','采购协同','工单日报','质量追溯']
  return Array.from({length:30},(_,index)=>{
    const number=String(index+1).padStart(2,'0')
    const ownerId=ownerIds[index%ownerIds.length]!
    const updatedAt=dated('2026-11-'+number)
    return {
      id:'local-example-'+number, name:'【演示】'+topics[index%topics.length]+' '+number,
      customer:'虚构客户 '+number, description:'本地分页、筛选与资料预览演示数据。', ownerId, updatedAt,
      type:categories[index%categories.length], stage:stages[Math.floor(index/3)%stages.length], status:statuses[index%statuses.length],
      members:[{userId:ownerId,role:'owner',joinedAt:updatedAt},...(ownerId==='zhouning'?[]:[{userId:'zhouning',role:'viewer',joinedAt:updatedAt} as Member])],
      materials:index===0?[{id:'demo-word-layout',name:'演示 Word 版式.docx',type:'DOCX',uploadedBy:'周宁',uploadedAt:updatedAt,status:'parsed',file:true,extracts:[]}]:[],
      requirements:[], questions:[], tasks:[], versions:[],
    }
  })
}
