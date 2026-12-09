import { createApp, h, watchEffect } from 'vue'
import {ElConfigProvider} from 'element-plus'
import en from 'element-plus/es/locale/lang/en'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import {language,t} from './language'
import { createRouter, createWebHistory, RouterView } from 'vue-router'
import 'element-plus/es/components/input/style/css'
import 'element-plus/es/components/button/style/css'
import 'element-plus/es/components/icon/style/css'
import 'element-plus/es/components/dialog/style/css'
import 'element-plus/es/components/drawer/style/css'
import 'element-plus/es/components/dropdown/style/css'
import 'element-plus/es/components/dropdown-item/style/css'
import 'element-plus/es/components/dropdown-menu/style/css'
import 'element-plus/es/components/message/style/css'
import 'element-plus/es/components/message-box/style/css'
import LoginPage from './pages/LoginPage.vue'
import { refreshSession, ServiceError } from './admin/service'
import './styles.css'
import './admin/theme.css'
import './controls.css'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: { name: 'login' } },
    { path: '/login', name: 'login', component: LoginPage },
    { path: '/', component: () => import('./admin/AdminShell.vue'), meta: { protected: true }, children: [
      { path: 'projects', name: 'projects', component: () => import('./admin/ProjectsPage.vue'), meta: {title:'项目列表'} },
      { path: 'users', name: 'users', component: () => import('./admin/UsersPage.vue'), meta: {title:'用户管理'} },
      { path: 'projects/:projectId', redirect: to => ({name:'overview',params:to.params}) },
      { path: 'projects/:projectId/overview', name: 'overview', component: () => import('./admin/OverviewPage.vue'), meta: {title:'项目概览'} },
      { path: 'projects/:projectId/materials', name: 'materials', component: () => import('./admin/MaterialsPage.vue'), meta: {title:'需求资料'} },
      { path: 'projects/:projectId/requirements', name: 'requirements', component: () => import('./admin/RequirementsPage.vue'), meta: {title:'需求工作台', mockOnly:true} },
      { path: 'projects/:projectId/warehouse', name: 'warehouse', component: () => import('./warehouse/DesignList.vue'), meta: {title:'数仓设计', mockOnly:true} },
      { path: 'projects/:projectId/warehouse/:designId/:stage(input|workbench|export)?', name: 'warehouse-design', component: () => import('./warehouse/DesignPage.vue'), meta: {title:'数仓设计', mockOnly:true} },
      { path: 'projects/:projectId/documents', name: 'delivery-documents', component: () => import('./delivery/DocumentsPage.vue'), meta: {title:'交付文档', mockOnly:true} },
      { path: 'projects/:projectId/documents/:documentId', name: 'delivery-document', component: () => import('./delivery/DocumentPage.vue'), meta: {title:'交付文档', mockOnly:true} },
      { path: 'projects/:projectId/quotes', name: 'delivery-quotes', component: () => import('./delivery/QuotePage.vue'), meta: {title:'报价评估', mockOnly:true} },
      { path: 'projects/:projectId/time', name: 'delivery-time', component: () => import('./delivery/TimesPage.vue'), meta: {title:'工时与成本', mockOnly:true} },
      { path: 'projects/:projectId/members', name: 'members', component: () => import('./admin/MembersPage.vue'), meta: {title:'项目成员'} },
    ] },
  ],
  scrollBehavior: () => ({top:0}),
})

router.beforeEach(async to=>{
  if (!to.meta.protected) return
  try { await refreshSession() }
  catch (failure) {
    if (failure instanceof ServiceError && failure.status===401) return {name:'login',query:{redirect:to.fullPath}}
  }
})
watchEffect(()=>{const title=router.currentRoute.value.meta.title;if(typeof title==='string')document.title=t(title)+' · ProjectVista'})
createApp({render:()=>h(ElConfigProvider,{locale:language.value==='en'?en:zhCn},()=>h(RouterView))}).use(router).mount('#app')
