<script setup lang="ts">
import {t} from '../language'
import { Search } from '@element-plus/icons-vue'
defineProps<{ placeholder: string; clear?: boolean }>()
const query=defineModel<string>({required:true})
defineEmits<{clear:[]}>()
</script>

<template>
  <div class="desk-filters">
    <label class="desk-search">
      <Search aria-hidden="true" />
      <input type="search" :aria-label="placeholder" :placeholder="placeholder" v-model="query" />
    </label>
    <slot />
    <button v-if="clear" class="desk-link" type="button" @click="$emit('clear')">{{t("清除筛选")}}</button>
  </div>
</template>
