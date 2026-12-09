<script setup lang="ts">
import { language,t } from '../language'
import { computed, onUnmounted, provide, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { ArrowDown, Clock, PriceTag, Collection, Coin, DataAnalysis, Document, Folder, User, SwitchButton } from '@element-plus/icons-vue'
import { ElDropdown, ElDropdownItem, ElDropdownMenu } from 'element-plus'
import brand from '../assets/projectvista-mark.png'
import DeskError from './DeskError.vue'
import DeskEmpty from './DeskEmpty.vue'
import { currentUser, getProject, logout, mockMode, refreshSession, request, ServiceError } from './service'
import { errorText, projectKey } from './ui'
import type { ProjectView } from './types'

const route=useRoute(),router=useRouter()
const project=ref<ProjectView>()
const error=ref(''),loading=ref(false)
const projectId=computed(()=>String(route.params.projectId ?? ''))
const blocked=computed(()=>!!error.value && (!project.value || !currentUser.value || (route.name==='users' && currentUser.value.role!=='admin')))
const unavailable=computed(()=>!mockMode && route.meta.mockOnly===true)
let generation=0
const links=[
  {name:'overview',title:'项目概览',icon:DataAnalysis},
  {name:'materials',title:'需求资料',icon:Document},
  {name:'requirements',title:'需求工作台',icon:Collection},
  {name:'warehouse',title:'数仓设计',icon:Coin},
  {name:'delivery-documents',title:'交付文档',icon:Document},
  {name:'delivery-quotes',title:'报价评估',icon:PriceTag},
  {name:'delivery-time',title:'工时与成本',icon:Clock},
  {name:'members',title:'项目成员',icon:User},
].filter(link=>mockMode || link.name==='overview' || link.name==='members' || link.name==='materials')

async function refresh(silent=false) {
  const run=++generation, key=projectId.value
  if (!silent) { error.value=''; loading.value=true }
  try {
    if (!currentUser.value) await refreshSession()
    if (!unavailable.value && route.name==='users' && currentUser.value?.role!=='admin') throw new ServiceError(403,'仅平台管理员可访问用户管理。')
    if (key) {
      const updated=await getProject(key)
      if (run===generation) project.value=updated
    } else if (run===generation) project.value=undefined
    if (run===generation) error.value=''
  } catch (failure) {
    if (run!==generation) return
    if (failure instanceof ServiceError && failure.status===401) {
      await router.replace({name:'login',query:{redirect:route.fullPath}})
    } else {
      error.value=errorText(failure)
      if (failure instanceof ServiceError && failure.status===403) project.value=undefined
    }
  } finally { if (run===generation) loading.value=false }
}

watch([projectId,()=>route.name],([key],previous)=>{
  const oldKey=previous?.[0]
  if (key!==oldKey) project.value=undefined
  void refresh(Boolean(project.value && key===oldKey))
},{immediate:true})

const timer=setInterval(()=>{
  if (project.value?.tasks.some(t=>t.status==='running') || project.value?.materials.some(m=>m.status==='pending'||m.status==='running')) void refresh(true)
},700)
onUnmounted(()=>clearInterval(timer))

async function change<T>(path:string,body:object) {
  const key=projectId.value
  const result=await request<T>('/projects/'+encodeURIComponent(key)+'/'+path,body)
  if (projectId.value===key) await refresh(true)
  return result
}

provide(projectKey,{project,refresh,change})

async function menu(command: string) {
  if (command==='logout') {
    try { await logout(); await router.replace({name:'login'}) }
    catch (failure) { error.value=errorText(failure) }
  } else if (command==='zh-CN' || command==='en') {
    language.value=command
  }
}
</script>

<template>
  <div class="desk">
    <header class="desk-top">
      <RouterLink to="/" class="desk-brand"><img :src="brand" alt="" width="34" height="34" /><strong>ProjectVista</strong><span>V0.3</span></RouterLink>
      <div class="desk-actions">
        <span v-if="mockMode" class="desk-mode">{{t("本地模拟")}}</span>
        <ElDropdown v-if="currentUser" trigger="click" @command="menu">
          <button type="button" class="desk-account" :aria-label="t('账号菜单')">
            <span class="desk-avatar" aria-hidden="true">{{ Array.from(currentUser.name || currentUser.account)[0] }}</span>
            <span class="desk-account-name">{{ currentUser.name || currentUser.account }}</span><ArrowDown />
          </button>
          <template #dropdown>
            <ElDropdownMenu>
              <ElDropdownItem disabled>{{ currentUser.name }} · {{ currentUser.account }}</ElDropdownItem>
              <ElDropdownItem command="zh-CN" :disabled="language==='zh-CN'">{{t("简体中文")}}</ElDropdownItem>
              <ElDropdownItem command="en" :disabled="language==='en'">English</ElDropdownItem>
              <ElDropdownItem command="logout" divided :icon="SwitchButton">{{t("退出登录")}}</ElDropdownItem>
            </ElDropdownMenu>
          </template>
        </ElDropdown>
      </div>
    </header>
    <aside class="desk-sidebar">
      <nav :aria-label="t('后台导航')">
        <RouterLink :to="{name:'projects'}"><Folder /><span>{{t("项目列表")}}</span></RouterLink>
        <RouterLink v-if="currentUser?.role==='admin'" :to="{name:'users'}"><User /><span>{{t("用户管理")}}</span></RouterLink>
        <template v-if="project">
          <div class="desk-project-section">{{project.name}}</div>
          <RouterLink v-for="link in links" :key="link.name" :to="{name:link.name,params:{projectId:project.id}}" :aria-current="(link.name==='warehouse'&&route.name==='warehouse-design'||link.name==='delivery-documents'&&route.name==='delivery-document')?'location':undefined">
            <component :is="link.icon" /><span>{{t(link.title)}}</span>
          </RouterLink>
        </template>
      </nav>
    </aside>
    <main class="desk-main">
      <nav v-if="projectId" class="desk-breadcrumb" :aria-label="t('面包屑')">
        <RouterLink :to="{name:'projects'}">{{t("项目列表")}}</RouterLink>
        <template v-if="project"><span>/</span><RouterLink :to="{name:'overview',params:{projectId}}">{{project.name}}</RouterLink></template>
        <span>/</span><RouterLink v-if="route.name==='warehouse-design'" :to="{name:'warehouse',params:{projectId}}">{{t("数仓设计")}}</RouterLink><RouterLink v-else-if="route.name==='delivery-document'" :to="{name:'delivery-documents',params:{projectId}}">{{t("交付文档")}}</RouterLink><strong v-else>{{t(String(route.meta.title??''))}}</strong>
      </nav>
      <DeskError :message="error" retry @retry="refresh()" />
      <DeskEmpty v-if="blocked" :text="error.includes('权限') || route.name==='users' ? t('无权限访问') : t('页面暂不可用')" />
      <DeskEmpty v-else-if="(!project && projectId) || (!currentUser && loading)" :text="t('正在加载…')" />
      <DeskEmpty v-else-if="unavailable" :text="t('此功能尚未在云端开放。')" />
      <RouterView v-else />
    </main>
  </div>
</template>
