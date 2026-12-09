export const loginPath = '/api/auth/login'
export const registerPath = '/api/auth/register'

export interface RegistrationCredentials {
  name: string
  email: string
  phone: string
  password: string
  confirmation: string
}

export interface LoginCredentials {
  account: string
  password: string
}

export const loginFields = ['account', 'password'] as const
export const registrationFields = ['name', 'email', 'phone', 'password', 'confirmation'] as const
export type LoginField = (typeof loginFields)[number]
export type RegistrationField = (typeof registrationFields)[number]
export type AuthFieldName = LoginField | RegistrationField

export const fieldErrors = [
  'missingAccount', 'missingName', 'missingEmail', 'invalidEmail', 'missingPassword',
  'passwordLength', 'missingConfirmation', 'passwordMismatch', 'duplicateEmail',
  'missingPhone', 'invalidPhone', 'duplicatePhone', 'nameLength',
] as const
export type FieldError = (typeof fieldErrors)[number]
export type AuthErrors = Partial<Record<AuthFieldName, FieldError>>

export type AuthResult =
  | { success: true }
  | { success: false; code: 'validation'; errors: AuthErrors }
  | { success: false; code: 'invalid_credentials' | 'email_taken' | 'request_failed' }
