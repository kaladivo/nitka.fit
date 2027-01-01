import { useEffect, useState } from 'react'
import { AppState, Linking, Platform, ScrollView, Text, View } from 'react-native'
import type { Connection, ProfileStore } from '../../shared/types'
import { chatGPTPublicClientId } from '../../shared/chatgpt'
import { AccessPage } from './Account'
import { downloadPlugin } from './export'
import { pluginId } from './connections/plugin'
import ExternalLink from './ExternalLink'
import { copyText, isConsent } from './platform'
import { Action, colors, Field, fonts, Icon, Mark, Row, styles, Tap, useDesktop } from './ui'
import {
  checkStatus, decide, disconnect, getConsent, LinkingError, providers, service,
  type Assistant, type Consent, type Pairing, type Status,
} from './connections/api'

type Props = { store: ProfileStore; onClose: () => void; nativeApproval?: string; exploring?: boolean; explore?: () => void }

export default function Connections(props: Props) {
  if (isConsent() || props.nativeApproval) return <Sheet onClose={props.onClose}>
    <Approval key={props.nativeApproval} {...props} />
  </Sheet>
  return <Settings {...props} />
}

function Sheet({ onClose, title, children }: { onClose: () => void; title?: string; children: React.ReactNode }) {
  const desktop = useDesktop()
  const heading = title && <Text accessibilityRole="header" style={[styles.title, desktop && styles.desktopTitle]}>{title}</Text>
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[
    styles.page, desktop && styles.desktopPage, desktop && { maxWidth: title ? 1100 : 640 },
  ]}>
    <View style={[styles.spread, desktop && { ...styles.rule, paddingBottom: 22 }]}>
      <View style={[styles.row, { gap: 20 }]}>
        <Mark size={60} />
        {desktop && heading}
      </View>
      <Tap label="Close" onPress={onClose} style={styles.touch}>
        <Icon name="x" size={24} color={colors.ink} />
      </Tap>
    </View>
    {!desktop && heading}
    {children}
  </ScrollView>
}

function Explorer({ viewerKey, back }: { viewerKey: string; back: () => void }) {
  const [copy, setCopy] = useState<'copied' | 'blocked'>()
  const [visible, setVisible] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!visible) return
    if (Platform.OS !== 'web') {
      const listener = AppState.addEventListener('change', state => { if (state !== 'active') setVisible(false) })
      return () => listener.remove()
    }
    if (typeof document === 'undefined') return
    const hide = () => setVisible(false)
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', hide)
    }
  }, [visible])
  async function copyKey() {
    setVisible(false)
    try {
      await copyText(viewerKey)
      setCopy('copied')
    } catch {
      setCopy('blocked')
    }
  }
  return <AccessPage title="Protocol explorer" label="Connections" back={back}
    detail="For a one-time snapshot, use Settings → Export record and open the ZIP in the explorer."
    guidance={<>
      <Text style={styles.body}>View your synced Evolu record on nitka.fit. Copy your read-only key, then paste it into “Viewer key” and choose “Open record”.</Text>
      <Permission icon="lock" title="Keep this key private">
        Anyone with it can read your past and future synced fitness data. You can’t revoke this access. Never paste the key into a chat.
      </Permission>
    </>}>
    <View style={{ gap: 10 }}>
      <Action title={copy === 'copied' ? 'Viewer key copied' : 'Copy viewer key'} icon={copy === 'copied' ? 'check' : 'copy'}
        disabled={!viewerKey} onPress={copyKey} />
      {copy === 'blocked' && <>
        <Text accessibilityRole="alert" style={styles.hint}>Clipboard access was blocked. Reveal the key to copy it manually.</Text>
        <Action title={visible ? 'Hide viewer key' : 'Reveal viewer key'} icon={visible ? 'eye-off' : 'eye'}
          tone="outline" onPress={() => setVisible(!visible)} />
        {visible && <Text selectable style={[styles.detail, { color: colors.ink, fontFamily: fonts.mono }]}>{viewerKey}</Text>}
      </>}
      <Action title="Open explorer" icon="external-link" tone="outline" onPress={() => {
        setFailed(false)
        Linking.openURL('https://nitka.fit/explore/#evolu').catch(() => setFailed(true))
      }} />
      {failed && <Text accessibilityRole="alert" style={styles.hint}>Open this address in your browser.</Text>}
      <Text selectable style={[styles.detail, { textAlign: 'center', fontFamily: fonts.mono }]}>nitka.fit/explore/#evolu</Text>
    </View>
  </AccessPage>
}

export function OpenOnPhone({ consent }: { consent?: Consent }) {
  const [request, setRequest] = useState(consent)
  const [expanded, setExpanded] = useState(false)
  const [opened, setOpened] = useState(false)
  const [error, setError] = useState('')
  const iphone = /iPhone/.test(navigator.userAgent)
  useEffect(() => {
    if (iphone && !consent && window.self === window.top) void getConsent().then(setRequest).catch(() => {})
  }, [iphone, consent])

  async function finish() {
    try {
      const result = await getConsent()
      if (result.request !== request?.request) throw new Error()
      if (result.redirect) window.location.replace(result.redirect)
      else setError('Review the request in the iPhone app first.')
    } catch {
      setError('Couldn’t resume sign-in. Start again from your assistant.')
    }
  }

  if (!iphone || !request || (!request.pin && !request.redirect)) return null
  return <View style={{ gap: 8 }}>
    {request.redirect && <Text style={styles.strong}>Return to {request.name} to finish this request.</Text>}
    {request.pin && <Row title="Have the Nitka iPhone app?" expanded={expanded} onPress={() => setExpanded(!expanded)} />}
    {request.pin && expanded && <>
      <Text style={styles.detail}>Use this code only in Nitka on this iPhone to review the {request.name} request. Never share it.</Text>
      <Text style={styles.heading}>{request.pin}</Text>
      <Action title="Open Nitka on iPhone" tone="outline" onPress={() => {
        setOpened(true)
        window.location.href = 'nitka://approve/' + request.request
      }} />
    </>}
    {((expanded && opened) || !!request.redirect) && <Action title="Finish sign-in" onPress={finish} />}
    {!!error && <Text style={styles.hint}>{error}</Text>}
  </View>
}

function Approval({ store, onClose, nativeApproval }: Props) {
  const [finished, setFinished] = useState(false)
  const [pin, setPin] = useState('')
  const [pairing, setPairing] = useState<Pairing>()
  const desktop = useDesktop()
  const [consent, setConsent] = useState<Consent>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (nativeApproval) return
    if (window.self !== window.top) {
      setError('Open Nitka in a browser tab to approve this request.')
      return
    }
    getConsent().then(setConsent).catch(() => setError(
      'No request found. Start again from your assistant in the browser you use for Nitka. Make sure cookies are enabled.',
    ))
  }, [])
  async function verify() {
    if (!nativeApproval || busy) return
    setBusy(true)
    const proof = { request: nativeApproval, pin }
    try {
      const result = await getConsent(proof)
      if (result.request !== nativeApproval || result.name === 'Desktop app') throw new Error()
      setPairing(proof)
      setConsent(result)
      setError('')
    } catch {
      setError('Check the code or restart sign-in in your browser.')
    } finally {
      setBusy(false)
    }
  }

  async function finish(allow: boolean) {
    if (!consent || busy) return
    setBusy(true)
    try {
      const redirect = await decide(store, consent, allow, pairing)
      if (!pairing) return window.location.replace(redirect)
      setFinished(true)
    } catch (cause) {
      setConsent(undefined)
      setError(cause instanceof LinkingError ? cause.message : 'Couldn’t finish linking. Check your connection and start again from your assistant.')
      setBusy(false)
    }
  }

  if (finished) return <>
    <Text style={styles.title}>Return to your browser</Text>
    <Text style={styles.body}>Switch back to the tab where you started and choose Finish sign-in within two minutes.</Text>
    <Action title="Done" onPress={onClose} />
  </>
  if (consent?.redirect) return <OpenOnPhone consent={consent} />
  if (nativeApproval && !pairing) return <>
    <Text style={styles.title}>Check request</Text>
    <Text style={styles.body}>Enter the code from app.nitka.fit only if you started sign-in in your own browser. Never use a link or code sent by someone else.</Text>
    <Field label="8-digit code" inputMode="numeric" value={pin} onChangeText={value => setPin(value.replace(/\D/g, '').slice(0, 8))} />
    {!!error && <Text style={styles.hint}>{error}</Text>}
    <Action title="Review access" disabled={busy || !/^\d{8}$/.test(pin)} onPress={verify} />
  </>
  if (!consent) return <Text accessibilityLiveRegion="polite" style={error ? styles.hint : styles.body}>
    {error || 'Checking request…'}
  </Text>
  const { name } = consent
  const { profile, goals, plans, notes, sessions, measurements } = store.snapshot()
  const empty = ![profile, goals, plans, notes, sessions, measurements].some(value => value.length)
  return <>
    <View style={{ gap: 8 }}>
      <Text style={styles.label}>Access request</Text>
      <Text accessibilityRole="header" style={styles.title}>Connect {name === 'Desktop app' ? 'desktop app' : name}?</Text>
      <Text style={styles.body}>{name === 'Desktop app'
        ? 'Only approve if you just started sign-in on this computer. Nitka can’t verify which local app will receive access.'
        : `Approve only if you started this request in your own ${name} account.`}</Text>
    </View>
    {!nativeApproval && <OpenOnPhone consent={consent} />}
    {empty && <Text style={styles.hint}>This record is empty. If you expected data, wait for sync. To switch accounts, close this request, log out in Settings and log in with the right recovery secret before reconnecting.</Text>}
    <View style={{ gap: 16 }}>
      <Permission icon="edit-3" title="Read and change your entire record">
        {name === 'Desktop app' ? 'The local app' : name} and Nitka’s connector server can read and edit your profile, goals, notes, plans, sessions, measurements, recipes, meals, food and shopping. Keep medical records out of Nitka and assistant requests.
      </Permission>
      <Permission icon="lock" title="Your recovery secret stays private">
        Nitka shares the fitness record key with its server. Your private settings stay on your devices. Never share your recovery secret with an assistant.
      </Permission>
      <Permission icon="link" title="Access lasts until you disconnect">
        You can stop future access in Settings → Connections. This won’t erase information already shared.
      </Permission>
      <View style={[styles.row, { flexWrap: 'wrap', gap: 20 }]}>
        <ExternalLink href="https://nitka.fit/privacy/"><Text style={[styles.detail, { textDecorationLine: 'underline' }]}>Privacy policy</Text></ExternalLink>
        <ExternalLink href="https://nitka.fit/terms/"><Text style={[styles.detail, { textDecorationLine: 'underline' }]}>Terms of service</Text></ExternalLink>
      </View>
    </View>
    <View style={desktop ? styles.row : { flexGrow: 1, justifyContent: 'flex-end', gap: 8 }}>
      <View style={desktop && styles.grow}>
        <Action title={busy ? 'Finishing…' : name === 'Desktop app' ? 'Allow desktop app' : 'Allow ' + name} disabled={busy} onPress={() => finish(true)} />
      </View>
      <View style={desktop && styles.grow}>
        <Action title="Deny access" tone="outline" disabled={busy} onPress={() => finish(false)} />
      </View>
    </View>
  </>
}

function Permission({ icon, title, children }: { icon: 'edit-3' | 'lock' | 'link'; title: string; children: React.ReactNode }) {
  return <View style={[styles.row, { alignItems: 'flex-start' }]}>
    <Icon name={icon} />
    <View style={[styles.grow, { gap: 4 }]}>
      <Text style={styles.strong}>{title}</Text>
      <Text style={styles.detail}>{children}</Text>
    </View>
  </View>
}

function Settings({ store, onClose, exploring, explore }: Props) {
  const desktop = useDesktop()
  const [links, setLinks] = useState(() => store.connections)
  const [downloading, setDownloading] = useState(false)
  const [manualOpen, setManualOpen] = useState(false)
  const [provider, setProvider] = useState<Assistant>()
  const [disconnecting, setDisconnecting] = useState('')
  const [error, setError] = useState('')
  const [prompt, setPrompt] = useState('Help me plan my first week in Nitka. Read my fitness context and ask if I already have a training or meal plan. Ask for anything missing, then save my goals and set up my week.')
  useEffect(() => store.subscribe(() => setLinks(store.connections)), [store])

  function launch(name: Assistant) {
    setError('')
    Linking.openURL(providers[name].url).catch(() => setError('Couldn’t open ' + name))
  }

  function download() {
    setError('')
    setDownloading(true)
    downloadPlugin().catch(() => setError('Couldn’t download the plugin. Try again or use manual setup below.'))
      .finally(() => setDownloading(false))
  }

  async function remove(link: Connection) {
    setDisconnecting(link.id)
    setError('')
    try {
      await disconnect(store, link)
      setLinks(store.connections)
    } catch {
      setError('Couldn’t confirm disconnection. Check your internet connection and try again.')
    } finally {
      setDisconnecting('')
    }
  }

  if (exploring) return <Explorer viewerKey={store.viewerKey} back={onClose} />
  return <Sheet title="Connections" onClose={onClose}>
    <View style={[{ gap: 20 }, desktop && { ...styles.columns, alignItems: 'stretch', gap: 52 }]}>
      <View style={[{ gap: 20 }, desktop && styles.grow]}>
        <Text style={styles.body}>Plan your week with an assistant. It can read and update your full fitness record after you approve access here.</Text>
        {links.length > 0 && <View>
          <Text style={styles.label}>Your assistants</Text>
          {links.map(link => <ConnectionRow key={link.id} link={link} disconnecting={disconnecting} remove={remove} />)}
        </View>}
        {!!error && <Text accessibilityRole="alert" style={styles.hint}>{error}</Text>}
        <View style={{ gap: desktop ? 16 : 8 }}>
          <Action title="Download ChatGPT plugin" disabled={downloading} icon="download" onPress={download} />
          <Text style={styles.detail}>In ChatGPT on the web, choose Plugins → Add ZIP file and install the ZIP you just downloaded. In a new chat, ask @Nitka to show your week.</Text>
          <Text style={styles.detail}>On desktop, restart ChatGPT and open Settings → MCP servers → Nitka → Authenticate. If Nitka is missing, see Manual setup below.</Text>
          <Tap label="Open ChatGPT Plugins" onPress={() => launch('ChatGPT')} style={{ ...styles.row, minHeight: 44, gap: 8 }}>
            <Text style={styles.strong}>Open ChatGPT Plugins</Text>
            <Icon name="external-link" size={16} />
          </Tap>
        </View>
        <View>
          <Row title="Protocol explorer" icon="book-open" detail="View your Evolu record with a read-only key" onPress={() => explore?.()} />
          <Row title="Manual setup" expanded={manualOpen} onPress={() => setManualOpen(!manualOpen)} />
          {manualOpen && (['ChatGPT', 'Claude'] as const).map(name => <View key={name}>
            <Row title={'Connect ' + name} icon="plus" expanded={provider === name}
              onPress={() => setProvider(provider === name ? undefined : name)} />
            {provider === name && <View style={{ gap: 12, paddingVertical: 16 }}>
              <Text style={styles.detail}>{providers[name].steps} Review access in Nitka when prompted.</Text>
              <Text selectable style={{ color: colors.ink, fontFamily: fonts.mono, fontSize: 14 }}>{service}/mcp</Text>
              <Copy text={service + '/mcp'} label="Copy server URL" />
              <Action icon="external-link" title={'Open ' + name} onPress={() => launch(name)} />
              {name === 'ChatGPT' && <ChatGPTOptions />}
            </View>}
          </View>)}
        </View>
      </View>
      <View style={[{ gap: 10 }, desktop && {
        ...styles.grow, borderLeftWidth: 1, borderLeftColor: colors.line, paddingLeft: 52, gap: 18,
      }]}>
        <Text style={styles.heading}>Start a conversation</Text>
        <Field label="Edit this prompt and paste it into your assistant." multiline value={prompt} onChangeText={setPrompt} style={{ minHeight: desktop ? 188 : 150 }} />
        <Copy label="Copy prompt" text={prompt} />
      </View>
    </View>
  </Sheet>
}

function ChatGPTOptions() {
  const [fallback, setFallback] = useState(false)
  const [linked, setLinked] = useState(false)
  return <>
    <Row title="Can’t create the plugin?" expanded={fallback} onPress={() => setFallback(!fallback)} />
    {fallback && <>
      <Text style={styles.detail}>Choose User-Defined OAuth Client and paste this public client ID. Leave the client secret blank. If asked, use token authentication “none” and scope “fitness”.</Text>
      <Text selectable style={{ ...styles.detail, fontFamily: fonts.mono }}>{chatGPTPublicClientId}</Text>
      <Copy label="Copy client ID" text={chatGPTPublicClientId} />
    </>}
    <Row title="Link an existing connection" expanded={linked} onPress={() => setLinked(!linked)} />
    {linked && <LinkedPlugin />}
  </>
}

function LinkedPlugin() {
  const [input, setInput] = useState('')
  const [status, setStatus] = useState<'busy' | 'failed' | 'done'>()
  const id = pluginId(input)
  async function download() {
    if (!id || status === 'busy') return
    setStatus('busy')
    try {
      await downloadPlugin(id)
      setInput('')
      setStatus('done')
    } catch {
      setStatus('failed')
    }
  }
  return <View style={{ gap: 10, paddingTop: 12 }}>
    <Text style={styles.strong}>Optional · Link the Nitka skill</Text>
    <Text style={styles.detail}>Keep your custom MCP connection active. Open it in ChatGPT Plugins. Paste its browser URL or the plugin_asdk_app_… ID here. Nitka adds the ID to the ZIP locally. Never paste your recovery secret.</Text>
    <Field label="ChatGPT plugin URL or ID" placeholder="plugin_asdk_app_…" autoCapitalize="none" autoComplete="off" autoCorrect={false} spellCheck={false}
      value={input} editable={status !== 'busy'} onChangeText={value => { setInput(value); setStatus(undefined) }} />
    {!!input.trim() && !id && <Text accessibilityRole="alert" style={styles.hint}>Use the chatgpt.com/plugins URL with one plugin_asdk_app_… ID, or paste just the ID.</Text>}
    <Action title={status === 'busy' ? 'Preparing ZIP…' : 'Download linked plugin'} tone="outline" icon="download"
      disabled={!id || status === 'busy'} onPress={download} />
    {status === 'failed' && <Text accessibilityRole="alert" style={styles.hint}>Couldn’t prepare the ZIP. Check your connection and try again.</Text>}
    {status === 'done' && <Text accessibilityLiveRegion="polite" style={styles.detail}>In ChatGPT Plugins, choose Add ZIP file and install nitka-linked-plugin.zip. Choose @Nitka Coach in a new chat.</Text>}
  </View>
}

function ConnectionRow({ link, disconnecting, remove }: {
  link: Connection; disconnecting: string; remove: (link: Connection) => void
}) {
  const [status, setStatus] = useState<Status | 'unknown'>('unknown')
  useEffect(() => {
    let closed = false
    let timer: ReturnType<typeof setTimeout>
    const refresh = async () => {
      const next = await checkStatus(link).catch(() => 'unknown' as const)
      if (closed) return
      clearTimeout(timer)
      setStatus(next)
      if (next === 'pending') timer = setTimeout(refresh, 4000)
    }
    refresh()
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void refresh() })
    window.addEventListener?.('focus', refresh)
    return () => {
      closed = true
      clearTimeout(timer)
      listener.remove()
      window.removeEventListener?.('focus', refresh)
    }
  }, [link.id, link.revokeKey])
  const label = { unknown: 'Status unavailable', pending: 'Awaiting sign-in', active: 'Connected', disconnected: 'Inactive' }[status]
  const action = status === 'disconnected' ? 'Remove' : 'Disconnect'
  return <View style={[styles.spread, styles.rule, { paddingVertical: 12 }]}>
    <View style={styles.grow}>
      <Text style={styles.strong}>{link.name}</Text>
      <Text style={styles.detail}>{label} · {new Date(link.createdAt).toLocaleString(undefined, {
        month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
      })}</Text>
    </View>
    <Tap style={styles.touch} label={action + ' ' + link.name} disabled={!!disconnecting} onPress={() => remove(link)}>
      <Text style={styles.strong}>{disconnecting === link.id ? 'Working…' : action}</Text>
    </Tap>
  </View>
}

function Copy({ text, label }: { text: string; label: string }) {
  const [message, setMessage] = useState('')
  useEffect(() => { setMessage('') }, [text])
  async function copy() {
    try {
      await copyText(text)
      setMessage('Copied')
    } catch {
      setMessage('Select the text above to copy it manually.')
    }
  }
  return <>
    <Action title={label} tone="outline" icon="copy" disabled={!text.trim()} onPress={copy} />
    {!!message && <Text style={styles.detail} accessibilityLiveRegion="polite">{message}</Text>}
  </>
}
