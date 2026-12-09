<script setup lang="ts">
import {t} from '../language'
import {computed,ref} from 'vue'
import {ElButton,ElDialog} from 'element-plus'
import {Folder,Grid,Plus} from '@element-plus/icons-vue'
import DeskEmpty from '../admin/DeskEmpty.vue'
import StatusBadge from '../admin/StatusBadge.vue'
import {confirmAction} from '../admin/ui'
import {clone,layerNames,layers,newId,refName,type Field,type Plan,type Table,type Engine} from './types'

const props=defineProps<{sources:Table[];writable:boolean;engine:Engine}>()
const plan=defineModel<Plan>({required:true})
const selection=defineModel<string>('selection',{required:true})
const focused=defineModel<string>('field',{required:true})
const selected=computed(()=>plan.value.tables.find(t=>t.id===selection.value)??plan.value.tables[0])
const draft=ref<Table>(), open=ref(false), error=ref('')
function edit(current?:Table) {
  draft.value=current?clone(current):{id:newId(),name:'',title:'',schema:'',layer:'DWD',grain:'',fields:[],keys:[],keyKind:'PRIMARY',distribution:'',definitions:[]}
  error.value='';open.value=true
}
function newField():Field{return {id:newId(),name:'',type:'VARCHAR(32)',nullable:false,defaultValue:'',comment:''}}
function impacts(tableId:string,fieldId?:string){
  const matching=(ref:{tableId:string;fieldId:string})=>ref.tableId===tableId&&(!fieldId||ref.fieldId===fieldId)
  const names=[...props.sources,...plan.value.tables]
  const items=plan.value.mappings.filter(m=>matching(m.target)||m.sources.some(matching)).map(m=>
    '映射：'+m.sources.map(s=>refName(names,s)).join('、')+' → '+refName(names,m.target))
  const dependencies=fieldId?[]:plan.value.dependencies.filter(d=>d.source===tableId||d.target===tableId)
  return [...items,...dependencies.map(d=>'血缘：'+names.find(t=>t.id===d.source)?.name+' → '+names.find(t=>t.id===d.target)?.name)]
}
const affected=ref<string[]>([]),showAffected=ref(false)
function block(items:string[]){
  if(items.length){affected.value=[...new Set(items)];showAffected.value=true;return true}
  return false
}
function removeField(field:Field){
  const table=draft.value
  if(!table||block(impacts(table.id,field.id)))return
  table.fields=table.fields.filter(f=>f.id!==field.id)
  table.keys=table.keys.filter(key=>key!==field.id)
  if(table.distribution===field.id)table.distribution=''
}
async function remove(table:Table) {
  if(block(impacts(table.id))||!(await confirmAction('删除 '+table.name+'？','删除模型表',true)))return
  plan.value.tables=plan.value.tables.filter(t=>t.id!==table.id)
  selection.value=plan.value.tables[0]?.id??''
}
function save(){
  const t=draft.value
  if(!t)return
  if(!t.name.trim()||!t.title.trim()||!t.fields.length||t.fields.some(f=>!f.name.trim()||!f.type.trim())){
    error.value='请填写中英文表名，并至少定义一个字段的名称和类型。';return
  }
  if(props.engine==='StarRocks'&&!t.distribution&&t.keys.length===1)t.distribution=t.keys[0]
  const index=plan.value.tables.findIndex(item=>item.id===t.id)
  if(index===-1)plan.value.tables.push(t)
  else plan.value.tables[index]=t
  selection.value=t.id
  open.value=false
}
</script>
<template>
  <div class="warehouse-split warehouse-models">
    <section class="desk-card">
      <div class="warehouse-between"><h2>{{t("模型分层")}}</h2><ElButton v-if="writable" type="primary" :icon="Plus" @click="edit()">{{t("新增表")}}</ElButton></div>
      <details v-for="layer in layers" :key="layer" class="warehouse-tree" open>
        <summary><Folder /> {{layer}} {{layerNames[layer]}}</summary>
        <button v-for="table in plan.tables.filter(t=>t.layer===layer)" :key="table.id" type="button" :aria-pressed="selected?.id===table.id" @click="selection=table.id;focused=''">
          <Grid /> {{table.name}}
        </button>
        <p v-if="!plan.tables.some(t=>t.layer===layer)" class="desk-muted">{{t("暂无模型表")}}</p>
      </details>
    </section>
    <section v-if="selected" class="desk-card warehouse-model-detail">
      <div class="warehouse-between"><h2>{{selected.title}}</h2><StatusBadge tone="owner">{{selected.layer}}</StatusBadge></div>
      <p class="desk-muted warehouse-subtitle">{{selected.name}}</p>
      <h3>{{t("表定义")}}</h3>
      <dl class="warehouse-definition"><dt>{{t("业务粒度")}}</dt><dd>{{selected.grain||t("待补充")}}</dd><dt>{{t("业务键")}}</dt><dd>{{selected.fields.filter(f=>selected?.keys.includes(f.id)).map(f=>f.name).join('、')||t("待补充")}}</dd>
        <template v-if="engine==='StarRocks'"><dt>{{t("分桶字段")}}</dt><dd>{{selected.fields.find(f=>f.id===selected?.distribution)?.name||t("待补充")}}</dd></template></dl>
      <h3>{{t("字段清单")}}</h3>
      <div class="desk-table-wrap"><table class="desk-table">
        <thead><tr><th>{{t("字段名")}}</th><th>{{t("类型")}}</th><th>{{t("可空")}}</th><th>{{t("默认值")}}</th><th>{{t("说明")}}</th></tr></thead>
        <tbody><tr v-for="field in selected.fields" :key="field.id" :data-current="field.id===focused"><td>{{field.name}}</td><td>{{field.type}}</td><td>{{field.nullable?t("是"):t("否")}}</td><td>{{field.defaultValue||'—'}}</td><td>{{field.comment||'—'}}</td></tr></tbody>
      </table></div>
      <div v-if="writable" class="warehouse-toolbar warehouse-model-actions"><ElButton plain type="primary" @click="edit(selected)">{{t("编辑表结构")}}</ElButton><button type="button" class="desk-link danger" @click="remove(selected)">{{t("删除表")}}</button></div>
    </section>
    <section v-else class="desk-card"><DeskEmpty :text="t('选择模型表后查看字段和结构。')" /></section>
  </div>
  <ElDialog append-to-body v-model="open" class="desk-dialog warehouse-wide-dialog" :title="t('编辑表结构')" :close-on-click-modal="false">
    <form v-if="draft" id="warehouse-table" class="warehouse-form" @submit.prevent="save">
      <div class="warehouse-fields"><label>{{t("英文表名")}}<input v-model="draft.name" required /></label><label>{{t("中文表名")}}<input v-model="draft.title" required /></label>
        <label>{{t("模型分层")}}<select v-model="draft.layer"><option v-for="layer in layers" :key="layer">{{layer}}</option></select></label><label>{{t("业务粒度")}}<input v-model="draft.grain" /></label>
        <label>{{t("键类型")}}<select v-model="draft.keyKind"><option value="PRIMARY">{{t("主键")}}</option><option value="DUPLICATE">{{engine==='StarRocks'?t("明细键"):t("普通索引")}}</option></select></label>
        <label v-if="engine==='StarRocks'">{{t("分桶字段")}}<select v-model="draft.distribution"><option value="">{{t("请选择键字段")}}</option><option v-for="f in draft.fields.filter(f=>draft?.keys.includes(f.id))" :key="f.id" :value="f.id">{{f.name}}</option></select></label>
      </div>
      <div class="desk-table-wrap"><table class="desk-table warehouse-edit-table"><thead><tr><th>{{t("字段名")}}</th><th>{{t("类型及长度／精度")}}</th><th>{{t("可空")}}</th><th>{{t("键")}}</th><th>{{t("默认值")}}</th><th>{{t("中文注释")}}</th><th>{{t("操作")}}</th></tr></thead>
        <tbody><tr v-for="(f,i) in draft.fields" :key="f.id">
          <td><input v-model="f.name" :aria-label="t('字段名 ')+(i+1)" /></td><td><input v-model="f.type" :aria-label="t('字段类型 ')+(i+1)" /></td>
          <td><input v-model="f.nullable" type="checkbox" :aria-label="t('可空 ')+(i+1)" /></td><td><input v-model="draft.keys" type="checkbox" :value="f.id" :aria-label="t('键 ')+(i+1)" /></td>
          <td><input v-model="f.defaultValue" :aria-label="t('默认值 ')+(i+1)" /></td><td><input v-model="f.comment" :aria-label="t('中文注释 ')+(i+1)" /></td>
          <td><button class="desk-link danger" type="button" @click="removeField(f)">{{t("移除")}}</button></td>
        </tr></tbody></table></div>
      <ElButton :icon="Plus" @click="draft.fields.push(newField())">{{t("新增字段")}}</ElButton>
      <p v-if="error" class="desk-error" role="alert">{{t(error)}}</p>
    </form>
    <template #footer><ElButton @click="open=false">{{t("取消")}}</ElButton><ElButton type="primary" native-type="submit" form="warehouse-table">{{t("应用表结构")}}</ElButton></template>
  </ElDialog>
  <ElDialog append-to-body v-model="showAffected" class="desk-dialog desk-dialog-compact" :title="t('处理引用后再删除')">
    <ul><li v-for="item in affected" :key="item">{{item}}</li></ul>
    <template #footer><ElButton @click="showAffected=false">{{t("关闭")}}</ElButton></template>
  </ElDialog>
</template>
