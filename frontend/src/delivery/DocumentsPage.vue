<script setup lang="ts">
import {t} from '../language'
import {computed,ref,watch} from 'vue'
import {ElButton,ElDialog} from 'element-plus'
import {Plus} from '@element-plus/icons-vue'
import {RouterLink,useRouter} from 'vue-router'
import DeskHead from '../admin/DeskHead.vue'
import DeskFilters from '../admin/DeskFilters.vue'
import DeskError from '../admin/DeskError.vue'
import DeskEmpty from '../admin/DeskEmpty.vue'
import StatusBadge from '../admin/StatusBadge.vue'
import TablePager from '../admin/TablePager.vue'
import {request} from '../admin/service'
import {dateTime,includes,useAction,usePager,useProject} from '../admin/ui'
import {kinds,versionLabel,type DeliveryDocument,type DeliveryOptions,type DocumentSummary,type Kind} from './model'
import {useDeliveryPath} from './service'

const {project}=useProject(), router=useRouter(), base=useDeliveryPath('documents')
const query=ref(''), status=ref(''), kind=ref<Kind|''>(''), chosen=ref<Kind>('上线报告')
const name=ref(''),templateId=ref(''),open=ref(false)
const list=ref<DocumentSummary[]>([]), options=ref<DeliveryOptions>()
const loader=useAction(),creator=useAction()
const templates=computed(()=>options.value?.templates.filter(t=>t.kind===chosen.value)??[])
const filtered=computed(()=>list.value.filter(row=>(!kind.value||row.kind===kind.value)&&(!status.value||row.status===status.value)&&includes(row.name,query.value)))
const pager=usePager(filtered)
watch([query,status,kind],()=>{pager.page.value=1})
watch(templates,rows=>{templateId.value=rows[0]?.id??''},{immediate:true})
async function reload(){
  const path=base.value
  await loader.run(async()=>{
    const [documents,available]=await Promise.all([request<DocumentSummary[]>(path),request<DeliveryOptions>(path+'/options')])
    if(path===base.value){list.value=documents;options.value=available}
  })
}
watch(base,()=>void reload(),{immediate:true})
const link=(id:string)=>({name:'delivery-document',params:{projectId:project.value?.id,documentId:id}})
function start(){chosen.value=kind.value||'上线报告';name.value='';creator.error.value='';open.value=true}
async function create(){
  const doc=await creator.run(()=>request<DeliveryDocument>(base.value,{name:name.value,kind:chosen.value,templateId:templateId.value}))
  if(doc){open.value=false;await router.push(link(doc.id))}
}
</script>

<template>
  <DeskHead :title="t('交付文档')">
    <ElButton v-if="project?.myRole!=='viewer'" type="primary" :icon="Plus" :disabled="!options" @click="start">{{t("生成文档")}}</ElButton>
  </DeskHead>
  <section class="desk-card">
    <nav class="desk-tabs" :aria-label="t('文档类型')">
      <button v-for="mode in ['',...kinds]" :key="mode" type="button" :aria-current="kind===mode?'page':undefined" @click="kind=mode as Kind|''">{{t(mode)||t("全部文档")}}</button>
    </nav>
    <DeskFilters v-model="query" :placeholder="t('搜索文档名称')" clear @clear="query='';status=''">
      <select v-model="status" :aria-label="t('状态')"><option value="">{{t("状态")}}</option><option v-for="value in ['草稿','待确认','已确认']" :key="value" :value="value">{{t(value)}}</option></select>
    </DeskFilters>
    <DeskError :message="loader.error.value" retry @retry="reload" />
    <div class="desk-table-wrap">
      <table class="desk-table">
        <thead><tr><th>{{t("文档名称")}}</th><th>{{t("类型")}}</th><th>{{t("最新版本")}}</th><th>{{t("状态")}}</th><th>{{t("更新人")}}</th><th>{{t("更新时间")}}</th><th>{{t("操作")}}</th></tr></thead>
        <tbody><tr v-for="row in pager.shown.value" :key="row.id">
          <td>{{row.name}}</td><td>{{t(row.kind)}}</td><td>{{versionLabel(row.revision)}}</td>
          <td><StatusBadge :tone="row.status==='已确认'?'good':row.status==='待确认'?'running':'viewer'">{{t(row.status)}}</StatusBadge></td>
          <td>{{row.actor}}</td><td>{{dateTime(row.updatedAt)}}</td><td><RouterLink class="desk-link" :to="link(row.id)" :aria-label="t('打开 ')+row.name">{{t("打开")}}</RouterLink></td>
        </tr></tbody>
      </table>
    </div>
    <DeskEmpty v-if="!filtered.length" :text="loader.pending.value?t('正在加载…'):t('暂无符合条件的文档')" />
    <TablePager v-model:page="pager.page.value" v-model:size="pager.size.value" :total="filtered.length" :max="pager.max.value" :unit="t('份文档')" />
  </section>
  <ElDialog append-to-body v-model="open" class="desk-dialog" :title="t('生成文档')" :close-on-click-modal="false">
    <form id="delivery-create" @submit.prevent="create">
      <label>{{t("文档类型")}}<select v-model="chosen"><option v-for="value in kinds" :key="value" :value="value">{{t(value)}}</option></select></label>
      <label>{{t("模板")}}<select v-model="templateId" required><option v-for="template in templates" :key="template.id" :value="template.id">{{template.name}}</option></select></label>
      <label>{{t("文档名称")}}<input v-model="name" maxlength="180" :placeholder="project?.name+chosen" /></label>
      <DeskError :message="creator.error.value" />
    </form>
    <template #footer><ElButton @click="open=false">{{t("取消")}}</ElButton><ElButton type="primary" native-type="submit" form="delivery-create" :loading="creator.pending.value">{{t("进入编辑")}}</ElButton></template>
  </ElDialog>
</template>
