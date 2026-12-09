<script setup lang="ts">
import {t} from '../language'
import {computed,ref,watch} from 'vue'
import {ElButton,ElDialog,ElDrawer} from 'element-plus'
import {Download,Plus} from '@element-plus/icons-vue'
import {onBeforeRouteLeave,onBeforeRouteUpdate,useRoute} from 'vue-router'
import DeskHead from '../admin/DeskHead.vue'
import DeskError from '../admin/DeskError.vue'
import StatusBadge from '../admin/StatusBadge.vue'
import {mockMode,request} from '../admin/service'
import {confirmAction,dateTime,useAction,useProject} from '../admin/ui'
import DocumentPreview from './DocumentPreview.vue'
import {blankContent,blankSettings,clone,conclusions,outcomes,versionLabel,
  type Acceptance,type Content,type DeliveryDocument,type DeliveryOptions,type DocumentVersion,type Settings,type Source} from './model'
import {download,useDeliveryPath} from './service'
import './delivery.css'

const {project}=useProject(),route=useRoute(),base=useDeliveryPath('documents')
const url=computed(()=>base.value+'/'+encodeURIComponent(String(route.params.documentId)))
const doc=ref<DeliveryDocument>(), options=ref<DeliveryOptions>(), historical=ref<number>()
const latest=computed(()=>doc.value?.versions.at(-1))
const version=computed(()=>historical.value===undefined?latest.value:doc.value?.versions.find(v=>v.revision===historical.value))
const kind=computed(()=>doc.value?.kind), writable=computed(()=>project.value?.myRole!=='viewer')
const editable=computed(()=>writable.value&&historical.value===undefined&&latest.value?.status!=='已确认')
const filteredTemplates=computed(()=>options.value?.templates.filter(t=>t.kind===kind.value)??[])
const settings=ref<Settings>(blankSettings('')), content=ref<Content>(blankContent()), references=ref<Source[]>([])
const saved=ref(''), freshSources=ref(false)
const serialize=()=>JSON.stringify([settings.value,content.value])
const dirty=computed(()=>!!version.value&&historical.value===undefined&&(saved.value!==serialize()||freshSources.value))
const history=ref(false), tab=ref<'edit'|'preview'>('edit')
const loader=useAction(), job=useAction(), exporting=useAction()
const proposal=ref<{content:Content;references:Source[];settings:Settings}>()
const acceptance=ref<Acceptance>(), editAcceptance=ref(false)
function installVersion(value:DocumentVersion){
  settings.value=clone(value.settings);content.value=clone(value.content);references.value=clone(value.references)
  freshSources.value=false;saved.value=serialize()
}
function install(value:DeliveryDocument){
  doc.value=value;historical.value=undefined
  installVersion(value.versions.at(-1)!)
  if(!editable.value)tab.value='preview'
}
async function load(){
  const path=url.value
  await loader.run(async()=>{
    const [value,available]=await Promise.all([request<DeliveryDocument>(path),request<DeliveryOptions>(base.value+'/options')])
    if(path===url.value){options.value=available;install(value)}
  })
}
watch(url,()=>{doc.value=undefined;tab.value='edit';void load()},{immediate:true})
async function leave(){return !dirty.value||confirmAction('离开后会丢失未保存的编辑。','离开文档')}
onBeforeRouteLeave(leave)
onBeforeRouteUpdate((to,from)=>to.path===from.path||leave())
async function viewVersion(revision?:number){
  if(!(await leave()))return
  historical.value=revision
  if(version.value)installVersion(version.value)
  tab.value='preview';history.value=false
}
async function run(action:'save'|'submit'|'confirm'|'revise'){
  if(!latest.value)return
  if(action==='confirm'&&!(await confirmAction('确认后将保留当前文档的只读快照。','确认文档')))return
  const result=await job.run(()=>request<DeliveryDocument>(url.value+'/'+action,{revision:latest.value!.revision,
    settings:settings.value,content:content.value,refreshSources:freshSources.value,references:references.value}),
    {save:'草稿已保存',submit:'已提交确认',confirm:'文档已确认',revise:'已新建草稿版本'}[action])
  if(result){install(result);if(action==='revise')tab.value='edit'}
}
async function generate(){
  const input=clone(settings.value)
  const result=await job.run(()=>request<{content:Content;references:Source[]}>(url.value+'/generate',{revision:latest.value?.revision,settings:input}))
  if(result)proposal.value={...result,settings:input}
}
function apply(){
  const value=proposal.value
  if(!value)return
  settings.value=value.settings;content.value=value.content;references.value=value.references
  freshSources.value=true;proposal.value=undefined;tab.value='edit'
}
function edit(item?:Acceptance){
  acceptance.value=item?clone(item):{id:crypto.randomUUID(),name:'',basis:'',result:'待确认'}
  editAcceptance.value=true
}
function applyAcceptance(){
  const item=acceptance.value
  if(!item||!item.name.trim()||!item.basis.trim())return
  const index=content.value.acceptance.findIndex(r=>r.id===item.id)
  if(index>=0)content.value.acceptance[index]=item
  else content.value.acceptance.push(item)
  editAcceptance.value=false
}
function exportWord(){
  if(!doc.value||!version.value||dirty.value)return
  const label=versionLabel(version.value.revision)
  return exporting.run(()=>download(url.value+'/docx?revision='+version.value!.revision,doc.value!.name+'-'+label+'.docx'))
}
const summary=computed(()=>[version.value?.status,version.value?versionLabel(version.value.revision):'',settings.value.environment,
  settings.value.date.replace('T',' '),project.value?.people.find(p=>p.id===settings.value.lead)?.name].filter(Boolean).join(' · '))
</script>

<template>
  <DeskError :message="loader.error.value" retry @retry="load" />
  <p v-if="loader.pending.value" role="status" class="desk-muted">{{t("正在加载文档…")}}</p>
  <template v-if="doc && version">
    <DeskHead :title="doc.kind" :count="version.status+' · '+versionLabel(version.revision)">
      <ElButton @click="history=true">{{t("历史版本")}}</ElButton>
      <ElButton v-if="historical!==undefined" @click="viewVersion()">{{t("返回最新版本")}}</ElButton>
      <ElButton v-if="editable" :loading="job.pending.value" plain type="primary" @click="run('save')">{{t("保存草稿")}}</ElButton>
      <ElButton v-if="editable && version.status==='草稿'" :disabled="dirty" :loading="job.pending.value" @click="run('submit')">{{t("提交确认")}}</ElButton>
      <ElButton v-if="editable && project?.myRole==='owner' && version.status==='待确认'" :disabled="dirty" :loading="job.pending.value" @click="run('confirm')">{{t("确认文档")}}</ElButton>
      <ElButton v-if="writable && historical===undefined && version.status==='已确认'" :loading="job.pending.value" @click="run('revise')">{{t("新建版本")}}</ElButton>
      <ElButton type="primary" :icon="Download" :disabled="dirty" :loading="exporting.pending.value" @click="exportWord">{{t("导出 Word")}}</ElButton>
    </DeskHead>
    <p v-if="dirty" role="status" class="desk-muted">{{t("有未保存的改动。保存草稿后可导出。")}}</p>
    <DeskError :message="job.error.value || exporting.error.value" />
    <div class="delivery-split">
      <section class="desk-card delivery-settings">
        <h2>{{t("生成设置")}}</h2>
        <fieldset class="delivery-fields" :disabled="!editable">
          <label>{{t("模板")}}<select v-model="settings.templateId"><option v-for="item in filteredTemplates" :key="item.id" :value="item.id">{{item.name}}</option></select></label>
          <template v-if="kind==='上线报告'">
            <label>{{t("上线环境")}}<select v-model="settings.environment"><option value="">{{t("待补充")}}</option><option :value="'测试环境'">{{t("测试环境")}}</option><option :value="'预生产环境'">{{t("预生产环境")}}</option><option :value="'生产环境'">{{t("生产环境")}}</option></select></label>
            <label>{{t("上线时间")}}<input v-model="settings.date" type="datetime-local" /></label>
          </template>
          <label v-if="kind==='验收单'">{{t("验收日期")}}<input v-model="settings.date" type="date" /></label>
          <label>{{kind==='上线报告'?t("上线负责人"):kind==='交接文档'?t("交付负责人"):t("验收人")}}
            <select v-model="settings.lead"><option value="">{{t("待补充")}}</option><option v-for="person in project?.people" :key="person.id" :value="person.id">{{person.name}}</option></select>
          </label>
          <label v-if="kind==='交接文档'">{{t("接收负责人")}}<select v-model="settings.receiver"><option value="">{{t("待补充")}}</option><option v-for="person in project?.people" :key="person.id" :value="person.id">{{person.name}}</option></select></label>
          <h3>{{t("引用资料")}}</h3>
          <label v-if="kind!=='交接文档'">{{kind==='验收单'?t("引用范围"):t("需求确认版本")}}
            <select v-model="settings.requirementId"><option value="">{{t("待补充")}}</option><option v-for="row in project?.versions" :key="row.id" :value="row.id">{{row.label}} · {{row.summary}}</option></select>
          </label>
          <label v-if="kind!=='验收单'">{{t("数仓设计方案")}}<select v-model="settings.designId"><option value="">{{t("待补充")}}</option><option v-for="row in options?.designs" :key="row.id" :value="row.id">{{row.label}}</option></select></label>
          <template v-if="kind==='交接文档'">
            <label class="delivery-check"><input v-model="settings.includeModel" type="checkbox" />{{t("数仓模型")}}</label>
            <label class="delivery-check"><input v-model="settings.includeDictionary" type="checkbox" />{{t("数据字典")}}</label>
            <label class="delivery-check"><input v-model="settings.includeRelease" type="checkbox" />{{t("上线记录")}}</label>
            <label v-if="settings.includeRelease">{{t("已确认上线记录")}}<select v-model="settings.releaseKey"><option value="">{{t("待补充")}}</option><option v-for="row in options?.releases" :key="row.id" :value="row.id">{{row.label}}</option></select></label>
          </template>
        </fieldset>
        <p v-if="mockMode && editable" class="desk-muted">{{t("本地模板生成")}}</p>
        <ElButton v-if="editable" class="delivery-generate" type="primary" :loading="job.pending.value" @click="generate">{{t("生成文档草稿")}}</ElButton>
      </section>

      <section class="desk-card delivery-content">
        <nav class="desk-tabs" :aria-label="t('正文视图')">
          <button v-if="editable" type="button" :aria-current="tab==='edit'?'page':undefined" @click="tab='edit'">{{t("编辑正文")}}</button>
          <button type="button" :aria-current="tab==='preview'||!editable?'page':undefined" @click="tab='preview'">{{t("预览")}}</button>
        </nav>
        <DocumentPreview v-if="tab==='preview'||!editable" :title="doc.name" :kind="doc.kind" :content="content" :references="references" :metadata="summary" />
        <div v-else class="delivery-fields">
          <template v-if="kind==='验收单'">
            <div class="delivery-row"><h2>{{t("验收清单")}}</h2><ElButton plain type="primary" :icon="Plus" @click="edit()">{{t("新增验收项")}}</ElButton></div>
            <div class="desk-table-wrap"><table class="desk-table">
              <thead><tr><th>{{t("验收项")}}</th><th>{{t("验收依据")}}</th><th>{{t("结果")}}</th><th>{{t("操作")}}</th></tr></thead>
              <tbody><tr v-for="row in content.acceptance" :key="row.id">
                <td>{{row.name}}</td><td class="delivery-wrap">{{row.basis}}</td>
                <td><StatusBadge :tone="row.result==='通过'?'good':row.result==='不通过'?'failed':'review'">{{t(row.result)}}</StatusBadge></td>
                <td><button type="button" class="desk-link" @click="edit(row)">{{t("编辑")}}</button></td>
              </tr></tbody>
            </table></div>
            <label>{{t("验收结论")}}<select v-model="content.conclusion"><option v-for="value in conclusions" :key="value" :value="value">{{t(value)}}</option></select></label>
            <label>{{t("验收意见")}}<textarea v-model="content.opinion" rows="4" maxlength="10000"></textarea></label>
          </template>
          <template v-else>
            <h2>{{doc.name}}</h2>
            <template v-if="kind==='交接文档'">
              <div class="delivery-row"><h3>{{t("交付物清单")}}</h3><ElButton :icon="Plus" @click="content.deliverables.push({name:'',purpose:'',source:''})">{{t("新增交付物")}}</ElButton></div>
              <div class="desk-table-wrap"><table class="desk-table">
                <thead><tr><th>{{t("交付物")}}</th><th>{{t("用途")}}</th><th>{{t("引用来源")}}</th><th>{{t("操作")}}</th></tr></thead>
                <tbody><tr v-for="(row,i) in content.deliverables" :key="i">
                  <td><input v-model="row.name" :aria-label="t('交付物 ')+(i+1)" /></td>
                  <td><input v-model="row.purpose" :aria-label="t('用途 ')+(i+1)" /></td>
                  <td><input v-model="row.source" :aria-label="t('来源 ')+(i+1)" /></td>
                  <td><button type="button" class="desk-link danger" @click="content.deliverables.splice(i,1)">{{t("移除")}}</button></td>
                </tr></tbody>
              </table></div>
              <h3>{{t("运行维护")}}</h3>
            </template>
            <label v-for="(row,i) in content.sections" :key="i">{{row.title}}<textarea v-model="row.text" rows="3" maxlength="10000"></textarea></label>
            <p v-if="!content.sections.length" class="desk-muted">{{t("生成草稿后可编辑章节。")}}</p>
          </template>
        </div>
      </section>
    </div>
    <ElDrawer append-to-body size="var(--pv-drawer-size)" v-model="history" class="desk-drawer" :title="t('历史版本')">
      <div class="desk-table-wrap"><table class="desk-table"><thead><tr><th>{{t("版本")}}</th><th>{{t("状态")}}</th><th>{{t("更新人")}}</th><th>{{t("操作")}}</th></tr></thead>
        <tbody><tr v-for="row in [...doc.versions].reverse()" :key="row.revision">
          <td>{{versionLabel(row.revision)}}</td><td>{{t(row.status)}}</td><td :title="dateTime(row.updatedAt)">{{row.actor}}</td>
          <td><button type="button" class="desk-link" :aria-label="t('查看 ')+versionLabel(row.revision)" @click="viewVersion(row.revision)">{{t("查看")}}</button></td>
        </tr></tbody>
      </table></div>
      <template #footer><ElButton @click="history=false">{{t("关闭")}}</ElButton></template>
    </ElDrawer>
    <ElDialog append-to-body :model-value="!!proposal" class="desk-dialog delivery-wide-dialog" :title="t('预览生成草稿')" @update:model-value="proposal=undefined">
      <DocumentPreview v-if="proposal" :title="doc.name" :kind="doc.kind" :content="proposal.content" :references="proposal.references" metadata="候选草稿" />
      <template #footer><ElButton @click="proposal=undefined">{{t("取消")}}</ElButton><ElButton type="primary" @click="apply">{{t("应用新草稿")}}</ElButton></template>
    </ElDialog>
    <ElDialog append-to-body v-model="editAcceptance" class="desk-dialog" :title="t('编辑验收项')">
      <form v-if="acceptance" id="delivery-acceptance" @submit.prevent="applyAcceptance">
        <label>{{t("验收项")}}<input v-model="acceptance.name" required /></label>
        <label>{{t("验收依据")}}<textarea v-model="acceptance.basis" rows="3" required></textarea></label>
        <label>{{t("结果")}}<select v-model="acceptance.result"><option v-for="value in outcomes" :key="value" :value="value">{{t(value)}}</option></select></label>
      </form>
      <template #footer><ElButton @click="editAcceptance=false">{{t("取消")}}</ElButton><ElButton native-type="submit" form="delivery-acceptance" type="primary">{{t("应用验收项")}}</ElButton></template>
    </ElDialog>
  </template>
</template>
