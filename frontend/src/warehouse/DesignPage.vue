<script setup lang="ts">
import {t} from '../language'
import {computed,onMounted,onUnmounted,ref,watch} from 'vue'
import {RouterLink,onBeforeRouteLeave,onBeforeRouteUpdate,useRoute,useRouter} from 'vue-router'
import {ElButton,ElDialog} from 'element-plus'
import {Check,Download,RefreshRight,VideoPlay} from '@element-plus/icons-vue'
import DeskHead from '../admin/DeskHead.vue'
import DeskError from '../admin/DeskError.vue'
import DeskEmpty from '../admin/DeskEmpty.vue'
import StatusBadge from '../admin/StatusBadge.vue'
import {mockMode,request} from '../admin/service'
import {confirmAction,errorText,useProject} from '../admin/ui'
import DesignInputPanel from './DesignInputPanel.vue'
import DesignModels from './DesignModels.vue'
import DesignMappings from './DesignMappings.vue'
import DesignLineage from './DesignLineage.vue'
import {checkCategories} from './plan'
import {blankInput,clone,emptyPlan,type Design,type DesignInput,type Finding,type Plan,type Table} from './types'
import './warehouse.css'

const route=useRoute(),router=useRouter(),{project}=useProject()
const stored=ref<Design>()
const input=ref<DesignInput>({...blankInput}),sources=ref<Table[]>([]),plan=ref<Plan>(emptyPlan())
const error=ref(''),notice=ref(''),parseError=ref(''),pending=ref(false),loading=ref(false)
const candidate=ref<{sources:Table[];plan:Plan}>(),candidateOpen=ref(false)
const stageLabels={input:'设计输入',workbench:'数仓设计',export:'检查与导出'} as const
type Stage=keyof typeof stageLabels
const stage=computed<Stage>(()=>route.params.stage==='workbench'||route.params.stage==='export'||route.params.stage==='input'?route.params.stage:stored.value?.stage??'input')
const base=computed(()=>'/projects/'+encodeURIComponent(String(route.params.projectId))+'/warehouse/'+encodeURIComponent(String(route.params.designId)))
const writable=computed(()=>!!project.value && project.value.myRole!=='viewer')
const selection=ref(''),field=ref(''),mapping=ref('')
const tab=ref<'model'|'mapping'|'lineage'>('model')
const savedDraft=ref('')
const serialized=()=>JSON.stringify({input:input.value,plan:plan.value})
const dirty=computed(()=>!!stored.value && savedDraft.value!==serialized())
const currentCheck=computed(()=>!dirty.value&&stored.value?.check?.revision===stored.value?.revision?stored.value?.check:undefined)
const blocked=computed(()=>currentCheck.value?.issues.some(issue=>issue.severity==='阻断'))
const canExport=computed(()=>!!currentCheck.value?.sql&&!blocked.value)
const groups=computed(()=>checkCategories.map(category=>({category,items:currentCheck.value?.issues.filter(issue=>issue.category===category)??[]})))
function install(design:Design){
  stored.value=design
  input.value=clone(design.input)
  sources.value=clone(design.sources)
  plan.value=clone(design.plan)
  savedDraft.value=serialized()
  if(!plan.value.tables.some(t=>t.id===selection.value)) selection.value=plan.value.tables.find(t=>t.layer==='DWD')?.id??plan.value.tables[0]?.id??''
}
async function load(){
  loading.value=true;error.value='';stored.value=undefined
  const path=base.value
  try { const data=await request<Design>(path);if(path===base.value)install(data) }
  catch(failure){if(path===base.value)error.value=errorText(failure)}
  finally {if(path===base.value)loading.value=false}
}
watch(base,()=>void load(),{immediate:true})
watch(()=>input.value.ddl,()=>{parseError.value=''})
async function perform(work:()=>Promise<void>){
  if(pending.value)return
  pending.value=true;error.value='';notice.value=''
  try {await work()}
  catch(failure){error.value=errorText(failure)}
  finally {pending.value=false}
}
function action<T>(operation:string,body:object={}){
  return request<T>(base.value+'/'+operation,{revision:stored.value?.revision,...body})
}
async function parse(){
  await perform(async()=>{
    parseError.value=''
    try {sources.value=(await action<{sources:Table[]}>('parse',{input:input.value})).sources}
    catch(failure){parseError.value=errorText(failure)}
  })
}
async function save(next:Stage, replacement?:{plan:Plan;sources:Table[]}) {
  const result=await action<{design:Design;sourceError:string}>('save',{
    stage:next,plan:replacement?.plan??plan.value,sources:replacement?.sources??sources.value,input:input.value,
  })
  install(result.design)
  parseError.value=result.sourceError
  notice.value=next==='input'?'草稿已保存。':'方案已保存。'
}
function to(next:Stage){return {name:'warehouse-design',params:{projectId:route.params.projectId,designId:route.params.designId,stage:next}}}
function saveCurrent(){return perform(()=>save(stage.value))}
function generate(){
  return perform(async()=>{
    candidate.value=await action<{sources:Table[];plan:Plan}>('generate',{input:input.value})
    candidateOpen.value=true
  })
}
function apply(){
  if(!candidate.value)return
  return perform(async()=>{
    await save('workbench',candidate.value)
    candidateOpen.value=false;candidate.value=undefined;tab.value='model';selection.value=plan.value.tables.find(t=>t.layer==='DWD')?.id??''
    await router.push(to('workbench'))
  })
}
async function goCheck(){
  if(dirty.value){
    if(!writable.value || !(await confirmAction('先保存当前编辑，再进入检查与导出。','保存并继续')))return
    await perform(()=>save('workbench'))
    if(dirty.value || error.value)return
  }
  await router.push(to('export'))
}
function check(){
  return perform(async()=>{
    if(dirty.value)throw Error('请先保存方案，再重新检查。')
    install(await action<Design>('check'))
    notice.value='已检查保存版本 #'+stored.value?.revision
  })
}
function showModel(id:string){selection.value=id;field.value='';mapping.value='';tab.value='model'}
function locate(issue:Finding){
  if(issue.tableId)selection.value=issue.tableId
  field.value=issue.fieldId??'';mapping.value=issue.mappingId??''
  tab.value=issue.mappingId?'mapping':'model'
  void router.push(to('workbench'))
}
async function leave(){
  if(!dirty.value)return true
  if(!(await confirmAction('有未保存的改动。继续离开会丢失这些编辑。','离开当前设计')))return false
  if(stored.value)install(stored.value)
  return true
}
onBeforeRouteLeave(leave)
onBeforeRouteUpdate((to,from)=>to.path===from.path || leave())
function beforeUnload(event:BeforeUnloadEvent){if(dirty.value){event.preventDefault();event.returnValue=''}}
onMounted(()=>window.addEventListener('beforeunload',beforeUnload))
onUnmounted(()=>window.removeEventListener('beforeunload',beforeUnload))
</script>

<template>
  <p v-if="loading" class="desk-muted" role="status">{{t("正在加载设计…")}}</p>
  <DeskError v-if="!stored" :message="error" retry @retry="load" />
  <template v-if="stored">
    <DeskHead :title="stage==='workbench'?t('数仓设计工作台'):stageLabels[stage]" :subtitle="stored.name+' · '+input.engine">
      <template v-if="stage==='input' && writable">
        <ElButton plain type="primary" :icon="Check" :loading="pending" @click="saveCurrent">{{t("保存草稿")}}</ElButton>
        <ElButton type="primary" :icon="VideoPlay" :loading="pending" @click="generate">{{t("生成设计方案")}}</ElButton>
      </template>
      <template v-if="stage==='workbench'">
        <ElButton v-if="writable" plain type="primary" :icon="Check" :loading="pending" @click="saveCurrent">{{t("保存方案")}}</ElButton>
        <ElButton type="primary" :icon="Download" :disabled="!plan.tables.length" @click="goCheck">{{t("检查与导出")}}</ElButton>
      </template>
      <ElButton v-if="stage==='export'&&writable" type="primary" plain :icon="RefreshRight" :loading="pending" @click="check">{{t("重新检查")}}</ElButton>
    </DeskHead>
    <nav class="desk-card warehouse-steps" :aria-label="t('数仓设计步骤')">
      <template v-for="(label,value,index) in stageLabels" :key="value">
        <RouterLink :aria-current="stage===value?'step':undefined" :to="to(value)"><span>{{index+1}}</span>{{t(label)}}</RouterLink>
        <i v-if="index<2" aria-hidden="true"></i>
      </template>
    </nav>
    <p v-if="mockMode && stage==='input'" class="desk-muted warehouse-mode">{{t("方案生成 · 本地演示模式")}}</p>
    <p v-if="dirty" role="status" class="desk-muted">{{t("有未保存的改动")}}</p>
    <p v-if="notice" role="status" class="desk-result">{{t(notice)}}</p>
    <DeskError :message="error" />
    <DesignInputPanel v-if="stage==='input'" v-model="input" :sources="sources" :versions="project?.versions??[]" :writable="writable" :pending="pending" :parse-error="parseError" @parse="parse" />
    <template v-else-if="stage==='workbench'">
      <nav class="desk-tabs" :aria-label="t('数仓工作台标签')">
        <button type="button" :aria-current="tab==='model'?'page':undefined" @click="tab='model'">{{t("分层模型")}}</button>
        <button type="button" :aria-current="tab==='mapping'?'page':undefined" @click="tab='mapping'">{{t("字段映射")}}</button>
        <button type="button" :aria-current="tab==='lineage'?'page':undefined" @click="tab='lineage'">{{t("血缘关系")}}</button>
      </nav>
      <DesignModels v-if="tab==='model'" v-model="plan" v-model:selection="selection" v-model:field="field" :sources="sources" :writable="writable" :engine="input.engine" />
      <DesignMappings v-else-if="tab==='mapping'" v-model="plan" v-model:selection="selection" v-model:mapping="mapping" :sources="sources" :writable="writable" />
      <DesignLineage v-else v-model="plan" :sources="sources" :writable="writable" @model="showModel" />
    </template>
    <div v-else class="warehouse-split warehouse-export">
      <section class="desk-card">
        <div class="warehouse-between"><h2>{{t("设计检查")}}</h2>
          <StatusBadge v-if="currentCheck" :tone="blocked?'failed':'good'">{{blocked?t("存在阻断项"):t("无阻断问题")}}</StatusBadge>
        </div>
        <DeskEmpty v-if="!currentCheck" :text="t('当前保存版本尚未检查。')" />
        <template v-else>
          <p class="desk-muted">{{t("保存版本 #")}}{{currentCheck.revision}}</p>
          <table class="desk-table warehouse-checks"><thead><tr><th>{{t("检查项")}}</th><th>{{t("结果")}}</th></tr></thead>
            <tbody>
              <template v-for="group in groups" :key="group.category">
                <tr><td>{{group.category}}</td><td><StatusBadge :tone="group.items.some(i=>i.severity==='阻断')?'failed':group.items.length?'review':'good'">
                  {{group.items.some(i=>i.severity==='阻断')?t("阻断"):group.items.length?group.items.length+t(" 项提示"):t("通过")}}
                </StatusBadge></td></tr>
                <tr v-for="(item,index) in group.items" :key="index"><td colspan="2"><span class="desk-muted">{{item.severity}} · {{item.message}}</span> <button v-if="item.tableId" type="button" class="desk-link" @click="locate(item)">{{t("定位")}}</button></td></tr>
              </template>
            </tbody>
          </table>
        </template>
      </section>
      <div class="warehouse-stack">
        <section class="desk-card"><h2>{{t("导出交付物")}}</h2>
          <div class="warehouse-deliverable">
            <span><strong>{{input.engine}} {{t("建表 SQL")}}</strong><small>{{stored.name}}.sql</small></span>
            <a v-if="canExport" class="warehouse-download" :href="'/api'+base+'/sql'" download>{{t("导出 SQL")}}</a><ElButton v-else type="primary" disabled>{{t("导出 SQL")}}</ElButton>
          </div>
          <div class="warehouse-deliverable">
            <span><strong>{{t("Excel 数据字典")}}</strong><small>{{stored.name}}.xlsx</small></span>
            <a v-if="canExport" class="warehouse-download warehouse-download-plain" :href="'/api'+base+'/xlsx'" download>{{t("导出 Excel")}}</a><ElButton v-else plain disabled>{{t("导出 Excel")}}</ElButton>
          </div>
        </section>
        <section class="desk-card"><h2>{{t("SQL 预览")}}</h2><pre v-if="canExport" class="warehouse-code">{{currentCheck?.sql}}</pre><DeskEmpty v-else :text="t('通过检查后可预览并下载建表脚本。')" /></section>
      </div>
    </div>
    <ElDialog append-to-body v-model="candidateOpen" :title="t('确认应用候选方案')" class="desk-dialog desk-dialog-compact" :close-on-click-modal="false">
      <template v-if="candidate">
        <p>{{t("生成")}} {{candidate.plan.tables.length}} {{t("张模型表和")}} {{candidate.plan.mappings.length}} {{t("条映射。")}}</p>
        <p v-if="plan.tables.length">{{t("应用此候选方案会替换现有模型、映射和表依赖。")}}</p>
        <ul><li v-for="table in candidate.plan.tables" :key="table.id">{{table.layer}} · {{table.name}}</li></ul>
        <p v-for="note in candidate.plan.notes" :key="note" class="desk-muted">{{note}}</p>
        <DeskError :message="error" />
      </template>
      <template #footer><ElButton @click="candidateOpen=false">{{t("保留现有方案")}}</ElButton><ElButton type="primary" :loading="pending" @click="apply">{{t("应用候选方案")}}</ElButton></template>
    </ElDialog>
  </template>
</template>
