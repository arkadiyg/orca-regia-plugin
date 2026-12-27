// La precedenza nella fila unica: la priorità che si mostra, la fascia in cui una voce compare, i motivi e i
// doppioni. Funzioni pure: niente letture, niente orologio se non quello che arriva. Le usa `norma.ts` per comporre
// la fila; il pannello disegna e basta.
//
// La priorità mostrata è, nell'ordine: quella scelta da chi usa il pannello; altrimenti quella che il bot ha scritto
// nel titolo; altrimenti nessuna (null), mai una inventata. La fascia è la più urgente che vale:
//   0 «today and tomorrow»  P0, o una scadenza passata, di oggi o di domani
//   1 «within 3 days»       P1, o una scadenza entro 3 giorni, o almeno un worker collegato fermo su una domanda
//   2 «this week»           P2, o una scadenza entro 7 giorni, o un agente fermo in un terminale
//   3 «when you can»        il resto
// La scelta di chi usa il pannello vince su tutto: con P3 la voce va in fondo anche se scade domani, e i motivi lo
// dicono. I motivi sono solo calcolati: scadenza, worker fermi, attesa, scelta fatta a mano.

export type Fascia = 0 | 1 | 2 | 3
/**
 * `scaduta`: `n` ms di ritardo. `scadenza`: `n` ms che mancano. `ferma`: `n` worker collegati fermi su una domanda.
 * `attesa`: `n` ms d'attesa, da 24 ore in su. `tua`: la priorità `n` scelta nel pannello.
 */
export type Motivo = { chiave: 'scaduta' | 'scadenza' | 'ferma' | 'attesa' | 'tua'; n: number }
export type DaOrdinare = {
  /** La priorità scelta nel pannello. Null: nessuna. */
  tua: 0 | 1 | 2 | 3 | null
  /** Quella scritta dal bot nel titolo. Null: il titolo non ne ha. */
  titolo: 0 | 1 | 2 | 3 | null
  /** La scadenza (ms), solo dal formato con la sveglia. Null: non c'è. */
  scadenza: number | null
  /** Da quando la domanda aspetta (ms). Null: non si sa. */
  aspettaDa: number | null
  /** Quanti worker collegati all'item sono fermi su una domanda. */
  agentiFermi: number
  /** È un agente fermo in un terminale, senza item. */
  agente: boolean
  numero: number
}
export type Precedenza = { p: 0 | 1 | 2 | 3 | null; fascia: Fascia; motivi: Motivo[] }

const GIORNO_MS = 86_400_000
/** Un'attesa è un motivo da qui in su. */
export const ATTESA_LUNGA_MS = GIORNO_MS

const numero = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null)
const priorita = (x: unknown): 0 | 1 | 2 | 3 | null => (x === 0 || x === 1 || x === 2 || x === 3 ? x : null)

/**
 * Quanti giorni di calendario da `adesso` a `quando`, nell'ora del posto: 0 oggi, 1 domani, negativo ieri e prima.
 * Si contano le mezzanotti, non le 24 ore: il giorno in cui cambia l'ora legale ne dura 23 o 25.
 */
export function giorniDiCalendario(quando: number, adesso: number): number {
  const a = new Date(quando), b = new Date(adesso)
  return Math.round((new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime() - new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime()) / GIORNO_MS)
}

export function precedenza(v: DaOrdinare, adesso: number): Precedenza {
  const ora = numero(adesso)
  const tua = priorita(v.tua), titolo = priorita(v.titolo)
  const scadenza = ora === null ? null : numero(v.scadenza)
  const aspettaDa = ora === null ? null : numero(v.aspettaDa)
  const fermi = Math.max(0, Math.floor(numero(v.agentiFermi) ?? 0))
  const giorni = scadenza === null || ora === null ? null : giorniDiCalendario(scadenza, ora)

  const motivi: Motivo[] = []
  if (scadenza !== null && ora !== null) motivi.push(scadenza < ora ? { chiave: 'scaduta', n: ora - scadenza } : { chiave: 'scadenza', n: scadenza - ora })
  if (fermi > 0) motivi.push({ chiave: 'ferma', n: fermi })
  if (aspettaDa !== null && ora !== null && ora - aspettaDa >= ATTESA_LUNGA_MS) motivi.push({ chiave: 'attesa', n: ora - aspettaDa })
  if (tua !== null) motivi.push({ chiave: 'tua', n: tua })

  let fascia: Fascia = 3
  if (tua !== null) fascia = tua
  else if (titolo === 0 || (giorni !== null && giorni <= 1)) fascia = 0
  else if (titolo === 1 || (giorni !== null && giorni <= 3) || fermi > 0) fascia = 1
  else if (titolo === 2 || (giorni !== null && giorni <= 7) || v.agente === true) fascia = 2
  return { p: tua ?? titolo, fascia, motivi }
}

const oInfinito = (x: unknown): number => numero(x) ?? Infinity

/**
 * L'ordine nella fila: prima la fascia; dentro la fascia la scadenza più vicina, più worker fermi, chi ha una priorità
 * (scelta nel pannello o scritta nel titolo) prima di chi non ce l'ha, la domanda più recente, il numero più alto.
 * Chi aspetta da più tempo chiude la fila: quanto aspetta resta scritto sulla riga (il motivo `attesa`).
 */
export function confronta(a: DaOrdinare, b: DaOrdinare, adesso: number): number {
  // Infinity - Infinity è NaN, e un NaN in un ordinamento lo rompe: si confronta, non si sottrae.
  const cmp = (x: number, y: number): number => (x === y ? 0 : x < y ? -1 : 1)
  const senza = (v: DaOrdinare): number => (priorita(v.tua) ?? priorita(v.titolo)) === null ? 1 : 0
  // La più recente per prima; chi non si sa da quando aspetta va in fondo.
  const recente = (v: DaOrdinare): number => numero(v.aspettaDa) ?? -Infinity
  return (
    precedenza(a, adesso).fascia - precedenza(b, adesso).fascia ||
    cmp(oInfinito(a.scadenza), oInfinito(b.scadenza)) ||
    cmp(numero(b.agentiFermi) ?? 0, numero(a.agentiFermi) ?? 0) ||
    cmp(senza(a), senza(b)) ||
    cmp(recente(b), recente(a)) ||
    cmp(numero(b.numero) ?? 0, numero(a.numero) ?? 0)
  )
}

/** Un testo senza maiuscole, accenti, spazi e punteggiatura: due modi di scrivere la stessa cosa diventano uguali. */
export const testoLiscio = (t: unknown): string => String(t ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
/** Sotto questa lunghezza un testo liscio non lega niente: «ok» e «sì» sono uguali per caso. */
const TESTO_MINIMO = 6

/**
 * Le voci che dicono la stessa cosa: stessa PR collegata, stesso titolo o stessa domanda (lisci). Per ogni uid che ne
 * ha, gli altri, nell'ordine in cui arrivano. Chi non ne ha non c'è. Segnala e basta: gli item restano quelli che sono.
 */
export function doppioni(voci: { uid: string; testo: string; domanda?: string; pr: string[] }[]): Record<string, string[]> {
  const gruppi = new Map<string, string[]>()
  const metti = (chiave: string, uid: string): void => {
    const g = gruppi.get(chiave) ?? []
    if (!g.includes(uid)) g.push(uid)
    gruppi.set(chiave, g)
  }
  for (const v of voci) {
    for (const pr of v.pr ?? []) if (pr) metti('pr\n' + pr, v.uid)
    const titolo = testoLiscio(v.testo), domanda = testoLiscio(v.domanda)
    if (titolo.length >= TESTO_MINIMO) metti('t\n' + titolo, v.uid)
    if (domanda.length >= TESTO_MINIMO) metti('d\n' + domanda, v.uid)
  }
  const altri = new Map<string, Set<string>>()
  for (const g of gruppi.values()) {
    if (g.length < 2) continue
    for (const uid of g) {
      const s = altri.get(uid) ?? new Set<string>()
      for (const x of g) if (x !== uid) s.add(x)
      altri.set(uid, s)
    }
  }
  const fuori: Record<string, string[]> = {}
  for (const v of voci) {
    const s = altri.get(v.uid)
    if (s?.size && !fuori[v.uid]) fuori[v.uid] = voci.map((x) => x.uid).filter((uid, i, tutti) => s.has(uid) && tutti.indexOf(uid) === i)
  }
  return fuori
}
