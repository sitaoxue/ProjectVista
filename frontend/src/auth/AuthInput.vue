<script setup lang="ts">
import { ElInput, type InputInstance } from 'element-plus'
import { computed, nextTick, ref } from 'vue'

const props = defineProps<{
  id: string
  label: string
  placeholder: string
  autocomplete: string
  type?: 'email' | 'password' | 'tel'
  hint?: string
  error?: string
  busy: boolean
  reveal?: { show: string; hide: string; showLabel: string; hideLabel: string }
}>()
const model = defineModel<string>({ required: true })
const emit = defineEmits<{ blur: [] }>()
const input = ref<InputInstance>()
const visible = ref(false)
const description = computed(() => [props.hint && `${props.id}-hint`, props.error && `${props.id}-error`]
  .filter(Boolean).join(' ') || undefined)

function keepFocus(event: MouseEvent) {
  if (document.activeElement === input.value?.input) event.preventDefault()
}

async function toggle() {
  const element = input.value?.input
  const start = element?.selectionStart
  const end = element?.selectionEnd
  const direction = element?.selectionDirection ?? 'none'
  visible.value = !visible.value
  await nextTick()
  if (element && start != null && end != null) element.setSelectionRange(start, end, direction)
}

defineExpose({ focus: () => input.value?.focus() })
</script>

<template>
  <div class="auth-field" :class="{ 'has-error': error }">
    <label :for="id">{{ label }}</label>
    <ElInput
      :id="id"
      ref="input"
      v-model="model"
      :name="id"
      :type="visible ? 'text' : (type ?? 'text')"
      :inputmode="type === 'email' ? 'email' : undefined"
      :placeholder="placeholder"
      :autocomplete="autocomplete"
      :autocapitalize="type || autocomplete === 'username' ? 'none' : undefined"
      spellcheck="false"
      :readonly="busy"
      :aria-invalid="Boolean(error)"
      :aria-describedby="description"
      required
      @blur="emit('blur')"
    >
      <template v-if="reveal" #suffix>
        <button
          class="auth-reveal"
          type="button"
          :aria-label="visible ? reveal.hideLabel : reveal.showLabel"
          :aria-controls="id"
          :disabled="busy"
          @mousedown="keepFocus"
          @click="toggle"
        >{{ visible ? reveal.hide : reveal.show }}</button>
      </template>
    </ElInput>
    <p v-if="hint" :id="`${id}-hint`" class="auth-hint">{{ hint }}</p>
    <p v-if="error" :id="`${id}-error`" class="auth-field-error">{{ error }}</p>
  </div>
</template>
