// Platform and model of every agent: where the model comes from (`orchestration worker-list`, then the optional state
// file), how a worker is matched to a card without guessing, and how the panel writes it (panel/models.js).
import { assert, test } from 'orca/testing'
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { BOTS, HOME, demoCli, demoState } from '../demo/demo.mjs'
import { componi, leggiAgente, leggiSforzo, modelliWorker, normaCli, normaMotore, normaSchede, type SforzoWorker } from './norma'
import { NEUTRE } from './opzioni'

const NOW = Date.UTC(2026, 5, 10, 12, 0, 0)

/** The demo CLI, with `orchestration worker-list` this time: the only CLI source that names a model. `sforzi`: the efforts read with `worker-show`. */
function parte(sforzi?: Record<string, SforzoWorker>) {
  const c = demoCli(NOW) as Record<string, any>
  const perBot: Record<string, any> = {}
  for (const b of Object.values(BOTS) as any[]) perBot[b.id] = { item: c[`bot item list --bot ${b.id}`], lavori: c[`bot work list --bot ${b.id}`], chat: c[`bot chats --bot ${b.id}`] }
  return normaCli({ bots: c['bot list'].bots, perBot, schede: c['worktree ps --limit 300'].worktrees, automazioni: c['automations list'].automations, posta: c['orchestration inbox --limit 40 --full'].messages, operai: c['orchestration worker-list'].workers, ...(sforzi ? { sforzi } : {}) }, HOME)
}
const quadro = (altro: Record<string, unknown> = {}) =>
  componi({ adesso: NOW, cli: { parte: parte(), quando: NOW, errore: null }, motore: { parte: null, errore: null }, motoreSpento: true, api: { workspaces: null }, botInArrivo: [], casa: HOME, opzioni: NEUTRE, ...altro })
/** The efforts of the demo workers, read from the demo's `worker-show --full` as the plugin reads them. */
function sforziDemo(): Record<string, SforzoWorker> {
  const c = demoCli(NOW) as Record<string, any>
  const fuori: Record<string, SforzoWorker> = {}
  for (const w of c['orchestration worker-list'].workers) {
    const s = leggiSforzo(c[`orchestration worker-show --dispatch ${w.dispatchId} --full`])
    if (s) fuori[w.dispatchId] = s
  }
  return fuori
}
/** The picture once the efforts have come in. */
const conSforzi = (altro: Record<string, unknown> = {}) => quadro({ cli: { parte: parte(sforziDemo()), quando: NOW, errore: null }, ...altro })
const agenti = (q: any) => q.progetti.flatMap((p: any) => p.agenti)
const diTerminale = (q: any, t: string) => agenti(q).find((a: any) => a.terminale === t)

test('the `agent` field of worker-list: type and model split at the first slash; anything else is not known', () => {
  assert.deepEqual(leggiAgente('claude/claude-opus-5-5'), { agente: 'claude', modello: 'claude-opus-5-5' })
  assert.deepEqual(leggiAgente(' Codex/gpt-5-codex '), { agente: 'codex', modello: 'gpt-5-codex' })
  // A model id with a slash of its own keeps it.
  assert.deepEqual(leggiAgente('opencode/anthropic/claude-sonnet-5-5'), { agente: 'opencode', modello: 'anthropic/claude-sonnet-5-5' })
  // Only the type: the model is not known, and nothing is made up from the type.
  assert.deepEqual(leggiAgente('claude'), { agente: 'claude', modello: '' })
  assert.deepEqual(leggiAgente('claude/'), { agente: 'claude', modello: '' })
  // A model that is not written like an id stays out of the picture.
  assert.deepEqual(leggiAgente('claude/<b>opus</b> please'), { agente: 'claude', modello: '' })
  for (const x of [undefined, null, '', '   ', '/claude-opus-5-5', 42, { agent: 'claude' }]) assert.equal(leggiAgente(x), null, String(x))
})

test('worker-list: by dispatch and by terminal the first row wins; a released terminal belongs to no card', () => {
  const m = modelliWorker([
    { dispatchId: 'ctx_b', terminal: 't1', workspace: 'w1', terminalState: 'active', agent: 'claude/claude-opus-5-5' },
    { dispatchId: 'ctx_a', terminal: 't1', workspace: 'w1', terminalState: 'active', agent: 'claude/claude-sonnet-5-5' },
    { dispatchId: 'ctx_c', terminal: 't2', workspace: 'w1', terminalState: 'released', agent: 'codex/gpt-5-codex' },
    { dispatchId: 'ctx_d', terminal: 't3', workspace: 'w1', terminalState: 'active' }
  ])
  assert.equal(m.perConsegna.get('ctx_a')?.modello, 'claude-sonnet-5-5')
  assert.equal(m.perTerminale.get('t1')?.modello, 'claude-opus-5-5')
  assert.equal(m.perTerminale.get('t2')?.agente, 'codex')
  assert.equal(m.perConsegna.has('ctx_d'), false)
  assert.deepEqual([...(m.perScheda.get('w1') ?? new Map()).keys()], ['t1'])
})

test('a card of worktree ps gets the model of its worker: by terminal, never across agent types', () => {
  const q = quadro()
  assert.equal(diTerminale(q, 'term_demo_rate').modello, 'claude-opus-5-5')
  assert.equal(diTerminale(q, 'term_demo_sync').modello, 'gpt-5-codex')
  assert.equal(diTerminale(q, 'term_demo_notes').modello, 'claude-sonnet-5-5')
  // Not an orchestration worker: Orca does not say its model, so the panel does not either.
  assert.equal(diTerminale(q, 'term_demo_web1').modello, '')
  assert.equal(diTerminale(q, 'term_demo_web2').modello, '')
  // A worker-list row of another agent type on the same terminal is not this agent's model.
  const schede = normaSchede([{ repo: 'r', displayName: 'd', path: '/x', agents: [{ address: 'tz', agentType: 'claude', state: 'working' }] }], '', modelliWorker([{ terminal: 'tz', agent: 'codex/gpt-5-codex' }]))
  assert.equal(schede[0].agenti[0].modello, undefined)
})

test('a structured-chat worker, named twice by Orca, is matched by its workspace only when there is no doubt', () => {
  // As Orca lists it: `structworker_…` in worker-list, `orca_session_id:…` in worktree ps, the same worktreeId.
  const riga = (terminal: string, agent = 'claude/claude-opus-5-5') => ({ dispatchId: 'ctx_' + terminal, terminal, terminalState: 'active', workspace: 'wt-1::C:/w/repo/fox', agent })
  const ps = (agents: any[]) => [{ worktreeId: 'wt-1::C:/w/repo/fox', repo: 'repo', displayName: 'fox', path: 'C:/w/repo/fox', workspaceKind: 'git', agents }]
  const capo = { address: 'orca_session_id:aaaa', agentType: 'claude', state: 'working', taskTitle: 'Do the thing' }
  const modello = (agents: any[], righe: any[]) => normaSchede(ps(agents), '', modelliWorker(righe))[0].agenti.map((a) => a.modello ?? '')
  assert.deepEqual(modello([capo], [riga('structworker_1')]), ['claude-opus-5-5'])
  // Two workers with a model in the workspace: which is which is not known.
  assert.deepEqual(modello([capo], [riga('structworker_1'), riga('structworker_2', 'claude/claude-sonnet-5-5')]), [''])
  // Two agents with a task in the workspace: same.
  assert.deepEqual(modello([capo, { ...capo, address: 'orca_session_id:bbbb' }], [riga('structworker_1')]), ['', ''])
  // An agent without a task is not a worker; another type is not this worker.
  assert.deepEqual(modello([{ ...capo, taskTitle: undefined }], [riga('structworker_1')]), [''])
  assert.deepEqual(modello([{ ...capo, agentType: 'codex' }], [riga('structworker_1')]), [''])
  // A released terminal is not in the workspace any more.
  assert.deepEqual(modello([capo], [{ ...riga('structworker_1'), terminalState: 'released' }]), [''])
})

test('handoffs and queue items say what their worker runs on; the state file keeps the last word on the model', () => {
  const q = quadro()
  const nova = q.bot.find((b: any) => b.nome === 'Nova')!
  const consegna = nova.item.flatMap((i: any) => i.consegne).find((c: any) => c.stato === 'working')
  assert.deepEqual([consegna.agente, consegna.modello], ['Claude Code', 'claude-opus-5-5'])
  const voce = q.coda.voci.find((v: any) => v.bot === 'Nova' && v.stato === 'in_progress')!
  assert.deepEqual(voce.lavora, { agente: 'Claude Code', modello: 'claude-opus-5-5' })
  // A closed item has no worker at work.
  assert.equal(q.coda.voci.some((v: any) => v.stato !== 'in_progress' && v.lavora), false)
  // With the state file set, its model stays (`opus-5-5` there, `claude-opus-5-5` in worker-list).
  const p = parte()
  const conStato = quadro({ motore: { parte: normaMotore(demoState(NOW, 2000), p.bot, HOME), errore: null }, motoreSpento: false })
  assert.equal(diTerminale(conStato, 'term_demo_rate').modello, 'opus-5-5')
  assert.equal(diTerminale(conStato, 'term_demo_notes').modello, 'sonnet-5-5')
  // A session whose model the state file leaves empty gets the one Orca knows.
  const stato = demoState(NOW, 2000) as any
  stato.progetti[0].agenti[0].modello = ''
  const vuoto = quadro({ motore: { parte: normaMotore(stato, p.bot, HOME), errore: null }, motoreSpento: false })
  assert.equal(diTerminale(vuoto, 'term_demo_rate').modello, 'claude-opus-5-5')
})

test('the model moves an agent to its maker on the board: an OpenCode agent on Claude counts as Claude', async () => {
  const V = await import('../panel/viste.js')
  assert.equal(V.fornitoreDi({ agente: 'OpenCode', modello: '' }), 'altri')
  assert.equal(V.fornitoreDi({ agente: 'OpenCode', modello: 'claude-sonnet-5-5' }), 'claude')
  assert.equal(V.fornitoreDi({ agente: 'Codex', modello: 'gpt-5-codex' }), 'openai')
})

test('panel words: short and long labels, Claude ids read as names, and nothing written for what nobody says', async () => {
  const M = await import('../panel/models.js')
  assert.equal(M.nomeModello('claude-opus-5-5'), 'Opus 5.5')
  assert.equal(M.nomeModello('opus-5-5'), 'Opus 5.5')
  assert.equal(M.nomeModello('claude-fable-5-2[1m]'), 'Fable 5.2 1M')
  assert.equal(M.nomeModello('claude-sonnet-4-20250514'), 'Sonnet 4')
  assert.equal(M.nomeModello('gpt-5-codex'), 'gpt-5-codex')
  const x = { agente: 'Claude Code', modello: 'claude-opus-5-5', sforzo: 'xhigh' }
  assert.equal(M.etichettaModello(x), 'Claude · Opus 5.5')
  assert.equal(M.etichettaModello(x, true), 'Claude Code · claude-opus-5-5 · effort xhigh')
  // A model or an effort nobody gave is not written at all: no placeholder, no dangling separator.
  assert.equal(M.etichettaModello({ agente: 'Claude Code', modello: '' }), 'Claude')
  assert.equal(M.etichettaModello({ agente: 'Claude Code', modello: '', sforzo: '' }, true), 'Claude Code')
  assert.equal(M.etichettaModello({ agente: 'Claude Code', modello: '', sforzo: 'xhigh' }, true), 'Claude Code · effort xhigh')
  assert.equal(M.etichettaModello({ agente: 'Codex', modello: 'gpt-5-codex', sforzo: '' }, true), 'Codex · gpt-5-codex')
  assert.equal(M.etichettaModello({ agente: '', modello: 'claude-opus-5-5' }), 'Opus 5.5')
  // Nothing known at all: no label, so no empty border, and no tooltip line.
  assert.equal(M.etichettaModello({ agente: '', modello: '' }), '')
  assert.equal(M.suCosa({ agente: '', modello: '' }, null), '')
  // The effort alone shows only in the long form: the short one has no text, so no label.
  assert.equal(M.suCosa({ agente: '', modello: '', sforzo: 'high' }, null), '')
  assert.equal(M.suCosaInfo({ agente: '', modello: '' }, null), '')
  // Preferences from storage: anything that is not a boolean falls back to the default.
  assert.deepEqual(M.prefModelli(undefined), { vedi: true, lunga: false })
  assert.deepEqual(M.prefModelli({ vedi: 'no', lunga: 1 }), { vedi: true, lunga: false })
  assert.deepEqual(M.prefModelli({ vedi: false, lunga: true }), { vedi: false, lunga: true })
  // Text from Orca is escaped.
  assert.ok(!M.suCosa({ agente: '<i>x</i>', modello: '' }, null).includes('<i>'))
})

test('the views show platform and model on cards, bots, children, the queue and tooltips, as the preferences say', async () => {
  const V = await import('../panel/viste.js')
  const q = quadro()
  const viste = (qq: any) => [V.panoramica(qq, NOW, {}), V.coda(qq, NOW, {}), V.flussi(qq, NOW, {}), V.ufficio(qq, NOW, {}), V.ufficio(qq, NOW, { lista: true }), V.ufficio(qq, NOW, { scelto: diTerminale(qq, 'term_demo_rate').chiave })].join('\n')
  const tutto = viste(q)
  // The Office list and the picked agent's card: the short label, the long one in the title.
  assert.ok(tutto.includes('title="Claude Code · claude-opus-5-5">Claude · Opus 5.5</span>'), 'office card')
  assert.ok(tutto.includes('>Codex · gpt-5-codex</span>'), 'codex card')
  // A terminal agent that is not a worker: nobody says its model, so the label is the platform alone.
  assert.ok(tutto.includes('class="su-cosa" title="Claude Code">Claude</span>'), 'unknown model')
  assert.ok(!/not known/i.test(tutto), 'no placeholder anywhere')
  // The avatar tooltip carries the long label.
  assert.ok(/data-info="[^"]*Claude Code · claude-opus-5-5/.test(V.ufficio(q, NOW, {})), 'avatar tooltip')
  // The queue: the item a worker is on says what it runs on.
  assert.ok(V.coda(q, NOW, {}).includes('Claude · Opus 5.5'), 'queue')
  // Hidden: no label anywhere, and no tooltip line.
  const via = viste({ ...q, prefModelli: { vedi: false, lunga: false } })
  assert.ok(!via.includes('su-cosa') && !via.includes('claude-opus-5-5 ·'), 'hidden')
  // Long: the exact id on screen.
  assert.ok(viste({ ...q, prefModelli: { vedi: true, lunga: true } }).includes('>Claude Code · claude-opus-5-5</span>'), 'long')
})

test('the effort of worker-show: launch.effective, with the agent type it belongs to; anything else is not known', () => {
  const c = demoCli(NOW) as Record<string, any>
  assert.deepEqual(leggiSforzo(c['orchestration worker-show --dispatch ctx_demo_9 --full']), { agente: 'claude', sforzo: 'xhigh', conModello: true })
  // A dispatch that reuses a running worker: Orca launches nothing, and names no model and no effort.
  assert.deepEqual(leggiSforzo(c['orchestration worker-show --dispatch ctx_demo_n1 --full']), { agente: 'claude', sforzo: '' })
  const eff = (agent: unknown, effort: unknown, model: unknown = null) => ({ worker: { startOptions: { launch: { requested: { effort: 'max' }, effective: { agent, model, effort } } } } })
  assert.deepEqual(leggiSforzo(eff(' Codex ', 'HIGH')), { agente: 'codex', sforzo: 'high' })
  // A launch with a model and no effort: the agent's default, which the panel does not know.
  assert.deepEqual(leggiSforzo(eff('claude', null, 'claude-opus-5-5')), { agente: 'claude', sforzo: '', conModello: true })
  assert.deepEqual(leggiSforzo(eff('claude', '')), { agente: 'claude', sforzo: '' })
  // Anything that does not read as an agent type and an effort stays out.
  for (const x of [eff('claude', '<b>max</b>'), eff('claude', 'x'.repeat(17)), eff('', 'high'), eff('claude code', 'high'), eff(42, 'high'), null, undefined, {}, { worker: {} }]) assert.equal(leggiSforzo(x), null, JSON.stringify(x))
})

test('an effort joins its worker only for the same agent type; cards, handoffs and the queue carry it', () => {
  const righe = [
    { dispatchId: 'ctx_a', terminal: 't1', terminalState: 'active', agent: 'claude/claude-opus-5-5' },
    { dispatchId: 'ctx_b', terminal: 't2', terminalState: 'active', agent: 'codex/gpt-5-codex' }
  ]
  const m = modelliWorker(righe, { ctx_a: { agente: 'claude', sforzo: 'xhigh' }, ctx_b: { agente: 'claude', sforzo: 'high' } })
  assert.equal(m.perTerminale.get('t1')?.sforzo, 'xhigh')
  // The effort of a Claude worker is not a Codex worker's.
  assert.equal(m.perTerminale.get('t2')?.sforzo, undefined)
  assert.equal(modelliWorker(righe, { toString: { agente: 'claude', sforzo: 'high' } } as any).perTerminale.get('t1')?.sforzo, undefined)
  const q = conSforzi()
  assert.deepEqual(['term_demo_rate', 'term_demo_sync', 'term_demo_notes', 'term_demo_web1'].map((t) => diTerminale(q, t).sforzo || ''), ['xhigh', 'high', 'medium', ''])
  const nova = q.bot.find((b: any) => b.nome === 'Nova')!
  const consegna = nova.item.flatMap((i: any) => i.consegne).find((c: any) => c.stato === 'working')
  assert.equal(consegna.sforzo, 'xhigh')
  const voce = q.coda.voci.find((v: any) => v.bot === 'Nova' && v.stato === 'in_progress')!
  assert.deepEqual(voce.lavora, { agente: 'Claude Code', modello: 'claude-opus-5-5', sforzo: 'xhigh' })
  // Not there yet (the first round): the picture is the same, without the effort.
  assert.equal(diTerminale(quadro(), 'term_demo_rate').sforzo || '', '')
})

test('the state file keeps the last word on the effort; Orca fills it only for the same model', () => {
  const p = parte(sforziDemo())
  const motore = (s: any) => ({ motore: { parte: normaMotore(s, p.bot, HOME), errore: null }, motoreSpento: false })
  const stato = demoState(NOW, 2000) as any
  // The state file says `high` for this session; Orca says `xhigh` for its worker: the file wins.
  assert.equal(diTerminale(conSforzi(motore(stato)), 'term_demo_rate').sforzo, 'high')
  // No effort in the file: the one Orca knows, for the same model written another way (`opus-5-5`, `claude-opus-5-5`).
  stato.progetti[0].agenti[0].sforzo = ''
  assert.equal(diTerminale(conSforzi(motore(stato)), 'term_demo_rate').sforzo, 'xhigh')
  // Another model in the file: the effort Orca gives belongs to another model, and stays out.
  stato.progetti[0].agenti[0].modello = 'sonnet-5-5'
  assert.equal(diTerminale(conSforzi(motore(stato)), 'term_demo_rate').sforzo || '', '')
})

test('the effort shows in the long label, in titles and in tooltips; the short label leaves it out', async () => {
  const V = await import('../panel/viste.js')
  const q = conSforzi()
  const viste = (qq: any) => [V.panoramica(qq, NOW, {}), V.coda(qq, NOW, {}), V.flussi(qq, NOW, {}), V.ufficio(qq, NOW, {}), V.ufficio(qq, NOW, { lista: true }), V.ufficio(qq, NOW, { scelto: diTerminale(qq, 'term_demo_rate').chiave })].join('\n')
  const corta = viste(q)
  assert.ok(corta.includes('title="Claude Code · claude-opus-5-5 · effort xhigh">Claude · Opus 5.5</span>'), 'short label, long title')
  assert.ok(corta.includes('title="Codex · gpt-5-codex · effort high">Codex · gpt-5-codex</span>'), 'codex')
  assert.ok(!/>[^<>]*effort (xhigh|high|medium)<\/span>/.test(corta), 'no effort on screen in the short form')
  assert.ok(/data-info="[^"]*Claude Code · claude-opus-5-5 · effort xhigh/.test(V.ufficio(q, NOW, {})), 'avatar tooltip')
  assert.ok(V.coda(q, NOW, {}).includes('>Claude · Opus 5.5</span>'), 'queue, short')
  const lunga = viste({ ...q, prefModelli: { vedi: true, lunga: true } })
  assert.ok(lunga.includes('>Claude Code · claude-opus-5-5 · effort xhigh</span>'), 'long')
  assert.ok(lunga.includes('>Claude Code · claude-sonnet-5-5 · effort medium</span>'), 'long, sonnet')
  // The long label wraps instead of being cut short: it is chosen to be read. The short one stays on one line.
  assert.ok(lunga.includes('class="su-cosa a-capo"') && !corta.includes('a-capo'), 'wrap')
  // Hidden: no effort anywhere.
  assert.ok(!viste({ ...q, prefModelli: { vedi: false, lunga: true } }).includes('effort xhigh'), 'hidden')
})

test('the preferences is made of sections: in the order given, each in its own box, and one that breaks leaves the others', async () => {
  const P = await import('../panel/prefs.js')
  const html = P.riquadroPrefs([
    { id: 'modelli', disegna: () => '<fieldset>a</fieldset>' },
    {
      id: 'rotta',
      disegna: () => {
        throw new Error('broken')
      }
    },
    { id: 'vuota', disegna: () => '' },
    { id: 'colori"x', disegna: () => '<fieldset>b</fieldset>' }
  ])
  assert.equal(html, '<div class="pref-sezione" data-sezione="modelli"><fieldset>a</fieldset></div><div class="pref-sezione" data-sezione="colori&quot;x"><fieldset>b</fieldset></div>')
  assert.equal(P.riquadroPrefs(undefined), '')
  // The models section, as regia.js mounts it: preferences read from storage, saved and passed on when they change.
  const M = await import('../panel/models.js')
  const salvate: any[] = []
  const passate: any[] = []
  const { sezione, pref } = await M.sezioneModelli({ storage: { get: async () => ({ vedi: true, lunga: true }), set: async (_k: string, v: any) => void salvate.push(v) }, cambiate: (p: any) => passate.push(p) })
  assert.equal(sezione.id, 'modelli')
  assert.deepEqual(pref, { vedi: true, lunga: true })
  assert.ok(P.riquadroPrefs([sezione]).startsWith('<div class="pref-sezione" data-sezione="modelli"><fieldset class="pref">'))
  assert.equal(sezione.cambia({ dataset: { pref: 'forma' }, value: 'corta' }), true)
  assert.deepEqual([salvate, passate], [[{ vedi: true, lunga: false }], [{ vedi: true, lunga: false }]])
  // An input that is not one of its own: nothing changes, nothing is redrawn.
  assert.equal(sezione.cambia({ dataset: {} }), false)
  // Storage that does not answer: the defaults, and the section still works.
  const rotto = await M.sezioneModelli({ storage: { get: async () => Promise.reject(new Error('no')), set: () => Promise.reject(new Error('no')) }, cambiate: () => {} })
  assert.deepEqual(rotto.pref, M.PREF_MODELLI)
  assert.equal(rotto.sezione.cambia({ dataset: { pref: 'vedi' }, checked: false }), true)
  // A choice that cannot be saved goes back to the last one saved, and says so.
  let guasto = false
  const dette: string[] = [], viste: any[] = []
  const m = await M.sezioneModelli({ storage: { get: async () => null, set: async () => { if (guasto) throw new Error('disk full') } }, cambiate: (p: any, daFuori?: boolean) => viste.push([p.vedi, p.lunga, Boolean(daFuori)]), fallita: (x: string) => dette.push(x) })
  const attesa = () => new Promise((r) => setTimeout(r, 5))
  m.sezione.cambia({ dataset: { pref: 'forma' }, value: 'lunga' })
  await attesa()
  guasto = true
  m.sezione.cambia({ dataset: { pref: 'vedi' }, checked: false })
  await attesa()
  assert.deepEqual(viste, [[true, true, false], [false, true, false], [true, true, true]])
  assert.deepEqual(dette, ['disk full'])
  assert.ok(/value="lunga" checked/.test(m.sezione.disegna()) && /role="switch" checked/.test(m.sezione.disegna()))
})

test('a dispatch that reuses a running worker has the effort the worker was started with, on the same terminal only', () => {
  // As worker-list gives them: the most recent first. `ctx_3` reuses the worker `ctx_1` started on `t1`.
  const riga = (dispatchId: string, terminal: string, agent = 'claude/claude-opus-5-5') => ({ dispatchId, terminal, terminalState: 'active', agent })
  const lanciato = (sforzo: string) => ({ agente: 'claude', sforzo, conModello: true as const })
  const riuso = { agente: 'claude', sforzo: '' }
  const sforzo = (righe: any[], sforzi: Record<string, any>) => righe.map((r) => modelliWorker(righe, sforzi).perConsegna.get(r.dispatchId)?.sforzo ?? '')
  // Inherited, also through more than one reuse, and also before the reuse's own answer has come.
  assert.deepEqual(sforzo([riga('ctx_3', 't1'), riga('ctx_2', 't1'), riga('ctx_1', 't1')], { ctx_1: lanciato('xhigh'), ctx_2: riuso }), ['xhigh', 'xhigh', 'xhigh'])
  // Its own effort wins.
  assert.deepEqual(sforzo([riga('ctx_2', 't1'), riga('ctx_1', 't1')], { ctx_1: lanciato('xhigh'), ctx_2: { agente: 'claude', sforzo: 'low' } }), ['low', 'xhigh'])
  // Another terminal is another agent.
  assert.deepEqual(sforzo([riga('ctx_2', 't2'), riga('ctx_1', 't1')], { ctx_1: lanciato('xhigh'), ctx_2: riuso }), ['', 'xhigh'])
  // Another model or another agent type on that terminal: not the same session.
  assert.deepEqual(sforzo([riga('ctx_2', 't1', 'claude/claude-sonnet-5-5'), riga('ctx_1', 't1')], { ctx_1: lanciato('xhigh'), ctx_2: riuso }), ['', 'xhigh'])
  assert.deepEqual(sforzo([riga('ctx_2', 't1', 'codex/gpt-5-codex'), riga('ctx_1', 't1')], { ctx_1: lanciato('xhigh'), ctx_2: { agente: 'codex', sforzo: '' } }), ['', 'xhigh'])
  // A real launch with a model and the default effort: not known, and those after it do not get the older one either.
  assert.deepEqual(sforzo([riga('ctx_3', 't1'), riga('ctx_2', 't1'), riga('ctx_1', 't1')], { ctx_1: lanciato('xhigh'), ctx_2: { agente: 'claude', sforzo: '', conModello: true }, ctx_3: riuso }), ['', '', 'xhigh'])
  // A first launch with defaults: nothing to inherit.
  assert.deepEqual(sforzo([riga('ctx_2', 't1'), riga('ctx_1', 't1')], { ctx_1: riuso, ctx_2: riuso }), ['', ''])
  // The card of that terminal and the queue say the same: the demo's `n1` reuses the worker `9` started with xhigh.
  const q = conSforzi()
  assert.equal(diTerminale(q, 'term_demo_rate').sforzo, 'xhigh')
  assert.equal(diTerminale(q, 'term_demo_sync').sforzo, 'high')
})

test('every script of the panel parses as a module: two features that pick the same top-level name fail here, not in the panel', () => {
  // `regia.js` is a module the tests never import (it needs a page), so a name declared twice at its top level (0.9.3's
  // `modelli` template cache next to this feature's section) would only show as an empty panel. `node --check` reads it.
  const cartella = new URL('../panel/', import.meta.url)
  const file = readdirSync(cartella).filter((f) => f.endsWith('.js'))
  assert.ok(file.includes('regia.js') && file.includes('models.js'), file.join(', '))
  for (const f of file) {
    const r = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: readFileSync(new URL(f, cartella), 'utf8'), encoding: 'utf8' })
    assert.equal(r.status, 0, `${f}: ${r.stderr}`)
  }
})
