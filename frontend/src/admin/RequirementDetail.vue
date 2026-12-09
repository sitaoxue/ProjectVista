<script setup lang="ts">
import {t} from '../language'
import { ElButton } from 'element-plus'
import { ChatDotRound, Document, Paperclip } from '@element-plus/icons-vue'
import StatusBadge from './StatusBadge.vue'
import type { Citation, Material, Question, Requirement } from './types'
import { requirementLabels } from './ui'
defineProps<{row:Requirement;questions:Question[];materials:Material[];writable:boolean;owner:boolean;busy:boolean}>()
defineEmits<{edit:[];confirm:[];view:[Citation];question:[Question]}>()
</script>
<template>
  <article class="requirement-detail">
    <header><div><h2>{{row.title}}</h2><span class="desk-muted">{{row.code}}</span></div><StatusBadge :tone="row.status">{{t(requirementLabels[row.status])}}</StatusBadge></header>
    <section>
      <h3><Document /> {{t("业务描述")}}</h3>
      <p class="desk-article-text">{{row.description}}</p>
    </section>
    <section>
      <h3><Paperclip /> {{t("引用资料")}}</h3>
      <div v-for="(ref,index) in row.citations" :key="index" class="desk-citation">
        <strong>{{materials.find(m=>m.id===ref.materialId)?.name ?? t("原始资料")}}</strong><br />
        <span class="desk-muted">{{ref.position}} · </span><button type="button" class="desk-link" @click="$emit('view',ref)">{{t("查看原文")}}</button>
      </div>
      <p v-if="!row.citations.length" class="desk-muted">{{t("暂无引用资料")}}</p>
    </section>
    <section>
      <h3><ChatDotRound /> {{t("相关问题")}}</h3>
      <div v-for="item in questions" :key="item.id" class="desk-question-line">
        <button type="button" class="desk-link" @click="$emit('question',item)">{{item.title}}</button>
        <StatusBadge :tone="item.resolved?'good':'review'">{{item.resolved?t("已解决"):t("待确认")}}</StatusBadge>
      </div>
      <p v-if="!questions.length" class="desk-muted">{{t("暂无相关问题")}}</p>
    </section>
    <footer v-if="writable || owner" class="desk-actions">
      <ElButton v-if="writable" plain type="primary" :disabled="busy" @click="$emit('edit')">{{t("编辑需求")}}</ElButton>
      <ElButton v-if="owner" type="primary" :loading="busy" :disabled="row.status==='confirmed'" @click="$emit('confirm')">{{t("确认需求")}}</ElButton>
    </footer>
  </article>
</template>
