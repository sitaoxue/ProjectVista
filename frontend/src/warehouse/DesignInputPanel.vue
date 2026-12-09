<script setup lang="ts">
import {t} from '../language'
import FileButton from '../admin/FileButton.vue'
import {ref} from 'vue'
import {FolderOpened,Upload} from '@element-plus/icons-vue'
import {ElButton,ElDialog} from 'element-plus'
import {mockMode} from '../admin/service'
import {confirmAction} from '../admin/ui'
import DeskEmpty from '../admin/DeskEmpty.vue'
import type {Version} from '../admin/types'
import type {DesignInput,Table} from './types'
import {sampleDDL} from './sample'

const props=defineProps<{versions:Version[]; sources:Table[]; writable:boolean; pending:boolean; parseError:string}>()
const input=defineModel<DesignInput>({required:true})
const emit=defineEmits<{parse:[]}>()
const inspected=ref<Table>(), selected=ref(''), fileError=ref('')
async function applyVersion(){
  const chosen=props.versions.find(version=>version.id===selected.value)
  if(!chosen) return
  const goal=chosen.items.map(row=>row.description).filter(Boolean).join('\n').slice(0,2000)||chosen.summary
  const indicators=chosen.items.filter(row=>row.type==='指标').map(row=>row.title.replace('计划达成率','产出达成率')).join('、')
  const grain=chosen.items.find(row=>row.title.includes('统计粒度'))?.description
  const changes:Partial<DesignInput>={versionId:chosen.id}
  if(goal) changes.goal=goal
  if(indicators) changes.indicators=indicators
  if(grain) changes.grain=grain
  if((['goal','indicators','grain'] as const).some(key=>changes[key]&&input.value[key].trim()&&input.value[key]!==changes[key]) &&
    !(await confirmAction('将用该需求版本覆盖可带入的业务字段。','带入确认版本'))) return
  input.value={...input.value,...changes}
}
const reading=ref(false)
async function readFile(file:File) {
  fileError.value=''
  reading.value=true
  try {
    if(!/\.sql$/i.test(file.name)||file.size>900000) throw Error('请选择小于 900 KB 的 .sql 文件。')
    input.value.ddl=await file.text()
    emit('parse')
  } catch(failure) { fileError.value=(failure as Error).message }
  finally { reading.value=false }
}
</script>
<template>
  <div class="warehouse-split">
    <section class="desk-card">
      <h2>{{t("业务需求")}}</h2>
      <div class="warehouse-toolbar">
        <select v-model="selected" :aria-label="t('已确认需求版本')" :disabled="!writable"><option value="">{{t("手工录入 / 选择确认版本")}}</option>
          <option v-for="version in versions" :key="version.id" :value="version.id">{{version.label}} · {{version.summary}}</option>
        </select>
        <ElButton v-if="writable" :icon="FolderOpened" :disabled="!selected" @click="applyVersion">{{t("带入需求版本")}}</ElButton>
      </div>
      <p v-if="input.versionId" class="desk-muted">{{t("已引用")}} {{versions.find(v=>v.id===input.versionId)?.label||input.versionId}}</p>
      <fieldset :disabled="!writable" class="warehouse-form">
        <label>{{t("业务目标")}}<textarea v-model="input.goal" rows="4" maxlength="2000" :placeholder="t('填写期望解决的业务问题')"></textarea></label>
        <label>{{t("关键指标")}}<textarea v-model="input.indicators" rows="2" maxlength="2000" :placeholder="t('例如计划产量、实际产量')"></textarea></label>
        <label>{{t("统计粒度")}}<input v-model="input.grain" maxlength="2000" :placeholder="t('例如日期 + 工厂 + 产线')" /></label>
        <label>{{t("更新周期")}}<select v-model="input.cadence"><option :value="'每日'">{{t("每日")}}</option><option :value="'每小时'">{{t("每小时")}}</option><option :value="'实时'">{{t("实时")}}</option><option :value="'每周'">{{t("每周")}}</option><option :value="'每月'">{{t("每月")}}</option></select></label>
      </fieldset>
    </section>
    <section class="desk-card">
      <h2>{{t("源表结构")}}</h2>
      <fieldset :disabled="!writable" class="warehouse-form">
        <label>{{t("源库类型")}}<select v-model="input.sourceEngine"><option>MySQL</option><option>StarRocks</option></select></label>
        <label>{{t("目标引擎")}}<select v-model="input.engine"><option>MySQL</option><option>StarRocks</option></select></label>
        <FileButton v-if="writable" accept=".sql" :busy="reading" :label="t('上传 .sql 文件')" @select="readFile" />
        <label>{{t("源表 DDL")}}<textarea v-model="input.ddl" rows="6" maxlength="300000" :placeholder="t('粘贴一条或多条 CREATE TABLE')"></textarea></label>
      </fieldset>
      <div v-if="writable" class="warehouse-toolbar">
        <ElButton type="primary" plain :loading="pending" @click="$emit('parse')">{{t("解析 DDL")}}</ElButton>
        <ElButton v-if="mockMode" @click="input.ddl=sampleDDL;$emit('parse')">{{t("填入工单示例 DDL")}}</ElButton>
      </div>
      <p v-if="parseError||fileError" class="desk-error" role="alert">{{parseError||fileError}}</p>
      <h3>{{t("已解析")}} {{sources.length}} {{t("张源表")}}</h3>
      <div v-if="sources.length" class="warehouse-source-list">
        <button v-for="table in sources" :key="table.id" type="button" class="desk-link" @click="inspected=table">{{table.schema?table.schema+'.':''}}{{table.name}} · {{table.fields.length}} {{t("个字段")}}</button>
      </div>
      <DeskEmpty v-else :text="t('导入源表结构后在这里查看字段和键。')" />
    </section>
  </div>
  <ElDialog append-to-body :model-value="!!inspected" class="desk-dialog warehouse-wide-dialog" :title="inspected?.name||t('源表结构')" @update:model-value="inspected=undefined">
    <div v-if="inspected" class="desk-table-wrap"><table class="desk-table"><thead><tr><th>{{t("字段名")}}</th><th>{{t("类型")}}</th><th>{{t("可空")}}</th><th>{{t("默认值")}}</th><th>{{t("注释")}}</th></tr></thead>
      <tbody><tr v-for="field in inspected.fields" :key="field.id"><td>{{field.name}}</td><td>{{field.type}}</td><td>{{field.nullable?t("是"):t("否")}}</td><td>{{field.defaultValue||'—'}}</td><td>{{field.comment||'—'}}</td></tr></tbody></table></div>
    <p v-for="definition in inspected?.definitions" :key="definition" class="warehouse-code">{{definition}}</p>
    <template #footer><ElButton @click="inspected=undefined">{{t("关闭")}}</ElButton></template>
  </ElDialog>
</template>
