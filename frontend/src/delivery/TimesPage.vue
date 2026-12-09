<script setup lang="ts">
import {t} from '../language'
import {computed,nextTick,reactive,ref,watch} from 'vue'
import {ElButton,ElDialog} from 'element-plus'
import {Calendar,Clock,Coin,Download,Plus,User} from '@element-plus/icons-vue'
import DeskHead from '../admin/DeskHead.vue'
import DeskError from '../admin/DeskError.vue'
import DeskEmpty from '../admin/DeskEmpty.vue'
import TablePager from '../admin/TablePager.vue'
import {currentUser,request} from '../admin/service'
import {useAction,usePager,useProject} from '../admin/ui'
import {amountText,blankFilters,filterTimes,hundredths,multiply,quantityText,totals,type TimeBook,type TimeEntry} from './model'
import {download,useDeliveryPath} from './service'
import './delivery.css'

const {project}=useProject(),path=useDeliveryPath('time')
const book=ref<TimeBook>(), filter=reactive({...blankFilters})
const task=useAction(), job=useAction(), exporter=useAction()
const writable=computed(()=>project.value?.myRole!=='viewer')
const invalidRange=computed(()=>!!filter.from&&!!filter.to&&filter.from>filter.to)
const people=computed(()=>new Map([
  ...(project.value?.people??[]).map(p=>[p.id,p.name] as const),
  ...(book.value?.entries??[]).filter(e=>!project.value?.people.some(p=>p.id===e.memberId)).map(e=>[e.memberId,e.memberName] as const),
]))
const workItems=computed(()=>[...new Set(book.value?.entries.map(e=>e.work))].sort((a,b)=>a.localeCompare(b,'zh')))
const visible=computed(()=>filterTimes(book.value?.entries??[],filter).sort((a,b)=>b.date.localeCompare(a.date)))
const pager=usePager(visible)
watch(filter,()=>{pager.page.value=1})
const total=(rows:TimeEntry[])=>totals(rows,row=>row.hours,row=>row.rate)
const filtered=computed(()=>total(visible.value)), overall=computed(()=>total(book.value?.entries??[]))
const open=ref(false), budgetOpen=ref(false)
const form=ref<Omit<TimeEntry,'memberName'>>()
const budget=reactive({planned:'',budget:''})
const timeEditor=ref<HTMLFormElement>()
const validateTime=ref(false)
const timeErrors=computed(()=>{
  const entry=form.value
  if(!entry||!validateTime.value)return {}
  const hours=hundredths(entry.hours)
  return {
    date:entry.date?'':'请选择登记日期。',
    member:entry.memberId?'':'请选择成员。',
    work:entry.work.trim()?'':'请输入工作项。',
    hours:hours!==undefined&&hours>0n?'':'请输入大于 0 的工时，最多两位小数。',
    rate:hundredths(entry.rate)!==undefined?'':'请输入非负的成本费率，最多两位小数。',
  }
})
async function load(){
  const url=path.value
  const result=await task.run(()=>request<TimeBook>(url))
  if(result&&path.value===url)book.value=result
}
watch(path,()=>{book.value=undefined;void load()},{immediate:true})
function edit(entry?:TimeEntry){
  job.error.value=''
  validateTime.value=false
  form.value=entry?{...entry}:{id:'',date:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date()),
    memberId:currentUser.value?.id??'',work:'',hours:'',rate:''}
  open.value=true
}
function editBudget(){
  if(!book.value)return
  Object.assign(budget,{planned:book.value.planned,budget:book.value.budget});job.error.value='';budgetOpen.value=true
}
async function save(){
  const entry=form.value
  if(!entry||!book.value)return
  validateTime.value=true
  if(Object.values(timeErrors.value).some(Boolean)){
    await nextTick()
    timeEditor.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    return
  }
  const result=await job.run(()=>request<TimeBook>(path.value+'/entries'+(entry.id?'/'+encodeURIComponent(entry.id):''),{...entry,revision:book.value?.revision}),'工时已保存')
  if(result){book.value=result;open.value=false}
}
async function saveBudget(){
  const result=await job.run(()=>request<TimeBook>(path.value+'/tuning',{...budget,revision:book.value?.revision}),'计划与预算已保存')
  if(result){book.value=result;budgetOpen.value=false}
}
function exportTime(){
  const params=new URLSearchParams({...filter,revision:String(book.value?.revision)})
  return exporter.run(()=>download(path.value+'/xlsx?'+params,project.value?.name+'工时明细.xlsx'))
}
</script>

<template>
  <DeskHead :title="t('工时与成本')">
    <ElButton v-if="project?.myRole==='owner'" :disabled="!book" @click="editBudget">{{t("计划与预算")}}</ElButton>
    <ElButton plain type="primary" :icon="Download" :loading="exporter.pending.value" :disabled="!book||invalidRange" @click="exportTime">{{t("导出明细")}}</ElButton>
    <ElButton v-if="writable" type="primary" :icon="Plus" :disabled="!book" @click="edit()">{{t("登记工时")}}</ElButton>
  </DeskHead>
  <DeskError :message="task.error.value||exporter.error.value" :retry="!book" @retry="load" />
  <template v-if="book">
    <section class="desk-card delivery-metrics">
      <div><Calendar /><span>{{t("计划工时")}}<strong>{{quantityText(hundredths(book.planned)??0n)}} {{t("小时")}}</strong></span></div>
      <div><Clock /><span>{{t("已登记工时")}}<strong>{{quantityText(overall.quantity)}} {{t("小时")}}</strong></span></div>
      <div><Coin /><span>{{t("成本预算")}}<strong>¥{{amountText(hundredths(book.budget)??0n)}}</strong></span></div>
      <div><User /><span>{{t("实际人工成本")}}<strong>¥{{amountText(overall.amount)}}</strong></span></div>
    </section>
    <section class="desk-card">
      <h2>{{t("工时明细")}}</h2>
      <div class="desk-filters">
        <label>{{t("登记日期")}} <input v-model="filter.from" :aria-label="t('开始日期')" type="date" /></label>
        <label>{{t("至")}} <input v-model="filter.to" :aria-label="t('结束日期')" type="date" /></label>
        <label>{{t("成员")}} <select v-model="filter.member" :aria-label="t('筛选成员')"><option value="">{{t("全部成员")}}</option><option v-for="[id,name] in people" :key="id" :value="id">{{t(name)}}</option></select></label>
        <label>{{t("工作项")}} <select v-model="filter.work" :aria-label="t('筛选工作项')"><option value="">{{t("全部工作项")}}</option><option v-for="work in workItems" :key="work">{{work}}</option></select></label>
        <button type="button" class="desk-link" @click="Object.assign(filter,blankFilters)">{{t("清除筛选")}}</button>
      </div>
      <DeskError :message="invalidRange?t('结束日期不能早于开始日期。'):''" />
      <div class="desk-table-wrap"><table class="desk-table">
        <thead><tr><th>{{t("登记日期")}}</th><th>{{t("成员")}}</th><th>{{t("工作项")}}</th><th>{{t("工时（小时）")}}</th><th>{{t("小时成本（元）")}}</th><th>{{t("人工成本（元）")}}</th><th v-if="writable">{{t("操作")}}</th></tr></thead>
        <tbody><tr v-for="entry in pager.shown.value" :key="entry.id">
          <td>{{entry.date}}</td><td>{{entry.memberName}}</td><td>{{entry.work}}</td><td>{{quantityText(hundredths(entry.hours)??0n)}}</td>
          <td>{{amountText(hundredths(entry.rate)??0n)}}</td><td>{{amountText(multiply(entry.hours,entry.rate))}}</td>
          <td v-if="writable"><button type="button" class="desk-link" @click="edit(entry)">{{t("编辑")}}</button></td>
        </tr></tbody>
        <tfoot><tr><th>{{t("筛选合计")}}</th><td>—</td><td>—</td><td>{{quantityText(filtered.quantity)}}</td><td>—</td><td>{{amountText(filtered.amount)}}</td><td v-if="writable"></td></tr></tfoot>
      </table></div>
      <DeskEmpty v-if="!visible.length" :text="t('暂无符合条件的工时记录')" />
      <TablePager v-model:page="pager.page.value" v-model:size="pager.size.value" :total="visible.length" :max="pager.max.value" :unit="t('条记录')" />
    </section>
  </template>
  <ElDialog append-to-body v-model="open" class="desk-dialog desk-dialog-form-wide" :title="form?.id?t('编辑工时'):t('登记工时')">
    <form v-if="form" id="delivery-time" ref="timeEditor" class="desk-fields-two" novalidate @submit.prevent="save">
      <label>{{t("登记日期")}}<input v-model="form.date" type="date" required :aria-invalid="!!timeErrors.date" :aria-describedby="timeErrors.date?'time-date-error':undefined" />
        <span v-if="timeErrors.date" id="time-date-error" class="desk-field-error" role="alert">{{t(timeErrors.date)}}</span></label>
      <label>{{t("成员")}}<select v-model="form.memberId" required :aria-invalid="!!timeErrors.member" :aria-describedby="timeErrors.member?'time-member-error':undefined"><option value="">{{t("请选择成员")}}</option><option v-for="person in project?.people" :key="person.id" :value="person.id">{{person.name}}</option></select>
        <span v-if="timeErrors.member" id="time-member-error" class="desk-field-error" role="alert">{{t(timeErrors.member)}}</span></label>
      <label class="desk-form-full">{{t("工作项")}}<input v-model="form.work" required list="delivery-work-items" maxlength="180" :aria-invalid="!!timeErrors.work" :aria-describedby="timeErrors.work?'time-work-error':undefined" />
        <span v-if="timeErrors.work" id="time-work-error" class="desk-field-error" role="alert">{{t(timeErrors.work)}}</span></label>
      <datalist id="delivery-work-items"><option v-for="work in workItems" :key="work" :value="work" /></datalist>
      <label>{{t("工时（小时）")}}<input v-model="form.hours" inputmode="decimal" required :aria-invalid="!!timeErrors.hours" :aria-describedby="timeErrors.hours?'time-hours-error':undefined" />
        <span v-if="timeErrors.hours" id="time-hours-error" class="desk-field-error" role="alert">{{t(timeErrors.hours)}}</span></label>
      <label>{{t("适用小时成本（元）")}}<input v-model="form.rate" inputmode="decimal" required :aria-invalid="!!timeErrors.rate" :aria-describedby="timeErrors.rate?'time-rate-error':undefined" />
        <span v-if="timeErrors.rate" id="time-rate-error" class="desk-field-error" role="alert">{{t(timeErrors.rate)}}</span></label>
      <DeskError class="desk-form-full" :message="job.error.value" />
    </form>
    <template #footer><ElButton :disabled="job.pending.value" @click="open=false">{{t("取消")}}</ElButton><ElButton type="primary" form="delivery-time" native-type="submit" :loading="job.pending.value">{{t("保存工时")}}</ElButton></template>
  </ElDialog>
  <ElDialog append-to-body v-model="budgetOpen" class="desk-dialog desk-dialog-compact" :title="t('计划与预算')">
    <form id="delivery-budget" @submit.prevent="saveBudget">
      <label>{{t("计划工时")}}<input v-model="budget.planned" inputmode="decimal" required /></label>
      <label>{{t("成本预算（元）")}}<input v-model="budget.budget" inputmode="decimal" required /></label>
      <DeskError :message="job.error.value" />
    </form>
    <template #footer><ElButton @click="budgetOpen=false">{{t("取消")}}</ElButton><ElButton type="primary" form="delivery-budget" native-type="submit" :loading="job.pending.value">{{t("保存计划与预算")}}</ElButton></template>
  </ElDialog>
</template>
