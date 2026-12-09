<script setup lang="ts">
import {t} from '../language'
defineProps<{ message:string; retry?:boolean }>()
defineEmits<{retry:[]}>()
</script>

<template>
  <div v-if="message" role="alert" class="desk-error">{{t(message)}} <button v-if="retry" class="desk-link" type="button" @click="$emit('retry')">{{t("重试")}}</button></div>
</template>
