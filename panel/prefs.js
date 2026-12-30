// Il tasto «preferences» della barra (un ingranaggio) e il suo riquadro: le preferenze di chi guarda, fatte di sezioni
// indipendenti. Il riquadro non sa cosa c'è dentro: ogni sezione porta il suo HTML e gestisce i suoi input. Oggi ci sono
// la lingua (lingua.js), «platform and model» (models.js), «colors» (colors.js) e quelle qui sotto, montate in regia.js;
// un'altra si aggiunge passando un oggetto in più a `montaPrefs`. Una sezione che disegna '' non compare.
//
// Una sezione è un oggetto:
//   {
//     id: 'colori',                      // unico; il riquadro lo mette in `data-sezione`
//     disegna: () => '<fieldset class="pref">…</fieldset>',  // l'HTML, ridisegnato a ogni apertura e dopo un cambio
//     cambia: (el) => true               // un input della sezione è cambiato: true per ridisegnare il riquadro
//   }
// Ogni opzione è una riga `<label class="pref-r"><input …><span>parole</span></label>`, che prefs.css veste da interruttore a
// scorrimento: una casella con `role="switch"` per un sì o no, un radio dove si sceglie una voce sola (accenderne una spegne
// le altre, e quella accesa non si spegne da sola).
// `cambia` riceve solo gli eventi `change` nati dentro la sua sezione. Il ridisegno aggiorna quello che c'è, senza rifarlo:
// così il cursore scorre, e un interruttore che non si è salvato torna com'era. Se una parte è rifatta, il focus torna sull'input
// equivalente (stesso `data-pref` e, per un radio, stesso `value`; o stesso `id`, o stesso `name`); anche dopo
// `ridisegna()`, se il focus era nel riquadro.
import { T } from './testi.js'

const e = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

/**
 * La sezione «Orca groups»: l'interruttore che fa seguire i gruppi, i pin e l'ordine della barra di Orca, con una riga
 * che dice cosa legge. C'è solo dove il quadro porta `seguiOrca` (dove i gruppi si leggono sempre non c'è niente da scegliere).
 */
export function sezioneGruppi(segue) {
  if (typeof segue !== 'boolean') return ''
  return `<fieldset class="pref"><legend class="pref-t">${e(T.prefs.groupsTitle)}</legend><label class="pref-r"><input type="checkbox" role="switch" data-pref="gruppi"${segue ? ' checked' : ''} /><span>${e(T.prefs.groupsFollow)}</span></label><p class="muto pref-n">${e(T.prefs.groupsNote)}</p></fieldset>`
}

/**
 * La sezione «Board»: l'interruttore «Ask the bot to move an item», con una riga che dice che cosa fa. C'è solo dove
 * il quadro porta `chiediAlBot` (dove la board può sempre chiedere non c'è niente da scegliere). Parte spento.
 */
export function sezioneSposta(acceso) {
  if (typeof acceso !== 'boolean') return ''
  return `<fieldset class="pref"><legend class="pref-t">${e(T.prefs.askTitle)}</legend><label class="pref-r"><input type="checkbox" role="switch" data-pref="sposta"${acceso ? ' checked' : ''} /><span>${e(T.prefs.askSwitch)}</span></label><p class="muto pref-n">${e(T.prefs.askNote)}</p></fieldset>`
}

/** L'HTML del riquadro: le sezioni nell'ordine dato, ognuna nel suo contenitore. Una sezione che si rompe non porta via le altre. */
export function riquadroPrefs(sezioni) {
  return (sezioni ?? [])
    .map((s) => {
      let html = ''
      try {
        html = s.disegna()
      } catch {
        html = ''
      }
      return html ? `<div class="pref-sezione" data-sezione="${e(s.id)}">${html}</div>` : ''
    })
    .join('')
}

/** Come ritrovare, dopo il ridisegno, l'input appena cambiato. Vuoto: non si ritrova. */
const cssEsc = (x) => (globalThis.CSS?.escape ? CSS.escape(x) : String(x).replace(/["\\]/g, '\\$&'))
function selettoreDi(el) {
  if (el.dataset?.pref) return `[data-pref="${cssEsc(el.dataset.pref)}"]${el.type === 'radio' ? `[value="${cssEsc(el.value)}"]` : ''}`
  if (el.id) return `#${cssEsc(el.id)}`
  if (el.name) return `[name="${cssEsc(el.name)}"]${el.type === 'radio' ? `[value="${cssEsc(el.value)}"]` : ''}`
  return ''
}

/**
 * Porta `qui` a essere come `la` (lo stesso HTML disegnato di nuovo) toccando solo quello che cambia: parole, attributi e
 * stato degli input. Dove i figli non sono gli stessi si sostituiscono.
 */
function allinea(qui, la) {
  if (qui.nodeType === 3) {
    if (qui.data !== la.data) qui.data = la.data
    return
  }
  if (qui.nodeType === 1) {
    for (const a of la.attributes) if (qui.getAttribute(a.name) !== a.value) qui.setAttribute(a.name, a.value)
    for (const a of [...qui.attributes]) if (!la.hasAttribute(a.name)) qui.removeAttribute(a.name)
    // L'attributo `checked` è solo la partenza: dopo un clic conta la proprietà.
    if (qui.nodeName === 'INPUT') qui.checked = la.checked
  }
  const suoi = [...qui.childNodes], nuovi = [...la.childNodes]
  if (suoi.length !== nuovi.length || suoi.some((x, i) => x.nodeName !== nuovi[i].nodeName)) qui.replaceChildren(...nuovi)
  else suoi.forEach((x, i) => allinea(x, nuovi[i]))
}

/**
 * Monta il tasto e il riquadro (DOM: solo nel pannello). Il tasto apre e chiude; un clic fuori o Esc chiude, e con Esc il
 * focus torna al tasto. Torna `{ ridisegna, chiudi, lingua }` (`lingua()`: le parole sono cambiate, si riscrive): `ridisegna()` rifà il riquadro se è aperto, per quando una
 * preferenza cambia da fuori (un'altra finestra, le impostazioni di Orca).
 */
export function montaPrefs({ tasto, riquadro, sezioni }) {
  const nulla = { ridisegna: () => {}, chiudi: () => {}, lingua: () => {} }
  if (!tasto || !riquadro) return nulla
  // Le parole del tasto: si rimettono quando cambia la lingua (`lingua()` qui sotto).
  const vesti = () => {
    tasto.title = T.prefs.button
    tasto.setAttribute('aria-label', T.prefs.button)
    riquadro.setAttribute('aria-label', T.prefs.title)
  }
  vesti()
  const aperto = () => !riquadro.hidden
  const disegna = () => {
    const nuovo = document.createElement('template')
    nuovo.innerHTML = riquadroPrefs(sezioni)
    const dentro = [...nuovo.content.children], ora = [...riquadro.children]
    // Le stesse sezioni di prima: si aggiornano. Se una è comparsa o sparita, si rifà tutto.
    if (dentro.length === ora.length && dentro.every((s, i) => s.dataset.sezione === ora[i].dataset.sezione)) dentro.forEach((s, i) => allinea(ora[i], s))
    else riquadro.replaceChildren(...dentro)
  }
  // Rifà il riquadro e rimette il focus sull'input equivalente a `el`, se `el` era dentro.
  const disegnaTenendo = (el) => {
    const sezione = el instanceof Element ? el.closest('[data-sezione]')?.dataset.sezione : undefined
    const dove = sezione ? selettoreDi(el) : ''
    disegna()
    if (dove && document.activeElement !== el) riquadro.querySelector(`[data-sezione="${cssEsc(sezione)}"] ${dove}`)?.focus()
  }
  const chiudi = () => {
    riquadro.hidden = true
    tasto.setAttribute('aria-expanded', 'false')
  }
  tasto.addEventListener('click', (evento) => {
    evento.stopPropagation()
    const apri = !aperto()
    if (apri) disegna()
    riquadro.hidden = !apri
    tasto.setAttribute('aria-expanded', String(apri))
  })
  riquadro.addEventListener('click', (evento) => evento.stopPropagation())
  riquadro.addEventListener('change', (evento) => {
    const el = evento.target
    if (!(el instanceof HTMLElement)) return
    const box = el.closest('[data-sezione]')
    const sezione = box && sezioni.find((s) => s.id === box.dataset.sezione)
    if (!sezione) return
    let ridisegna = false
    try {
      ridisegna = Boolean(sezione.cambia?.(el))
    } catch {
      ridisegna = true
    }
    if (ridisegna) disegnaTenendo(el)
  })
  document.addEventListener('click', () => aperto() && chiudi())
  document.addEventListener('keydown', (evento) => {
    if (evento.key === 'Escape' && aperto()) {
      chiudi()
      tasto.focus()
    }
  })
  const ridisegna = () => aperto() && disegnaTenendo(riquadro.contains(document.activeElement) ? document.activeElement : null)
  return {
    ridisegna,
    chiudi,
    /** La lingua è cambiata: il tasto e, se è aperto, il riquadro si riscrivono. */
    lingua: () => {
      vesti()
      ridisegna()
    }
  }
}
