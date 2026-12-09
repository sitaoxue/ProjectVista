<script setup lang="ts">
defineProps<{ title:string; subtitle?:string; count?:string }>()
</script>

<template>
  <div class="desk-head">
    <div>
      <div class="desk-title"><h1>{{title}}</h1><span v-if="count">{{count}}</span></div>
      <p v-if="subtitle">{{subtitle}}</p>
    </div>
    <div class="desk-actions"><slot /></div>
  </div>
</template>
