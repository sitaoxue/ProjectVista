<script setup lang="ts">
import {t} from '../language'
import {computed,ref} from 'vue'
import {ElButton,ElDialog} from 'element-plus'
import {Plus} from '@element-plus/icons-vue'
import DeskEmpty from '../admin/DeskEmpty.vue'
import {confirmAction} from '../admin/ui'
import {clone,locate,newId,refName,rules,tableLabel,type Mapping,type Plan,type Ref,type Table} from './types'

const props=defineProps<{sources:Table[];writable:boolean}>()
const plan=defineModel<Plan>({required:true})
const selected=defineModel<string>('selection',{required:true})
const highlighted=defineModel<string>('mapping',{required:true})
const all=computed(()=>[...props.sources,...plan.value.tables])
const table=computed(()=>plan.value.tables.find(t=>t.id===selected.value)??plan.value.tables[0])
const items=computed(()=>plan.value.mappings.filter(m=>m.target.tableId===table.value?.id))
function sourceTable(source:Ref){const found=locate(all.value,source).table;return found?tableLabel(found):'无效引用'}
const draft=ref<Mapping>(), open=ref(false)
function show(current?:Mapping){
  if(!table.value) return
  draft.value=current?clone(current):{id:newId(),target:{tableId:table.value.id,fieldId:''},
    sources:[],rule:'直接映射',expression:'',join:'',grain:'',note:''}
  open.value=true
}
function save(){
  const m=draft.value
  if(!m?.target.fieldId)return
  m.sources=m.sources.filter(s=>s.fieldId&&s.tableId)
  const index=plan.value.mappings.findIndex(item=>item.id===m.id)
  if(index===-1)plan.value.mappings.push(m)
  else plan.value.mappings[index]=m
  highlighted.value=m.id
  open.value=false
}
async function remove(){
  const m=draft.value
  if(!m||!(await confirmAction('删除 '+refName(all.value,m.target)+' 的字段映射？','删除字段映射',true)))return
  plan.value.mappings=plan.value.mappings.filter(item=>item.id!==m.id)
  open.value=false
}
</script>
<template>
  <section class="desk-card warehouse-mappings">
    <div class="warehouse-between">
      <label class="warehouse-toolbar">{{t("目标表")}}
        <select :value="table?.id" :aria-label="t('目标表')" @change="selected=($event.target as HTMLSelectElement).value;highlighted=''">
          <option v-for="t in plan.tables" :key="t.id" :value="t.id">{{t.name}}</option>
        </select>
      </label>
      <ElButton v-if="writable" :icon="Plus" plain type="primary" :disabled="!table" @click="show()">{{t("新增映射")}}</ElButton>
    </div>
    <div class="desk-table-wrap">
      <table class="desk-table"><thead><tr><th>{{t("目标字段")}}</th><th>{{t("来源表")}}</th><th>{{t("来源字段")}}</th><th>{{t("转换规则")}}</th><th>{{t("操作")}}</th></tr></thead>
        <tbody><tr v-for="m in items" :key="m.id" :data-current="highlighted===m.id">
          <td>{{locate(all,m.target).field?.name||t("无效引用")}}</td>
          <td>{{[...new Set(m.sources.map(sourceTable))].join('、')||t("待确认")}}</td>
          <td>{{m.sources.map(s=>locate(all,s).field?.name||'无效引用').join('、')||t("待确认")}}</td>
          <td>{{t(m.rule)}}<small v-if="m.note" class="warehouse-note">{{t("待确认")}}</small></td>
          <td><button type="button" class="desk-link" :aria-label="(writable?t('编辑 '):t('查看 '))+(locate(all,m.target).field?.name||t('无效引用'))" @click="show(m)">{{writable?t("编辑"):t("查看")}}</button></td>
        </tr></tbody>
      </table>
    </div>
    <DeskEmpty v-if="!items.length" :text="t('所选模型表暂无字段映射。')" />
    <p class="desk-muted">{{t("共")}} {{items.length}} {{t("条映射")}}</p>
  </section>
  <ElDialog append-to-body v-model="open" :title="t('字段映射')" class="desk-dialog warehouse-wide-dialog" :close-on-click-modal="false">
    <form v-if="draft" id="warehouse-mapping" @submit.prevent="save">
      <fieldset :disabled="!writable" class="warehouse-form">
        <div class="warehouse-fields">
          <label>{{t("目标字段")}}<select v-model="draft.target.fieldId" required><option value="">{{t("请选择字段")}}</option><option v-for="f in table?.fields" :key="f.id" :value="f.id">{{f.name}}</option></select></label>
          <label>{{t("转换规则")}}<select v-model="draft.rule"><option v-for="rule in rules" :key="rule" :value="rule">{{t(rule)}}</option></select></label>
        </div>
        <div v-for="(source,i) in draft.sources" :key="i" class="warehouse-source-row">
          <label>{{t("来源表")}}<select v-model="source.tableId" :aria-label="t('来源表 ')+(i+1)" @change="source.fieldId=''">
            <option value="">{{t("请选择来源表")}}</option><option v-for="entry in all" :key="entry.id" :value="entry.id">{{tableLabel(entry)}} · {{sources.includes(entry)?t("导入源表"):entry.layer}}</option>
          </select></label>
          <label>{{t("来源字段")}}<select v-model="source.fieldId" :aria-label="t('来源字段 ')+(i+1)"><option value="">{{t("请选择字段")}}</option>
            <option v-for="f in all.find(t=>t.id===source.tableId)?.fields" :key="f.id" :value="f.id">{{f.name}}</option></select></label>
          <button v-if="writable" type="button" class="desk-link danger" @click="draft.sources.splice(i,1)">{{t("移除来源")}}</button>
        </div>
        <ElButton v-if="writable" :icon="Plus" @click="draft.sources.push({tableId:'',fieldId:''})">{{t("添加来源字段")}}</ElButton>
        <label>{{t("表达式或业务规则")}}<textarea v-model="draft.expression" rows="2" /></label>
        <label>{{t("关联条件")}}<input v-model="draft.join" /></label>
        <label>{{t("聚合粒度")}}<input v-model="draft.grain" /></label>
        <label>{{t("待确认事项")}}<input v-model="draft.note" /></label>
      </fieldset>
    </form>
    <template #footer>
      <ElButton v-if="writable && plan.mappings.some(m=>m.id===draft?.id)" type="danger" plain @click="remove">{{t("删除映射")}}</ElButton>
      <ElButton @click="open=false">{{writable?t("取消"):t("关闭")}}</ElButton>
      <ElButton v-if="writable" type="primary" native-type="submit" form="warehouse-mapping">{{t("应用映射")}}</ElButton>
    </template>
  </ElDialog>
</template>
