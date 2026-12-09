<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { ElButton } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import DeskHead from './DeskHead.vue'
import DeskFilters from './DeskFilters.vue'
import DeskEmpty from './DeskEmpty.vue'
import DeskError from './DeskError.vue'
import StatusBadge from './StatusBadge.vue'
import TablePager from './TablePager.vue'
import ProjectDialog from './ProjectDialog.vue'
import { currentUser,getProjects,request } from './service'
import { dateTime, projectRoles, useAction, usePager } from './ui'
import { matchingProjects,projectDefaults,projectLabels,projectStages,projectStatuses,projectTypes } from './project-fields'
import {t} from '../language'
import type { ProjectSummary } from './types'

const key='pv-project-list:'+currentUser.value?.id
const saved=(()=>{try { return JSON.parse(sessionStorage.getItem(key)??'{}') } catch { return {} }})()
const query=ref<string>(saved.query??''),role=ref<string>(saved.role??'')
const type=ref(''),stage=ref(''),status=ref(''),order=ref<'recent'|'oldest'>('recent')
const page=ref<number>(saved.page??1),size=ref<number>(saved.size??20)
const rows=ref<ProjectSummary[]>([]), open=ref(false)
const task=useAction()
const filters=computed(()=>matchingProjects(rows.value,{
  query:query.value, role:role.value, type:type.value, stage:stage.value, status:status.value, order:order.value,
}))
const pager=usePager(filters,page,size)
watch([query,role,type,stage,status,order],()=>{page.value=1})
watch([query,role,page,size],()=>sessionStorage.setItem(key,JSON.stringify({query:query.value,role:role.value,page:page.value,size:size.value})))
function clear() {query.value='';role.value='';type.value='';stage.value='';status.value='';order.value='recent';page.value=1}
async function load(){ const results=await task.run(getProjects); if(results) rows.value=results }
async function create(form:{name:string;customer:string;description:string}) {
  const result=await request<{id:string}>('/projects',form)
  clear()
  await load()
  return result
}
onMounted(load)
</script>

<template>
  <DeskHead :title="t('项目列表')"><ElButton type="primary" :icon="Plus" @click="open=true">{{t("新建项目")}}</ElButton></DeskHead>
  <section class="desk-card projects-card">
    <DeskFilters v-model="query" :placeholder="t('搜索项目名或客户名')" clear @clear="clear">
      <select v-model="role" :aria-label="t('本人角色')"><option value="">{{t("本人角色")}}</option><option v-for="(name,value) in projectRoles" :key="value" :value="value">{{t(name)}}</option></select>
      <select v-model="type" :aria-label="t('项目类型')"><option value="">{{t('全部类型')}}</option><option v-for="item in projectTypes" :key="item" :value="item">{{t(projectLabels[item]!)}}</option></select>
      <select v-model="stage" :aria-label="t('当前阶段')"><option value="">{{t('全部阶段')}}</option><option v-for="item in projectStages" :key="item" :value="item">{{t(projectLabels[item]!)}}</option></select>
      <select v-model="status" :aria-label="t('状态')"><option value="">{{t('全部状态')}}</option><option v-for="item in projectStatuses" :key="item" :value="item">{{t(projectLabels[item]!)}}</option></select>
    </DeskFilters>
    <DeskError :message="task.error.value" retry @retry="load" />
    <div class="desk-table-wrap">
      <table class="desk-table">
        <thead><tr><th>{{t("项目名称")}}</th><th>{{t("客户名称")}}</th><th>{{t('项目类型')}}</th><th>{{t('当前阶段')}}</th><th>{{t('状态')}}</th><th>{{t("负责人")}}</th><th>{{t("本人角色")}}</th><th :aria-sort="order==='recent'?'descending':'ascending'"><button type="button" class="desk-link" @click="order=order==='recent'?'oldest':'recent'">{{t('更新时间')}} {{order==='recent'?'↓':'↑'}}</button></th></tr></thead>
        <tbody>
          <tr v-for="row in pager.shown.value" :key="row.id">
            <td><RouterLink class="desk-link" :to="{name:'overview',params:{projectId:row.id}}">{{row.name}}</RouterLink></td>
            <td>{{row.customer||'—'}}</td><td>{{t(projectLabels[row.type??projectDefaults.type]??'—')}}</td><td>{{t(projectLabels[row.stage??projectDefaults.stage]??'—')}}</td><td>{{t(projectLabels[row.status??projectDefaults.status]??'—')}}</td><td>{{row.ownerName}}</td>
            <td><StatusBadge :tone="row.myRole">{{t(projectRoles[row.myRole])}}</StatusBadge></td><td>{{dateTime(row.updatedAt)}}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <DeskEmpty v-if="!pager.shown.value.length" :text="task.pending.value?t('正在加载…'):t('暂无符合条件的项目')" />
    <TablePager v-model:page="page" v-model:size="size" :max="pager.max.value" :total="filters.length" :unit="t('个项目')" />
  </section>
  <ProjectDialog v-model="open" :save="create" />
</template>
