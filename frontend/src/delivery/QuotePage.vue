<script setup lang="ts">
import {t} from '../language'
import {computed,ref,watch} from 'vue'
import {ElButton} from 'element-plus'
import {Download,Plus} from '@element-plus/icons-vue'
import {onBeforeRouteLeave} from 'vue-router'
import DeskHead from '../admin/DeskHead.vue'
import DeskError from '../admin/DeskError.vue'
import DeskEmpty from '../admin/DeskEmpty.vue'
import {request} from '../admin/service'
import {confirmAction,useAction,useProject} from '../admin/ui'
import {amountText,hundredths,multiply,quantityText,totals,versionLabel,type Quote} from './model'
import {download,useDeliveryPath} from './service'
import './delivery.css'

const {project}=useProject(), path=useDeliveryPath('quotes')
const value=ref<Quote>(), saved=ref('')
const task=useAction(), exporter=useAction()
const writable=computed(()=>project.value?.myRole!=='viewer')
const dirty=computed(()=>!!value.value&&saved.value!==JSON.stringify(value.value))
const sum=computed(()=>totals(value.value?.lines??[],row=>row.days,row=>row.price))
const valid=computed(()=>value.value?.lines.every(row=>row.name.trim()&&hundredths(row.days)!==undefined&&hundredths(row.price)!==undefined))
function install(row:Quote){value.value=row;saved.value=JSON.stringify(row)}
async function load(){
  const url=path.value
  const row=await task.run(()=>request<Quote>(url))
  if(row&&path.value===url)install(row)
}
watch(path,()=>{value.value=undefined;void load()},{immediate:true})
function add(){value.value?.lines.push({id:crypto.randomUUID(),name:'',days:'',price:''})}
async function save(){
  if(!valid.value||!value.value)return
  const row=await task.run(()=>request<Quote>(path.value+'/save',value.value),'报价草稿已保存')
  if(row)install(row)
}
onBeforeRouteLeave(()=>!dirty.value||confirmAction('离开会丢失未保存的报价修改。','离开报价评估'))
</script>

<template>
  <DeskHead :title="t('报价评估')" :count="value?versionLabel(value.revision)+t(' · 草稿'):''">
    <ElButton v-if="writable" plain type="primary" :disabled="!value||!valid" :loading="task.pending.value" @click="save">{{t("保存草稿")}}</ElButton>
    <ElButton type="primary" :icon="Download" :disabled="!value||dirty||!value.lines.length" :loading="exporter.pending.value" @click="exporter.run(()=>download(path+'/xlsx?revision='+value?.revision,project?.name+'报价单.xlsx'))">{{t("导出报价单")}}</ElButton>
  </DeskHead>
  <DeskError :message="task.error.value||exporter.error.value" :retry="!value" @retry="load" />
  <p v-if="dirty" role="status" class="desk-muted">{{valid?t("有未保存的改动。保存后可导出。"):t("请填写工作项，预计人天和单价须为非负数，最多两位小数。")}}</p>
  <div v-if="value" class="delivery-finance">
    <section class="desk-card">
      <div class="delivery-row"><h2>{{t("报价明细")}}</h2><ElButton v-if="writable" :icon="Plus" plain type="primary" @click="add">{{t("新增工作项")}}</ElButton></div>
      <div class="desk-table-wrap"><table class="desk-table delivery-quote-table">
        <thead><tr><th>{{t("工作项")}}</th><th>{{t("预计人天")}}</th><th>{{t("单价（元／人天）")}}</th><th>{{t("小计（元）")}}</th><th v-if="writable">{{t("操作")}}</th></tr></thead>
        <tbody><tr v-for="(row,i) in value.lines" :key="row.id">
          <td><input v-model="row.name" :aria-label="t('工作项 ')+(i+1)" :readonly="!writable" maxlength="180" /></td>
          <td><input v-model="row.days" inputmode="decimal" :aria-label="t('预计人天 ')+(i+1)" :aria-invalid="hundredths(row.days)===undefined" :readonly="!writable" /></td>
          <td><input v-model="row.price" inputmode="decimal" :aria-label="t('单价 ')+(i+1)" :aria-invalid="hundredths(row.price)===undefined" :readonly="!writable" /></td>
          <td>{{hundredths(row.days)!==undefined&&hundredths(row.price)!==undefined?amountText(multiply(row.days,row.price)):'—'}}</td>
          <td v-if="writable"><button type="button" class="desk-link danger" @click="value.lines.splice(i,1)">{{t("移除")}}</button></td>
        </tr></tbody>
        <tfoot><tr><th>{{t("合计")}}</th><td>{{quantityText(sum.quantity)}}</td><td>—</td><td>{{amountText(sum.amount)}}</td><td v-if="writable"></td></tr></tfoot>
      </table></div>
      <DeskEmpty v-if="!value.lines.length" :text="t('暂无报价工作项')" />
    </section>
    <div class="delivery-stack">
      <section class="desk-card"><h2>{{t("报价汇总")}}</h2>
        <div class="delivery-metric"><span>{{t("预计投入")}}</span><strong>{{quantityText(sum.quantity)}} {{t("人天")}}</strong></div>
        <div class="delivery-metric highlighted"><span>{{t("未税报价")}}</span><strong>¥{{amountText(sum.amount)}}</strong></div>
      </section>
      <section class="desk-card delivery-fields"><h2>{{t("报价说明")}}</h2><textarea v-model="value.note" :aria-label="t('报价说明')" :readonly="!writable" rows="4" maxlength="10000"></textarea></section>
    </div>
  </div>
</template>
