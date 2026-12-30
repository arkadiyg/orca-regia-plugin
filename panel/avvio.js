// The guided start (0.12.1), panel side: the “Set up Regia” list on the Overview, the “No bots yet” card, the one-line
// hint of each view, the single line for whoever updates, the explanation before the first choice is sent, and the
// «Setup» section of the preferences. Drawing only: every function gives HTML from the picture (`q.avvio`, written by the
// worker from the real state) and from `ui`, what is open in this panel. Nothing here sends or saves anything:
// `gesto` turns a click into a request to the worker, and regia.js gives it the means.
//
// Where the worker gives no `q.avvio` (the guided start is off, or the storage did not say who arrives) every
// function gives an empty string and the panel is the one it was.
import { T } from './testi.js'

const e = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const LETTERE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

/**
 * What is open in this panel: `tutta` (in the sidebar the list starts as its heading and the next step), `aperta`
 * (the step that is open), `bozza` (the radio ticked in the “answers” step, before it is saved), `altro` (the bot
 * picked in the “another bot…” menu, before its button is pressed), `occupato` (a request that changes something is on
 * its way: the buttons are off until it comes back).
 */
export const ui = { tutta: false, aperta: '', bozza: undefined, altro: '', occupato: false }

/** The id of the bot that receives the choices as the menu and the worker name it: '' nobody, `suo` the bot that asked. */
export const SUO = 'owner'
const invioDi = (q) => (q.invioScelte && q.invioScelte.suo ? SUO : q.invioScelte && q.invioScelte.id ? String(q.invioScelte.id) : '')
/** The bot that holds the queue, if it is one of Orca's bots. */
const botCoordinatore = (q) => (q.avvio && q.avvio.coordinatore ? (q.bot || []).find((b) => b.nome === q.avvio.coordinatore && !b.soloMotore) : undefined)

/** The line under a step that is done: what is true now. */
function esitoVoce(id, q) {
  const a = q.avvio
  if (id === 'bot') return T.avvio.bot.done(a.bot, a.computer)
  if (id === 'coordinatore') return a.coordinatore ? T.avvio.coord.doneBot(a.coordinatore) : T.avvio.coord.doneNone
  if (id === 'scelte') return !q.invioScelte ? T.avvio.choices.doneOff : q.invioScelte.suo ? T.avvio.choices.doneAsked : T.avvio.choices.doneBot(q.invioScelte.bot || q.invioScelte.manca || '')
  if (id === 'server') return q.serverScelto ? T.avvio.server.doneOn : T.avvio.server.doneOff
  return q.seguiOrca ? T.avvio.groups.doneOn : T.avvio.groups.doneOff
}
const NOMI = () => ({ bot: T.avvio.bot.name, coordinatore: T.avvio.coord.name, scelte: T.avvio.choices.name, server: T.avvio.server.name, gruppi: T.avvio.groups.name })

const tasto = (azione, testo, primo = false, altro = '') => `<button type="button" class="av-tasto${primo ? ' primo' : ''}" data-avvio="${e(azione)}" data-k="avvio:${e(azione)}"${altro}${ui.occupato && !altro.includes('disabled') ? ' disabled' : ''}>${e(testo)}</button>`
const cosa = (titolo, testo, nascosto = false) => `<p class="av-cosa"${nascosto ? ' hidden' : ''}><b>${e(titolo)}</b> ${e(testo)}</p>`

/** What an open step says and offers. Every button says what it does; what it changes is written before it. */
function corpoVoce(id, q) {
  const a = q.avvio
  if (id === 'bot') return `<p>${e(T.avvio.bot.body)}</p>`
  if (id === 'coordinatore') {
    const p = a.proposta
    const bot = (q.bot || []).filter((b) => !b.soloMotore && (!p || b.id !== p.id))
    // Il bot scelto nel menu: il menu non scrive niente, l'impostazione parte dal tasto che compare accanto.
    const altro = bot.find((b) => b.id === ui.altro)
    const motivo = p ? (p.motivo.da === 'lead' ? T.avvio.coord.reasonLead(p.motivo.gruppo) : T.avvio.coord.reasonMessages(p.motivo.a, p.motivo.altri, p.motivo.giorni)) : ''
    return `<p>${e(T.avvio.coord.body)}</p>
      <p class="av-propone">${p ? `<b>${e(T.avvio.coord.suggested(p.nome))}</b> ${e(motivo)} ${e(T.avvio.coord.onlySuggests)}` : e(a.letta === false ? T.avvio.coord.notRead : T.avvio.coord.noSuggestion)}</p>
      <div class="av-tasti">${p ? tasto('coordina:' + p.id, T.avvio.coord.use(p.nome), true) : ''}<select class="av-sel" data-avvio-altro data-k="avvio:altro" aria-label="${e(T.avvio.coord.anotherLabel)}"${ui.occupato ? ' disabled' : ''}><option value="">${e(T.avvio.coord.another)}</option>${bot.map((b) => `<option value="${e(b.id)}"${altro && altro.id === b.id ? ' selected' : ''}>${e(b.nome)}${b.inPausa ? ` (${e(T.avvio.coord.paused)})` : ''}</option>`).join('')}</select>${altro ? tasto('coordina:' + altro.id, T.avvio.coord.use(altro.nome), !p) : ''}${tasto('coordina:', T.avvio.coord.none)}</div>
      ${cosa(T.avvio.whatChanges, T.avvio.coord.changes)}`
  }
  if (id === 'scelte') {
    const scelto = ui.bozza !== undefined ? ui.bozza : invioDi(q)
    const capo = botCoordinatore(q)
    const riga = (valore, nome, sotto) => `<label><input type="radio" name="av-scelte" value="${e(valore)}" data-avvio-scelte data-k="avvio:scelte:${e(valore)}"${scelto === valore ? ' checked' : ''} /><span>${e(nome)}<small>${e(sotto)}</small></span></label>`
    // Un bot scelto dal menu di sempre che non è chi tiene la coda resta tra le scelte, col suo nome.
    const altro = scelto && scelto !== SUO && (!capo || capo.id.toLowerCase() !== scelto.toLowerCase()) ? (q.bot || []).find((b) => b.id.toLowerCase() === scelto.toLowerCase()) : undefined
    return `<p>${e(T.avvio.choices.body)}</p>
      <div class="av-scelte" role="radiogroup" aria-label="${e(T.coda.sendChoicesTo)}">${riga('', T.coda.nobody, T.avvio.choices.keepSub)}${riga(SUO, T.coda.theBotThatAsked, T.avvio.choices.askedSub)}${capo ? riga(capo.id, capo.nome, T.avvio.choices.botSub(capo.nome)) : ''}${altro ? riga(altro.id, altro.nome, T.avvio.choices.botSub(altro.nome)) : ''}</div>
      ${cosa(T.avvio.whatSent, T.avvio.choices.sent, !scelto)}
      <div class="av-tasti">${tasto('scelte-salva', scelto ? T.avvio.choices.turnOn : T.avvio.choices.keep, true)}</div>`
  }
  if (id === 'server') {
    const nomi = a.server || []
    return `<p>${e(T.avvio.server.body(nomi.length, nomi.join(', ')))}</p>
      ${cosa(T.avvio.ifOn, T.avvio.server.on)}
      <div class="av-tasti">${tasto('server:si', nomi.length === 1 ? T.avvio.server.read(nomi[0]) : T.avvio.server.readAll, true)}${tasto('server:no', T.avvio.server.keep)}</div>`
  }
  return `<p>${e(T.avvio.groups.body)}</p>
      ${cosa(T.avvio.ifOn, T.avvio.groups.on)}
      <div class="av-tasti">${tasto('gruppi:si', T.avvio.groups.follow, true)}${tasto('gruppi:no', T.avvio.groups.keep)}</div>`
}

/** How many steps there are and how many are done. */
export const conti = (q) => ({ voci: q.avvio ? q.avvio.voci.length : 0, fatte: q.avvio ? q.avvio.voci.filter((v) => v.fatta).length : 0 })

/** The “Set up Regia” list. Empty when it is hidden, closed, or there is nothing to set up. */
export function lista(q) {
  const a = q.avvio
  if (!a || !a.lista) return ''
  const nomi = NOMI()
  const { voci, fatte } = conti(q)
  const tutte = fatte === voci
  const poi = a.voci.find((v) => !v.fatta)
  const righe = a.voci
    .map((v) => {
      const aperta = ui.aperta === v.id
      return `<li class="av-voce${v.fatta ? ' fatta' : ''}"><button type="button" class="av-riga" aria-expanded="${aperta}" aria-controls="av-corpo-${v.id}" data-avvio="apri:${v.id}" data-k="avvio:apri:${v.id}"><span class="av-segno" aria-hidden="true">${v.fatta ? '[✓]' : '[ ]'}</span><span class="av-nome"><span class="av-sr">${e(v.fatta ? T.avvio.stateDone : T.avvio.stateTodo)}</span>${e(nomi[v.id])}${v.fatta ? `<span class="av-esito">${e(esitoVoce(v.id, q))}${v.id === 'bot' ? '' : ` · ${e(T.avvio.change)}`}</span>` : ''}</span><span class="av-freccia" aria-hidden="true">${aperta ? '▾' : '▸'}</span></button>${aperta ? `<div class="av-corpo" id="av-corpo-${v.id}">${corpoVoce(v.id, q)}</div>` : ''}</li>`
    })
    .join('')
  return `<section class="av-lista${ui.tutta || tutte ? '' : ' stretta'}" aria-labelledby="av-lista-t">
    <div class="av-testa"><h3 id="av-lista-t">${e(T.avvio.title)}</h3><span class="av-quante">${e(T.avvio.done(fatte, voci))}</span><button type="button" class="av-link" data-avvio="nascondi" data-k="avvio:nascondi">${e(T.avvio.hide)}</button></div>
    <div class="av-metro" aria-hidden="true">${a.voci.map((v) => `<i class="${v.fatta ? 'f' : ''}"></i>`).join('')}</div>
    ${tutte ? `<p class="av-fatto">${e(T.avvio.allSet)} <button type="button" class="av-link" data-avvio="finita" data-k="avvio:finita">${e(T.avvio.close)}</button></p>` : `<p class="av-nota">${e(T.avvio.note)}</p>`}
    ${poi ? `<button type="button" class="av-prossima" data-avvio="apri:${poi.id}" data-k="avvio:prossima"><span><b>${e(T.avvio.next)}</b> ${e(nomi[poi.id])}</span><span class="av-tutte">${e(T.avvio.all(voci))} ▸</span></button>` : ''}
    <ul>${righe}</ul>
  </section>`
}

/** The card of an Overview with no bots: what Regia is, and that the next step is in Orca. Only when Orca's CLI answered and lists none. */
export function nessunBot(q) {
  const a = q.avvio
  if (!a || a.bot > 0 || !(q.fonti && q.fonti.cli && q.fonti.cli.ok) || (q.botInArrivo || []).length) return ''
  return `<section class="av-vuoto" aria-labelledby="av-vuoto-t"><h3 id="av-vuoto-t">${e(T.avvio.empty.title)}</h3><p>${e(T.avvio.empty.body)}</p><ol><li><b aria-hidden="true">1</b>${e(T.avvio.empty.one)}</li><li><b aria-hidden="true">2</b>${e(T.avvio.empty.two)}</li></ol><div class="av-tasti">${tasto('rileggi', T.avvio.empty.again, true)}</div><p class="av-piccolo">${e(T.avvio.empty.cli)}</p></section>`
}

/** The one-line hint of a view: shown until it is closed, then never again. */
export function cenno(vista, q) {
  const a = q.avvio
  const testo = T.avvio.hint[vista]
  if (!a || typeof testo !== 'string' || a.cenni.includes('*') || a.cenni.includes(vista)) return ''
  return `<div class="av-cenno" role="note"><p>${e(testo)}</p><button type="button" data-avvio="cenno:${e(vista)}" data-k="avvio:cenno:${e(vista)}" aria-label="${e(T.avvio.hint.close)}" title="${e(T.avvio.hint.close)}">✕</button></div>`
}

/** The single line for whoever updates: what is new, and where the list is. */
export function novita(q) {
  if (!q.avvio || !q.avvio.novita) return ''
  return `<div class="av-cenno nuovo" role="note"><p><b>${e(T.avvio.whatsNew.lead)}</b> ${e(T.avvio.whatsNew.text)}</p><button type="button" data-avvio="novita" data-k="avvio:novita" aria-label="${e(T.avvio.whatsNew.close)}" title="${e(T.avvio.whatsNew.close)}">✕</button></div>`
}

/**
 * A view with the guided start around it. On the Overview: the line for whoever updates, the “No bots yet” card, and
 * the list next to the view (beside it when there is room, above it in the sidebar). The hint of a view waits until
 * the list is not there: one explanation at a time.
 */
export function attorno(vista, q, html) {
  if (!q.avvio) return html
  const prima = vista === 'panoramica'
  const l = prima ? lista(q) : ''
  const vuoto = prima ? nessunBot(q) : ''
  // Senza bot la Overview ha già la sua carta: la riga che spiega il diagramma aspetta che ce ne sia uno.
  const sopra = (prima ? novita(q) : '') + vuoto + (l || vuoto ? '' : cenno(vista, q))
  return l ? `${sopra}<div class="av-due">${l}<div class="av-resto">${html}</div></div>` : sopra + html
}

/**
 * Before the first choice is sent from here, under the options of the question: what is about to leave, to whom, and
 * that the item changes in Orca when the bot records the choice. «Send» is the same button as the option (same item,
 * same event, same fingerprints), marked as confirmed: the click goes down the same road.
 */
/** For how long after an explanation opens its «Send» stays off: the click that opened or moved it, or the second click of a double click, must not be able to land on it. */
export const ATTESA_SEND_MS = 700

export function conferma({ v, q, o, opzione, bot, dove, gemelle = [], quando = 0, blocco = false }) {
  // Appena aperta, «Send» è spento: si riaccende da solo dopo un attimo (regia.js ridisegna). Con `blocco` resta spento
  // finché il puntatore non si muove o non arriva un tasto: l'opzione premuta si è spostata, e lui può esserle finito sotto.
  const spento = blocco || Date.now() - quando < ATTESA_SEND_MS
  const d = v.domanda
  // Una riga che risponde a più item: quanti messaggi partono e per quali item, come l'elenco sopra i tasti. Il titolo
  // è quello che parte nel messaggio (`titolo`, dal worker), intero: non quello accorciato delle altre viste.
  const membri = [v, ...gemelle]
  const molti = membri.length > 1
  const elenco = molti ? `<ul class="av-item">${membri.map((m) => `<li><b>${e(T.fila.itemNumber(m.numero))}</b> ${e(typeof m.titolo === 'string' ? m.titolo : '')}</li>`).join('')}</ul>` : ''
  const anche = gemelle.length ? ` data-anche="${e(gemelle.map((g) => g.uid).join(' '))}" data-anche-impronte="${e(gemelle.map((g) => (g.domanda && g.domanda.impronta) || '-').join(' '))}"` : ''
  const chiave = `${v.uid}:${q}:${o}`
  // La spiegazione prende il fuoco quando si apre, e non è un tasto: un Invio lì non manda niente. Da lì Tab porta a «Send».
  return `<div class="av-prima" role="group" tabindex="-1" data-k="avvio:prima:${dove}:${e(chiave)}" aria-labelledby="av-prima-${e(chiave)}">
    <h4 id="av-prima-${e(chiave)}">${e(T.avvio.first.title)}</h4>
    <p>${e(molti ? T.avvio.first.introMany(membri.length) : T.avvio.first.intro)}</p>${elenco}
    <p>${e(T.avvio.first.what)}</p>
    <ol><li><b aria-hidden="true">1</b>${e(molti ? T.avvio.first.oneMany(LETTERE[o] || '·', opzione.etichetta, bot) : T.avvio.first.one(LETTERE[o] || '·', opzione.etichetta, bot, v.numero))}</li><li><b aria-hidden="true">2</b>${e(molti ? T.avvio.first.twoMany(bot) : T.avvio.first.two(bot))}</li><li><b aria-hidden="true">3</b>${e(molti ? T.avvio.first.threeMany : T.avvio.first.three)}</li></ol>
    <div class="av-tasti"><button type="button" class="av-tasto primo" data-scelta="${e(v.uid)}" data-evento="${e(d.evento)}" data-impronta="${e(d.impronta || '')}" data-q="${q}" data-o="${o}"${anche} data-confermata="1" data-k="avvio:manda:${dove}:${e(chiave)}"${spento ? ' aria-disabled="true"' : ''}>${e(T.avvio.first.send(bot))}</button><button type="button" class="av-tasto" data-avvio="non-mandare" data-uid="${e(v.uid)}" data-evento="${e(d.evento)}" data-q="${q}" data-o="${o}" data-k="avvio:non-mandare:${dove}:${e(chiave)}">${e(T.avvio.first.dont)}</button></div>
    <p class="av-piccolo">${e(T.avvio.first.once)}</p>
  </div>`
}

/**
 * A click on an option has to show the explanation first: sending is on, it was never shown, and this is not its
 * «Send». While the worker does not know yet who arrives (`avvioInAttesa`: the storage has not answered) it is shown
 * as well: in doubt, nothing is sent without it.
 */
export const daConfermare = (q, d) => Boolean(q && (q.avvio ? q.avvio.conferma : q.avvioInAttesa === true)) && !('confermata' in d)

/** The «Setup» section of the preferences: a switch shows or hides the list, and a button brings the hints back. */
export function sezioneAvvio(q) {
  const a = q && q.avvio
  if (!a) return ''
  const { voci, fatte } = conti(q)
  return `<fieldset class="pref"><legend class="pref-t">${e(T.avvio.prefs.title)}</legend><p class="pref-n">${e(voci ? T.avvio.prefs.line(fatte, voci) : T.avvio.prefs.nothing)}</p><label class="pref-r"><input type="checkbox" role="switch" data-pref="avvio"${a.lista ? ' checked' : ''}${a.lista || voci ? '' : ' disabled'} /><span>${e(T.avvio.prefs.show)}</span></label><div class="av-tasti">${tasto('cenni', T.avvio.prefs.hints, false, a.cenni.length ? '' : ' disabled')}</div><p class="muto pref-n">${e(T.avvio.prefs.where)}</p></fieldset>`
}

/** The mark on the gear of the preferences: a new install with the list hidden and something still to answer. */
export const daFinire = (q) => Boolean(q && q.avvio && q.avvio.nuova && !q.avvio.lista && conti(q).fatte < conti(q).voci)

/**
 * A click of the guided start. `d` is the dataset of the button; `dip` is what regia.js gives:
 * `chiedi(nome, dati)` (a request to the worker), `quadro()` (the picture now), `avvio(a)` (puts the new guided start
 * in the picture), `ricarica(nome)` (reads the picture again), `dice(testo)` (the status line), `disegna()`,
 * `fuoco(chiave)`. Every change goes through the worker; nothing is sent to any bot from here.
 */
export async function gesto(d, dip) {
  const [nome, arg = ''] = String(d.avvio || '').split(':')
  const q = dip.quadro()
  if (!q || !q.avvio) return
  // Una richiesta che cambia quello che l'avvio ricorda: il worker ridà l'avvio com'è adesso.
  const ricorda = async (chiesta) => {
    let r
    try {
      r = await dip.chiedi('regia.avvio', chiesta)
    } catch (errore) {
      r = { errore: String((errore && (errore.message || errore.code)) || errore) }
    }
    if (!r || r.errore || !r.avvio) {
      dip.dice(T.avvio.failed((r && r.errore) || ''))
      return false
    }
    dip.avvio(r.avvio)
    return true
  }
  // Una richiesta che cambia un'impostazione o un menu che c'è già: detto com'è andata, poi il quadro si rilegge.
  const cambia = async (richiesta, dati, detto) => {
    // Una alla volta: un secondo clic mentre la prima è in viaggio non ne fa partire un'altra, e i tasti sono spenti.
    if (ui.occupato) return false
    ui.occupato = true
    dip.disegna()
    let r
    try {
      r = await dip.chiedi(richiesta, dati)
    } catch (errore) {
      r = { errore: String((errore && (errore.message || errore.code)) || errore) }
    } finally {
      ui.occupato = false
    }
    if (!r || r.errore) {
      dip.disegna()
      dip.dice(T.avvio.failed((r && r.errore) || ''))
      return false
    }
    ui.aperta = ''
    ui.bozza = undefined
    ui.altro = ''
    dip.dice(detto)
    await dip.ricarica('regia.quadro')
    return true
  }
  if (nome === 'apri') {
    ui.aperta = ui.tutta && ui.aperta === arg ? '' : arg
    ui.tutta = true
    ui.bozza = undefined
    ui.altro = ''
    dip.disegna()
    dip.fuoco('avvio:apri:' + arg)
  } else if (nome === 'nascondi') {
    if (await ricorda({ fa: 'nascondi' })) dip.dice(T.avvio.prefs.hidden)
    dip.disegna()
    // Dal suo interruttore, nel riquadro delle preferenze, il fuoco resta dov'è.
    if (arg !== 'pref') dip.fuoco('prefs')
  } else if (nome === 'mostra') {
    ui.tutta = true
    if (await ricorda({ fa: 'mostra' })) dip.dice(T.avvio.prefs.shown)
    dip.disegna()
  } else if (nome === 'finita') {
    await ricorda({ fa: 'finita' })
    dip.disegna()
    dip.fuoco('prefs')
  } else if (nome === 'cenno') {
    if (await ricorda({ fa: 'cenno', vista: arg })) dip.dice(T.avvio.hint.closed)
    dip.disegna()
  } else if (nome === 'cenni') {
    if (await ricorda({ fa: 'cenni' })) dip.dice(T.avvio.prefs.hintsBack)
    dip.disegna()
  } else if (nome === 'novita') {
    await ricorda({ fa: 'novita' })
    dip.disegna()
  } else if (nome === 'rileggi') {
    await dip.ricarica('regia.aggiorna')
  } else if (nome === 'coordina') {
    const bot = (q.bot || []).find((b) => b.id === arg)
    if (arg && !bot) return
    if (await cambia('regia.avvio.coordina', { bot: arg }, bot ? T.avvio.coord.savedBot(bot.nome) : T.avvio.coord.savedNone)) dip.fuoco('avvio:apri:coordinatore')
  } else if (nome === 'scelte-salva') {
    const scelto = ui.bozza !== undefined ? ui.bozza : invioDi(q)
    const prima = invioDi(q)
    const bot = (q.bot || []).find((b) => b.id.toLowerCase() === scelto.toLowerCase())
    const chi = scelto === SUO ? T.coda.theBotThatAsked : bot ? bot.nome : ''
    // Il menu di sempre: si scrive solo se cambia. «Lascia com'è» è una risposta, e la ricorda l'avvio.
    if (scelto !== prima && !(await cambia('regia.botScelte', { bot: scelto }, scelto ? T.avvio.choices.savedOn(chi) : T.avvio.choices.savedOff))) return
    if (await ricorda({ fa: 'detto', voce: 'scelte' })) {
      ui.aperta = ''
      ui.bozza = undefined
      dip.dice(scelto ? T.avvio.choices.savedOn(chi) : T.avvio.choices.savedOff)
    }
    dip.disegna()
    dip.fuoco('avvio:apri:scelte')
  } else if (nome === 'server') {
    if (arg === 'si') {
      const noti = (q.fonti && q.fonti.cli && q.fonti.cli.server) || []
      if (await cambia('regia.server', { server: noti.length === 1 ? noti[0].via : '*' }, T.avvio.server.savedOn)) dip.fuoco('avvio:apri:server')
    } else if (await ricorda({ fa: 'detto', voce: 'server' })) {
      ui.aperta = ''
      dip.dice(T.avvio.server.savedOff)
      dip.disegna()
      dip.fuoco('avvio:apri:server')
    }
  } else if (nome === 'gruppi') {
    if (arg === 'si') {
      if (await cambia('regia.gruppi', { segui: true }, T.avvio.groups.savedOn)) dip.fuoco('avvio:apri:gruppi')
    } else if (await ricorda({ fa: 'detto', voce: 'gruppi' })) {
      ui.aperta = ''
      dip.dice(T.avvio.groups.savedOff)
      dip.disegna()
      dip.fuoco('avvio:apri:gruppi')
    }
  }
}

/** A radio of the “answers” step was ticked: nothing is saved until its button is pressed. */
export function bozzaScelte(valore, dip) {
  ui.bozza = String(valore ?? '')
  dip.disegna()
  dip.fuoco('avvio:scelte:' + ui.bozza)
}

/** A bot was picked in the “another bot…” menu: nothing is saved, its «Use» button shows next to the menu. */
export function bozzaAltro(valore, dip) {
  ui.altro = String(valore ?? '')
  dip.disegna()
  dip.fuoco(ui.altro ? 'avvio:coordina:' + ui.altro : 'avvio:altro')
}
