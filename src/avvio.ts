// The guided start (0.12.1): the “Set up Regia” list, the one-time confirmation before the first choice is sent, the
// one-line hint of each view and the single “what's new” line for whoever updates. Pure: no Node and no Orca in here.
//
// What the list shows is read from the real state at every round: a step is done when the thing is true in Regia
// (a bot holds the queue, a bot receives the choices, a paired server is read, Orca's groups are followed) or when
// the person said “keep it as it is”, which is an answer too. Nothing here decides anything: the worker changes a
// setting or the storage only on a request that starts from a click.
import type { Avvio, Bot, Messaggio, PropostaCoordinatore, Team, VoceAvvio } from './protocol'

/** Where the guided start remembers what was closed, hidden and answered: the plugin's storage, and nowhere else. */
export const CHIAVE_AVVIO = 'avvio'

/** The steps that can be answered with “keep it as it is”. */
const DETTE = ['coordinatore', 'scelte', 'server', 'gruppi'] as const
export type VoceDetta = (typeof DETTE)[number]

/**
 * What is saved. `da`: a new install or an update from a version that had no guided start (decided once, from the
 * storage). `nascosta`: the list is hidden. `finita`: every step was done and the list was closed. `detto`: the steps
 * answered with “keep it as it is”. `primoInvio`: the confirmation before the first send was seen. `cenni`: the views
 * whose hint was closed (`*`: all of them). `novita`: the “what's new” line was closed.
 */
export type AvvioSalvato = {
  da: 'nuova' | 'aggiornamento'
  nascosta?: true
  finita?: true
  detto?: Partial<Record<VoceDetta, true>>
  primoInvio?: true
  cenni?: string[]
  novita?: true
}

/** A view id as the panel names it, or `*`. */
const VISTA = /^(\*|[a-z]{1,24})$/

/** From the storage to what the code uses: unknown fields are dropped, and anything that is not ours is null. */
export function avvioSalvatoDa(x: unknown): AvvioSalvato | null {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null
  const g = x as Record<string, unknown>
  if (g.da !== 'nuova' && g.da !== 'aggiornamento') return null
  const fuori: AvvioSalvato = { da: g.da }
  if (g.nascosta === true) fuori.nascosta = true
  if (g.finita === true) fuori.finita = true
  if (g.detto && typeof g.detto === 'object') {
    const detto: Partial<Record<VoceDetta, true>> = {}
    for (const v of DETTE) if ((g.detto as Record<string, unknown>)[v] === true) detto[v] = true
    if (Object.keys(detto).length) fuori.detto = detto
  }
  if (g.primoInvio === true) fuori.primoInvio = true
  if (Array.isArray(g.cenni)) {
    const cenni = [...new Set(g.cenni.filter((c): c is string => typeof c === 'string' && VISTA.test(c)))].slice(0, 20)
    if (cenni.length) fuori.cenni = cenni
  }
  if (g.novita === true) fuori.novita = true
  return fuori
}

/**
 * The keys the panel writes since 0.13.1 (the last view, the Office as a map or a list) and since 0.13.2 (the filters of
 * the Office, of Flows and of the Queue, with its open tab): no earlier version had them, so they never say that someone
 * was already using Regia. A new install writes them at the first click on a view or on a filter.
 */
const NATE_CON_LA_VISTA: readonly string[] = ['vista', 'ufficio.modo', 'ufficio.filtro', 'flussi.tipo', 'coda.filtri']

/**
 * Who arrives, from the keys of the plugin's storage the first time this version runs: with nothing in it, it is a
 * new install; with anything in it (a language, the rows seen, the notifications given) someone was already using Regia.
 */
export const comeArriva = (chiavi: readonly string[]): 'nuova' | 'aggiornamento' => (chiavi.some((k) => k !== CHIAVE_AVVIO && !NATE_CON_LA_VISTA.includes(k)) ? 'aggiornamento' : 'nuova')

/** What is saved the first time. Whoever updates starts with the list hidden and every hint closed. */
export const avvioIniziale = (da: 'nuova' | 'aggiornamento'): AvvioSalvato => (da === 'nuova' ? { da } : { da, nascosta: true, cenni: ['*'] })

/** The real state the list is read from. */
export type StatoPerAvvio = {
  /** How many bots Orca lists, and on how many computers they are read. */
  bot: number
  computer: number
  /** The name of the bot that holds the queue, if the setting names one of Orca's bots. */
  coordinatore: string | null
  /** The “Send choices to” menu exists, and a bot is picked in it. */
  menuScelte: boolean
  invio: boolean
  /** The paired servers Orca names (null: none, or no “Paired servers” menu), and whether one is read. */
  server: string[] | null
  serverLetti: boolean
  /** “Follow Orca's groups” (null: no switch). */
  gruppi: boolean | null
  /** A choice was already sent from here. */
  inviate: boolean
  /** Orca's CLI answered in full the last time it was read: without it there is not enough to suggest who coordinates. */
  letta: boolean
}

/** The guided start as the panel gets it. `proposta`: the bot Regia suggests as the one that coordinates, shown only while no bot holds the queue. */
export function avvioDi(s: StatoPerAvvio, salvato: AvvioSalvato, proposta: PropostaCoordinatore | null = null): Avvio {
  const detto = salvato.detto ?? {}
  const voci: VoceAvvio[] = []
  if (s.bot > 0) {
    voci.push({ id: 'bot', fatta: true })
    if (s.bot > 1) voci.push({ id: 'coordinatore', fatta: Boolean(s.coordinatore) || detto.coordinatore === true })
    if (s.menuScelte) voci.push({ id: 'scelte', fatta: s.invio || detto.scelte === true })
    if (s.server?.length) voci.push({ id: 'server', fatta: s.serverLetti || detto.server === true })
    if (s.bot > 1 && s.gruppi !== null) voci.push({ id: 'gruppi', fatta: s.gruppi || detto.gruppi === true })
  }
  return {
    lista: voci.length > 0 && !salvato.nascosta && !salvato.finita,
    nuova: salvato.da === 'nuova',
    voci,
    bot: s.bot,
    computer: s.computer,
    coordinatore: s.coordinatore,
    ...(proposta && !s.coordinatore && s.bot > 1 ? { proposta } : {}),
    ...(s.server?.length ? { server: s.server } : {}),
    letta: s.letta,
    conferma: s.menuScelte && !salvato.primoInvio && !s.inviate,
    cenni: salvato.cenni ?? [],
    novita: salvato.da === 'aggiornamento' && !salvato.novita
  }
}

/** Without the keys that are empty, so what is saved stays small and two equal states are written the same way. */
function pulito(a: AvvioSalvato): AvvioSalvato {
  const fuori = avvioSalvatoDa(a)
  return fuori ?? { da: a.da }
}

/**
 * What a request of the panel changes in what is saved: `nascondi` and `mostra` (the list), `finita` (closed once
 * every step is done), `detto` (a step answered with “keep it as it is”), `cenno` (a hint closed), `cenni` (show the
 * hints again), `novita` (the “what's new” line closed), `primoInvio` (the confirmation was seen). Null: not one of these.
 */
export function applicaAvvio(salvato: AvvioSalvato, chiesta: unknown): AvvioSalvato | null {
  if (!chiesta || typeof chiesta !== 'object') return null
  const { fa, voce, vista } = chiesta as Record<string, unknown>
  const s = { ...salvato }
  if (fa === 'nascondi') s.nascosta = true
  else if (fa === 'mostra') {
    delete s.nascosta
    delete s.finita
  } else if (fa === 'finita') s.finita = true
  else if (fa === 'detto') {
    if (!DETTE.includes(voce as VoceDetta)) return null
    s.detto = { ...s.detto, [voce as VoceDetta]: true }
  } else if (fa === 'cenno') {
    if (typeof vista !== 'string' || vista === '*' || !VISTA.test(vista)) return null
    s.cenni = [...new Set([...(s.cenni ?? []), vista])]
  } else if (fa === 'cenni') delete s.cenni
  else if (fa === 'novita') s.novita = true
  else if (fa === 'primoInvio') s.primoInvio = true
  else return null
  return pulito(s)
}

const GIORNO_MS = 86_400_000
/** Messages older than this say nothing about who coordinates now: they are not counted. */
export const PROPOSTA_GIORNI = 30

/**
 * The bot Regia suggests as the one that coordinates the others, with the reason, or null. It only suggests: the
 * setting changes when the person clicks.
 *
 * First the lead the person picked for the group pinned in Orca's sidebar, if the teams are Orca's groups (they are
 * read only with “Follow Orca's groups” on) and the pinned groups agree on one lead. Then the bot that wrote to the
 * most other bots, in the messages already read for Flows and not older than `PROPOSTA_GIORNI` days: at least two, and
 * strictly more than any other bot (never on a tie). The reason carries the real numbers and how far back those
 * messages go, in days rounded up. A paused bot is never suggested.
 *
 * `letta`: Orca's CLI answered in full the last time it was read. Without it there is not enough to suggest anything.
 */
export function proponiCoordinatore(x: { bot: Bot[]; messaggi: Messaggio[]; team: Team[]; adesso: number; letta: boolean }): PropostaCoordinatore | null {
  if (!x.letta) return null
  const veri = x.bot.filter((b) => !b.soloMotore)
  if (veri.length < 2) return null
  // Chi è in pausa non si propone: resta tra i bot, perché i messaggi scritti a lui contano per chi li ha scritti.
  const perId = new Map(veri.filter((b) => !b.inPausa).map((b) => [b.id.toLowerCase(), b]))
  const fissati = x.team.filter((t) => t.origine === 'orca' && t.fissato && t.leadScelto && t.lead && perId.has(t.lead.toLowerCase()))
  const lead = new Set(fissati.map((t) => (t.lead as string).toLowerCase()))
  if (lead.size === 1) {
    const b = perId.get([...lead][0]) as Bot
    return { id: b.id, nome: b.nome, motivo: { da: 'lead', gruppo: fissati[0].nome } }
  }
  // I messaggi portano i nomi, non gli id: un nome che hanno due bot non dice chi ha scritto, e non conta.
  const perNome = new Map<string, Bot | null>()
  for (const b of veri) perNome.set(b.nome, perNome.has(b.nome) ? null : b)
  const scritti = new Map<string, Set<string>>()
  let piuVecchio: number | null = null
  for (const m of x.messaggi) {
    if (m.da.ruolo !== 'bot' || m.a.ruolo !== 'bot') continue
    const da = perNome.get(m.da.nome), a = perNome.get(m.a.nome)
    if (!da || !a || da.id === a.id || da.inPausa) continue
    // Un messaggio troppo vecchio, o senza data, non dice chi coordina adesso.
    if (typeof m.quando !== 'number' || !Number.isFinite(m.quando) || m.quando > x.adesso || x.adesso - m.quando > PROPOSTA_GIORNI * GIORNO_MS) continue
    scritti.set(da.id, (scritti.get(da.id) ?? new Set()).add(a.id))
    piuVecchio = piuVecchio === null ? m.quando : Math.min(piuVecchio, m.quando)
  }
  const classifica = [...scritti].map(([id, a]) => ({ id, a: a.size })).sort((p, q) => q.a - p.a)
  const [primo, secondo] = classifica
  if (!primo || primo.a < 2 || (secondo && secondo.a === primo.a)) return null
  const b = perId.get(primo.id.toLowerCase()) as Bot
  return { id: b.id, nome: b.nome, motivo: { da: 'messaggi', a: primo.a, altri: secondo ? secondo.a : 0, giorni: piuVecchio === null ? null : Math.max(1, Math.ceil((x.adesso - piuVecchio) / GIORNO_MS)) } }
}

/**
 * What goes in the “Bot that holds the queue” setting for the bot with that id: its name, which is what a person
 * reads there; its id when the name would not find it again (two bots with that name, a name with no letter or
 * digit, a name longer than the setting takes). Null: not one of the bots.
 */
export function valoreCodaBot(bot: Bot[], id: string): string | null {
  const b = bot.find((x) => x.id.toLowerCase() === String(id).toLowerCase())
  if (!b) return null
  const liscio = (t: string): string => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  const suo = liscio(b.nome)
  const unico = suo !== '' && b.nome.trim().length <= 80 && bot.filter((x) => liscio(x.nome) === suo || x.id.toLowerCase() === suo).length === 1
  return unico ? b.nome.trim() : b.id
}
