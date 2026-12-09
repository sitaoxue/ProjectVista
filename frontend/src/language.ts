import { ref, watch } from 'vue'
import type { Language } from './auth/messages'
import english from './english.json'

const key = 'projectvista-language'
function storedLanguage(): Language {
  try { return localStorage.getItem(key) === 'en' ? 'en' : 'zh-CN' }
  catch { return 'zh-CN' }
}

export const language = ref<Language>(storedLanguage())
watch(language, value => {
  document.documentElement.lang = value
  try { localStorage.setItem(key, value) } catch { /* Storage may be unavailable. */ }
}, {immediate:true})

const messages: Record<string,string> = english
export function t(message: string | null | undefined): string {
  if(message==null)return ''
  return language.value === 'en' ? messages[message] ?? message : message
}
