// I tre campi in più delle righe della vista «Chats», spenti finché non si accendono nel riquadro «[ prefs ]»: il modello
// su cui gira una chat, i token che ha usato, e l'anteprima del testo (che viene dalla CLI, in src/chat.ts). Qui: la preferenza, l'abbinamento con la cronologia delle sessioni di Orca
// (`agent.listSessions` dell'API dei plugin), e il modello che nomina la trascrizione di Claude Code.
//
// L'abbinamento per scheda e titolo, e il modello preso dal fondo della trascrizione, vengono da Mission Control 0.2.0 di
// Junior Sartori (licenza MIT, in NOTICE.md).
import { stessoPercorso, type Dipendenze } from './fonti'

/** La chiave della preferenza nello storage: la scrive il pannello (panel/chat.js), il worker la legge soltanto. */
export const CHIAVE_CAMPI = 'chat.campi'
export type CampiChat = { modello: boolean; token: boolean; anteprima: boolean }
/** Quello che c'è nello storage: solo un sì esplicito accende un campo. */
export const campiDa = (x: any): CampiChat => ({ modello: x?.modello === true, token: x?.token === true, anteprima: x?.anteprima === true })

/** Una sessione della cronologia di Orca, per quanto serve qui. */
export type Sessione = { id: string; agente: string; titolo: string; scheda: string; quando: number; gira: boolean; token: number }
/** Quante sessioni si chiedono (le più nuove), e per quanto vale la risposta. */
export const MASSIMO_SESSIONI = 200
export const SESSIONI_VALGONO_MS = 30_000

const numero = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : 0)
/** Le righe buone di `agent.listSessions`: senza una scheda o un titolo non si abbinano a niente. */
export function normaSessioni(risposta: any): Sessione[] {
  const righe: any[] = Array.isArray(risposta?.sessions) ? risposta.sessions : []
  return righe
    .filter((s) => typeof s?.sessionId === 'string' && typeof s.workspaceId === 'string' && s.workspaceId && typeof s.title === 'string' && s.title.trim())
    .map((s) => ({ id: s.sessionId, agente: String(s.agent ?? ''), titolo: s.title.trim(), scheda: s.workspaceId, quando: numero(s.updatedAt), gira: s.running === true, token: numero(s.totalTokens) }))
}

/**
 * La sessione di una chat: stessa scheda e stesso titolo, perché la cronologia non dice l'id della chat. Tra più d'una,
 * quella che gira, poi la più nuova. Null: nessuna, e allora non si scrive niente.
 */
export function sessioneDi(sessioni: Sessione[], schede: string[], titoli: unknown[]): Sessione | null {
  const nomi = titoli.filter((t): t is string => typeof t === 'string').map((t) => t.trim()).filter(Boolean)
  let migliore: Sessione | null = null
  for (const s of sessioni) {
    if (!schede.includes(s.scheda) || !nomi.includes(s.titolo)) continue
    if (!migliore || Number(s.gira) > Number(migliore.gira) || (s.gira === migliore.gira && s.quando > migliore.quando)) migliore = s
  }
  return migliore
}

/** Le trascrizioni di Claude Code: una cartella per progetto, un file `<sessione>.jsonl` per sessione. */
export const TRASCRIZIONI = '.claude/projects'
/** Di una trascrizione si legge solo il fondo. */
export const FONDO_BYTE = 256 * 1024
/** Dopo quanto si ricerca una trascrizione che non c'era. */
const RICERCA_MS = 60_000
const ID_SESSIONE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ID_MODELLO = /^[A-Za-z0-9][A-Za-z0-9._:/@[\]+-]{0,79}$/

/**
 * L'ultimo modello con cui Claude ha risposto, dal fondo di una trascrizione: il campo `message.model` dell'ultima riga di
 * una risposta della chat (non di un sotto-agente). Una riga tagliata o che non si legge si salta. Vuoto: non lo dice.
 */
export function ultimoModello(testo: string): string {
  const righe = testo.split('\n')
  for (let i = righe.length - 1; i >= 0; i--) {
    if (!righe[i].includes('"model"')) continue
    try {
      const r = JSON.parse(righe[i])
      const m = r?.type === 'assistant' && r.isSidechain !== true ? r.message?.model : ''
      if (typeof m === 'string' && ID_MODELLO.test(m)) return m
    } catch {
      // La prima riga del fondo è quasi sempre tagliata.
    }
  }
  return ''
}

/** Per sessione: dov'è la trascrizione (vuoto: non c'è), quando la si è cercata, com'era l'ultima volta e cosa diceva. */
export type MemoriaModelli = Map<string, { percorso: string; cercata: number; modificato: number; modello: string }>

/**
 * Quando è cambiata una trascrizione. Lancia se il file, o la cartella del suo progetto, è un collegamento simbolico: si
 * leggono solo file che stanno davvero lì. La radice invece può esserlo: c'è chi tiene `~/.claude` altrove.
 */
async function modificata(dip: Dipendenze, percorso: string): Promise<number> {
  const radice = `${dip.casa}/${TRASCRIZIONI}`
  const { file, modificato } = await dip.stato(percorso)
  if (!file || !stessoPercorso(await dip.vero(percorso), (await dip.vero(radice)) + percorso.slice(radice.length))) throw new Error('not a regular file')
  return modificato
}

/** Il modello di una sessione di Claude Code. Un file che non è cambiato non si rilegge. Non lancia mai errori: vuoto se non si sa. */
export async function leggiModello(dip: Dipendenze, mem: MemoriaModelli, sessione: string): Promise<string> {
  if (!ID_SESSIONE.test(sessione)) return ''
  let sua = mem.get(sessione)
  if (!sua?.percorso) {
    if (sua && dip.adesso() - sua.cercata < RICERCA_MS) return ''
    sua = { percorso: '', cercata: dip.adesso(), modificato: 0, modello: '' }
    mem.set(sessione, sua)
    const radice = `${dip.casa}/${TRASCRIZIONI}`
    for (const cartella of await dip.elenca(radice).catch(() => [])) {
      const percorso = `${radice}/${cartella}/${sessione}.jsonl`
      if ((await modificata(dip, percorso).catch(() => null)) === null) continue
      sua.percorso = percorso
      break
    }
    if (!sua.percorso) return ''
  }
  try {
    const modificato = await modificata(dip, sua.percorso)
    if (modificato !== sua.modificato) {
      // Un turno lungo può riempire il fondo di soli risultati: allora vale il modello di prima.
      sua.modello = ultimoModello(await dip.leggiFondo(sua.percorso, FONDO_BYTE)) || sua.modello
      sua.modificato = modificato
    }
  } catch {
    mem.delete(sessione)
    return ''
  }
  return sua.modello
}
