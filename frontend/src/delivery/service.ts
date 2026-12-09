import {computed} from 'vue'
import {useRoute} from 'vue-router'
import {ServiceError} from '../admin/service'
export function useDeliveryPath(section:string) {
  const route=useRoute()
  return computed(()=>'/projects/'+encodeURIComponent(String(route.params.projectId))+'/'+section)
}
export async function download(path:string,filename:string) {
  const response=await fetch('/api'+path,{signal:AbortSignal.timeout(15000),cache:'no-store'})
  if(!response.ok){
    const data=await response.json().catch(()=>null)
    throw new ServiceError(response.status,data?.message??'导出失败，请重试。')
  }
  const url=URL.createObjectURL(await response.blob())
  const link=document.createElement('a')
  link.href=url
  link.download=filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(url),3000)
}
