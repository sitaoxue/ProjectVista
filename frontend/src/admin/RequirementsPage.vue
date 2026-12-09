<script setup lang="ts">
import {t} from '../language'
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElButton, ElDialog, ElDrawer } from 'element-plus'
import { CircleCheck, Plus } from '@element-plus/icons-vue'
import DeskHead from './DeskHead.vue'
import DeskError from './DeskError.vue'
import DeskFilters from './DeskFilters.vue'
import DeskEmpty from './DeskEmpty.vue'
import StatusBadge from './StatusBadge.vue'
import TablePager from './TablePager.vue'
import MaterialPreview from './MaterialPreview.vue'
import RequirementDetail from './RequirementDetail.vue'
import { dateOnly, dateTime, includes, requirementLabels, sourceLabels, useAction, usePager, useProject } from './ui'
import type { Citation, Question, Requirement, Version } from './types'

const route=useRoute(),router=useRouter(),ctx=useProject(),project=ctx.project
const writable=computed(()=>!!project.value && project.value.myRole!=='viewer'),owner=computed(()=>project.value?.myRole==='owner')
const task=useAction()
const tabs={list:'需求清单',questions:'待确认问题',versions:'确认版本'} as const
const tab=computed(()=>route.query.tab==='questions'?'questions':route.query.tab==='versions'?'versions':'list')
function showTab(value:keyof typeof tabs) { void router.replace({query:value==='list'?{}:{tab:value}}) }
const search=ref(''),state=ref(''),source=ref('')
const selected=ref<string[]>([]),activeId=ref('')
const items=computed(()=>project.value?.requirements.filter(r=>
  (includes(r.title,search.value)||includes(r.code,search.value))&&(!state.value||r.status===state.value)&&(!source.value||r.source===source.value))??[])
const pager=usePager(items,ref(1),ref(5))
watch([search,state,source],()=>{pager.page.value=1;selected.value=[]})
const active=computed(()=>project.value?.requirements.find(r=>r.id===activeId.value) ?? items.value[0])
const activeQuestions=computed(()=>project.value?.questions.filter(q=>q.requirementId===active.value?.id)??[])
const available=computed(()=>pager.shown.value.filter(r=>r.status!=='confirmed').map(r=>r.id))
const resultNote=ref('')
function show(row:Requirement) { activeId.value=row.id }
function togglePage(value:boolean) {selected.value=value?[...new Set([...selected.value,...available.value])]:selected.value.filter(i=>!available.value.includes(i))}
const preview=ref(false),citation=ref<Citation>()
function see(ref:Citation){ citation.value=ref;preview.value=true }

const edit=ref(false), editId=ref('')
const draft=reactive({title:'',type:'业务规则',description:'',question:''})
function openEdit(row?:Requirement) {
  editId.value=row?.id??''
  task.error.value=''
  Object.assign(draft,{title:row?.title??'',type:row?.type??'业务规则',description:row?.description??'',question:''})
  edit.value=true
}
async function saveDraft() {
  const row=await task.run(()=>ctx.change<Requirement>('requirements'+(editId.value?'/'+editId.value:''),{...draft}),'需求已保存')
  if(row){activeId.value=row.id;edit.value=false}
}
async function confirmItems(ids:string[]) {
  resultNote.value=''
  const result=await task.run(()=>ctx.change<{confirmed:string[];skipped:{code:string;reason:string}[]}>('confirm',{ids}))
  if(result) {
    resultNote.value='已确认 '+result.confirmed.length+' 条'+(result.skipped.length?'。跳过 '+result.skipped.map(x=>x.code+'（'+x.reason+'）').join('、'):'。')
    selected.value=[]
  }
}

const questionOpen=ref(false),question=ref<Question>()
const questionForm=reactive({requirementId:'',title:'',answer:''})
function showQuestion(row?:Question) {
  question.value=row; task.error.value=''
  Object.assign(questionForm,{requirementId:row?.requirementId??active.value?.id??'',title:row?.title??'',answer:row?.answer??''})
  questionOpen.value=true
}
async function saveQuestion(resolve=false) {
  const result=await task.run(()=>ctx.change('questions'+(question.value?'/'+question.value.id:''),{...questionForm,resolved:resolve}),resolve?'问题已解决':'问题已保存')
  if(result) questionOpen.value=false
}
function goRequirement(id:string) {
  questionOpen.value=false
  void router.replace({query:{requirement:id}})
}

const saveOpen=ref(false), versionOpen=ref(false),version=ref<Version>(),summary=ref(''),versionKey=ref('')
const confirmed=computed(()=>project.value?.requirements.filter(r=>r.status==='confirmed')??[])
function openSave(){task.error.value='';summary.value='';versionKey.value=crypto.randomUUID();saveOpen.value=true}
function showVersion(entry:Version){version.value=entry;versionOpen.value=true}
async function saveVersion() {
  const saved=await task.run(()=>ctx.change<Version>('versions',{summary:summary.value,key:versionKey.value}),'确认版本已保存')
  if(saved){saveOpen.value=false;await router.replace({query:{tab:'versions',version:saved.id}})}
}

watch(()=>[route.query.requirement,route.query.question,route.query.version,route.query.action],([rid,qid,vid,action])=>{
  const p=project.value
  if (!p) return
  if (typeof rid==='string') { const row=p.requirements.find(r=>r.id===rid); if(row) show(row) }
  if (typeof qid==='string') { const row=p.questions.find(q=>q.id===qid); if(row) showQuestion(row) }
  if (typeof vid==='string') { const entry=p.versions.find(v=>v.id===vid); if(entry) showVersion(entry) }
  if (action==='create' && writable.value) openEdit()
},{immediate:true})
</script>

<template>
  <template v-if="project">
    <DeskHead :title="t('需求工作台')">
      <ElButton v-if="owner" :icon="CircleCheck" plain type="primary" :disabled="!confirmed.length" @click="openSave">{{t("保存确认版本")}}</ElButton>
      <ElButton v-if="writable" :icon="Plus" type="primary" @click="openEdit()">{{t("新增需求")}}</ElButton>
    </DeskHead>
    <nav class="desk-tabs" :aria-label="t('需求工作台标签')">
      <button v-for="(label,value) in tabs" :key="value" type="button" :aria-current="tab===value?'page':undefined" @click="showTab(value)">{{t(label)}}</button>
    </nav>
    <DeskError v-if="!edit && !questionOpen && !saveOpen" :message="task.error.value" />
    <p v-if="resultNote" role="status" class="desk-result">{{resultNote}}</p>
    <div v-if="tab==='list'" class="work-columns">
      <section class="desk-card work-list">
        <DeskFilters v-model="search" :placeholder="t('搜索需求')">
          <select v-model="state" :aria-label="t('需求状态')"><option value="">{{t("状态")}}</option><option v-for="(label,value) in requirementLabels" :key="value" :value="value">{{t(label)}}</option></select>
          <select v-model="source" :aria-label="t('需求来源')"><option value="">{{t("来源")}}</option><option v-for="(label,value) in sourceLabels" :key="value" :value="value">{{t(label)}}</option></select>
          <ElButton v-if="owner" plain type="primary" :disabled="!selected.length" :loading="task.pending.value" @click="confirmItems(selected)">{{t("批量确认")}}<span v-if="selected.length">（{{selected.length}}）</span></ElButton>
        </DeskFilters>
        <div class="desk-table-wrap"><table class="desk-table">
          <thead><tr><th v-if="owner"><input type="checkbox" :aria-label="t('全选本页待确认需求')" :disabled="!available.length" :checked="!!available.length && available.every(id=>selected.includes(id))" @change="togglePage(($event.target as HTMLInputElement).checked)" /></th><th>{{t("编号")}}</th><th>{{t("需求名称")}}</th><th>{{t("类型")}}</th><th>{{t("来源")}}</th><th>{{t("状态")}}</th><th>{{t("更新时间")}}</th></tr></thead>
          <tbody>
            <tr v-for="row in pager.shown.value" :key="row.id" :data-current="active?.id===row.id">
              <td v-if="owner"><input type="checkbox" v-model="selected" :value="row.id" :disabled="row.status==='confirmed'" :aria-label="t('选择 ')+row.title" /></td>
              <td>{{row.code}}</td><td><button type="button" class="desk-link work-row-link" @click="show(row)">{{row.title}}</button></td><td>{{t(row.type)}}</td>
              <td>{{t(sourceLabels[row.source])}}</td><td><StatusBadge :tone="row.status">{{t(requirementLabels[row.status])}}</StatusBadge></td><td>{{dateOnly(row.updatedAt).slice(5)}}</td>
            </tr>
          </tbody>
        </table></div>
        <DeskEmpty v-if="!items.length" :text="t('暂无符合条件的需求')" />
        <TablePager v-model:page="pager.page.value" v-model:size="pager.size.value" :total="items.length" :max="pager.max.value" :unit="t('条需求')" />
      </section>
      <section class="desk-card work-detail">
        <RequirementDetail v-if="active" :row="active" :questions="activeQuestions" :materials="project.materials" :writable="writable" :owner="owner" :busy="task.pending.value" @view="see" @question="showQuestion" @edit="openEdit(active)" @confirm="confirmItems([active.id])" />
        <DeskEmpty v-else :text="t('选择一条需求查看详情')" />
      </section>
    </div>
    <section v-else-if="tab==='questions'" class="desk-card">
      <ElButton v-if="writable" :icon="Plus" plain type="primary" :disabled="!project.requirements.length" @click="showQuestion()">{{t("记录问题")}}</ElButton>
      <div class="desk-table-wrap"><table class="desk-table">
        <thead><tr><th>{{t("问题")}}</th><th>{{t("关联需求")}}</th><th>{{t("状态")}}</th><th>{{t("操作")}}</th></tr></thead>
        <tbody><tr v-for="row in project.questions" :key="row.id">
          <td>{{row.title}}</td><td><button class="desk-link" type="button" @click="goRequirement(row.requirementId)">{{project.requirements.find(r=>r.id===row.requirementId)?.title}}</button></td>
          <td><StatusBadge :tone="row.resolved?'good':'review'">{{row.resolved?t("已解决"):t("待确认")}}</StatusBadge></td><td><button class="desk-link" type="button" @click="showQuestion(row)">{{writable?t("查看和答复"):t("查看")}}</button></td>
        </tr></tbody>
      </table></div>
      <DeskEmpty v-if="!project.questions.length" :text="t('暂无待确认问题')" />
    </section>
    <section v-else class="desk-card"><div class="desk-table-wrap"><table class="desk-table">
      <thead><tr><th>{{t("版本号")}}</th><th>{{t("确认摘要")}}</th><th>{{t("确认人")}}</th><th>{{t("确认时间")}}</th><th>{{t("需求数")}}</th><th>{{t("操作")}}</th></tr></thead>
      <tbody><tr v-for="row in project.versions" :key="row.id"><td><StatusBadge tone="owner">{{row.label}}</StatusBadge></td><td>{{row.summary||'—'}}</td><td>{{row.author}}</td><td>{{dateTime(row.createdAt)}}</td><td>{{row.items.length}}</td><td><button type="button" class="desk-link" @click="showVersion(row)">{{t("查看版本")}}</button></td></tr></tbody>
    </table></div><DeskEmpty v-if="!project.versions.length" :text="t('暂无确认版本')" /></section>

    <MaterialPreview v-model="preview" :citation="citation" />

    <ElDialog append-to-body v-model="edit" class="desk-dialog" :title="editId?t('编辑需求'):t('新增需求')" :close-on-click-modal="false">
      <form id="requirement-editor" @submit.prevent="saveDraft">
        <label>{{t("需求名称")}}<input v-model="draft.title" required maxlength="120" /></label>
        <label>{{t("类型")}}<select v-model="draft.type"><option v-for="name in ['业务规则','报表功能','筛选条件','指标']" :key="name" :value="name">{{t(name)}}</option></select></label>
        <label>{{t("业务描述")}}<textarea v-model="draft.description" required maxlength="12000"></textarea></label>
        <label>{{t("添加相关问题（可选）")}}<input v-model="draft.question" maxlength="240" /></label>
        <DeskError :message="task.error.value" />
      </form>
      <template #footer><ElButton :disabled="task.pending.value" @click="edit=false">{{t("取消")}}</ElButton><ElButton native-type="submit" form="requirement-editor" type="primary" :loading="task.pending.value">{{t("保存需求")}}</ElButton></template>
    </ElDialog>

    <ElDialog append-to-body v-model="questionOpen" class="desk-dialog" :title="question?t('待确认问题'):t('记录问题')" :close-on-click-modal="false">
      <form id="question-editor" @submit.prevent="saveQuestion()">
        <template v-if="question">
          <h3>{{question.title}}</h3>
          <p><button type="button" class="desk-link" @click="goRequirement(question.requirementId)">{{t("查看关联需求")}}</button></p>
          <label>{{t("答复")}}<textarea v-model="questionForm.answer" :readonly="!writable"></textarea></label>
          <p v-if="question.resolved" class="desk-muted">{{t("已解决")}}</p>
        </template>
        <template v-else>
          <label>{{t("关联需求")}}<select v-model="questionForm.requirementId" required><option value="">{{t("请选择")}}</option><option v-for="row in project.requirements" :key="row.id" :value="row.id">{{row.title}}</option></select></label>
          <label>{{t("问题")}}<input v-model="questionForm.title" required maxlength="240" /></label>
        </template>
        <DeskError :message="task.error.value" />
      </form>
      <template #footer>
        <ElButton @click="questionOpen=false">{{t("关闭")}}</ElButton>
        <ElButton v-if="writable" native-type="submit" form="question-editor" :loading="task.pending.value">{{question?t("保存答复"):t("保存问题")}}</ElButton>
        <ElButton v-if="writable && question && !question.resolved" type="primary" :loading="task.pending.value" @click="saveQuestion(true)">{{t("标记解决")}}</ElButton>
      </template>
    </ElDialog>

    <ElDialog append-to-body v-model="saveOpen" class="desk-dialog" :title="t('保存确认版本')" :close-on-click-modal="false">
      <form id="version-editor" @submit.prevent="saveVersion">
        <p>{{t("本次纳入")}} {{confirmed.length}} {{t("条已确认需求。")}}</p>
        <ul class="desk-version-items"><li v-for="row in confirmed" :key="row.id">{{row.code}} · {{row.title}}</li></ul>
        <label>{{t("确认摘要")}}<textarea v-model="summary" maxlength="1000" :placeholder="t('请输入本次确认摘要')"></textarea></label>
        <DeskError :message="task.error.value" />
      </form>
      <template #footer><ElButton :disabled="task.pending.value" @click="saveOpen=false">{{t("取消")}}</ElButton><ElButton native-type="submit" form="version-editor" type="primary" :loading="task.pending.value">{{t("保存版本")}}</ElButton></template>
    </ElDialog>
    <ElDrawer append-to-body size="var(--pv-drawer-size)" v-model="versionOpen" class="desk-drawer" :title="version ? version.label+t(' · 确认版本') : t('确认版本')">
      <template v-if="version">
        <p class="desk-muted">{{t("只读快照 ·")}} {{version.author}} · {{dateTime(version.createdAt)}} · {{version.items.length}} {{t("条")}}</p>
        <p>{{version.summary || '—'}}</p>
        <article v-for="row in version.items" :key="row.id" class="desk-extract">
          <b>{{row.code}} · {{row.title}}</b><p>{{t(row.type)}} · {{t(sourceLabels[row.source])}}</p><p class="desk-article-text">{{row.description}}</p>
          <p v-for="(source,index) in row.citations" :key="index" class="desk-quote">{{source.position}} · {{source.text}}</p>
          <p v-for="q in version.questions.filter(x=>x.requirementId===row.id)" :key="q.id">{{q.title}} · {{q.answer}}</p>
        </article>
      </template>
      <template #footer><ElButton @click="versionOpen=false">{{t("关闭")}}</ElButton></template>
    </ElDrawer>
  </template>
</template>
