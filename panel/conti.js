// L'account di Claude di una chat, a parole: il nome corto a schermo, l'email intera solo nel fumetto. Quello che dice il
// quadro (`conto`, da src/conti.ts), che c'è solo con «show Claude account» acceso nei prefs. Dove non si sa, una lineetta e
// il perché. Di un programma che non è Claude Code non si scrive niente. Funzioni pure.
import { T } from './testi.js'

const e = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const perche = (c) => T.conto.why[c.manca] || T.conto.why.sessione

/** La riga del fumetto. `diBot`: è di un bot, quindi della sua Home Chat. Vuota: non c'è niente da dire. */
export function contoInfo(c, diBot = false) {
  if (!c || c.manca === 'programma') return ''
  const chi = c.manca ? `— ${perche(c)}` : `${c.email}${c.org ? ` · ${c.org}` : ''}`
  return diBot ? T.conto.ofHome(chi) : T.conto.is(chi)
}
/** Il nome corto, o la lineetta col perché; il resto nel `title`. */
export function contoHtml(c, diBot = false) {
  const info = contoInfo(c, diBot)
  return info && `<span class="chi-conto${c.manca ? ' manca' : ''}" title="${e(info)}">${e(c.manca ? `— ${perche(c)}` : c.nome)}</span>`
}
/** La stessa cosa come riga delle statistiche di una scheda (`.stat .r`). */
export function rigaConto(c, diBot = false) {
  const html = contoHtml(c, diBot)
  return html && `<span class="r di-conto${c.manca ? ' senza-conto' : ''}"><span class="k">${e(T.conto.label)}</span><span class="v">${html}</span></span>`
}
