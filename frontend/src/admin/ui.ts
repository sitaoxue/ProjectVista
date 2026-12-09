import { computed, inject, ref, watch, type InjectionKey, type Ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {t} from '../language'
import type { ProjectView } from './types'

export interface ProjectContext {
  project: Ref<ProjectView | undefined>
  refresh: () => Promise<void>
  change: <T>(path: string, body: object) => Promise<T>
}
export const projectKey: InjectionKey<ProjectContext> = Symbol('project')
export function useProject() { return inject(projectKey)! }

export const projectRoles = {owner:'负责人',editor:'编辑成员',viewer:'查看成员'} as const
export const platformRoles = {admin:'平台管理员',user:'普通用户'} as const
export const parseLabels = {pending:'未解析',running:'解析中',parsed:'已解析',failed:'解析失败',ready:'可预览'} as const
export const taskLabels = {running:'进行中',done:'已完成',failed:'分析失败'} as const
export const requirementLabels = {review:'待核对',clarify:'待澄清',confirmed:'已确认'} as const
export const sourceLabels = {ai:'AI 提取',manual:'人工录入'} as const
const dateFmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'short'})
export const dateTime=(value:string)=>dateFmt.format(new Date(value))
export const dateOnly=(value:string)=>dateTime(value).slice(0,10)
export const includes=(value:string, query:string)=>value.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
export function errorText(failure: unknown) { return failure instanceof Error?failure.message:'操作失败，请重试。' }

export function useAction() {
  const pending=ref(false), error=ref('')
  async function run<T>(work:()=>Promise<T>,notice?:string) {
    if (pending.value) return undefined
    pending.value=true
    error.value=''
    try {
      const result=await work()
      if (notice) ElMessage.success(t(notice))
      return result
    } catch (failure) { error.value=errorText(failure); return undefined }
    finally { pending.value=false }
  }
  return {pending,error,run}
}

export async function confirmAction(message: string, title='确认操作', danger=false) {
  try {
    await ElMessageBox.confirm(t(message),t(title),{
      confirmButtonText:t('确认'), cancelButtonText:t('取消'), type:'warning',
      customClass:'desk-confirm', confirmButtonClass:danger?'el-button--danger':'',
    })
    return true
  } catch { return false }
}

export function usePager<T>(rows:Ref<T[]>,page=ref(1),size=ref(10)) {
  const max=computed(()=>Math.max(1,Math.ceil(rows.value.length/size.value)))
  const current=computed(()=>Math.max(1,Math.min(page.value,max.value)))
  const shown=computed(()=>rows.value.slice((current.value-1)*size.value,current.value*size.value))
  watch(size,()=>{page.value=1},{flush:'sync'})
  watch(max,n=>{ if(page.value>n) page.value=n })
  return {page,size,max,shown}
}
