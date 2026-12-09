<script setup lang="ts">
import {t} from '../language'
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { ElButton } from 'element-plus'
import { Calendar, CircleCheck, Collection, DataAnalysis, Document, EditPen, Flag, Upload, User, Warning } from '@element-plus/icons-vue'
import DeskHead from './DeskHead.vue'
import DeskEmpty from './DeskEmpty.vue'
import ProjectDialog from './ProjectDialog.vue'
import StatusBadge from './StatusBadge.vue'
import { mockMode } from './service'
import { dateTime, useProject } from './ui'

const ctx=useProject(), project=ctx.project
const edit=ref(false)
const counts=computed(()=>[
  {name:'资料数',value:project.value?.materials.length,icon:Collection},
  {name:'待核对需求',value:project.value?.requirements.filter(r=>r.status==='review').length,icon:CircleCheck},
  {name:'未解决问题',value:project.value?.questions.filter(q=>!q.resolved).length,icon:Warning},
  {name:'已确认需求',value:project.value?.requirements.filter(r=>r.status==='confirmed').length,icon:Flag},
])
const todos=computed(()=>{
  const p=project.value
  if(!p) return []
  return [
    ...p.questions.filter(q=>!q.resolved).map(q=>({title:q.title,failed:false,icon:Warning,route:{name:'requirements',query:{tab:'questions',question:q.id}}})),
    ...p.tasks.filter(t=>t.status==='failed' && !p.tasks.some(other=>other.retryOf===t.id && other.status!=='failed')).map(t=>({title:(p.materials.find(m=>m.id===t.materialIds[0])?.name??'资料')+'分析',failed:true,icon:Document,route:{name:'materials',query:{task:t.id}}})),
    ...p.requirements.filter(r=>r.status==='review').map(r=>({title:'核对'+r.title,failed:false,icon:DataAnalysis,route:{name:'requirements',query:{requirement:r.id}}})),
  ].slice(0,5)
})
const latest=computed(()=>project.value?.versions[0])
</script>

<template>
  <template v-if="project">
    <DeskHead :title="project.name" :subtitle="project.customer">
      <ElButton v-if="project.myRole==='owner'" plain type="primary" :icon="EditPen" @click="edit=true">{{t("编辑项目信息")}}</ElButton>
    </DeskHead>
    <section class="desk-card overview-meta">
      <div><User /><span><small>{{t("项目负责人")}}</small>{{project.ownerName}}</span></div>
      <div><Calendar /><span><small>{{t("最近更新")}}</small>{{dateTime(project.updatedAt)}}</span></div>
      <div><Document /><span><small>{{t("项目简述")}}</small>{{project.description || '—'}}</span></div>
    </section>
    <section v-if="mockMode" class="desk-card overview-progress">
      <h2>{{t("需求调研进度")}}</h2>
      <div class="overview-counts">
        <div v-for="stat in counts" :key="stat.name"><component :is="stat.icon" /><span>{{t(stat.name)}}<strong>{{stat.value}}</strong></span></div>
      </div>
    </section>
    <div v-if="mockMode" class="overview-columns">
      <section class="desk-card overview-todos">
        <h2>{{t("当前待办")}}</h2>
        <div v-for="item in todos" :key="item.title" class="overview-row"><component :is="item.icon" /><span>{{item.title}}<b v-if="item.failed">{{t("失败")}}</b></span><RouterLink class="desk-link" :to="{...item.route,params:{projectId:project.id}}">{{t("查看")}}</RouterLink></div>
        <DeskEmpty v-if="!todos.length" :text="t('暂无待办')" />
      </section>
      <div class="overview-stack">
        <section class="desk-card">
          <h2>{{t("最近确认版本")}}</h2>
          <div v-if="latest" class="overview-version">
            <StatusBadge tone="owner">{{latest.label}}</StatusBadge>
            <span>{{t("确认人")}} {{latest.author}}<br />{{dateTime(latest.createdAt)}}<br />{{t("纳入")}} {{latest.items.length}} {{t("条需求")}}</span>
            <RouterLink class="desk-link" :to="{name:'requirements',params:{projectId:project.id},query:{tab:'versions',version:latest.id}}">{{t("查看版本")}}</RouterLink>
          </div>
          <DeskEmpty v-else :text="t('暂无确认版本')" />
        </section>
        <section class="desk-card">
          <h2>{{t("常用入口")}}</h2>
          <div v-if="project.myRole!=='viewer'" class="desk-actions">
            <ElButton type="primary" :icon="Upload" tag="a" :href="$router.resolve({name:'materials',params:{projectId:project.id},query:{action:'upload'}}).href" @click.prevent="$router.push({name:'materials',params:{projectId:project.id},query:{action:'upload'}})">{{t("上传资料")}}</ElButton>
            <ElButton type="primary" plain :icon="Document" @click="$router.push({name:'requirements',params:{projectId:project.id},query:{action:'create'}})">{{t("录入需求")}}</ElButton>
          </div>
          <RouterLink class="desk-link overview-questions" :to="{name:'requirements',params:{projectId:project.id},query:{tab:'questions'}}">{{t("查看待确认问题")}}</RouterLink>
        </section>
      </div>
    </div>
    <ProjectDialog v-model="edit" :project="project" :save="form=>ctx.change('info',form)" />
  </template>
</template>
