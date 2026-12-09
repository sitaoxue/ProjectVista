export const kinds=['上线报告','交接文档','验收单'] as const
export const outcomes=['待确认','通过','不通过'] as const
export const conclusions=['待验收','验收通过','验收不通过'] as const
export type Kind=typeof kinds[number]
export type Status='草稿'|'待确认'|'已确认'
export interface Template {id:string;name:string;kind:Kind;sections?:string[];projectId?:string}
export const templates:Template[]=kinds.map((kind,index)=>({id:'standard-'+index,name:'标准'+kind,kind}))
export interface Source {kind:'requirements'|'warehouse'|'dictionary'|'release';id:string;version:string;label:string}
export interface Settings {
  templateId:string; environment:string; date:string; lead:string; receiver:string;
  requirementId:string; designId:string; releaseKey:string; includeModel:boolean;includeDictionary:boolean;includeRelease:boolean
}
export interface Section {title:string;text:string}
export interface Deliverable {name:string;purpose:string;source:string}
export interface Acceptance {id:string;name:string; basis:string;result:typeof outcomes[number]}
export interface Content {sections:Section[];deliverables:Deliverable[];acceptance:Acceptance[];conclusion:typeof conclusions[number];opinion:string}
export interface DocumentVersion {
  revision:number; status:Status; actor:string; updatedAt:string; settings:Settings; content:Content; references:Source[]
  leadName?:string; receiverName?:string; templateName?:string
}
export interface DeliveryDocument {id:string;kind:Kind;name:string;versions:DocumentVersion[]}
export interface DeliveryOptions {templates:Template[];designs:{id:string;label:string}[];releases:{id:string;label:string}[]}
export interface DocumentSummary {id:string;kind:Kind;name:string;status:Status;revision:number;actor:string;updatedAt:string}
export interface QuoteLine {id:string;name:string;days:string;price:string}
export interface Quote {revision:number;lines:QuoteLine[];note:string}
export interface TimeEntry {id:string;date:string;memberId:string;memberName:string;work:string;hours:string;rate:string}
export interface TimeBook {revision:number;planned:string;budget:string;entries:TimeEntry[]}
export interface TimeFilters {from:string;to:string;member:string;work:string}
export const blankFilters:TimeFilters={from:'',to:'',member:'',work:''}
export const clone=<T>(value:T):T=>JSON.parse(JSON.stringify(value))
export const blankContent=():Content=>({sections:[],deliverables:[],acceptance:[],conclusion:'待验收',opinion:''})
export const blankSettings=(templateId:string):Settings=>({templateId,environment:'',date:'',lead:'',receiver:'',requirementId:'',designId:'',releaseKey:'',includeModel:false,includeDictionary:false,includeRelease:false})
export const versionLabel=(revision:number)=>'V0.'+revision

export function hundredths(value:string):bigint|undefined {
  const match=/^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(value.trim())
  if(!match)return
  return BigInt(match[1])*100n+BigInt((match[2]??'').padEnd(2,'0'))
}
export const plain=(amount:bigint)=>String(amount/100n)+'.'+String(amount%100n).padStart(2,'0')
export const amountText=(amount:bigint)=>plain(amount).replace(/\B(?=(\d{3})+\.)/g,',')
export const quantityText=(value:bigint)=>plain(value).replace(/\.00$/,'').replace(/(\.\d)0$/,'$1')
export const multiply=(quantity:string,rate:string)=>((hundredths(quantity)??0n)*(hundredths(rate)??0n)+50n)/100n
export function totals<T>(items:T[],quantity:(item:T)=>string,rate:(item:T)=>string) {
  return items.reduce((sum,item)=>({quantity:sum.quantity+(hundredths(quantity(item))??0n),amount:sum.amount+multiply(quantity(item),rate(item))}),{quantity:0n,amount:0n})
}
export function filterTimes(entries:TimeEntry[],filter:TimeFilters) {
  return entries.filter(entry=>(!filter.from||entry.date>=filter.from)&&(!filter.to||entry.date<=filter.to)&&
    (!filter.member||entry.memberId===filter.member)&&(!filter.work||entry.work===filter.work))
}
