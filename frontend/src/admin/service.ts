import { shallowRef } from 'vue'
import type { AuditEntry, ProjectView, ProjectSummary, User } from './types'

export const currentUser = shallowRef<User>()
export const mockMode = import.meta.env.VITE_DATA_MODE === 'mock'

export class ServiceError extends Error {
  readonly status: number
  readonly errors?: Record<string,string>
  constructor(status: number, message: string, errors?: Record<string,string>) {
    super(message)
    this.status = status
    this.errors = errors
  }
}

export async function request<T>(path: string, payload?: object, signal?:AbortSignal): Promise<T> {
  let response: Response
  try {
    response = await fetch('/api'+path, {
      method: payload === undefined ? 'GET' : 'POST',
      headers: payload === undefined ? undefined : {'Content-Type':'application/json'},
      body: payload === undefined ? undefined : JSON.stringify(payload),
      cache:'no-store', signal:signal ? AbortSignal.any([signal,AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000),
    })
  } catch { throw new ServiceError(0,'无法连接服务，请检查 API 后重试。') }
  if (!response.ok) {
    const data = await response.json().catch(()=>null)
    if (response.status===401) currentUser.value=undefined
    throw new ServiceError(response.status,data?.message ?? '服务暂不可用，请重试。',data?.errors)
  }
  try { return await response.json() as T }
  catch { throw new ServiceError(response.status,'服务返回的内容无效，请重试。') }
}

export async function refreshSession() {
  currentUser.value = await request<User>('/auth/session')
  return currentUser.value
}
export async function logout() {
  await request('/auth/logout',{})
  currentUser.value=undefined
}
export const getProjects=()=>request<ProjectSummary[]>('/projects')
export const getProject=(id:string)=>request<ProjectView>('/projects/'+encodeURIComponent(id))
export const getUsers=()=>request<User[]>('/users')
export const getAudit=()=>request<AuditEntry[]>('/audit')
const materialPath=(project:string,material:string)=>'/projects/'+encodeURIComponent(project)+'/materials/'+encodeURIComponent(material)
export const materialFile=(project:string,material:string)=>'/api'+materialPath(project,material)+'/file'
export const materialPreview=(project:string,material:string)=>materialPath(project,material)+'/preview'
