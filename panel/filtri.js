// I filtri e le schede interne che il pannello ritrova (0.13.2): che cosa si salva di `scelte` (regia.js) e che cosa si
// accetta quando si rilegge. Una chiave per vista, nello storage del plugin. I due menu della board e la sua colonna
// «Done» hanno già la loro chiave dalla 0.12.0 (`daRicordare` e `ricordate` in board.js).
//
// Quello che si salva è JSON com'è, mai un `undefined`: Orca lo rifiuta. Quello che si rilegge vale solo se è una delle
// scelte che il pannello conosce: il resto è «all». Un bot, un progetto o un fornitore che adesso non c'è resta scelto ma
// non filtra (o, nell'Office, la pagina lo dice): lo decide chi disegna, sul quadro di quel momento.
// Non si salvano le righe aperte, le conferme a metà e i menu aperti: valgono per quello che si stava guardando.
import { FILTRI_CORSIE, FORNITORI, SCHEDE_FILA, STATI_UFFICIO, TIPI } from './viste.js'
import { COLONNE } from './board.js'

const traQueste = (x, ammesse) => (typeof x === 'string' && ammesse.includes(x) ? x : '')
/** Un id o un nome che viene da Orca: solo un testo corto. */
const testo = (x) => (typeof x === 'string' && x.length <= 120 ? x : '')
const oggetto = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})

/** Per ogni chiave: `daSalvare` prende da `scelte` quello che si scrive; `lette` dà quello che lo storage rimette in `scelte`. */
export const RICORDATI = {
  // L'Office: lo stato (com'è nel quadro) e il fornitore.
  'ufficio.filtro': {
    daSalvare: (s) => ({ stato: s.stato || '', fornitore: s.fornitore || '' }),
    lette: (x) => ({ stato: traQueste(oggetto(x).stato, STATI_UFFICIO), fornitore: traQueste(oggetto(x).fornitore, FORNITORI.map(([id]) => id)) })
  },
  // Flows: il tipo di messaggio.
  'flussi.tipo': {
    daSalvare: (s) => s.tipo || '',
    lette: (x) => ({ tipo: traQueste(x, Object.keys(TIPI)) })
  },
  // La Queue: la scheda aperta (a pannello stretto, la colonna della board) e il bot scelto nella striscia, che la fila e la
  // board hanno in comune; il filtro e il progetto delle corsie. `progetto`: null sono tutti, '' è la corsia senza progetto.
  'coda.filtri': {
    daSalvare: (s) => ({ scheda: s.scheda || SCHEDE_FILA[0], bot: s.botFila || '', filtro: s.filtro || '', progetto: typeof s.progetto === 'string' ? s.progetto : null }),
    lette: (x) => {
      const c = oggetto(x)
      return { scheda: traQueste(c.scheda, COLONNE) || SCHEDE_FILA[0], botFila: testo(c.bot), filtro: traQueste(c.filtro, FILTRI_CORSIE), progetto: typeof c.progetto === 'string' && c.progetto.length <= 120 ? c.progetto : undefined }
    }
  }
}
/** Il testo con cui si confronta una scelta con quella salvata: uguale vuol dire che non c'è niente da scrivere. */
export const impronta = (chiave, scelte) => JSON.stringify(RICORDATI[chiave].daSalvare(scelte))
