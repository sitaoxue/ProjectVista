<script setup lang="ts">
import { ElButton } from 'element-plus'
import { computed, nextTick, reactive, ref, watch, type ComponentPublicInstance } from 'vue'
import { useRouter } from 'vue-router'
import { demoAccount } from '../../dev/demo-account'
import brandMark from '../assets/projectvista-mark.png'
import AuthInput from '../auth/AuthInput.vue'
import WorkflowShowcase from '../auth/WorkflowShowcase.vue'
import { login, register } from '../auth/client'
import { loginFields, registrationFields, type AuthErrors, type AuthFieldName } from '../auth/contract'
import { authMessages, type AuthMessages } from '../auth/messages'
import { language } from '../language'
import { normalizeEmail, normalizePhone, validateField } from '../auth/validation'

type FormMode = 'login' | 'register'
type Mode = FormMode | 'success'
type Message = keyof AuthMessages

const router = useRouter()
const copy = computed(() => authMessages[language.value])
watch(language, value => {
  document.title = authMessages[value].title
}, { immediate: true })

const demo = import.meta.env.VITE_DATA_MODE === 'mock' ? demoAccount : null
const mode = ref<Mode>('login')
const busy = ref(false)
const values = reactive({ account: '', name: '', email: '', phone: '', password: '', confirmation: '' })
const errors = ref<AuthErrors>({})
const duplicateEmail = ref('')
const feedback = ref<{ type: 'success' | 'error'; message: Message }>()
const signedInAs = ref('')
const heading = ref<HTMLHeadingElement>()
const fields = computed<readonly AuthFieldName[]>(() => mode.value === 'register' ? registrationFields : loginFields)
const inputs: Partial<Record<AuthFieldName, { focus: () => void }>> = {}

const fieldSettings: Record<AuthFieldName, { label: Message; placeholder: Message; autocomplete: string; type?: 'email' | 'password' | 'tel' }> = {
  account: { label: 'account', placeholder: 'accountPlaceholder', autocomplete: 'username' },
  name: { label: 'name', placeholder: 'namePlaceholder', autocomplete: 'name' },
  email: { label: 'email', placeholder: 'emailPlaceholder', autocomplete: 'email', type: 'email' },
  phone: { label: 'phone', placeholder: 'phonePlaceholder', autocomplete: 'tel', type: 'tel' },
  password: { label: 'password', placeholder: 'passwordPlaceholder', autocomplete: 'current-password', type: 'password' },
  confirmation: { label: 'confirmation', placeholder: 'confirmationPlaceholder', autocomplete: 'new-password', type: 'password' },
}

function setFieldRef(field: AuthFieldName, target: Element | ComponentPublicInstance | null) {
  if (target && 'focus' in target && typeof target.focus === 'function') {
    inputs[field] = target as { focus: () => void }
  } else {
    delete inputs[field]
  }
}

function checkField(field: AuthFieldName) {
  if (mode.value === 'success' || busy.value) return
  const error = validateField(field, values, mode.value) ??
    (field === 'email' && duplicateEmail.value && normalizeEmail(values.email) === duplicateEmail.value
      ? 'duplicateEmail' : undefined)
  if (error) errors.value[field] = error
  else delete errors.value[field]
}

function changeField(field: AuthFieldName, value: string) {
  values[field] = value
  feedback.value = undefined
  if (errors.value[field] || (field === 'email' && duplicateEmail.value)) checkField(field)
  if (field === 'password' && mode.value === 'register' && values.confirmation) checkField('confirmation')
}

function clearFormState() {
  values.password = ''
  values.confirmation = ''
  errors.value = {}
  feedback.value = undefined
  duplicateEmail.value = ''
}

async function switchMode(next: Mode, focus: 'heading' | 'password' = 'heading') {
  if (busy.value || mode.value === next) return
  clearFormState()
  mode.value = next
  await nextTick()
  if (focus === 'password') inputs.password?.focus()
  else heading.value?.focus({ preventScroll: true })
}

function fillDemo() {
  if (!demo || busy.value) return
  clearFormState()
  values.account = demo.account
  values.password = demo.password
  inputs.password?.focus()
}

async function focusFirstError() {
  const first = fields.value.find(field => errors.value[field])
  if (first) {
    await nextTick()
    inputs[first]?.focus()
  }
  return Boolean(first)
}

async function submit() {
  if (busy.value || mode.value === 'success') return
  feedback.value = undefined
  const submittingMode = mode.value
  for (const field of fields.value) checkField(field)
  if (fields.value.some(field => errors.value[field])) {
    await focusFirstError()
    return
  }

  busy.value = true
  const email = normalizeEmail(values.email)
  const account = values.account.trim()
  const result = submittingMode === 'login'
    ? await login({ account, password: values.password })
    : await register({ name: values.name.trim(), email, phone: normalizePhone(values.phone), password: values.password, confirmation: values.confirmation })
  busy.value = false

  if (result.success) {
    if (submittingMode === 'register') {
      values.account = email
      await switchMode('login', 'password')
      feedback.value = { type: 'success', message: 'registered' }
    } else {
      signedInAs.value = account
      await switchMode('success')
      if (router.hasRoute('projects')) {
        const redirect = router.currentRoute.value.query.redirect
        await router.replace(typeof redirect === 'string' && /^\/(?:projects(?:\/|$)|users(?:\/|$))/.test(redirect)
          ? redirect : { name: 'projects' })
      }
    }
    return
  }

  switch (result.code) {
    case 'validation':
      errors.value = result.errors
      await focusFirstError()
      break
    case 'email_taken':
      duplicateEmail.value = email
      errors.value.email = 'duplicateEmail'
      await focusFirstError()
      break
    case 'invalid_credentials':
      values.password = ''
      feedback.value = { type: 'error', message: 'invalidCredentials' }
      await nextTick()
      inputs.password?.focus()
      break
    case 'request_failed':
      feedback.value = { type: 'error', message: submittingMode === 'login' ? 'loginFailed' : 'registerFailed' }
  }
}
</script>

<template>
  <div class="auth-page">
    <header class="auth-header">
      <div class="auth-brand">
        <img :src="brandMark" width="26" height="26" alt="" />
        <span>ProjectVista</span>
      </div>
      <div class="auth-language">
        <span class="auth-globe" aria-hidden="true"></span>
        <label for="auth-language">{{ copy.language }}</label>
        <select id="auth-language" v-model="language">
          <option value="zh-CN" lang="zh-CN">简体中文</option>
          <option value="en" lang="en">English</option>
        </select>
      </div>
    </header>

    <main class="auth-layout">
      <WorkflowShowcase :copy="copy" />

      <section class="auth-panel" aria-label="ProjectVista">
        <div class="auth-card">
          <div v-if="mode !== 'success'" class="auth-mode-control" :data-mode="mode">
            <button type="button" :aria-pressed="mode === 'login'" aria-controls="auth-form-view" :disabled="busy" @click="switchMode('login')">
              {{ copy.login }}
            </button>
            <button type="button" :aria-pressed="mode === 'register'" aria-controls="auth-form-view" :disabled="busy" @click="switchMode('register')">
              {{ copy.register }}
            </button>
          </div>

          <div :key="mode" id="auth-form-view" class="auth-view">
            <template v-if="mode === 'success'">
              <h2 ref="heading" tabindex="-1">{{ copy.signedIn }}</h2>
              <p class="auth-intro">{{ copy.signedInNote }}</p>
              <p class="auth-success-account">{{ signedInAs }}</p>
              <ElButton class="auth-submit" type="primary" @click="switchMode('login')">{{ copy.backLogin }}</ElButton>
            </template>
            <template v-else>
              <h2 ref="heading" tabindex="-1">{{ mode === 'register' ? copy.registerTitle : copy.loginTitle }}</h2>
              <p class="auth-intro">{{ mode === 'register' ? copy.registerIntro : copy.loginIntro }}</p>
              <form novalidate :aria-busy="busy" @submit.prevent="submit">
                <div class="auth-fields">
                  <AuthInput
                    v-for="field in fields"
                    :id="mode + '-' + field"
                    :key="field"
                    :ref="target => setFieldRef(field, target)"
                    :model-value="values[field]"
                    :label="copy[fieldSettings[field].label]"
                    :placeholder="mode === 'register' && field === 'password' ? copy.newPasswordPlaceholder : copy[fieldSettings[field].placeholder]"
                    :autocomplete="mode === 'register' && field === 'password' ? 'new-password' : fieldSettings[field].autocomplete"
                    :type="fieldSettings[field].type"
                    :hint="mode === 'register' && field === 'password' ? copy.passwordHint : undefined"
                    :error="errors[field] ? copy[errors[field]] : undefined"
                    :busy="busy"
                    :reveal="field === 'password' || field === 'confirmation' ? {
                      show: copy.show,
                      hide: copy.hide,
                      showLabel: field === 'confirmation' ? copy.showConfirmation : copy.showPassword,
                      hideLabel: field === 'confirmation' ? copy.hideConfirmation : copy.hidePassword,
                    } : undefined"
                    @update:model-value="value => changeField(field, value)"
                    @blur="checkField(field)"
                  />
                </div>
                <div class="auth-feedback" :class="feedback?.type" role="status" aria-atomic="true">
                  {{ feedback ? copy[feedback.message] : '' }}
                </div>
                <ElButton class="auth-submit" type="primary" native-type="submit" :loading="busy">
                  {{ mode === 'register' ? (busy ? copy.registering : copy.register) : (busy ? copy.signingIn : copy.login) }}
                </ElButton>
              </form>
              <p class="auth-form-foot">
                <span>{{ mode === 'register' ? copy.haveAccount : copy.noAccount }}</span>
                <button class="auth-link" type="button" :disabled="busy" @click="switchMode(mode === 'register' ? 'login' : 'register')">
                  {{ mode === 'register' ? copy.backLogin : copy.registerNow }}
                </button>
              </p>
              <div v-if="demo" class="auth-demo">
                <span>{{ mode === 'register' ? copy.registerDemo : copy.demoNote }}</span>
                <button v-if="mode === 'login'" class="auth-link" type="button" :disabled="busy" @click="fillDemo">{{ copy.fillDemo }}</button>
              </div>
            </template>
          </div>
        </div>
      </section>
    </main>
  </div>
</template>
