<script setup lang="ts">
import {t} from '../language'
import { Files } from '@element-plus/icons-vue'
defineProps<{ text?:string }>()
</script>

<template><div class="desk-empty"><Files aria-hidden="true" /><span>{{ t(text) || t("暂无符合条件的数据") }}</span></div></template>
