export const layers = ['ODS','DIM','DWD','DWS','ADS'] as const
export const layerNames = {ODS:'原始数据', DIM:'维度', DWD:'明细', DWS:'汇总', ADS:'应用'}
export const rules = ['直接映射','提取日期','类型转换','自定义规则'] as const
export type Layer = typeof layers[number]
export type Engine = 'MySQL' | 'StarRocks'
export type Status = '设计中' | '待补充' | '已完成'
export type Rule = typeof rules[number]
export interface Field {
  id:string; name:string; type:string; nullable:boolean; defaultValue:string; comment:string
}
export interface Table {
  id:string; name:string; title:string; schema:string; layer:Layer; grain:string
  fields:Field[]; keys:string[]; keyKind:'PRIMARY'|'DUPLICATE'; distribution:string
  definitions:string[]
}
export interface Ref {tableId:string; fieldId:string}
export interface Mapping {
  id:string; target:Ref; sources:Ref[]; rule:Rule; expression:string; join:string; grain:string; note:string
}
export interface Dependency {id:string; source:string; target:string; condition:string}
export interface Plan {tables:Table[]; mappings:Mapping[]; dependencies:Dependency[]; notes:string[]}
export interface DesignInput {
  goal:string; indicators:string; grain:string; cadence:string; ddl:string; versionId:string; sourceEngine:Engine; engine:Engine
}
export const blankInput:DesignInput={goal:'',indicators:'',grain:'',cadence:'每日',ddl:'',versionId:'',sourceEngine:'MySQL',engine:'StarRocks'}
export interface Finding {category:string; severity:'提示'|'阻断'; message:string; tableId?:string; fieldId?:string; mappingId?:string}
export interface Check {revision:number; issues:Finding[]; sql:string}
export interface Design {
  id:string; projectId:string; name:string; updatedAt:string; revision:number; status:Status
  input:DesignInput; sources:Table[]; plan:Plan; check?:Check; stage:'input'|'workbench'|'export'
}
export type DesignSummary = Pick<Design,'id'|'name'|'updatedAt'|'status'|'stage'> & {engine:Engine}
export const emptyPlan=():Plan=>({tables:[],mappings:[],dependencies:[],notes:[]})
export const newId=()=>crypto.randomUUID()
export const clone=<T>(value:T):T=>JSON.parse(JSON.stringify(value))
export function locate(tables:Table[], ref:Ref) {
  const table=tables.find(item=>item.id===ref.tableId)
  return {table,field:table?.fields.find(item=>item.id===ref.fieldId)}
}
export function refName(tables:Table[], ref:Ref) {
  const {table,field}=locate(tables,ref)
  return table && field ? tableLabel(table)+'.'+field.name : '无效引用'
}
export const tableLabel=(table:Table)=>table.schema?table.schema+'.'+table.name:table.name
