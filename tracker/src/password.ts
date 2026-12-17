import type { ProfileStore } from '../../shared/types'

type PasswordWindow = {
  isSecureContext: boolean
  top: object | null
  navigator: { credentials?: Pick<CredentialsContainer, 'store'> }
  PasswordCredential?: new (data: { id: string; password: string; name: string }) => Credential
}

export function passwordManager(browser: PasswordWindow = globalThis.window) {
  if (!browser?.isSecureContext || browser.top !== browser) return { mode: 'manual' } as const
  try {
    const { PasswordCredential, navigator: { credentials } } = browser
    if (PasswordCredential && typeof credentials?.store === 'function') {
      return { mode: 'direct', PasswordCredential, credentials } as const
    }
  } catch {
    // Privacy settings can block access to the credentials API.
  }
  return { mode: 'form' } as const
}

export async function offerPasswordSave(store: Pick<ProfileStore, 'accountId' | 'recoverySecret'>,
  browser: PasswordWindow = globalThis.window) {
  const manager = passwordManager(browser)
  if (manager.mode !== 'direct') return false
  try {
    await manager.credentials.store(new manager.PasswordCredential({
      id: store.accountId, name: 'Nitka', password: store.recoverySecret,
    }))
    return true
  } catch {
    return false
  }
}

export function confirmSecret(input: Pick<HTMLInputElement, 'value' | 'setCustomValidity'>, secret: string) {
  const matches = input.value === secret
  input.setCustomValidity(matches ? '' : 'Paste the exact recovery secret for this account.')
  return matches
}
