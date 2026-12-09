<script setup lang="ts">
import {t} from '../language'
import { computed, ref } from 'vue'
import { ElButton, ElDialog } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import DeskHead from './DeskHead.vue'
import DeskEmpty from './DeskEmpty.vue'
import DeskError from './DeskError.vue'
import StatusBadge from './StatusBadge.vue'
import { currentUser } from './service'
import { confirmAction,dateOnly,includes,projectRoles,useAction,useProject } from './ui'
import type { Member } from './types'

const ctx=useProject(),project=ctx.project
const owner=computed(()=>project.value?.myRole==='owner')
const open=ref(false), adding=ref(true), query=ref(''), selected=ref(''),role=ref<'editor'|'viewer'>('viewer')
const task=useAction()
const candidates=computed(()=>project.value?.candidates.filter(u=>includes(u.account,query.value)||includes(u.name,query.value))??[])
const getPerson=(id:string)=>project.value?.people.find(x=>x.id===id)
function editor(member?:Member) {
  adding.value=!member; selected.value=member?.userId??''; query.value=''
  role.value=member?.role==='editor'?'editor':'viewer'
  task.error.value='';open.value=true
}
async function save() {
  const result=await task.run(()=>ctx.change(adding.value?'members':'members/'+selected.value,{userId:selected.value,role:role.value}),adding.value?'成员已添加':'角色已更新')
  if(result) open.value=false
}
async function remove(member:Member) {
  if(await confirmAction('移除 '+(getPerson(member.userId)?.name??'此成员')+' 后，该账号将无法访问本项目。','移除成员',true)) {
    await task.run(()=>ctx.change('members/'+member.userId+'/remove',{}),'成员已移除')
  }
}
</script>

<template>
  <template v-if="project">
    <DeskHead :title="t('项目成员')" :count="t('共 ')+project.members.length+t(' 名成员')">
      <ElButton v-if="owner" type="primary" :icon="Plus" @click="editor()">{{t("添加成员")}}</ElButton>
    </DeskHead>
    <section class="desk-card">
      <DeskError v-if="!open" :message="task.error.value" />
      <div class="desk-table-wrap"><table class="desk-table">
        <thead><tr><th>{{t("成员姓名")}}</th><th>{{t("账号")}}</th><th>{{t("项目角色")}}</th><th>{{t("加入时间")}}</th><th>{{t("操作")}}</th></tr></thead>
        <tbody><tr v-for="row in project.members" :key="row.userId">
          <td><div class="desk-actions"><span class="desk-avatar">{{getPerson(row.userId)?.name.slice(0,1)}}</span>{{getPerson(row.userId)?.name}}</div></td>
          <td>{{getPerson(row.userId)?.account}}</td><td><StatusBadge :tone="row.role">{{t(projectRoles[row.role])}}</StatusBadge></td><td>{{dateOnly(row.joinedAt)}}</td>
          <td><span v-if="row.userId===currentUser?.id" class="desk-muted">{{t("本人")}}</span>
            <div v-else-if="owner && row.role!=='owner'" class="desk-actions">
              <button type="button" class="desk-link" :disabled="task.pending.value" @click="editor(row)">{{t("调整角色")}}</button>
              <button type="button" class="desk-link danger" :disabled="task.pending.value" @click="remove(row)">{{t("移除")}}</button>
            </div>
            <span v-else>—</span></td>
        </tr></tbody>
      </table></div>
      <DeskEmpty v-if="!project.members.length" :text="t('暂无项目成员')" />
    </section>
    <ElDialog append-to-body v-model="open" class="desk-dialog" :title="adding?t('添加成员'):t('调整角色')" :close-on-click-modal="false">
      <form id="member-editor" @submit.prevent="save">
        <template v-if="adding">
          <label>{{t("搜索平台账号")}}<input v-model="query" type="search" :placeholder="t('搜索账号或姓名')" /></label>
          <label>{{t("平台账号")}}<select v-model="selected" required><option value="">{{t("请选择已启用账号")}}</option><option v-for="entry in candidates" :key="entry.id" :value="entry.id">{{entry.name}} · {{entry.account}}</option></select></label>
          <DeskEmpty v-if="!candidates.length" :text="t('没有符合条件的可添加账号')" />
        </template>
        <p v-else>{{getPerson(selected)?.name}}</p>
        <label>{{t("项目角色")}}<select v-model="role"><option value="viewer">{{t("查看成员")}}</option><option value="editor">{{t("编辑成员")}}</option></select></label>
        <DeskError :message="task.error.value" />
      </form>
      <template #footer><ElButton :disabled="task.pending.value" @click="open=false">{{t("取消")}}</ElButton><ElButton type="primary" native-type="submit" form="member-editor" :loading="task.pending.value">{{adding?t("添加"):t("保存角色")}}</ElButton></template>
    </ElDialog>
  </template>
</template>
