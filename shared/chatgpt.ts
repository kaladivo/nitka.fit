export const chatGPTCallback = 'https://chatgpt.com/connector_platform_oauth_redirect'
const nitkaConnector = 'ZnnMLl7nWpaY'
export const nitkaPluginClient = {
  name: 'ChatGPT',
  id: `https://chatgpt.com/oauth/${nitkaConnector}/client.json`,
  callback: `https://chatgpt.com/connector/oauth/${nitkaConnector}`,
} as const

export const chatGPTPublicClientId = 'xnTQF7_AwA843fSNBBNcpTM0DzUvtF32WxycgurWdvQ'

export function isDesktopCallback(uri: string) {
  const port = /^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})\/callback$/.exec(uri)?.[1]
  return !!port && Number(port) <= 65535
}
