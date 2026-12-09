import type {
  AuthFieldName, FieldError, LoginCredentials, RegistrationCredentials,
} from './contract.ts'

export function normalizeEmail(value: string) {
  return value.trim().toLowerCase()
}

export const normalizePhone = (value: string) => value.trim().replace(/[\s-]/g, '').replace(/^\+86/, '')
export const validPhone = (value: string) => /^1[3-9]\d{9}$/.test(normalizePhone(value))
export const nameLimit = 30

export function identityMatches(identity: {account: string; email: string; phone?: string}, value: string) {
  const normalized = normalizeEmail(value)
  return normalizeEmail(identity.email) === normalized || normalizeEmail(identity.account) === normalized ||
    (!!identity.phone && (normalizeEmail(identity.phone) === normalized ||
      (validPhone(value) && identity.phone === normalizePhone(value))))
}

function isEmail(value: string) {
  const [local, domain, extra] = value.split('@')
  return value.length <= 254 && !!domain && extra === undefined && local.length <= 64 &&
    /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/i.test(local) &&
    domain.includes('.') && domain.split('.').every(label =>
      label.length <= 63 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label),
    )
}

export function validateField(
  field: AuthFieldName,
  values: LoginCredentials & Omit<RegistrationCredentials,'phone'> & {phone?:string},
  mode: 'login' | 'register',
): FieldError | undefined {
  switch (field) {
    case 'account': return values.account.trim() ? undefined : 'missingAccount'
    case 'name': return !values.name.trim() ? 'missingName' :
      Array.from(values.name.trim()).length > nameLimit ? 'nameLength' : undefined
    case 'phone': return !values.phone?.trim() ? 'missingPhone' : validPhone(values.phone) ? undefined : 'invalidPhone'
    case 'email': {
      const email = normalizeEmail(values.email)
      if (!email) return 'missingEmail'
      return isEmail(email) ? undefined : 'invalidEmail'
    }
    case 'password': {
      if (!values.password) return 'missingPassword'
      if (mode === 'register') {
        const length = Array.from(values.password).length
        if (length < 8 || length > 128) return 'passwordLength'
      }
      return undefined
    }
    case 'confirmation': {
      if (!values.confirmation) return 'missingConfirmation'
      return values.confirmation === values.password ? undefined : 'passwordMismatch'
    }
  }
}
