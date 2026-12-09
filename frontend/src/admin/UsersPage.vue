<script setup lang="ts">
import {t} from '../language'
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { ElButton, ElDialog, ElDrawer, ElMessage } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import { authMessages } from '../auth/messages'
import { fieldErrors } from '../auth/contract'
import { language } from '../language'
import { identityMatches, normalizeEmail, normalizePhone, validateField } from '../auth/validation'
import DeskHead from './DeskHead.vue'
import DeskFilters from './DeskFilters.vue'
import DeskEmpty from './DeskEmpty.vue'
import DeskError from './DeskError.vue'
import StatusBadge from './StatusBadge.vue'
import TablePager from './TablePager.vue'
import { currentUser,getAudit,getUsers,request,ServiceError } from './service'
import { confirmAction,dateOnly,dateTime,includes,platformRoles,useAction,usePager } from './ui'
import type { AuditEntry, PlatformRole, User } from './types'

const users=ref<User[]>([]),records=ref<AuditEntry[]>([])
const query=ref(''),role=ref(''),status=ref('')
const rows=computed(()=>users.value.filter(u=>(includes(u.account,query.value)||includes(u.name,query.value)||includes(u.email,query.value)||includes(u.phone??'',query.value))&&(!role.value||u.role===role.value)&&(!status.value||u.enabled===(status.value==='enabled'))))
const pager=usePager(rows)
watch([query,role,status],()=>{pager.page.value=1})
const editor=ref(false),reset=ref(false),audit=ref(false)
const active=ref<User>()
const form=reactive({account:'',email:'',name:'',phone:'',department:'',role:'user' as PlatformRole,password:''})
const fields=['account','name','email','phone','password'] as const
type Field=(typeof fields)[number]
const errors=reactive<Partial<Record<Field,string>>>({})
const formElement=ref<HTMLFormElement>()
const authText=authMessages['zh-CN']
function fieldMessage(message?:string){
  const code=fieldErrors.find(key=>key===message||authText[key]===message)
  return code?authMessages[language.value][code]:t(message)
}
const password=ref('')
const resetFieldError=ref('')
const resetInput=ref<HTMLInputElement>()
const listing=useAction(),operation=useAction(),auditTask=useAction()
const confirming=ref(false)
const busy=computed(()=>operation.pending.value || confirming.value)
const isProtected=(row:User)=>row.id===currentUser.value?.id || (row.role==='admin'&&row.enabled&&users.value.filter(u=>u.role==='admin'&&u.enabled).length===1)
async function load() {
  const result=await listing.run(getUsers)
  if(result) users.value=result
}
async function showAudit(){
  audit.value=true
  const result=await auditTask.run(getAudit)
  if(result) records.value=result
}
function edit(row?:User){
  active.value=row
  Object.assign(form,{account:row?.account??'',email:row?.email??'',name:row?.name??'',phone:row?.phone??'',department:row?.department??'',role:row?.role??'user',password:''})
  fields.forEach(field=>delete errors[field])
  operation.error.value='';editor.value=true
}
function validate(field:Field,checkExisting=false) {
  const unchanged=field==='name'&&form.name.trim()===active.value?.name.trim() || field==='phone'&&form.phone.trim()===active.value?.phone
  const error=unchanged?undefined:validateField(field,{...form,confirmation:''},'register')
  if (error) errors[field]=field==='account'?'请输入账号。':field==='password' && error==='missingPassword'?'请输入初始密码。':authText[error]
  else if (field==='email' && checkExisting && users.value.some(user=>user.id!==active.value?.id && identityMatches(user,form.email))) {
    errors.email=authText.duplicateEmail
  } else if(field==='phone' && checkExisting && users.value.some(user=>user.id!==active.value?.id && identityMatches(user,form.phone))) errors.phone=authText.duplicatePhone
  else delete errors[field]
}
async function focusInvalid() {
  await nextTick()
  formElement.value?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus()
}
function applyUser(row:User) {
  const index=users.value.findIndex(item=>item.id===row.id)
  if(index===-1) users.value.push(row)
  else users.value[index]=row
  if(row.id===currentUser.value?.id) currentUser.value=row
  if(audit.value) void showAudit()
}
async function save() {
  if(busy.value) return
  const editing=active.value
  const validated=editing?fields.slice(0,4):fields
  validated.forEach(field=>validate(field,field==='email'||field==='phone'))
  if(validated.some(field=>errors[field])) { await focusInvalid(); return }
  const {password,...identity}=form
  const normalized={...identity,email:normalizeEmail(identity.email),phone:identity.phone===editing?.phone?identity.phone:normalizePhone(identity.phone)}
  const result=await operation.run(async()=>{
    try { return await request<User>(editing?'/users/'+editing.id:'/users',editing?normalized:{...normalized,password}) }
    catch(failure) {
      if(failure instanceof ServiceError && failure.errors) {
        for(const field of validated) {
          const message=failure.errors[field]
          if(typeof message==='string' && message) errors[field]=message
        }
        if(validated.some(field=>errors[field])) { await focusInvalid(); return }
      }
      throw failure
    }
  })
  if(result){
    applyUser(result)
    form.password='';editor.value=false
    if(!editing) { query.value='';role.value='';status.value='';pager.page.value=1 }
    ElMessage.success(t(editing?'用户已更新':'用户已创建'))
  }
}
function openReset(row:User) {
  if(busy.value || row.id===currentUser.value?.id) return
  active.value=row;password.value='';resetFieldError.value='';operation.error.value='';reset.value=true
}
async function confirmUserAction(message:string,title:string,danger=false) {
  confirming.value=true
  try { return await confirmAction(message,title,danger) }
  finally { confirming.value=false }
}
async function changeStatus(row:User) {
  if(busy.value || (row.enabled && isProtected(row))) return
  if(row.enabled && !(await confirmUserAction('停用 '+row.account+' 后，该账号将无法登录。','停用账号',true))) return
  const result=await operation.run(()=>request<User>('/users/'+row.id+'/status',{enabled:!row.enabled}),row.enabled?'账号已停用':'账号已启用')
  if(result) applyUser(result)
}
async function resetPassword() {
  const row=active.value
  if(!row || busy.value) return
  const error=validateField('password',{...form,password:password.value,confirmation:''},'register')
  if(error){
    resetFieldError.value=authText[error]
    await nextTick()
    resetInput.value?.focus()
    return
  }
  if(!(await confirmUserAction('重置 '+row.account+' 的密码后，该账号需要重新登录。','确认重置密码'))) return
  const result=await operation.run(()=>request<User>('/users/'+row.id+'/reset',{password:password.value}),'密码已重置')
  if(result){applyUser(result);password.value='';reset.value=false}
}
watch(reset,open=>{if(!open) password.value=''})
watch(editor,open=>{if(!open) form.password=''})
onMounted(load)
</script>

<template>
  <DeskHead :title="t('用户管理')">
    <ElButton plain type="primary" @click="showAudit">{{t("操作记录")}}</ElButton>
    <ElButton type="primary" :icon="Plus" @click="edit()">{{t("创建用户")}}</ElButton>
  </DeskHead>
  <section class="desk-card">
    <DeskFilters v-model="query" :placeholder="t('搜索账号、姓名、邮箱或手机号')" clear @clear="query='';role='';status=''">
      <select v-model="role" :aria-label="t('平台角色筛选')"><option value="">{{t("平台角色")}}</option><option v-for="(label,value) in platformRoles" :key="value" :value="value">{{t(label)}}</option></select>
      <select v-model="status" :aria-label="t('启停状态')"><option value="">{{t("启停状态")}}</option><option value="enabled">{{t("已启用")}}</option><option value="disabled">{{t("已停用")}}</option></select>
    </DeskFilters>
    <DeskError :message="listing.error.value" retry @retry="load" />
    <DeskError v-if="!editor && !reset" :message="operation.error.value" />
    <div class="desk-table-wrap"><table class="desk-table">
      <thead><tr><th>{{t("账号")}}</th><th>{{t("姓名")}}</th><th>{{t("邮箱")}}</th><th>{{t("手机号")}}</th><th>{{t("部门")}}</th><th>{{t("平台角色")}}</th><th>{{t("状态")}}</th><th>{{t("创建时间")}}</th><th>{{t("操作")}}</th></tr></thead>
      <tbody><tr v-for="row in pager.shown.value" :key="row.id">
        <td>{{row.account}}</td><td>{{row.name}}</td><td>{{row.email}}</td><td>{{row.phone||'—'}} <StatusBadge v-if="row.phoneGenerated">{{t("系统生成")}}</StatusBadge></td><td>{{row.department||'—'}}</td><td>{{t(platformRoles[row.role])}}</td><td><StatusBadge :tone="row.enabled?'good':'failed'">{{row.enabled?t("已启用"):t("已停用")}}</StatusBadge></td><td>{{dateOnly(row.createdAt)}}</td>
        <td><div class="desk-user-actions">
          <button class="desk-link" type="button" :disabled="busy" @click="edit(row)">{{t("编辑")}}</button>
          <button class="desk-link" type="button" :disabled="busy || row.id===currentUser?.id" @click="openReset(row)">{{t("重置密码")}}</button>
          <button class="desk-link" :class="{danger:row.enabled}" type="button" :disabled="busy || (row.enabled && isProtected(row))" @click="changeStatus(row)">{{row.enabled?t("停用"):t("启用")}}</button>
        </div></td>
      </tr></tbody>
    </table></div>
    <DeskEmpty v-if="!rows.length" :text="listing.pending.value?t('正在加载…'):t('暂无符合条件的账号')" />
    <TablePager v-model:page="pager.page.value" v-model:size="pager.size.value" :total="rows.length" :max="pager.max.value" :unit="t('个账号')" />
  </section>
  <ElDialog append-to-body v-model="editor" class="desk-dialog desk-dialog-form-wide" :title="active?t('编辑用户'):t('创建用户')" :close-on-click-modal="false" :close-on-press-escape="!busy" :show-close="!busy">
    <form id="user-editor" class="desk-fields-two" ref="formElement" novalidate @submit.prevent="save">
      <label>{{t("账号")}}<input v-model="form.account" :aria-label="t('账号')" required maxlength="64" autocapitalize="none" :aria-invalid="!!errors.account" :aria-describedby="errors.account?'user-account-error':undefined" @blur="validate('account')" @input="delete errors.account" />
        <span v-if="errors.account" id="user-account-error" class="desk-field-error" role="alert">{{fieldMessage(errors.account)}}</span></label>
      <label>{{t("姓名")}}<input v-model="form.name" :aria-label="t('姓名')" required :aria-invalid="!!errors.name" :aria-describedby="errors.name?'user-name-error':undefined" @blur="validate('name')" @input="delete errors.name" />
        <span v-if="errors.name" id="user-name-error" class="desk-field-error" role="alert">{{fieldMessage(errors.name)}}</span></label>
      <label>{{t("邮箱")}}<input v-model="form.email" :aria-label="t('邮箱')" type="email" required :aria-invalid="!!errors.email" :aria-describedby="errors.email?'user-email-error':undefined" @blur="validate('email',true)" @input="delete errors.email" />
        <span v-if="errors.email" id="user-email-error" class="desk-field-error" role="alert">{{fieldMessage(errors.email)}}</span></label>
      <label>{{t("手机号")}}<input v-model="form.phone" type="tel" autocomplete="tel" required :aria-invalid="!!errors.phone" :aria-describedby="errors.phone?'user-phone-error':undefined" @blur="validate('phone',true)" @input="delete errors.phone" />
        <span v-if="errors.phone" id="user-phone-error" class="desk-field-error" role="alert">{{fieldMessage(errors.phone)}}</span>
        <small v-else-if="active?.phoneGenerated && form.phone===active.phone" class="desk-muted">{{t("系统生成，可替换为真实手机号。")}}</small>
      </label>
      <label>{{t("部门")}}<input v-model="form.department" maxlength="100" /></label>
      <label>{{t("平台角色")}}<select v-model="form.role" :disabled="!!active && isProtected(active)"><option value="user">{{t("普通用户")}}</option><option value="admin">{{t("平台管理员")}}</option></select></label>
      <label v-if="!active">{{t("初始密码")}}<input v-model="form.password" :aria-label="t('初始密码')" type="password" autocomplete="new-password" required :aria-invalid="!!errors.password" :aria-describedby="errors.password?'user-password-error':undefined" @blur="validate('password')" @input="delete errors.password" />
        <span v-if="errors.password" id="user-password-error" class="desk-field-error" role="alert">{{fieldMessage(errors.password)}}</span></label>
      <DeskError class="desk-form-full" :message="operation.error.value" />
    </form>
    <template #footer><ElButton :disabled="operation.pending.value" @click="editor=false">{{t("取消")}}</ElButton><ElButton type="primary" native-type="submit" form="user-editor" :loading="operation.pending.value">{{active?t("保存用户"):t("创建")}}</ElButton></template>
  </ElDialog>
  <ElDialog append-to-body v-model="reset" class="desk-dialog desk-dialog-compact" :title="t('重置密码')" :close-on-click-modal="false" :close-on-press-escape="!busy" :show-close="!busy">
    <form id="password-reset" novalidate @submit.prevent="resetPassword">
      <p class="desk-muted">{{t("账号 ·")}} {{active?.account}}</p>
      <label>{{t("新密码")}}<input ref="resetInput" v-model="password" type="password" autocomplete="new-password" required
        :aria-invalid="!!resetFieldError" :aria-describedby="resetFieldError?'reset-password-error':undefined" @input="resetFieldError=''" />
        <span v-if="resetFieldError" id="reset-password-error" class="desk-field-error" role="alert">{{fieldMessage(resetFieldError)}}</span>
      </label>
      <DeskError :message="operation.error.value" />
    </form>
    <template #footer><ElButton :disabled="busy" @click="reset=false">{{t("取消")}}</ElButton><ElButton type="primary" native-type="submit" form="password-reset" :loading="operation.pending.value" :disabled="confirming">{{t("下一步")}}</ElButton></template>
  </ElDialog>
  <ElDrawer append-to-body size="var(--pv-drawer-size)" v-model="audit" class="desk-drawer" :title="t('操作记录')">
    <DeskError :message="auditTask.error.value" retry @retry="showAudit" />
    <article v-for="row in records" :key="row.id" class="desk-extract">
      <b>{{t(row.action)}} · {{row.target}}</b><StatusBadge :tone="row.result==='成功'?'good':'failed'">{{t(row.result)}}</StatusBadge>
      <p class="desk-muted">{{row.actor}} · {{dateTime(row.at)}}</p>
    </article>
    <DeskEmpty v-if="!records.length" :text="auditTask.pending.value?t('正在加载…'):t('暂无操作记录')" />
    <template #footer><ElButton @click="audit=false">{{t("关闭")}}</ElButton></template>
  </ElDrawer>
</template>
