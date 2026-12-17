import { expect, test } from 'bun:test'
import { confirmSecret, offerPasswordSave, passwordManager } from './password'

const account = { accountId: 'owner-id', recoverySecret: 'recovery-password', secret: 'fitness-key' }

class Password {
  readonly type = 'password'
  readonly id: string
  constructor(readonly data: { id: string; password: string; name: string }) {
    this.id = data.id
  }
}

class Browser {
  isSecureContext = true
  top: object = this
  PasswordCredential?: typeof Password = Password
  requests: Credential[] = []
  navigator = { credentials: { store: async (credential: Credential) => {
    this.requests.push(credential)
  } } }
}

test('requests storage of only the account ID and recovery secret during the user action', async () => {
  const browser = new Browser()
  expect(passwordManager(browser).mode).toBe('direct')
  const pending = offerPasswordSave(account, browser)
  expect(browser.requests).toEqual([new Password({ id: account.accountId, name: 'Nitka', password: account.recoverySecret })])
  expect(await pending).toBe(true)
})

test('browsers without password credentials can still use the local save form', async () => {
  const browser = new Browser()
  browser.PasswordCredential = undefined
  expect(passwordManager(browser).mode).toBe('form')
  expect(await offerPasswordSave(account, browser)).toBe(false)
  expect(browser.requests).toHaveLength(0)
})

test('insecure pages and embedded trackers skip both save requests', async () => {
  const insecure = new Browser()
  insecure.isSecureContext = false
  const embedded = new Browser()
  embedded.top = new Browser()
  for (const browser of [insecure, embedded]) {
    expect(passwordManager(browser).mode).toBe('manual')
    expect(await offerPasswordSave(account, browser)).toBe(false)
    expect(browser.requests).toHaveLength(0)
  }
})

test('declined storage and constructor failures cannot block account creation', async () => {
  const browser = new Browser()
  browser.navigator.credentials.store = async () => { throw new Error('Storage disabled') }
  expect(await offerPasswordSave(account, browser)).toBe(false)
  browser.PasswordCredential = class extends Password {
    constructor(data: Password['data']) {
      super(data)
      throw new Error('Unsupported credential')
    }
  }
  expect(await offerPasswordSave(account, browser)).toBe(false)
})

test('the form blocks a different or incomplete secret and clears its error on an exact match', () => {
  let error = ''
  const input = { value: '', setCustomValidity(message: string) { error = message } }
  for (const value of ['', account.secret, account.recoverySecret + ' ']) {
    input.value = value
    expect(confirmSecret(input, account.recoverySecret)).toBe(false)
    expect(error).not.toBe('')
  }
  input.value = account.recoverySecret
  expect(confirmSecret(input, account.recoverySecret)).toBe(true)
  expect(error).toBe('')
})
