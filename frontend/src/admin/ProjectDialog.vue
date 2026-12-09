<script setup lang="ts">
import { nextTick, reactive, ref, watch } from 'vue'
import { ElButton, ElDialog } from 'element-plus'
import DeskError from './DeskError.vue'
import { useAction } from './ui'
import {projectDefaults,projectLabels,projectTypes,projectStages,projectStatuses} from './project-fields'
import {t} from '../language'
import type { ProjectInfo } from './types'

const props=defineProps<{project?:ProjectInfo; save:(data:Pick<ProjectInfo,'name'|'customer'|'description'|'type'|'stage'|'status'>)=>Promise<unknown>}>()
const open=defineModel<boolean>({required:true})
const form=reactive({name:'',customer:'',description:'',type:'other',stage:'planning',status:'active'})
const task=useAction()
const nameInput=ref<HTMLInputElement>()
const nameError=ref('')
watch(open,show=>{ if(show) { Object.assign(form,{name:props.project?.name??'',customer:props.project?.customer??'',description:props.project?.description??'',type:props.project?.type??projectDefaults.type,stage:props.project?.stage??projectDefaults.stage,status:props.project?.status??projectDefaults.status}); task.error.value='';nameError.value='' } })
async function submit() {
  if (!form.name.trim()) {
    nameError.value='请输入项目名称。'
    await nextTick()
    nameInput.value?.focus()
    return
  }
  const saved=await task.run(()=>props.save({...form}),props.project?'项目信息已更新':'项目已创建')
  if (saved!==undefined) open.value=false
}
</script>

<template>
  <ElDialog append-to-body v-model="open" class="desk-dialog" :title="project?t('编辑项目信息'):t('新建项目')" :close-on-click-modal="false" :before-close="done=>{if (!task.pending.value) done()}">
    <form id="project-edit" novalidate @submit.prevent="submit">
      <label>{{t("项目名称")}} <input ref="nameInput" v-model="form.name" required maxlength="100" :placeholder="t('请输入项目名称')"
        :aria-invalid="!!nameError" :aria-describedby="nameError?'project-name-error':undefined" @input="nameError=''" />
        <span v-if="nameError" id="project-name-error" class="desk-field-error" role="alert">{{t(nameError)}}</span>
      </label>
      <label>{{t("客户名称")}} <input v-model="form.customer" maxlength="100" :placeholder="t('请输入客户名称')" /></label>
      <div class="desk-fields-two project-classification">
        <label>{{t('项目类型')}}<select v-model="form.type"><option v-for="item in projectTypes" :key="item" :value="item">{{t(projectLabels[item]!)}}</option></select></label>
        <label>{{t('当前阶段')}}<select v-model="form.stage"><option v-for="item in projectStages" :key="item" :value="item">{{t(projectLabels[item]!)}}</option></select></label>
        <label>{{t('状态')}}<select v-model="form.status"><option v-for="item in projectStatuses" :key="item" :value="item">{{t(projectLabels[item]!)}}</option></select></label>
      </div>
      <label>{{t("项目简述")}} <textarea v-model="form.description" maxlength="2000" :placeholder="t('请输入项目简述')"></textarea></label>
      <DeskError :message="task.error.value" />
    </form>
    <template #footer><ElButton :disabled="task.pending.value" @click="open=false">{{t("取消")}}</ElButton><ElButton native-type="submit" form="project-edit" type="primary" :loading="task.pending.value">{{t("保存")}}</ElButton></template>
  </ElDialog>
</template>
