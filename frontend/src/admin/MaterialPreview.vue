<script setup lang="ts">
import {t} from '../language'
import { computed, ref, watch } from 'vue'
import { ElButton, ElDrawer } from 'element-plus'
import { materialFile, materialPreview, request, ServiceError } from './service'
import { errorText, useProject } from './ui'
import DeskEmpty from './DeskEmpty.vue'
import DeskError from './DeskError.vue'
import type { Citation, MaterialPreviewData, SheetPreview } from './types'

const props=defineProps<{ materialId?:string; citation?:Citation }>()
const open=defineModel<boolean>({required:true})
const {project}=useProject()
const material=computed(()=>project.value?.materials.find(m=>m.id===(props.citation?.materialId||props.materialId)))
const source=computed(()=>material.value && project.value?materialFile(project.value.id,material.value.id):'')
const path=computed(()=>material.value && material.value.type!=='文字' && project.value?materialPreview(project.value.id,material.value.id):'')
const preview=ref<MaterialPreviewData>()
const wordPdf=ref('')
const loading=ref(false), error=ref(''), missing=ref(false), attempt=ref(0)
const page=ref(1), sheet=ref(1)
const imageStatus=ref<'loading'|'ready'|'failed'>('loading'), imageAttempt=ref(0)
const sheetData=ref<SheetPreview>(), sheetLoading=ref(false), sheetError=ref(''), sheetAttempt=ref(0)
const columns=computed(()=>sheetData.value?.rows[0]?.map((_,index)=>index<26?String.fromCharCode(65+index):'A'+String.fromCharCode(65+index-26))??[])

watch([open,path,attempt],async ([visible,url],_,onCleanup)=>{
  preview.value=undefined
  wordPdf.value=''
  error.value=''
  missing.value=false
  loading.value=false
  if(!visible || !url) return
  const controller=new AbortController()
  let objectUrl=''
  onCleanup(()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl)})
  loading.value=true
  try {
    if(material.value?.type==='DOCX'){
      const response=await fetch('/api'+url+'?layout=pdf',{signal:controller.signal,cache:'no-store'})
      if(!response.ok){
        const failure=await response.json().catch(()=>undefined)
        throw new ServiceError(response.status,failure?.message??'无法保留 Word 版式，请下载原件查看。')
      }
      if(!response.headers.get('content-type')?.startsWith('application/pdf')) throw new Error('无法保留 Word 版式，请下载原件查看。')
      const blob=await response.blob()
      if(!controller.signal.aborted) wordPdf.value=objectUrl=URL.createObjectURL(blob)
      return
    }
    const data=await request<MaterialPreviewData>(url,undefined,controller.signal)
    if(controller.signal.aborted) return
    const position=props.citation?.position??''
    if(data.kind==='PDF') {
      const cited=Number(position.match(/第\s*(\d+)\s*页/)?.[1]??1)
      page.value=Math.max(1,Math.min(cited,data.pages))
    } else if(data.kind==='XLSX') {
      sheet.value=(data.sheets.findIndex(name=>position.startsWith(`工作表 ${name} ·`))+1)||1
    }
    preview.value=data
  } catch(failure) {
    if(controller.signal.aborted) return
    missing.value=failure instanceof ServiceError && failure.status===404
    error.value=errorText(failure)
  } finally {
    if(!controller.signal.aborted) loading.value=false
  }
},{immediate:true})

watch([open,preview,page,imageAttempt],()=>{imageStatus.value='loading'},{flush:'sync'})
watch([open,path,preview,sheet,sheetAttempt],async ([visible,url,data,index],_,onCleanup)=>{
  sheetData.value=undefined
  sheetError.value=''
  sheetLoading.value=false
  if(!visible || !url || data?.kind!=='XLSX' || !data.sheets.length) return
  const controller=new AbortController()
  onCleanup(()=>controller.abort())
  sheetLoading.value=true
  try {
    const result=await request<SheetPreview>(`${url}?sheet=${index}`,undefined,controller.signal)
    if(!controller.signal.aborted) sheetData.value=result
  } catch(failure) {
    if(!controller.signal.aborted) sheetError.value=errorText(failure)
  } finally {
    if(!controller.signal.aborted) sheetLoading.value=false
  }
})
</script>

<template>
  <ElDrawer append-to-body size="var(--pv-drawer-size)" v-model="open" class="desk-drawer desk-preview-drawer" :title="material?.name || t('查看原文')">
    <template v-if="material">
      <p v-if="citation" class="desk-quote"><strong>{{t("引用位置 ·")}} {{citation.position}}</strong><br />{{citation.text}}</p>
      <template v-if="material.type==='文字'">
        <p v-if="material.text || material.extracts.length" class="desk-article-text">{{material.text ?? material.extracts.map(extract=>extract.text).join('\n\n')}}</p>
        <DeskEmpty v-else :text="t('这份文字资料没有正文。')" />
      </template>
      <p v-else-if="loading" role="status" class="desk-muted">{{t("正在读取原件…")}}</p>
      <DeskError v-else-if="error" :message="error" :retry="!missing" @retry="attempt++" />
      <template v-else-if="preview?.kind==='PDF'">
        <div v-if="preview.pages" class="desk-preview-nav" :aria-label="t('PDF 页码')">
          <button type="button" class="desk-link" :disabled="page<=1" @click="page--">{{t("上一页")}}</button>
          <span role="status">{{t("第")}} {{page}} / {{preview.pages}} {{t("页")}}</span>
          <button type="button" class="desk-link" :disabled="page>=preview.pages" @click="page++">{{t("下一页")}}</button>
        </div>
        <DeskEmpty v-else :text="t('这份 PDF 没有可预览的页面。')" />
        <p v-if="preview.pages && imageStatus==='loading'" role="status" class="desk-muted">{{t("正在加载第")}} {{page}} {{t("页…")}}</p>
        <DeskError v-if="imageStatus==='failed'" :message="t('无法显示此页，可重试或下载原件查看。')" retry @retry="imageAttempt++" />
        <img v-if="open && preview.pages" v-show="imageStatus==='ready'" :key="`${page}-${imageAttempt}`" class="desk-preview-pdf"
          :src="`/api${path}?page=${page}&retry=${imageAttempt}`" :alt="(t('PDF 第 ')+(page)+t(' 页'))" @load="imageStatus='ready'" @error="imageStatus='failed'" />
      </template>
      <template v-else-if="wordPdf">
        <object :data="wordPdf" type="application/pdf" class="desk-word-layout" :aria-label="t('Word 版式预览')">
          <a class="desk-link" :href="wordPdf" target="_blank" rel="noopener">{{t("打开 PDF 预览")}}</a>
        </object>
      </template>
      <template v-else-if="preview?.kind==='XLSX'">
        <label v-if="preview.sheets.length" class="desk-preview-sheet">{{t("工作表")}}
          <select v-model.number="sheet" :aria-label="t('工作表')">
            <option v-for="(name,index) in preview.sheets" :key="name" :value="index+1">{{t(name)}}</option>
          </select>
        </label>
        <p v-if="sheetLoading" role="status" class="desk-muted">{{t("正在读取工作表…")}}</p>
        <DeskError v-else-if="sheetError" :message="sheetError" retry @retry="sheetAttempt++" />
        <template v-else-if="sheetData?.rows.length">
          <div class="desk-table-wrap">
            <table class="desk-preview-table" :aria-label="preview.sheets[sheet-1]">
              <thead><tr><td></td><th v-for="column in columns" :key="column" scope="col">{{column}}</th></tr></thead>
              <tbody><tr v-for="(row,index) in sheetData.rows" :key="index"><th scope="row">{{index+1}}</th><td v-for="(cell,colIndex) in row" :key="colIndex">{{cell}}</td></tr></tbody>
            </table>
          </div>
          <p v-if="sheetData.truncated" class="desk-muted">{{t("在线显示前 200 行、50 列。可下载原件查看完整数据。")}}</p>
        </template>
        <DeskEmpty v-else :text="t('这张工作表没有可预览的单元格。')" />
      </template>
    </template>
    <DeskEmpty v-else :text="t('该引用资料暂不可用')" />
    <template #footer>
      <ElButton @click="open=false">{{t("关闭")}}</ElButton>
      <ElButton v-if="material && !missing && (material.file || preview)" type="primary" tag="a" :href="source" download>{{t("下载原件")}}</ElButton>
    </template>
  </ElDrawer>
</template>
