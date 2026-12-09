<script setup lang="ts">
defineProps<{ tone?: string }>()
</script>

<template><span class="desk-badge" :data-tone="tone"><slot /></span></template>
