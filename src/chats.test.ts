// The chats of the bots: opening the very chat that was clicked (`orca bot chats open`), and the Chats view.
import { assert, mockHost, mountWorker, test, afterEach } from 'orca/testing'
import { BOTS, CHATS, HOME, demoChats, demoHomes } from '../demo/demo.mjs'
import { argomentiChat, argomentiDi, ID_CHAT, memoriaCli, apriChatDi, SCADENZA_CHAT_MS, type Dipendenze } from './fonti'
import { avvia, deactivate } from './worker'

const NOW = Date.UTC(2026, 5, 10, 12, 0, 0)

type Finte = { cli: Record<string, any>; dip: Dipendenze; lanci: string[]; timer: { ms: number; fn: () => void }[]; ora: { adesso: number }; rifiuta: Set<string> }
/** A stand-in Orca over `demoChats`. `lanci`: every command, without `--json`; `rifiuta`: the ones it says no to, by how they start. */
function finte(): Finte {
  const cli = demoChats(NOW) as Record<string, any>
  const homes = demoHomes() as Record<string, unknown>
  const lanci: string[] = [], timer: Finte['timer'] = [], ora = { adesso: NOW }, rifiuta = new Set<string>()
  const manca = async (): Promise<never> => {
    throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' })
  }
  const dip: Dipendenze = {
    casa: HOME,
    vivo: () => true,
    adesso: () => ora.adesso,
    lancia: async (_eseguibile, argomenti) => {
      const c = argomenti.filter((a) => a !== '--json').join(' ')
      lanci.push(c)
      if ([...rifiuta].some((r) => c.startsWith(r))) return JSON.stringify({ ok: false, error: { code: 'invalid_argument', message: 'No such chat' } })
      if (/^bot chats open /.test(c)) return JSON.stringify({ ok: true, result: { opened: true } })
      if (!(c in cli)) throw new Error('no such command in the demo: ' + c)
      return JSON.stringify({ ok: true, result: cli[c] })
    },
    lanciaCon: async () => {
      throw new Error('nothing here writes to a bot')
    },
    leggiFile: async (percorso) => {
      const casa = /\/\.orca\/bots\/([^/]+)\/bot\.json$/.exec(percorso)?.[1]
      return casa && homes[casa] ? JSON.stringify(homes[casa]) : manca()
    },
    elenca: async (cartella) => (cartella.endsWith('/.orca/bots') ? Object.keys(homes) : manca()),
    stato: manca,
    vero: async (percorso) => percorso,
    leggiByte: manca,
    dopo: (ms, fn) => {
      timer.push({ ms, fn })
      return { annulla() {} }
    },
    osserva: () => ({ chiudi() {} })
  }
  return { cli, dip, lanci, timer, ora, rifiuta }
}

let attivo: { deactivate(): Promise<void> | void } | undefined
afterEach(async () => {
  await attivo?.deactivate()
  attivo = undefined
})
async function monta(f: Finte, storage: Record<string, any> = {}, risultati: Record<string, unknown> = {}) {
  const casa = (f.cli['worktree ps --limit 300'].worktrees as any[]).map((w) => ({ id: w.worktreeId, kind: w.repo === 'Bots' ? 'folder' : 'worktree', name: w.displayName, path: w.path, branch: null, hostId: 'local' }))
  const host = mockHost({
    results: { 'workspace.list': { workspaces: casa, truncated: false }, 'terminal.focus': { focused: true }, 'workspace.open': { opened: true }, 'commands.run': { ran: true }, 'notifications.show': { delivered: true }, 'statusBar.update': { ok: true }, ...risultati },
    settings: {},
    storage
  })
  const worker = await mountWorker({ default: (orca) => avvia(orca, f.dip), deactivate }, { host, events: ['agent.status.changed', 'workspace.changed', 'workspace.created', 'workspace.removed'], commands: ['show'] })
  attivo = worker
  // Orca refuses a whole reply that has one `undefined` in it: every reply goes through its own check.
  const diretta = worker.request
  worker.request = (async (...a: any[]) => {
    const reply = await (diretta as any)(...a)
    await mockHost({ requests: { reply } }).bridge.call('plugin.request', { name: 'reply' })
    return reply
  }) as typeof worker.request
  return { host, worker }
}
/** The targets of the elements whose tag carries `segno`, decoded. */
const bersagli = (html: string, segno: string) => [...html.matchAll(/<button[^>]*data-apri="([^"]*)"[^>]*>/g)].filter((m) => m[0].includes(segno)).map((m) => JSON.parse(m[1].replace(/&quot;/g, '"')))

// ---------- opening a chat ----------

test('the command that opens a chat takes a bot id and a chat id, and nothing else', () => {
  assert.deepEqual(argomentiChat(BOTS.atlas.id, CHATS.pricing), ['bot', 'chats', 'open', '--chat', CHATS.pricing, '--bot', BOTS.atlas.id, '--focus', '--json'])
  assert.deepEqual(argomentiChat(BOTS.atlas.id, CHATS.pricing, 'hub').slice(-3), ['--environment', 'hub', '--json'])
  for (const chat of ['', '--all', '-x', 'a b', '../x', 'x'.repeat(200)]) {
    assert.equal(ID_CHAT.test(chat), false, chat)
    assert.throws(() => argomentiChat(BOTS.atlas.id, chat), /invalid chat id/)
  }
  assert.throws(() => argomentiChat('Atlas', CHATS.pricing), /invalid bot id/)
  assert.throws(() => argomentiChat(BOTS.atlas.id, CHATS.pricing, '--help'), /invalid server name/)
  // The general builder does not let the template through with its placeholder in it.
  assert.throws(() => argomentiDi('apriChat', BOTS.atlas.id), /needs argomentiChat/)
})

test('a bot card opens its Home Chat, a queue item the chat it came from, or the Home Chat when it does not say', async () => {
  const f = finte()
  const { host, worker } = await monta(f)
  const q = await worker.request('regia.aggiorna')
  const V = await import('../panel/viste.js')
  const casa = '~/.orca/bots/atlas'
  assert.deepEqual(bersagli(V.panoramica(q, NOW, {}), 'collega chat').find((b) => b.bot === BOTS.atlas.id), { percorso: casa, terminale: null, bot: BOTS.atlas.id, chat: CHATS.atlas })
  const coda = V.coda(q, NOW, {})
  const voce = (n: number) => bersagli(coda, `data-k="va:${BOTS.atlas.id}:demo-${n}"`)[0]
  assert.equal(voce(12).chat, CHATS.pricing)
  assert.equal(voce(14).chat, CHATS.atlas)
  // The click opens that chat, and neither the folder nor a terminal.
  f.lanci.length = 0
  assert.deepEqual(await worker.request('regia.apri', voce(12)), { aperto: true, come: 'chat' })
  assert.deepEqual(f.lanci, [`bot chats open --chat ${CHATS.pricing} --bot ${BOTS.atlas.id} --focus`])
  assert.equal(host.callsOf('workspace.open').length + host.callsOf('terminal.focus').length, 0)
})

test('when Orca does not open the chat the click falls back to the bot\'s home, as before', async () => {
  const f = finte()
  const { host, worker } = await monta(f)
  await worker.request('regia.aggiorna')
  const b = { percorso: `${HOME}/.orca/bots/atlas`, terminale: null, bot: BOTS.atlas.id, chat: CHATS.pricing }
  f.rifiuta.add('bot chats open')
  assert.deepEqual(await worker.request('regia.apri', b), { aperto: true, come: 'scheda' })
  assert.deepEqual(host.callsOf('workspace.open'), [{ workspaceId: 'folder:demo-home-0' }])
  // Ids that are not ids never reach a command: straight to the fallback.
  f.lanci.length = 0
  for (const male of [{ chat: '--all' }, { bot: 'Atlas' }]) assert.equal((await worker.request('regia.apri', { ...b, ...male })).come, 'scheda')
  assert.deepEqual(f.lanci, [])
})

test('a chat of a bot on a paired server is opened there, then its home here; a silent server is not asked again for a minute', async () => {
  const f = finte()
  const visti: { argomenti: string[]; scadenza?: number }[] = []
  let muto = false
  f.dip.lancia = async (_e, argomenti, scadenza) => {
    visti.push({ argomenti, scadenza })
    if (muto) throw Object.assign(new Error('Command failed'), { killed: true })
    return JSON.stringify({ ok: true, result: { opened: true } })
  }
  const mem = memoriaCli()
  assert.equal(await apriChatDi(f.dip, '', mem, BOTS.nova.id, CHATS.nova, 'hub'), true)
  assert.ok(visti[0].argomenti.join(' ').includes('--environment hub'))
  assert.equal(visti[0].scadenza, SCADENZA_CHAT_MS)
  muto = true
  assert.equal(await apriChatDi(f.dip, '', mem, BOTS.nova.id, CHATS.nova, 'hub'), false)
  assert.equal(await apriChatDi(f.dip, '', mem, BOTS.nova.id, CHATS.nova, 'hub'), false)
  assert.equal(visti.length, 2)
  // Through the worker: `--focus` acts on the other computer's window, so the bot's home is opened here as well.
  muto = false
  const { host, worker } = await monta(f, {}, { 'workspace.list': { workspaces: [{ id: 'folder:there', kind: 'folder', name: 'Nova', path: '/home/there/nova', branch: null, hostId: 'runtime:hub' }], truncated: false } })
  assert.deepEqual(await worker.request('regia.apri', { percorso: '/home/there/nova', terminale: null, server: 'hub', bot: BOTS.nova.id, chat: CHATS.nova }), { aperto: true, come: 'scheda' })
  assert.deepEqual(host.callsOf('workspace.open'), [{ workspaceId: 'folder:there' }])
})
