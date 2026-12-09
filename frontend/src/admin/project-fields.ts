import type { ProjectSummary } from './types.ts'

export const projectTypes = ['delivery','data','research','other'] as const
export const projectStages = ['planning','design','implementation','acceptance'] as const
export const projectStatuses = ['active','paused','completed'] as const
export const projectLabels: Record<string,string> = {
  delivery:'交付', data:'数据', research:'调研', other:'其他',
  planning:'规划', design:'设计', implementation:'实施', acceptance:'验收',
  active:'进行中', paused:'已暂停', completed:'已完成',
}
export const projectDefaults = {type:'other',stage:'planning',status:'active'} as const

export interface ProjectFilters {
  query:string
  role:string
  type:string
  stage:string
  status:string
  order:'recent'|'oldest'
}

export function matchingProjects(rows: ProjectSummary[], filters: ProjectFilters) {
  const search=filters.query.trim().toLocaleLowerCase()
  return rows.filter(project=>
    [project.name,project.customer,project.ownerName].some(value=>value.toLocaleLowerCase().includes(search))
    && (!filters.role||project.myRole===filters.role)
    && (!filters.type||(project.type??projectDefaults.type)===filters.type)
    && (!filters.stage||(project.stage??projectDefaults.stage)===filters.stage)
    && (!filters.status||(project.status??projectDefaults.status)===filters.status))
    .sort((a,b)=>{
      const byDate=a.updatedAt.localeCompare(b.updatedAt)
      return (filters.order==='recent'?-byDate:byDate)||a.id.localeCompare(b.id)
    })
}
