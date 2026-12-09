<script setup lang="ts">
import {t} from '../language'
import FileButton from './FileButton.vue'
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { ElButton, ElDialog, ElDrawer } from 'element-plus'
import { EditPen, List, Upload } from '@element-plus/icons-vue'
import DeskHead from './DeskHead.vue'
import DeskFilters from './DeskFilters.vue'
import DeskError from './DeskError.vue'
import DeskEmpty from './DeskEmpty.vue'
import TablePager from './TablePager.vue'
import StatusBadge from './StatusBadge.vue'
import MaterialPreview from './MaterialPreview.vue'
import { materialFile, mockMode } from './service'
import { dateOnly, dateTime, includes, parseLabels, taskLabels, useAction, usePager, useProject } from './ui'
import type { Material, Task } from './types'

const route=useRoute(), ctx=useProject(), project=ctx.project
const writable=computed(()=>!!project.value && project.value.myRole!=='viewer')
const query=ref(''),type=ref(''),state=ref('')
const selected=ref<string[]>([])
const rows=computed(()=>project.value?.materials.filter(m=>includes(m.name,query.value)&&(!type.value||m.type===type.value)&&(!state.value||m.status===state.value))??[])
const pager=usePager(rows)
watch([query,type,state],()=>{pager.page.value=1})
const validSelection=computed(()=>selected.value.filter(id=>project.value?.materials.some(m=>m.id===id && m.status==='parsed')))
const currentSelectable=computed(()=>pager.shown.value.filter(m=>m.status==='parsed').map(m=>m.id))
function selectPage(value:boolean) {
  selected.value=value?[...new Set([...selected.value,...currentSelectable.value])]:selected.value.filter(id=>!currentSelectable.value.includes(id))
}
const preview=ref(false),previewId=ref('')
function show(m:Material) {previewId.value=m.id;preview.value=true}
const editor=ref(false), mode=ref<'file'|'text'>('file'), title=ref(''),text=ref(''),file=ref<File>()
const tasks=ref(false), selectedTask=ref('')
const task=useAction()
const activeTask=computed(()=>project.value?.tasks.find(t=>t.id===selectedTask.value))
const running=computed(()=>project.value?.tasks.filter(t=>t.status==='running').length??0)

function open(kind:'file'|'text') {
  task.error.value=''; mode.value=kind; title.value=''; text.value=''; file.value=undefined; editor.value=true
}
watch(()=>[route.query.action,route.query.task],([action,id])=>{
  if (typeof id==='string') { selectedTask.value=id; tasks.value=true }
  if (writable.value && action==='upload') open('file')
  if (writable.value && action==='text') open('text')
},{immediate:true})

function makeBase64(input:File) {
  return new Promise<string>((resolve,reject)=>{
    const reader=new FileReader()
    reader.onerror=()=>reject(new Error('无法读取文件。'))
    reader.onload=()=>resolve(String(reader.result).split(',')[1])
    reader.readAsDataURL(input)
  })
}
async function submit() {
  const result=await task.run(async()=>{
    if (mode.value==='text') return ctx.change<Material>('materials',{type:'文字',name:title.value,text:text.value})
    if (!file.value) throw new Error(mockMode?'请选择 DOCX、XLSX 或 PDF 文件。':'请选择 DOCX 文件。')
    if (file.value.size>10*1024*1024) throw new Error('文件不得超过 10 MB。')
    return ctx.change<Material>('materials',{name:file.value.name,content:await makeBase64(file.value)})
  },mode.value==='text'?'文字资料已录入':mockMode?'文件已上传，等待解析':'文件已上传')
  if (result) { editor.value=false }
}
async function analyze(retry?:string) {
  const result=await task.run(()=>ctx.change<Task>(retry?'tasks/'+retry:'tasks',{materialIds:validSelection.value}),'分析任务已提交')
  if (result) { selectedTask.value=result.id; tasks.value=true; selected.value=[] }
}
</script>

<template>
  <template v-if="project">
    <DeskHead :title="t('需求资料')">
      <template v-if="writable">
        <ElButton :icon="EditPen" @click="open('text')">{{t("录入文字")}}</ElButton>
        <ElButton type="primary" :icon="Upload" @click="open('file')">{{t("上传文件")}}</ElButton>
      </template>
    </DeskHead>
    <section class="desk-card">
      <DeskFilters v-model="query" :placeholder="t('搜索资料名称')" clear @clear="query='';type='';state=''">
        <select v-model="type" :aria-label="t('文件类型')"><option value="">{{t("文件类型")}}</option><option v-for="value in ['DOCX','XLSX','PDF','文字']" :key="value" :value="value">{{t(value)}}</option></select>
        <select v-model="state" :aria-label="t('解析状态')"><option value="">{{t("解析状态")}}</option><option v-for="(label,value) in parseLabels" :key="value" :value="value">{{t(label)}}</option></select>
      </DeskFilters>
      <DeskError v-if="!editor && !tasks" :message="task.error.value" />
      <div v-if="mockMode" class="materials-selection">
        <div class="desk-actions">
          <span>{{t("已选")}} {{validSelection.length}} {{t("份资料")}}</span>
          <ElButton v-if="writable" type="primary" :disabled="!validSelection.length" :loading="task.pending.value && !editor" @click="analyze()">{{t("发起 AI 分析")}}</ElButton>
        </div>
        <button type="button" class="desk-link" @click="tasks=true"><List /> {{t("分析任务")}} <small class="desk-muted">{{running}} {{t("项进行中")}}</small></button>
      </div>
      <div class="desk-table-wrap"><table class="desk-table">
        <thead><tr><th v-if="writable"><input type="checkbox" :aria-label="t('全选本页已解析资料')" :disabled="!currentSelectable.length" :checked="!!currentSelectable.length && currentSelectable.every(id=>selected.includes(id))" @change="selectPage(($event.target as HTMLInputElement).checked)" /></th><th>{{t("资料名称")}}</th><th>{{t("类型")}}</th><th>{{t("上传人")}}</th><th>{{t("上传时间")}}</th><th>{{t("解析状态")}}</th><th>{{t("操作")}}</th></tr></thead>
        <tbody>
          <tr v-for="row in pager.shown.value" :key="row.id" :data-selected="selected.includes(row.id)">
            <td v-if="writable"><input type="checkbox" v-model="selected" :value="row.id" :disabled="row.status!=='parsed'" :aria-label="t('选择 ')+row.name" /></td>
            <td>{{row.name}}</td><td>{{t(row.type)}}</td><td>{{row.uploadedBy}}</td><td>{{dateOnly(row.uploadedAt)}}</td>
            <td><StatusBadge :tone="row.status">{{t(parseLabels[row.status])}}</StatusBadge></td>
            <td><div class="desk-actions">
              <button type="button" class="desk-link" @click="show(row)">{{t("查看")}}</button>
              <a v-if="row.file" class="desk-link" :href="materialFile(project.id,row.id)" download>{{t("下载")}}</a>
              <button v-if="writable && row.status==='failed'" type="button" class="desk-link" @click="task.run(()=>ctx.change('materials/'+row.id+'/retry',{}))">{{t("重试解析")}}</button>
            </div></td>
          </tr>
        </tbody>
      </table></div>
      <DeskEmpty v-if="!rows.length" :text="t('暂无符合条件的资料')" />
      <TablePager v-model:page="pager.page.value" v-model:size="pager.size.value" :total="rows.length" :max="pager.max.value" :unit="t('份资料')" />
    </section>

    <ElDialog append-to-body v-model="editor" class="desk-dialog" :title="mode==='file'?t('上传文件'):t('录入文字')" :close-on-click-modal="false">
      <form id="material-editor" @submit.prevent="submit">
        <div v-if="mode==='file'"><FileButton :accept="mockMode?'.docx,.xlsx,.pdf':'.docx'" :busy="task.pending.value" :filename="file?.name" @select="file=$event" /><small class="desk-muted">{{mockMode?t("支持 DOCX、XLSX 和 PDF，最大 10 MB。"):t("支持 DOCX，最大 10 MB。")}}</small></div>
        <template v-else><label>{{t("资料名称")}}<input v-model="title" required maxlength="160" /></label><label>{{t("资料正文")}}<textarea v-model="text" required maxlength="50000"></textarea></label></template>
        <DeskError :message="task.error.value" />
      </form>
      <template #footer><ElButton :disabled="task.pending.value" @click="editor=false">{{t("取消")}}</ElButton><ElButton type="primary" native-type="submit" form="material-editor" :loading="task.pending.value">{{mode==='file'?t("上传"):t("保存")}}</ElButton></template>
    </ElDialog>
    <MaterialPreview v-model="preview" :material-id="previewId" />
    <ElDrawer append-to-body size="var(--pv-drawer-size)" v-model="tasks" class="desk-drawer" :title="t('分析任务')">
      <p class="desk-muted">{{mockMode?t("本地 AI 模拟分析"):t("AI 分析")}} · {{running}} {{t("项进行中")}}</p>
      <DeskError :message="task.error.value" />
      <div v-for="entry in project.tasks" :key="entry.id" class="desk-extract">
        <button class="desk-link" type="button" @click="selectedTask=entry.id">{{dateTime(entry.createdAt)}} · {{entry.materialIds.length}} {{t("份资料")}}</button>
        <StatusBadge :tone="entry.status">{{t(taskLabels[entry.status])}}</StatusBadge>
        <template v-if="activeTask?.id===entry.id">
          <p>{{t("资料范围 ·")}} {{entry.materialIds.map(mid=>project?.materials.find(m=>m.id===mid)?.name ?? mid).join('、')}}</p>
          <p v-if="entry.retryOf" class="desk-muted">{{t("重试自")}} <button class="desk-link" @click="selectedTask=entry.retryOf!">{{dateTime(project.tasks.find(t=>t.id===entry.retryOf)?.createdAt ?? entry.createdAt)}}</button></p>
          <p v-if="entry.reason" class="desk-error">{{t(entry.reason)}}</p>
          <ElButton v-if="writable && entry.status==='failed'" type="primary" :loading="task.pending.value" @click="analyze(entry.id)">{{t("重试任务")}}</ElButton>
          <template v-if="entry.status==='done'">
            <p>{{mockMode?t("模拟结果"):t("分析结果")}} · {{entry.results.length}} {{t("条需求")}}</p>
            <ul><li v-for="rid in entry.results" :key="rid"><RouterLink class="desk-link" :to="{name:'requirements',params:{projectId:project.id},query:{requirement:rid}}">{{project.requirements.find(r=>r.id===rid)?.title || rid}}</RouterLink></li></ul>
          </template>
        </template>
      </div>
      <DeskEmpty v-if="!project.tasks.length" :text="t('暂无分析任务')" />
      <template #footer><ElButton @click="tasks=false">{{t("关闭")}}</ElButton></template>
    </ElDrawer>
  </template>
</template>
