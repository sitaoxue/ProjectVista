<script setup lang="ts">
import { ref } from 'vue'
import { ElButton } from 'element-plus'
import { Upload } from '@element-plus/icons-vue'
import { t } from '../language'
defineProps<{accept:string;label?:string;filename?:string;busy?:boolean}>()
const emit=defineEmits<{select:[File]}>()
const input=ref<HTMLInputElement>()
function change(event:Event) {
  const control=event.currentTarget as HTMLInputElement
  const file=control.files?.[0]
  if(file)emit('select',file)
  control.value=''
}
</script>
<template>
  <div class="desk-file-select">
    <input ref="input" type="file" hidden :accept="accept" :disabled="busy" @change="change" />
    <ElButton :icon="Upload" plain type="primary" :loading="busy" @click="input?.click()">
      {{busy?t('上传中…'):label??t('选择文件')}}
    </ElButton>
    <span v-if="filename" class="desk-muted" role="status">{{filename}}</span>
  </div>
</template>
