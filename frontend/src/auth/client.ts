import {
  fieldErrors, loginFields, loginPath, registrationFields, registerPath,
  type AuthErrors, type AuthResult, type LoginCredentials, type RegistrationCredentials,
} from './contract'

async function submitAuth(
  path: string,
  credentials: LoginCredentials | RegistrationCredentials,
): Promise<AuthResult> {
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    })
    if (response.status === 401 && path === loginPath) {
      return { success: false, code: 'invalid_credentials' }
    }
    if (response.status === 409 && path === registerPath) {
      return { success: false, code: 'email_taken' }
    }
    if (response.ok && (await response.json())?.success === true) return { success: true }
    if (response.status === 400 || response.status === 422) {
      const body: unknown = await response.json()
      if (body && typeof body === 'object' && 'errors' in body) {
        const errors: AuthErrors = {}
        const fields = path === loginPath ? loginFields : registrationFields
        for (const field of fields) {
          const code = (body.errors as Record<string, unknown> | undefined)?.[field]
          const knownCode = fieldErrors.find(value => value === code)
          if (knownCode) errors[field] = knownCode
        }
        if (Object.keys(errors).length) return { success: false, code: 'validation', errors }
      }
    }
  } catch {
    return { success: false, code: 'request_failed' }
  }
  return { success: false, code: 'request_failed' }
}

export function login(credentials: LoginCredentials): Promise<AuthResult> {
  return submitAuth(loginPath, credentials)
}

export function register(credentials: RegistrationCredentials): Promise<AuthResult> {
  return submitAuth(registerPath, credentials)
}
