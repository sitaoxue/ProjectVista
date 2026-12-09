<script setup lang="ts">
import {t} from '../language'
import { computed } from 'vue'
import { ArrowLeft, ArrowRight } from '@element-plus/icons-vue'
const props=defineProps<{ total: number; max: number; unit?: string }>()
const page=defineModel<number>('page',{required:true})
const size=defineModel<number>('size',{required:true})
const current=computed(()=>Math.max(1,Math.min(page.value,props.max)))
const pageNumbers=computed(()=>{
  const count=Math.min(props.max,5)
  const start=Math.max(1,Math.min(current.value-2,props.max-count+1))
  const pages=Array.from({length:count},(_,index)=>start+index)
  if(start>1) pages.unshift(1)
  if(start+count<=props.max) pages.push(props.max)
  return pages
})
</script>

<template>
  <footer class="desk-pager">
    <span>{{t("共")}} {{ total }} {{ t(unit) || t("条") }}</span>
    <div class="desk-pager-controls">
      <nav class="desk-page-nav" :aria-label="t('分页')">
        <button class="desk-page-button" type="button" :aria-label="t('上一页')" :disabled="!total || current <= 1" @click="page=current-1"><ArrowLeft /></button>
        <div class="desk-page-numbers">
          <template v-for="(number,index) in pageNumbers" :key="number">
            <span v-if="index && number>pageNumbers[index-1]!+1" aria-hidden="true">…</span>
            <button class="desk-page-button" type="button" :aria-label="t('第 ')+number+t(' 页')"
              :aria-current="number===current?'page':undefined" :disabled="!total" @click="page=number">{{ number }}</button>
          </template>
        </div>
        <span class="desk-page-summary" aria-current="page" :aria-label="t('第 ')+current+t(' 页，共 ')+max+t(' 页')">{{ current }} / {{ max }}</span>
        <button class="desk-page-button" type="button" :aria-label="t('下一页')" :disabled="!total || current >= max" @click="page=current+1"><ArrowRight /></button>
      </nav>
      <select :aria-label="t('每页条数')" v-model.number="size">
        <option v-for="amount in [5,10,20,50]" :key="amount" :value="amount">{{ amount }} {{t("条/页")}}</option>
      </select>
    </div>
  </footer>
</template>
