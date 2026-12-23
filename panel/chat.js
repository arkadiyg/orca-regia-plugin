// La vista «Chats»: una riga per chat, raggruppate per bot (richiudibili quando un bot ne ha più d'una aperta), e sotto gli
// agenti fuori dalle case dei bot, per progetto. Qui c'è solo HTML: dalle righe che dà il worker (`regia.chat`, src/chat.ts)
// alla pagina. Un clic su una riga apre quella chat in Orca; niente parte da qui.
import { T } from './testi.js'
import { azApri, chiave, chiaveIcona, comeSiLegge, e, fa, plurale, ritratto, segno, suaDi } from './viste.js'

/** Gli stati, dal più urgente: è l'ordine delle righe, dei filtri e dei tasti 1–5. */
export const STATI_CHAT = ['aspetta te', 'al lavoro', 'errore', 'finito', 'fermo']

const gruppiDi = (x) => [...x.bot.map((b) => ({ ...b, id: 'b:' + b.id, bot: b.id })), ...x.progetti.map((p) => ({ ...p, id: 'p:' + p.nome, bot: '', chiuse: [] }))]
const titoloDi = (r) => (r.home ? T.chat.home : r.titolo || T.chat.newChat)
const perche = (r) => (typeof T.chat.perche[r.perche] === 'function' ? T.chat.perche[r.perche](r.n) : T.chat.perche[r.perche] || '')

function riga(r, ora) {
  const k = chiave(r.stato)
  const sotto = [perche(r), r.agente, r.via ? T.chat.via(r.via) : '', r.genere === 'agente' && r.scheda !== r.titolo ? r.scheda : ''].filter(Boolean)
  return `<li class="ch-r c-${k}"><button type="button" class="ch-apri" data-chat-r="${e(r.stato)}" data-k="chat:${e(r.chiave)}"${azApri(r.apri)} title="${e(r.genere === 'chat' ? T.chat.openChat : T.openInOrca)}">
    <span class="ch-t">${segno(k)}<b class="taglia">${e(titoloDi(r))}</b><span class="ch-q">${r.quando ? fa(r.quando, ora) : ''}</span></span>
    <span class="ch-p"><span class="ch-s">${T.chat.stati[r.stato]}</span>${sotto.map((t) => ` · ${e(t)}`).join('')}</span>
    ${r.anteprima ? `<span class="ch-a">${e(r.anteprima)}</span>` : ''}</button></li>`
}

/** Un gruppo: la testata (un tasto che lo richiude, se ha più di una riga), le sue righe e, per un bot, le chat chiuse. */
function gruppo(g, q, ora, vista) {
  const stati = vista.chatStati || []
  const righe = stati.length ? g.aperte.filter((r) => stati.includes(r.stato)) : g.aperte
  if (stati.length && !righe.length) return ''
  const b = g.bot ? q.bot.find((x) => x.id === g.bot) : null
  const faccia = b ? ritratto({ nome: b.nome, ico: chiaveIcona(b), bot: true, foto: b.foto, sua: suaDi(b), emoji: b.emoji ?? null }) : ''
  const molte = g.aperte.length > 1
  // Con un filtro si vede sempre quello che ha trovato.
  const piegato = molte && !stati.length && (vista.chatPiegate || []).includes(g.id)
  const conti = STATI_CHAT.map((s) => [s, g.aperte.filter((r) => r.stato === s).length]).filter(([, n]) => n)
  const nome = `${faccia}<b class="taglia">${e(g.nome || T.chat.elsewhere)}</b>${g.inPausa ? `<span class="muto">${T.stato.paused}</span>` : ''}<span class="ch-conti">${conti.map(([s, n]) => `<span class="c-${chiave(s)}" title="${e(T.chat.stati[s])}">${segno(chiave(s))}<span class="num">${n}</span></span>`).join('')}</span>`
  const testa = molte
    ? `<button type="button" class="ch-testa" data-chat-piega="${e(g.id)}" data-k="piega:${e(g.id)}" aria-expanded="${!piegato}" title="${piegato ? T.chat.unfold : T.chat.fold}"><span class="ch-f" aria-hidden="true">${piegato ? '▸' : '▾'}</span>${nome}</button>`
    : `<div class="ch-testa">${nome}</div>`
  const viste = (vista.chatChiuse || []).includes(g.id)
  const chiuse = g.chiuse.length && !stati.length && !piegato
    ? `<button type="button" class="collega ch-chiuse" data-chat-chiuse="${e(g.id)}" data-k="chiuse:${e(g.id)}" aria-expanded="${viste}">${viste ? T.chat.hideClosed : T.chat.showClosed(g.chiuse.length)}</button>${viste ? `<ul class="ch-l ch-vecchie">${g.chiuse.map((r) => riga(r, ora)).join('')}</ul>` : ''}`
    : ''
  return `<section class="ch-g c-${chiave(g.stato)}">${testa}${piegato ? '' : righe.length ? `<ul class="ch-l">${righe.map((r) => riga(r, ora)).join('')}</ul>` : `<p class="muto ch-vuoto">${T.chat.noneOpen}</p>`}${chiuse}</section>`
}

/** La vista. `vista.elenco`: le righe del worker (null finché non arrivano); `chatStati`, `chatPiegate`, `chatChiuse`: le scelte del pannello. */
export function chat(q, ora, vista = {}) {
  const x = vista.elenco
  if (!x) return `<p class="scheletro">${T.pannello.reading}</p>`
  const stati = vista.chatStati || [], gruppi = gruppiDi(x), tutte = gruppi.flatMap((g) => g.aperte)
  if (!gruppi.length) return `<p class="niente">${T.chat.none}</p>`
  const filtri = `<div class="filtri-coda ch-filtri" role="group" aria-label="${T.chat.filterBy}">${STATI_CHAT.map((s, i) => `<button type="button" class="c-${chiave(s)}" data-chat-stato="${s}" data-k="stato:${i}" aria-pressed="${stati.includes(s)}" title="${e(T.chat.filterKey(i + 1))}">${segno(chiave(s))} ${T.chat.stati[s]} <b class="num">${tutte.filter((r) => r.stato === s).length}</b></button>`).join('')}${stati.length ? `<button type="button" data-chat-stato="" data-k="stato:tutti">${T.coda.all}</button>` : ''}</div>`
  const dei = gruppi.filter((g) => g.bot).map((g) => gruppo(g, q, ora, vista)).join('')
  const altri = gruppi.filter((g) => !g.bot).map((g) => gruppo(g, q, ora, vista)).join('')
  const n = (y) => y.reduce((s, g) => s + g.aperte.length, 0)
  return `${filtri}
    <p class="ch-tasti muto">${T.chat.keys}</p>
    ${dei ? `<h2>${T.chat.ofBots} <small class="num">${plurale(n(x.bot), ...T.chat.nOpen)}</small></h2><div class="ch-gruppi">${dei}</div>` : ''}
    ${altri ? `<h2>${T.chat.agents} <small class="num">${n(x.progetti)}</small></h2><div class="ch-gruppi">${altri}</div>` : ''}
    ${dei || altri ? '' : `<p class="niente">${T.chat.noneMatch}</p>`}
    ${comeSiLegge(T.chat.help)}`
}

// ---------- la tastiera (regia.js la ascolta solo mentre questa vista è aperta) ----------
/**
 * Dove va il fuoco: `voci` sono gli elementi della vista in ordine, `{ k, stato }` (`stato` vuoto: non è una riga); `fuoco`
 * la chiave di quello che ce l'ha. J e K vanno avanti e indietro e si fermano in fondo; `attesa` (N) salta alla prossima
 * riga che aspetta chi usa il pannello, e dopo l'ultima ricomincia. Vuoto: non c'è dove andare.
 */
export function prossima(voci, fuoco, verso, attesa = false) {
  const n = voci.length, da = voci.findIndex((v) => v.k === fuoco)
  if (!n) return ''
  if (!attesa) return da < 0 ? voci[verso > 0 ? 0 : n - 1].k : voci[Math.max(0, Math.min(n - 1, da + verso))].k
  for (let i = 1; i <= n; i++) {
    const v = voci[((da < 0 ? (verso > 0 ? -1 : n) : da) + verso * i + n * 2) % n]
    if (v.stato === STATI_CHAT[0]) return v.k
  }
  return ''
}

/** Cosa chiede un tasto: `{ vai: 1 | -1, attesa? }`, `{ stato }` (accende o spegne un filtro). Null: non è un tasto di questa vista. */
export function tasto(evento) {
  if (evento.ctrlKey || evento.metaKey || evento.altKey || evento.isComposing) return null
  const t = evento.key
  if (t === 'n' || t === 'N') return { vai: evento.shiftKey ? -1 : 1, attesa: true }
  if (evento.shiftKey) return null
  if (t === 'j' || t === 'ArrowDown') return { vai: 1 }
  if (t === 'k' || t === 'ArrowUp') return { vai: -1 }
  return /^[1-5]$/.test(t) ? { stato: STATI_CHAT[Number(t) - 1] } : null
}

/** Le scelte che lasciano vedere ogni riga che aspetta: i suoi gruppi aperti, e nessun filtro che la nasconda. */
export function mostraAttese(elenco, scelte) {
  const suoi = gruppiDi(elenco).filter((g) => g.aperte.some((r) => r.stato === STATI_CHAT[0])).map((g) => g.id)
  return {
    chatPiegate: scelte.chatPiegate.filter((id) => !suoi.includes(id)),
    chatStati: scelte.chatStati.length && !scelte.chatStati.includes(STATI_CHAT[0]) && suoi.length ? [] : scelte.chatStati
  }
}
