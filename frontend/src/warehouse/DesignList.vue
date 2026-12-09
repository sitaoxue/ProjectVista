<script setup lang="ts">
import {t} from '../language'
import {computed, ref, watch} from 'vue'
import {ElButton, ElDialog} from 'element-plus'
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
import type {Design,DesignSummary} from './types'

const {project}=useProject()
const router=useRouter()
const search=ref(''), status=ref(''), name=ref(''), open=ref(false)
const rows=ref<DesignSummary[]>([])
const list=useAction(),action=useAction()
const base=computed(()=>'/projects/'+encodeURIComponent(project.value!.id)+'/warehouse')
const filtered=computed(()=>rows.value.filter(row=>includes(row.name,search.value)&&(!status.value||row.status===status.value)))
const pager=usePager(filtered)
watch([search,status],()=>{pager.page.value=1})
async function load(){
  const result=await list.run(()=>request<DesignSummary[]>(base.value))
  if(result) rows.value=result
}
watch(()=>project.value?.id,()=>{if(project.value)void load()},{immediate:true})
function link(row:Design|DesignSummary){return {name:'warehouse-design',params:{projectId:project.value!.id,designId:row.id,stage:row.stage}}}
async function create(){
  const row=await action.run(()=>request<Design>(base.value,{name:name.value}),'设计已创建')
  if(row){open.value=false;await router.push(link(row))}
}
</script>

<template>
  <DeskHead :title="t('数仓设计')"><ElButton v-if="project?.myRole!=='viewer'" type="primary" :icon="Plus" @click="name='';action.error.value='';open=true">{{t("新建设计")}}</ElButton></DeskHead>
  <section class="desk-card">
    <DeskFilters v-model="search" :placeholder="t('搜索设计名称')" clear @clear="search='';status=''">
      <select v-model="status" :aria-label="t('设计状态')"><option value="">{{t("设计状态")}}</option><option v-for="value in ['设计中','待补充','已完成']" :key="value" :value="value">{{t(value)}}</option></select>
    </DeskFilters>
    <DeskError :message="list.error.value" retry @retry="load" />
    <div class="desk-table-wrap"><table class="desk-table">
      <thead><tr><th>{{t("设计名称")}}</th><th>{{t("目标引擎")}}</th><th>{{t("状态")}}</th><th>{{t("最近更新")}}</th><th>{{t("操作")}}</th></tr></thead>
      <tbody><tr v-for="row in pager.shown.value" :key="row.id">
        <td><RouterLink :to="link(row)" class="desk-link">{{row.name}}</RouterLink></td><td>{{row.engine}}</td>
        <td><StatusBadge :tone="row.status==='已完成'?'good':row.status==='待补充'?'review':'running'">{{t(row.status)}}</StatusBadge></td>
        <td>{{dateTime(row.updatedAt)}}</td><td><RouterLink :to="link(row)" class="desk-link" :aria-label="t('打开 ')+row.name">{{t("打开")}}</RouterLink></td>
      </tr></tbody>
    </table></div>
    <DeskEmpty v-if="!filtered.length" :text="list.pending.value?t('正在加载…'):t('暂无符合条件的设计')" />
    <TablePager v-model:page="pager.page.value" v-model:size="pager.size.value" :total="filtered.length" :max="pager.max.value" :unit="t('项设计')" />
  </section>
  <ElDialog append-to-body v-model="open" :title="t('新建设计')" class="desk-dialog" :close-on-click-modal="false">
    <form id="warehouse-create" @submit.prevent="create">
      <label>{{t("设计名称")}}<input v-model="name" maxlength="120" required /></label>
      <DeskError :message="action.error.value" />
    </form>
    <template #footer><ElButton @click="open=false">{{t("取消")}}</ElButton><ElButton type="primary" native-type="submit" form="warehouse-create" :loading="action.pending.value">{{t("创建设计")}}</ElButton></template>
  </ElDialog>
</template>
