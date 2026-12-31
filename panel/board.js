// La Queue come board (0.12.0): le stesse righe della fila unica, in colonne per stato dell'item in Orca
// (Needs you, In progress, Waiting, Planned, e Done chiusa di default), ogni colonna divisa nelle quattro fasce
// d'urgenza della coda. Le colonne si leggono soltanto: lo stato di un item è del bot. Su e giù una carta si trascina
// da una fascia all'altra: è la priorità scelta nel pannello, quella del menu P.
//
// Qui c'è solo HTML: dal quadro (e da quello che si è scelto nel pannello) alla pagina. Le righe, la foto, il segno P
// col suo menu, i motivi e la domanda coi suoi tasti sono quelli della fila (viste.js): la board non ne ha di suoi, e un
// clic fa quello che fa nella lista. Niente parte da qui.
//
// «Ask the bot» (0.12.2): dove è acceso, tre mosse tra colonne si possono chiedere al bot che ha l'item (Planned →
// In progress, Waiting → In progress, In progress → Planned), trascinando o con un tasto sulla carta. La carta mostra
// il messaggio intero e chiede conferma; dopo, resta dov'è con «asked … · not moved yet» finché il bot non cambia lo
// stato. Da spento la board è quella della 0.12.0.
import { EDIZIONE } from './edizione.js'
import { T } from './testi.js'
import { suCosa } from './models.js'
import { apri, barraDelQuadro, botScelte, durata, e, esitiDi, esitiDomanda, fotoAgente, fotoFila, fraseFissa, giornoOra, menuP, motiviFila, nomeBreve, nomeServer, oraDi, quesitiDi, righeFila, rispostaRiga, segnoP, prAperta, serverScritto, titoloDi, vecchioSu, versoChat } from './viste.js'

/** Le colonne, nell'ordine in cui si leggono. Le prime quattro sono le schede della fila; `fatti` c'è solo qui. */
export const COLONNE = ['tu', 'corso', 'attesa', 'previsti', 'fatti']
const APERTE = COLONNE.slice(0, 4)
/** Quante carte di «Needs you» mostrano la domanda coi tasti: le altre sono compatte e si aprono con un clic. */
export const DECIDI_ADESSO = 5
/** Quante carte di «In progress», «Waiting» e «Planned» si leggono intere: le altre sono una riga (foto, nome, titolo, P) e si aprono con un clic. Con 54 item in attesa la colonna era alta quasi 14.000 px. */
export const PIENE = 5
/** Nei filtri: «questo computer» e «senza progetto». Non sono nomi che un server o un progetto possano avere. */
export const QUI = '.'
export const SENZA_PROGETTO = '-'
/** Di quanti giorni sono gli item di «Done»: lo stesso numero di `CHIUSE_GIORNI` in src/norma.ts. */
const GIORNI_FATTI = 7

// ---------- i gesti: da un clic o da un menu a quello che cambia nel pannello ----------

/** Quello che della board si ricorda qui: i due menu e la colonna «Done» aperta. La foto scelta e la colonna aperta, che ha in comune con la fila, le ricorda filtri.js (dalla 0.13.2). */
export const daRicordare = (scelte) => ({ progetto: scelte.progettoBoard || '', computer: scelte.computerBoard || '', fatti: scelte.fattiAperta === true })
/** Quello che lo storage ridà, ripulito: un valore che non è un testo corto (o non è un oggetto) non filtra niente. */
export function ricordate(x) {
  const testo = (t) => (typeof t === 'string' && t.length <= 120 ? t : '')
  const b = x && typeof x === 'object' && !Array.isArray(x) ? x : {}
  return { progettoBoard: testo(b.progetto), computerBoard: testo(b.computer), fattiAperta: b.fatti === true }
}
/**
 * Un gesto sulla board: `d` è il `dataset` dell'elemento (un tasto, o uno dei due menu col suo `valore`). Dà quello
 * che cambia in `scelte` e se va ricordato; null se il gesto non è della board. Niente parte: sono filtri e gruppi aperti.
 */
export function gesto(scelte, d, valore = '') {
  if ('boardFatti' in d) return { cambia: { fattiAperta: !scelte.fattiAperta, menuP: '' }, ricorda: true }
  if ('boardRinviate' in d) return { cambia: { rinviateAperte: !scelte.rinviateAperte }, ricorda: false }
  if ('boardTogli' in d) return { cambia: { botFila: '', progettoBoard: '', computerBoard: '', menuP: '' }, ricorda: true }
  if (d.boardFiltro === 'progetto') return { cambia: { progettoBoard: String(valore), menuP: '' }, ricorda: true }
  if (d.boardFiltro === 'computer') return { cambia: { computerBoard: String(valore), menuP: '' }, ricorda: true }
  return null
}

// ---------- «ask the bot»: le tre mosse che si possono chiedere al bot che ha l'item ----------

/** Le tre mosse, e nessun'altra: da quale colonna a quale. Le stesse di `MOSSE` in src/norma.ts. */
export const MOSSE = { parti: { da: 'previsti', a: 'corso' }, riprendi: { da: 'attesa', a: 'corso' }, rimetti: { da: 'corso', a: 'previsti' } }
/** La mossa che porta da una colonna a un'altra, se è una delle tre; altrimenti null. */
export const mossaTra = (da, a) => Object.keys(MOSSE).find((m) => MOSSE[m].da === da && MOSSE[m].a === a) || null
/** La mossa che parte da una colonna (ce n'è al massimo una), per il tasto sulla carta. */
export const mossaDa = (colonna) => Object.keys(MOSSE).find((m) => MOSSE[m].da === colonna) || null
/**
 * «Ask the bot» è acceso? Dove è tenuto sempre acceso (`sempre.chiediAlBot`), sì; altrove solo se il quadro lo dice
 * (l'interruttore di «preferences», che parte spento). `puo`: il pannello può fare la richiesta `regia.sposta` (fuori da Orca no).
 */
export const puoChiedere = (q, puo = true, sempre = EDIZIONE) => puo !== false && Boolean(q) && (sempre.chiediAlBot === true || q.chiediAlBot === true)
/** La richiesta fatta al bot per questa riga, se c'è; `aperta`: il bot ha ancora tempo, e non se ne manda un'altra. */
const chiestaDi = (r) => (r && r.v && !r.rinviata && r.v.chiesta && MOSSE[r.v.chiesta.mossa] && MOSSE[r.v.chiesta.mossa].da === r.colonna ? r.v.chiesta : null)
const chiestaAperta = (r) => Boolean(chiestaDi(r) && !chiestaDi(r).fermo)
/** Il bot della riga vive su un server abbinato: il nome del server, o '' se è di questo computer. */
const serverDi = (r) => (r && r.bot ? nomeServer(r.bot) : r && r.v ? nomeServer(r.v) : '')
/**
 * Chi gira le richieste per gli item dei bot di un server abbinato: il bot che coordina su questo computer, se il quadro
 * lo dice (`mosseTramite`). Orca non lascia scrivere a un bot di un altro computer da qui; senza qualcuno che la giri,
 * per quegli item la mossa non si chiede, e la carta dice perché.
 */
export const tramiteDi = (q) => (q && typeof q.mosseTramite === 'string' ? q.mosseTramite : '')
/** La mossa che si può chiedere per una riga adesso: è un item (non un agente), sta in una colonna da cui una mossa parte, e non c'è già una richiesta aperta. */
export const mossaDi = (r) => (r && r.v && !r.attesa && !r.mandata && !r.rinviata && !chiestaAperta(r) ? mossaDa(r.colonna) : null)

// ---------- «ask the bot»: la conferma non si dà mai con lo stesso gesto che la apre ----------
// Un doppio clic sul tasto della mossa, Invio tenuto premuto, o una carta che si allunga e porta «Send» sotto il
// puntatore fermo non devono mandare niente. Per questo «Send» nasce spento e si accende solo dopo un momento, e solo
// se non è comparso sotto un puntatore che da allora non si è mosso; e un clic che fa parte di un doppio clic non vale.

/** Per quanto, da quando l'anteprima è comparsa, «Send» resta spento e non accetta clic. */
export const ATTESA_CONFERMA_MS = 700
/** Di quanti pixel il mouse deve essersi mosso, se «Send» gli è comparso sotto, perché il tasto si accenda. */
export const MOSSO_PX = 4
/** Il punto sta dentro il rettangolo (`left`, `top`, `right`, `bottom`, come `getBoundingClientRect`). */
export const sopra = (p, r) => Boolean(p && r && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom)
/**
 * «Send» si può accendere adesso? `s` è la richiesta in corso (`vistaIl`: quando l'anteprima è comparsa); `puntatore`:
 * dov'è adesso (`x`, `y`, `tipo`); `allApertura`: dov'era quando l'anteprima è comparsa; `tasto`: il rettangolo di
 * «Send». No finché non è passato `ATTESA_CONFERMA_MS`. No se il tasto sta sotto un mouse che dall'apertura non si è
 * mosso: ci è finito sotto da solo (la carta si è allungata, la pagina è scorsa), e il prossimo clic sarebbe del gesto
 * di prima. Col dito non c'è un puntatore fermo sopra niente: basta il tempo.
 */
export function puoArmare(s, adesso, puntatore, allApertura, tasto) {
  if (!s || !s.anteprima || s.invio || !Number.isFinite(s.vistaIl) || !(adesso - s.vistaIl >= ATTESA_CONFERMA_MS)) return false
  if (!puntatore || puntatore.tipo !== 'mouse' || !sopra(puntatore, tasto)) return true
  return Boolean(allApertura) && Math.abs(puntatore.x - allApertura.x) + Math.abs(puntatore.y - allApertura.y) >= MOSSO_PX
}
/**
 * Un clic su «Send» vale? Solo se il tasto è stato acceso (`pronta`), il tempo è passato, l'impronta sul tasto è quella
 * dell'anteprima che si sta leggendo, niente sta già partendo, e il clic non è il secondo di un doppio clic (`colpi`,
 * il `detail` dell'evento: 1 per un clic, 0 dalla tastiera).
 */
export const clicConferma = (s, id, adesso, colpi = 1) =>
  Boolean(s && s.anteprima && !s.invio && s.pronta === true && Number.isFinite(s.vistaIl) && adesso - s.vistaIl >= ATTESA_CONFERMA_MS && typeof id === 'string' && s.anteprima.impronta === id && !(colpi > 1))
/** Il riquadro della conferma è tutto fuori dalla finestra (dopo un trascinamento, la carta può essere altrove): solo allora la pagina lo porta in vista. */
export const fuoriVista = (r, alta) => !r || !(r.bottom > 0 && r.top < alta)
/** Una conferma aperta che si vede: solo nella board. Nella lista, o in un'altra vista, Esc non è per lei. */
export const confermaInVista = (scelte, vista) => Boolean(scelte && scelte.sposta && !scelte.sposta.invio && vista === 'coda' && scelte.modo === 'board')

// ---------- trascinare: su e giù nella sua colonna una carta cambia fascia, cioè priorità in Regia ----------

const unaFascia = (p) => Number.isInteger(p) && p >= 0 && p <= 3
/**
 * Dove finisce una carta posata. `da`: la sua colonna e la sua fascia; `su`: la colonna e la fascia sotto il puntatore.
 * Nella sua colonna un'altra fascia è una priorità nuova (`regia.priorita`, la stessa richiesta del menu P); la stessa
 * fascia non cambia niente, perché dentro una fascia l'ordine è della coda. Un'altra colonna non sposta niente: lo
 * stato di un item è del bot. Con «ask the bot» acceso (`da.chiedi`), se da quella colonna a quell'altra c'è una delle
 * tre mosse e la riga è un item (`da.item`), la si può chiedere al bot (`sposta`); se è già stata chiesta e il bot ha
 * ancora tempo (`da.aperta`), non se ne chiede un'altra (`chiesta`). Null: non è stata posata su niente.
 */
export function posata(da, su) {
  if (!da || !su || !APERTE.includes(da.colonna) || !COLONNE.includes(su.colonna)) return null
  if (su.colonna !== da.colonna) {
    const mossa = da.chiedi === true && da.item === true ? mossaTra(da.colonna, su.colonna) : null
    // L'item di un bot di un server abbinato, senza nessuno che giri la richiesta: non si chiede, e la carta dice perché.
    if (mossa && da.server === true) return { fa: 'colonna', a: su.colonna, chiedi: true, server: true }
    if (mossa) return da.aperta === true ? { fa: 'chiesta', a: su.colonna } : { fa: 'sposta', mossa, a: su.colonna }
    return { fa: 'colonna', a: su.colonna, ...(da.chiedi === true ? { chiedi: true } : {}) }
  }
  if (!unaFascia(su.banda)) return null
  return su.banda === da.fascia ? { fa: 'stessa', p: su.banda } : { fa: 'priorita', p: su.banda }
}
/**
 * Chi è in mano, chiesto di nuovo al quadro di adesso: il gesto tiene l'item preso alla pressione (`preso.uid`), non il
 * posto dove stava. Tra la pressione e il primo movimento, o mentre la carta è in mano, un giro può aver riordinato la
 * colonna: allora l'item è lo stesso, con la sua fascia e i suoi altri item di adesso. Null se non è più una carta di
 * quella colonna (chiuso, passato a un'altra colonna, rinviato, già risposto, finito nella riga di un altro): il gesto
 * si annulla e non parte niente.
 */
export function ancoraInMano(q, preso) {
  if (!q || !q.coda || !preso || typeof preso.uid !== 'string' || !APERTE.includes(preso.colonna)) return null
  const r = righeBoard(q).find((x) => x.uid === preso.uid)
  if (!r || r.mandata || r.rinviata || r.colonna !== preso.colonna) return null
  return { uid: r.uid, colonna: r.colonna, fascia: r.f.precedenza.fascia, anche: (r.gemelle || []).map((g) => g.uid), item: Boolean(r.v && !r.attesa), aperta: chiestaAperta(r), server: Boolean(serverDi(r)) && !tramiteDi(q) }
}
/** Le colonne in cui una carta si può posare con un effetto: la sua (la priorità) e, con «ask the bot», quella della sua mossa. */
export function colonneAmmesse(da) {
  if (!da || !APERTE.includes(da.colonna)) return []
  const mossa = da.chiedi === true && da.item === true && da.server !== true ? mossaDa(da.colonna) : null
  return mossa ? [da.colonna, MOSSE[mossa].a] : [da.colonna]
}
/** Di quanti pixel il puntatore può stare fuori da una fascia e valere ancora per lei: più del filo tra due fasce (9 px). */
export const TOLLERANZA_FASCIA = 12
/**
 * La fascia sotto il puntatore, tra quelle della colonna (`bande`: numero, bordo di sopra e di sotto nella finestra).
 * Nel filo tra due fasce vale la più vicina; più lontano di `TOLLERANZA_FASCIA` non vale nessuna: sopra c'è la testata
 * della colonna, sotto un gruppo chiuso o il vuoto, e lì la carta non è posata su una fascia.
 */
export function fasciaSotto(y, bande) {
  if (!Number.isFinite(y) || !Array.isArray(bande)) return null
  let meglio = Infinity, banda = null
  for (const b of bande) {
    if (!b || !unaFascia(b.banda) || !(b.giu >= b.su)) continue
    const d = y < b.su ? b.su - y : y > b.giu ? y - b.giu : 0
    if (d < meglio) { meglio = d; banda = b.banda }
  }
  return meglio <= TOLLERANZA_FASCIA ? banda : null
}
/** Il puntatore è dentro la finestra. Catturato, arriva anche da fuori: lì la carta non è posata su niente. */
export const nellaFinestra = (x, y, larga, alta) => Number.isFinite(x) && Number.isFinite(y) && x >= 0 && y >= 0 && x <= larga && y <= alta
/** Lo stesso dalla tastiera: Alt+↑ e Alt+↓ sulla carta la portano nella fascia accanto. In cima e in fondo resta dov'è. */
export function colTasto(fascia, tasto) {
  if (!unaFascia(fascia) || (tasto !== 'ArrowUp' && tasto !== 'ArrowDown')) return null
  const p = fascia + (tasto === 'ArrowUp' ? -1 : 1)
  return unaFascia(p) ? { fa: 'priorita', p } : { fa: 'stessa', p: fascia }
}
/** Quello che dice la carta in mano, sotto il puntatore: dove andrebbe (`si`), o perché non va da nessuna parte. */
export function diceTrascino(esito) {
  if (!esito) return { dice: '', si: false }
  if (esito.fa === 'priorita') return { dice: T.board.drag.to(esito.p), si: true }
  if (esito.fa === 'sposta') return { dice: T.board.ask.drop[esito.mossa], si: true }
  if (esito.fa === 'chiesta') return { dice: T.board.ask.dropAsked, si: false }
  return { dice: esito.fa === 'stessa' ? T.board.drag.same : T.board.drag.notState, si: false }
}
/** La riga che resta sulla carta dopo un rilascio che non ha cambiato niente: dice perché. Vuota se non c'è niente da dire. */
function notaDi(r, vista) {
  const n = vista.notaBoard
  if (!n || typeof n !== 'object' || n.uid !== r.uid) return ''
  const chi = r.bot ? nomeBreve(r.bot) : r.f.bot
  // Con «ask the bot» acceso la riga dice perché quella mossa non si chiede; da spento è la riga della 0.12.0.
  const no = () => (n.server === true ? T.board.ask.no.server(chi, serverDi(r)) : r.colonna === 'tu' ? T.board.ask.no.fromYou : n.a === 'tu' ? T.board.ask.no.toYou : n.a === 'fatti' ? T.board.ask.no.done(chi) : n.a === 'attesa' ? T.board.ask.no.waiting(chi) : T.board.ask.no.other)
  const dice =
    n.fa === 'colonna' ? (r.attesa ? T.board.drag.noteColumnAgent : n.chiedi === true ? no() : T.board.drag.noteColumn(chi)) : n.fa === 'chiesta' ? T.board.ask.noteAsked(chi) : n.fa === 'stessa' && unaFascia(n.p) ? T.board.drag.noteSame(T.board.bands[n.p]) : ''
  return dice ? `<p class="kc-nota" role="status">${e(dice)}</p>` : ''
}
/** Una carta che si può trascinare lo dice (con la sua fascia e, se tiene più item, gli altri) e ha la presa per il dito. */
const inMano = (r, vista) => (vista.puoPriorita === false ? '' : ` data-trascina data-fascia="${r.f.precedenza.fascia}"${r.gemelle && r.gemelle.length ? ` data-anche="${e(r.gemelle.map((g) => g.uid).join(' '))}"` : ''}`)
const presa = (vista) => (vista.puoPriorita === false ? '' : `<span class="kc-presa" data-board-presa aria-hidden="true" title="${e(T.board.drag.grip)}">⋮⋮</span>`)

// ---------- le righe e i filtri ----------

/** Il bot di una voce: per nome e per computer, come fa la fila quando cerca la chat in cui rispondere. */
const botDiVoce = (q, v) => (q.bot || []).find((b) => b.nome === v.bot && ((b.server && b.server.via) || '') === ((v.server && v.server.via) || ''))
/** Il progetto di una riga, letto dal titolo dell'item. Vuoto: il titolo non lo dice, o è un agente in un terminale. */
const progettoDi = (r) => (r.v && r.v.progettoTitolo) || ''
/** Il computer di una riga: il nome del server abbinato del suo bot. Vuoto: questo computer. */
const computerDi = (r) => (r.bot ? nomeServer(r.bot) : r.v ? nomeServer(r.v) : nomeServer(r.attesa && r.attesa.apri))
/** Il titolo breve, senza il progetto, per le carte che si leggono soltanto (mandate, rinviate, chiuse, e l'ombra di una mossa chiesta): con la coda di tutti i bot `testo` lo porta davanti, e sulla carta ha la sua riga. */
const testoDi = (v) => (v.progettoTitolo && String(v.testo).startsWith(`${v.progettoTitolo} · `) ? String(v.testo).slice(v.progettoTitolo.length + 3) : v.testo)

/**
 * Tutto quello che la board mostra, come righe: quelle della fila (item aperti e agenti fermi), più gli item rinviati
 * in Orca e quelli chiusi da poco, che nella fila non ci sono. Ognuna con la sua colonna.
 */
export function righeBoard(q) {
  const c = q.coda || {}
  const bot = new Map((q.bot || []).map((b) => [b.id, b]))
  const rinviate = (c.rinviateVoci || []).map((v) => ({ uid: v.uid, colonna: 'attesa', rinviata: true, v, bot: botDiVoce(q, v), f: { botId: (botDiVoce(q, v) || {}).id || null, bot: v.bot } }))
  const chiuse = (c.chiuse || []).map((v) => ({ uid: v.uid, colonna: 'fatti', v: { ...v, progettoTitolo: v.progetto }, bot: bot.get(v.botId), f: { botId: v.botId, bot: v.bot } }))
  return [...righeFila(q).map((r) => ({ ...r, colonna: r.scheda })), ...rinviate, ...chiuse]
}

/** I progetti e i computer che compaiono tra le righe, per i due menu: in ordine alfabetico. */
export function scelteFiltri(righe) {
  const ordina = (x) => [...x].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }))
  const progetti = ordina(new Set(righe.map(progettoDi).filter(Boolean)))
  const computer = ordina(new Set(righe.map(computerDi).filter(Boolean)))
  return { progetti, senzaProgetto: righe.some((r) => !progettoDi(r)), computer }
}

/** I filtri che valgono adesso: un progetto o un computer che non c'è più tra le righe non filtra niente. */
export function filtriVivi(righe, vista = {}, q = null) {
  const s = scelteFiltri(righe)
  const progetto = vista.progettoBoard === SENZA_PROGETTO ? (s.senzaProgetto && s.progetti.length ? SENZA_PROGETTO : '') : s.progetti.includes(vista.progettoBoard) ? vista.progettoBoard : ''
  const computer = vista.computerBoard === QUI ? (s.computer.length ? QUI : '') : s.computer.includes(vista.computerBoard) ? vista.computerBoard : ''
  const scelto = vista.botFila && (!q || (q.bot || []).some((b) => b.id === vista.botFila)) ? vista.botFila : ''
  return { bot: scelto, progetto, computer }
}

/** La riga passa i filtri. `senza`: quale filtro non contare (la striscia delle foto conta le righe di ogni bot). */
export function passa(r, filtri, senza = '') {
  if (filtri.bot && senza !== 'bot' && r.f.botId !== filtri.bot) return false
  if (filtri.progetto && (filtri.progetto === SENZA_PROGETTO ? Boolean(progettoDi(r)) : progettoDi(r) !== filtri.progetto)) return false
  if (filtri.computer && (filtri.computer === QUI ? Boolean(computerDi(r)) : computerDi(r) !== filtri.computer)) return false
  return true
}

/**
 * Le righe di una colonna aperta, nell'ordine della board: per fascia d'urgenza, e dentro una fascia nell'ordine
 * della fila (chi aspetta una risposta per urgenza, il resto dal più recente). L'ordine della lista non cambia.
 */
export function inColonna(righe, colonna) {
  return righe
    .filter((r) => r.colonna === colonna && !r.mandata && !r.rinviata)
    .map((r, i) => ({ r, i }))
    .sort((a, b) => a.r.f.precedenza.fascia - b.r.f.precedenza.fascia || a.i - b.i)
    .map((x) => x.r)
}

// ---------- i pezzi di una carta ----------

const foto = (r) => (r.bot ? fotoFila(r.bot) : fotoAgente())
/** Chi: il nome del bot e, se vive su un server abbinato, il nome del server sotto. */
const chi = (r, sotto = '') => `<span class="kc-chi"><b class="taglia">${e(r.bot ? nomeBreve(r.bot) : r.f.bot)}</b>${sotto || serverScritto(r.bot || r.v)}</span>`
const progetto = (v) => `<p class="kc-prog"><span class="taglia">${e(v.progettoTitolo || T.board.noProject)}</span><span class="kc-it num">${e(T.board.item(v.numero))}</span></p>`
/** Le PR collegate: il riferimento com'è scritto in Orca, lo stato quando Orca lo sa, e i controlli solo se dicono qualcosa. */
function linkPr(v) {
  return (v.pr || [])
    .map((p) => {
      const stato = p.stato ? T.board.pr[p.stato] || p.stato : ''
      const controlli = p.controlli && Object.hasOwn(T.board.checks, p.controlli) ? T.board.checks[p.controlli] : ''
      // Rossa solo una PR ancora aperta coi controlli che non passano: di una fusa o chiusa resta scritto lo stato.
      return `<span class="kc-chip pr${p.controlli === 'failure' && prAperta(p) ? ' c-errore' : ''}"><span class="kc-ref">${e(p.ref)}</span>${stato ? `<span class="muto"> · ${e(stato)}</span>` : ''}${controlli ? `<span class="kc-ctl"> · ${e(controlli)}</span>` : ''}</span>`
    })
    .join('')
}
/** Chi ci lavora: su cosa gira il worker della consegna in corso (come nella lista), e quanti sono quando sono più d'uno. */
function linkWorker(v, colonna, q) {
  const su = v.lavora ? suCosa(v.lavora, q) : ''
  const quanti = v.lavorano > 1 ? `<span class="kc-chip lav">${e(T.board.workers(v.lavorano))}</span>` : ''
  if (su || quanti) return quanti + su
  return colonna === 'corso' && !v.lavorano ? `<span class="kc-chip no">${e(T.board.noWorker)}</span>` : ''
}
const quanto = (ms, ora) => (ms ? durata((ora - ms) / 1000) : '')

// ---------- «ask the bot» sulla carta: il tasto, la conferma col messaggio intero, e la riga «asked … · not moved yet» ----------

const nomeDi = (r) => (r.bot ? nomeBreve(r.bot) : r.f.bot)
/** La riga che resta sulla carta dopo la richiesta: a chi, cosa e a che ora; dopo dieci minuti dice che il bot non l'ha spostata. */
function rigaChiesta(r, ora, vista) {
  const c = vista.chiedi ? chiestaDi(r) : null
  if (!c) return ''
  // Passata dal bot che coordina (l'item è di un bot di un server abbinato): lo dice accanto al nome.
  const chi = c.tramite ? T.board.ask.via(nomeDi(r), c.tramite) : nomeDi(r)
  const dice = c.fermo ? T.board.ask.stale[c.mossa](chi, oraDi(c.quando), quanto(c.quando, ora)) : T.board.ask.asked[c.mossa](chi, oraDi(c.quando))
  return `<p class="kc-chiesta${c.fermo ? ' ferma' : ''}" role="status">${e(dice)}</p>`
}
/** Lo stato della richiesta in corso nel pannello per questa riga (`vista.sposta`): l'anteprima, l'invio o un errore. Null: non è di questa riga. */
const inCorso = (r, vista) => (vista.chiedi && vista.sposta && typeof vista.sposta === 'object' && vista.sposta.uid === r.uid && MOSSE[vista.sposta.mossa] && MOSSE[vista.sposta.mossa].da === r.colonna && r.v && !r.attesa ? vista.sposta : null)
/**
 * Il tasto della mossa, cioè il clic equivalente al trascinamento. C'è solo con «ask the bot» acceso, su un item di una
 * colonna da cui una mossa parte. Spento finché una richiesta è aperta (in anteprima, in invio, o già partita e il bot
 * ha ancora tempo): mai due invii.
 */
function tastoMossa(r, vista) {
  if (!vista.chiedi || !r.v || r.attesa) return ''
  const mossa = mossaDa(r.colonna)
  if (!mossa) return ''
  // Il bot è su un server abbinato: con qualcuno che gira la richiesta il tasto c'è, e dice da chi passa; senza, è
  // spento, e una riga sotto dice perché.
  const lontano = serverDi(r)
  if (lontano && !vista.tramite) return `<button type="button" class="collega kc-mossa" data-k="kcs:${e(r.uid)}" disabled title="${e(T.board.ask.server(nomeDi(r), lontano))}">${e(T.board.ask.moves[mossa])} ›</button>`
  const fermo = chiestaAperta(r) || Boolean(inCorso(r, vista))
  const chi = lontano ? T.board.ask.via(nomeDi(r), vista.tramite) : nomeDi(r)
  return `<button type="button" class="collega kc-mossa" data-board-sposta="${mossa}" data-uid="${e(r.uid)}" data-k="kcs:${e(r.uid)}"${fermo ? ' disabled' : ''} title="${e(T.board.ask.hint[mossa](chi))}">${e(T.board.ask.moves[mossa])} ›</button>`
}
/**
 * La conferma, dentro la carta: il messaggio intero che parte (oggetto e testo, com'è nell'anteprima del worker), a
 * chi va, e i due tasti. «Send» porta l'impronta dell'anteprima vista, e nasce spento: lo accende regia.js dopo un
 * momento (`pronta`), mai sotto un puntatore fermo. Mentre l'anteprima arriva o il messaggio parte lo dice; se qualcosa
 * non va, il motivo e un tasto per chiudere.
 */
function confermaMossa(r, vista) {
  const s = inCorso(r, vista)
  if (!s) return ''
  const chi = nomeDi(r)
  const chiudi = (dice) => `<button type="button" class="collega" data-board-conferma="no" data-k="kcx:${e(r.uid)}">${e(dice)}</button>`
  const dentro = (corpo) => `<div class="kc-conferma" role="group" tabindex="-1" data-k="kcf:${e(r.uid)}" aria-label="${e(T.board.ask.title[s.mossa](chi))}"><p class="kc-conferma-t">${e(T.board.ask.title[s.mossa](chi))}</p>${corpo}</div>`
  if (s.errore) return dentro(`<p class="kc-nota" role="alert">${e(s.errore)}</p><p class="kc-piede">${chiudi(T.board.close)}</p>`)
  const a = s.anteprima
  // L'anteprima dice se il messaggio va a un altro bot, che lo gira: allora è lui che lo riceve.
  const via = a && a.tramite && typeof a.tramite.nome === 'string' ? a.tramite : null
  const riceve = via ? via.nome : chi
  if (!a || typeof a.impronta !== 'string') return dentro(`<p class="muto" role="status">${e(T.board.ask.preparing)}</p><p class="kc-piede">${chiudi(T.board.ask.cancel)}</p>`)
  return dentro(
    `<p class="muto">${e(via ? T.board.ask.goesVia(via.nome, chi, via.server || serverDi(r)) : T.board.ask.goes(chi))}</p><p class="kc-messaggio-o"><span class="muto">${e(T.board.ask.subject)}</span> ${e(a.oggetto)}</p><pre class="kc-messaggio">${e(a.corpo)}</pre>` +
      (s.invio
        ? `<p class="muto" role="status">${e(T.board.ask.sending(riceve))}</p>`
        : `<p class="kc-piede kc-conferma-tasti"><button type="button" class="tasto" data-board-conferma="si" data-id="${e(a.impronta)}" data-k="kcy:${e(r.uid)}"${s.pronta === true ? '' : ' disabled'}>${e(T.board.ask.send(riceve))}</button>${chiudi(T.board.ask.cancel)}</p>`)
  )
}
/** In fondo a una carta: la riga della richiesta fatta, la conferma aperta e il tasto della mossa. */
const mosse = (r, ora, vista) => {
  const tasto = tastoMossa(r, vista)
  const lontano = tasto && !vista.tramite ? serverDi(r) : ''
  return `${rigaChiesta(r, ora, vista)}${confermaMossa(r, vista)}${tasto ? `<p class="kc-piede kc-mosse">${tasto}</p>` : ''}${lontano ? `<p class="kc-no-mossa">${e(T.board.ask.server(nomeDi(r), lontano))}</p>` : ''}`
}
/** L'ombra tratteggiata in cima alla colonna d'arrivo: gli item per cui la mossa è stata chiesta e che il bot non ha ancora spostato. */
function ombre(c, viste) {
  const sue = viste.filter((r) => chiestaAperta(r) && MOSSE[chiestaDi(r).mossa].a === c)
  if (!sue.length) return ''
  return `<ol class="kb-ombre">${sue.map((r) => `<li class="kc ombra"><span class="taglia">↳ <b>${e(testoDi(r.v))}</b></span><span>${e(T.board.ask.shadow(r.v.numero, nomeDi(r)))}</span></li>`).join('')}</ol>`
}

/**
 * Una carta di una colonna aperta: un item (con la domanda e i tasti, se è `piena`) o un agente fermo in un terminale.
 * `k` distingue i suoi elementi per il fuoco della tastiera.
 */
function carta(r, colonna, piena, ora, q, vista, esiti, k) {
  const f = r.f
  const motivi = motiviFila(r, ora, q).map((m) => `<span class="mot">${e(m)}</span>`).join('')
  const menu = vista.menuP === r.uid && vista.puoPriorita !== false
  const classe = `kc f${f.precedenza.fascia}`
  if (r.attesa) {
    const a = r.attesa
    const suo = a.domanda ? a.domanda.chiede || a.titolo : a.titolo
    const titolo = !suo || fraseFissa(suo) ? a.chi : suo
    const sotto = `<span class="srv-nome taglia">${e(T.board.inTerminal)}</span>`
    return `<li class="${classe} agente" data-riga="${e(r.uid)}"${inMano(r, vista)}><div class="kc-su">${presa(vista)}${foto(r)}${chi(r, sotto)}${segnoP(r, vista)}</div>
      <p class="kc-prog"><span class="taglia">${e(a.dove || '')}</span></p><p class="kc-t">${e(titolo)}</p>
      <p class="kc-m">${motivi}${f.diItem ? `<span class="dop">${f.diItem.rinviato ? T.fila.forItemSnoozed(e(f.diItem.numero)) : T.fila.forItem(e(f.diItem.numero))}</span>` : ''}</p>
      ${a.apri ? `<button type="button" class="collega kc-apri"${apri(a.apri)} data-k="kca:${e(r.uid)}">${T.fila.openAgent}</button>` : ''}${menu ? menuP(r, titolo) : ''}${notaDi(r, vista)}</li>`
  }
  const v = r.v
  // Una carta di un item aperto ha, o apre, tasti che mandano (una risposta, una mossa): il titolo è quello che parte
  // nel messaggio (`titoloDi`), intero e coi percorsi interi. Le carte che si leggono soltanto tengono quello breve.
  const titolo = titoloDi(v) || T.coda.noTitleWord
  // Fuori da «Needs you», dopo le prime: una riga sola, che si apre con un clic sul nome o sul titolo. Con la conferma di
  // una mossa aperta la carta si legge intera; una mossa già chiesta resta scritta anche sulla riga.
  if (colonna !== 'tu' && !piena && !inCorso(r, vista)) {
    const nome = r.bot ? nomeBreve(r.bot) : f.bot
    return `<li class="${classe} compatta riga" data-riga="${e(r.uid)}"${inMano(r, vista)}><div class="kc-su">${presa(vista)}${foto(r)}<button type="button" class="kc-riga-apre" data-fila-riga="${e(r.uid)}" data-k="kcr:${e(r.uid)}" aria-expanded="false" aria-label="${e(T.board.openCard(nome, titolo))}" title="${e(titolo)}"><b class="taglia">${e(nome)}</b><span class="taglia">${e(titolo)}</span></button>${segnoP(r, vista)}</div>${menu ? menuP(r, titolo) : ''}${rigaChiesta(r, ora, vista)}${notaDi(r, vista)}</li>`
  }
  const da = quanto(v.da, ora)
  const quando = da ? `<span>${e(T.board.since[colonna](da))}</span>` : ''
  const note = `${r.gemelle.length ? `<span class="dop">${T.fila.sameQuestion(r.gemelle.length + 1)}</span>` : ''}${r.rimandi.length ? `<span class="dop">${r.rimandi.length === 1 ? e(T.fila.alsoItem(r.rimandi[0].numero, r.rimandi[0].bot)) : T.fila.alsoItems(r.rimandi.length)}</span>` : ''}`
  const aspetta = colonna === 'attesa' && v.attende ? `<p class="kc-w"><span class="muto">${e(T.board.waitsFor)}</span> ${e(v.attende)}</p>` : ''
  const link = linkWorker(v, colonna, q) + linkPr(v)
  // Una carta aperta a mano, oltre le prime, si richiude da qui.
  const chiudi = colonna !== 'tu' && vista.aperte && vista.aperte.includes(r.uid) ? `<p class="kc-piede"><span></span><button type="button" class="collega kc-apri" data-fila-riga="${e(r.uid)}" data-k="kcr:${e(r.uid)}" aria-expanded="true">${T.board.close}</button></p>` : ''
  let sotto = ''
  if (colonna === 'tu') {
    const verso = versoChat(q, v)
    const quesiti = quesitiDi(v)
    // La domanda è il pezzo della lista (`rispostaRiga`): gli item a cui va la risposta, i tasti, quelli spenti, l'impronta.
    // Le prime cinque partono aperte; aprire e chiudere a mano si ricorda per riga, come nella lista (`data-fila-riga`).
    const tasto = (dice) => `<button type="button" class="collega kc-apri" data-fila-riga="${e(r.uid)}" data-k="kcr:${e(r.uid)}" aria-expanded="${piena}" aria-controls="kcq-${k}">${dice}</button>`
    sotto = piena
      ? `<div class="kc-q" id="kcq-${k}">${rispostaRiga(r, q, 'board', esiti, verso)}<p class="kc-piede"><button type="button" class="collega"${verso.azione} data-k="kcc:${e(r.uid)}">${e(verso.dice)} ›</button>${tasto(T.board.close)}</p></div>`
      : `<div class="kc-q chiusa" id="kcq-${k}">${quesiti[0] ? `<p class="chiede">${e(quesiti[0].chiede)}</p>` : ''}${tasto(`${T.board.open} ›`)}</div>`
  }
  return `<li class="${classe}${colonna === 'tu' && !piena ? ' compatta' : ''}${inCorso(r, vista) ? ' chiede' : ''}" data-riga="${e(r.uid)}"${inMano(r, vista)}><div class="kc-su">${presa(vista)}${foto(r)}${chi(r)}${vecchioSu(v)}${segnoP(r, vista)}</div>
    ${progetto(v)}<p class="kc-t">${e(titolo)}</p><p class="kc-m">${motivi}${note}${quando}</p>
    ${aspetta}${link ? `<p class="kc-l">${link}</p>` : ''}${sotto}${colonna === 'tu' ? '' : mosse(r, ora, vista)}${chiudi}${menu ? menuP(r, titolo) : ''}${notaDi(r, vista)}</li>`
}

/** Una carta piccola: un item con le scelte già mandate, uno rinviato in Orca o uno chiuso. Si legge e basta. */
function cartaFerma(r, sotto) {
  const v = r.v
  return `<li class="kc ferma" data-riga="${e(r.uid)}"><div class="kc-su">${foto(r)}${chi(r)}</div>${progetto(v)}<p class="kc-t">${e(testoDi(v))}</p>${sotto}</li>`
}
/** Quello che è partito per una riga mandata: cosa, a chi e a che ora, per ogni item che tiene. */
function partite(r, q, esiti) {
  const bot = botScelte(q, r.v) || r.f.bot
  const membri = [r.v, ...r.gemelle]
  return membri
    .flatMap((v) => quesitiDi(v).flatMap((x, i) => esitiDomanda(v, i, x, esiti).filter((es) => es.stato === 'inviata').map((es) => `<p class="kc-ok">${e(T.fila.sentLine(x.opzioni[es.o].etichetta, bot, es.quando ? oraDi(es.quando) : oraDi(v.inviata.quando)))}${membri.length > 1 ? ` <span class="muto">${T.fila.forItem(e(v.numero))}</span>` : ''}</p>`)))
    .join('')
}
const chiusa = (r, ora) => `<p class="kc-m"><span>${e(T.board.closed(quanto(r.v.chiusaIl, ora)))}</span>${/^cancel/.test(r.v.stato) ? `<span class="kc-annullata">${e(T.board.canceled)}</span>` : ''}</p>${r.v.nota ? `<p class="kc-w">${e(r.v.nota)}</p>` : ''}${linkPr(r.v) ? `<p class="kc-l">${linkPr(r.v)}</p>` : ''}`

/** Un gruppo chiuso in fondo a una colonna: un tasto che lo apre, una riga che lo spiega (se serve), e dentro le sue carte. */
const piega = (attributo, k, aperta, titolo, carte, nota = '') =>
  `<div class="kb-piega"><button type="button" ${attributo} data-k="${k}" aria-expanded="${Boolean(aperta)}" aria-controls="${k}-c"><span class="apre" aria-hidden="true">${aperta ? '▾' : '▸'}</span>${e(titolo)}</button>${nota ? `<p class="fi-nota muto">${e(nota)}</p>` : ''}<ol id="${k}-c"${aperta ? '' : ' hidden'}>${carte}</ol></div>`

// ---------- le colonne ----------

function colonna(c, righe, tutte, ora, q, vista, esiti) {
  const attiva = vista.scheda === c ? ' attiva' : ''
  if (c === 'fatti') {
    const n = righe.length
    if (!vista.fattiAperta) return `<section class="kb-col costa fatti${attiva}" data-col="fatti" aria-label="${e(T.board.cols.fatti)}"><button type="button" class="kb-costa" data-board-fatti data-k="kb-fatti" aria-expanded="false" title="${e(T.board.showDone(n))}" aria-label="${e(T.board.showDone(n))}"><span class="num">${n}</span><span class="kb-v" aria-hidden="true">${e(T.board.cols.fatti)}</span><span aria-hidden="true">▸</span></button>${attiva ? stretta(righe, tutte, ora) : ''}</section>`
    return `<section class="kb-col fatti${attiva}" data-col="fatti" aria-label="${e(T.board.cols.fatti)}"><header class="kb-t"><h3>${e(T.board.cols.fatti)}</h3><span class="kb-n num">${n}</span><button type="button" class="collega kb-chiudi" data-board-fatti data-k="kb-fatti" aria-expanded="true">${e(T.board.hideDone)} ◂</button></header><div class="kb-c">${fatti(righe, tutte, ora)}</div></section>`
  }
  let visti = 0
  const bande = [0, 1, 2, 3]
    .map((p) => {
      const sue = righe.filter((r) => r.f.precedenza.fascia === p)
      const carte = sue
        .map((r) => {
          const n = visti++
          // Le prime di ogni colonna si leggono intere; aprire e chiudere a mano si ricorda per riga, come nella lista.
          const piena = r.attesa ? false : vista.aperte && vista.aperte.includes(r.uid) ? true : vista.richiuse && vista.richiuse.includes(r.uid) ? false : n < (c === 'tu' ? DECIDI_ADESSO : PIENE)
          // Dopo le prime cinque, una riga dice quante ne restano: sono in ordine d'urgenza, come sopra.
          const taglio = n === (c === 'tu' ? DECIDI_ADESSO : PIENE) ? `<li class="kb-poi" role="presentation">${e(T.board.later(righe.length - n))}</li>` : ''
          return taglio + carta(r, c, piena, ora, q, vista, esiti, `${c}-${n}`)
        })
        .join('')
      return `<div class="kb-banda f${p}${sue.length ? '' : ' vuota'}" data-banda="${p}"><h4><i aria-hidden="true"></i>${e(T.board.bands[p])}<small class="num">${sue.length || ''}</small></h4><ol>${carte}</ol></div>`
    })
    .join('')
  const mandate = c === 'tu' ? tutte.filter((r) => r.colonna === 'tu' && r.mandata) : []
  const rinviate = c === 'attesa' ? tutte.filter((r) => r.rinviata) : []
  const vuoto = righe.length ? '' : `<p class="kb-vuoto">${e(vista.conFiltri ? T.board.emptyFiltered : T.board.empty[c])}</p>`
  return `<section class="kb-col ${c}${righe.length ? '' : ' zero'}${attiva}" data-col="${c}" aria-label="${e(T.board.cols[c])}">
    <header class="kb-t"><h3>${e(T.board.cols[c])}</h3><span class="kb-n num">${righe.length}</span>${c === 'tu' && righe.length ? `<span class="kb-dice">${e(T.board.decideNow(Math.min(DECIDI_ADESSO, righe.length)))}</span>` : ''}</header>
    <div class="kb-c">${vuoto}${vista.chiedi ? ombre(c, tutte) : ''}${bande}
      ${mandate.length ? piega('data-fila-inviate', 'kb-inviate', vista.inviateAperte, T.fila.sentGroup(mandate.length), mandate.map((r) => cartaFerma(r, partite(r, q, esiti))).join(''), T.fila.sentHint) : ''}
      ${rinviate.length ? piega('data-board-rinviate', 'kb-rinviate', vista.rinviateAperte, T.board.snoozed(rinviate.length), rinviate.map((r) => cartaFerma(r, `<p class="kc-w kc-fino">${e(T.board.until(giornoOra(r.v.rinviataA, ora)))}</p>`)).join('')) : ''}
    </div></section>`
}
const fatti = (righe, tutte, ora) => `<p class="kb-sotto muto">${e(T.board.doneLast(GIORNI_FATTI))}</p>${righe.length ? `<ol>${righe.map((r) => cartaFerma(r, chiusa(r, ora))).join('')}</ol>` : `<p class="kb-vuoto">${e(tutte.some((r) => r.colonna === 'fatti') ? T.board.emptyFiltered : T.board.empty.fatti)}</p>`}`
/** A pannello stretto si vede una colonna alla volta: «Done», scelta dalle schede, mostra le sue carte anche da chiusa. */
const stretta = (righe, tutte, ora) => `<div class="kb-c kb-stretta">${fatti(righe, tutte, ora)}</div>`

/** La striscia delle foto: un filtro, come nella fila. Ogni bot porta quante righe aperte ha; in ambra quante aspettano una risposta. */
function striscia(q, righe, filtri) {
  const aperte = righe.filter((r) => r.colonna !== 'fatti' && !r.mandata && !r.rinviata && passa(r, filtri, 'bot'))
  const perBot = new Map(), tu = new Map()
  for (const r of aperte) {
    if (!r.f.botId) continue
    perBot.set(r.f.botId, (perBot.get(r.f.botId) || 0) + 1)
    if (r.colonna === 'tu') tu.set(r.f.botId, (tu.get(r.f.botId) || 0) + 1)
  }
  const presenti = (q.bot || []).filter((b) => perBot.has(b.id) || b.id === filtri.bot)
  const inOrdine = barraDelQuadro(q) ? presenti : presenti.sort((x, y) => (perBot.get(y.id) || 0) - (perBot.get(x.id) || 0) || nomeBreve(x).localeCompare(nomeBreve(y), 'en', { sensitivity: 'base' }))
  const unBot = (id, f, nome, n, aspettano, dice, server = '') => `<button type="button" class="fb${n ? '' : ' zero'}" data-fila-bot="${e(id)}" data-k="kb-bot:${e(id || 'tutti')}" aria-pressed="${id === filtri.bot}" aria-label="${e(dice)}" title="${e(dice)}">${f}<span class="fb-n">${e(nome)}</span>${server}<em class="num${aspettano ? ' amb' : ''}" aria-hidden="true">${aspettano || n}</em></button>`
  const tutti = aperte.filter((r) => r.colonna === 'tu').length
  return `<div class="fila-bot" role="group" aria-label="${T.fila.botsLabel}">${unBot('', `<span class="fpfp"><span class="pfp segno-t tutti" aria-hidden="true"><b>∗</b></span></span>`, T.fila.allBots, aperte.length, tutti, T.board.botCount(T.fila.allBots, aperte.length, tutti))}${inOrdine
    .map((b) => unBot(b.id, fotoFila(b), nomeBreve(b), perBot.get(b.id) || 0, tu.get(b.id) || 0, `${T.board.botCount(b.nome, perBot.get(b.id) || 0, tu.get(b.id) || 0)}${nomeServer(b) ? ` · ${T.server.livesOn(nomeServer(b))}` : ''}`, serverScritto(b)))
    .join('')}</div>`
}

/**
 * I due menu accanto al titolo: il progetto (solo se i titoli ne dicono almeno uno) e il computer (solo con un server
 * abbinato). Con un filtro acceso, «clear filters» e quante domande nasconde (`nascoste`): il posto di quel numero resta
 * occupato anche a zero e non cambia misura (board.css), perché sotto ci sono i tasti che mandano una risposta.
 */
function menuFiltri(righe, filtri, nascoste = 0) {
  const s = scelteFiltri(righe)
  const menu = (nome, quale, valore, voci) =>
    `<label class="kb-filtro"><span>${e(nome)}</span><select data-board-filtro="${quale}" data-k="kb-filtro:${quale}"${valore ? ' class="scelto"' : ''}>${voci.map(([v, dice]) => `<option value="${e(v)}"${v === valore ? ' selected' : ''}>${e(dice)}</option>`).join('')}</select></label>`
  const progetti = s.progetti.length ? menu(T.board.project, 'progetto', filtri.progetto, [['', T.board.allProjects], ...s.progetti.map((p) => [p, p]), ...(s.senzaProgetto ? [[SENZA_PROGETTO, T.board.noProject]] : [])]) : ''
  const computer = s.computer.length ? menu(T.board.computer, 'computer', filtri.computer, [['', T.board.allComputers], [QUI, T.board.thisComputer], ...s.computer.map((c) => [c, c])]) : ''
  const togli = filtri.bot || filtri.progetto || filtri.computer ? `<button type="button" class="collega" data-board-togli data-k="kb-togli" data-fuoco="kb-bot:tutti">${e(T.board.clear)}</button><span class="kb-nascoste c-aspetta${nascoste ? '' : ' vuota'}">${e(T.board.hiddenYou(nascoste))}</span>` : ''
  return progetti || computer || togli ? `<div class="kb-filtri">${progetti}${computer}${togli}</div>` : ''
}

/**
 * La vista «Queue» come board. `vista`: quello che vale per la fila (botFila, aperte, richiuse, menuP, esiti,
 * inviateAperte, puoPriorita) e, della board, `scheda` (la colonna che si vede a pannello stretto), `progettoBoard`,
 * `computerBoard`, `fattiAperta`, `rinviateAperte` e `notaBoard` (la riga rimasta su una carta dopo un trascinamento).
 * Di «ask the bot»: `puoSposta` (falso: il pannello non può fare `regia.sposta`, come fuori da Orca) e `sposta` (la
 * richiesta in corso: `{ uid, mossa }` e poi `anteprima` con `vistaIl` e `pronta`, `invio` o `errore`). `chiedi` forza acceso o spento, per le prove.
 */
export function board(q, ora, vista = {}) {
  const c = q.coda
  const tutte = righeBoard(q)
  if (!tutte.length && !(q.bot || []).some((b) => !b.soloMotore)) return `<p class="niente">${!q.fonti.cli.ok ? T.coda.noCli(T.coda.theQueue) : T.coda.noBots}</p>`
  const filtri = filtriVivi(tutte, vista, q)
  const conFiltri = Boolean(filtri.bot || filtri.progetto || filtri.computer)
  const viste = tutte.filter((r) => passa(r, filtri))
  const scheda = COLONNE.includes(vista.scheda) ? vista.scheda : 'tu'
  const esiti = esitiDi(q, vista.esiti || {})
  const perColonna = Object.fromEntries([...APERTE.map((k) => [k, inColonna(viste, k)]), ['fatti', viste.filter((r) => r.colonna === 'fatti')]])
  const computer = 1 + new Set((q.bot || []).map((b) => nomeServer(b)).filter(Boolean)).size
  const schede = COLONNE.map((k) => `<button type="button" data-fila-scheda="${k}" data-k="kb-scheda:${k}" aria-pressed="${k === scheda}"${k === 'tu' && perColonna.tu.length ? ' class="amb"' : ''}>${e(T.board.cols[k])}<b class="num">${perColonna[k].length}</b></button>`).join('')
  const chiedi = typeof vista.chiedi === 'boolean' ? vista.chiedi : puoChiedere(q, vista.puoSposta !== false)
  const dentro = { ...vista, scheda, conFiltri, chiedi, tramite: tramiteDi(q) }
  return `<section class="vfila vboard" id="decidi" tabindex="-1" aria-label="${e(T.board.label)}">
    <div class="fila-testa"><h2>${T.fila.heading}</h2><p class="muto">${T.fila.everyone(computer)}</p>${menuFiltri(tutte, filtri, inColonna(tutte, 'tu').length - perColonna.tu.length)}</div>
    ${striscia(q, tutte, filtri)}
    <div class="fila-schede kb-schede" role="group" aria-label="${e(T.board.colsLabel)}">${schede}</div>
    <div class="kb${vista.fattiAperta ? ' con-fatti' : ''}" data-board>${COLONNE.map((k) => colonna(k, perColonna[k], viste, ora, q, dentro, esiti)).join('')}</div>
    ${c.rinviate && !(c.rinviateVoci || []).length ? `<p class="fila-rinviate muto" title="${T.fila.snoozedHint}">${T.fila.snoozed(c.rinviate)}</p>` : ''}
  </section>`
}
