// Il tasto «[ prefs ]» della barra e il suo riquadro: le preferenze di chi guarda, fatte di sezioni indipendenti.
// Il riquadro non sa cosa c'è dentro: ogni sezione porta il suo HTML e gestisce i suoi input. Oggi ci sono «platform
// and model» (models.js), «colors» (colors.js), «chats view» (chat.js) e «agents» (contesto.js), montate in regia.js;
// un'altra si aggiunge passando un oggetto in più a `montaPrefs`. Una sezione che disegna '' non compare.
//
// Una sezione è un oggetto:
//   {
//     id: 'colori',                      // unico; il riquadro lo mette in `data-sezione`
//     disegna: () => '<fieldset class="pref">…</fieldset>',  // l'HTML, ridisegnato a ogni apertura e dopo un cambio
//     cambia: (el) => true               // un input della sezione è cambiato: true per ridisegnare il riquadro
//   }
// `cambia` riceve solo gli eventi `change` nati dentro la sua sezione. Dopo il ridisegno il focus torna sull'input
// equivalente (stesso `data-pref` e, per un radio, stesso `value`; o stesso `id`, o stesso `name`); anche dopo
// `ridisegna()`, se il focus era nel riquadro.
import { T } from './testi.js'

const e = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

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
 * Monta il tasto e il riquadro (DOM: solo nel pannello). Il tasto apre e chiude; un clic fuori o Esc chiude, e con Esc il
 * focus torna al tasto. Torna `{ ridisegna, chiudi, lingua }` (`lingua()`: le parole sono cambiate, si riscrive): `ridisegna()` rifà il riquadro se è aperto, per quando una
 * preferenza cambia da fuori (un'altra finestra, le impostazioni di Orca).
 */
export function montaPrefs({ tasto, riquadro, sezioni }) {
  const nulla = { ridisegna: () => {}, chiudi: () => {}, lingua: () => {} }
  if (!tasto || !riquadro) return nulla
  // Le parole del tasto: si rimettono quando cambia la lingua (`lingua()` qui sotto).
  const vesti = () => {
    tasto.textContent = T.prefs.button
    tasto.title = T.prefs.title
    riquadro.setAttribute('aria-label', T.prefs.title)
  }
  vesti()
  const aperto = () => !riquadro.hidden
  const disegna = () => {
    riquadro.innerHTML = riquadroPrefs(sezioni)
  }
  // Rifà il riquadro e rimette il focus sull'input equivalente a `el`, se `el` era dentro.
  const disegnaTenendo = (el) => {
    const sezione = el instanceof Element ? el.closest('[data-sezione]')?.dataset.sezione : undefined
    const dove = sezione ? selettoreDi(el) : ''
    disegna()
    if (dove) riquadro.querySelector(`[data-sezione="${cssEsc(sezione)}"] ${dove}`)?.focus()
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

/**
 * Una sezione fatta di caselle, spente finché non si accendono, salvate insieme sotto `chiave`. `da`: quello che c'è nello
 * storage, un sì o un no per campo; `voci`: le parole di ogni casella; `note`: le righe sotto. Legge la preferenza, la salva
 * quando cambia e, a cose salvate, chiama `cambiate`: chi legge lo storage è il worker, e prima non lo sa. `cambiate(true)`:
 * la scelta è cambiata altrove. Lo storage che non risponde non rompe niente.
 */
export async function sezioneSpunte({ storage, cambiate, id, chiave, da, titolo, voci, note }) {
  const leggi = async () => {
    try {
      return da(await storage?.get(chiave))
    } catch {
      return da(null)
    }
  }
  const salva = async () => {
    try {
      await storage?.set(chiave, campi)
    } catch {
      // Non si salva: il worker non lo sa, e resta tutto com'era.
    }
    cambiate()
  }
  let campi = await leggi()
  const sezione = {
    id,
    disegna: () => `<fieldset class="pref"><legend class="pref-t">${e(titolo())}</legend>${Object.entries(voci()).map(([campo, testo]) => `<label class="pref-r"><input type="checkbox"${campi[campo] ? ' checked' : ''} data-pref="${id}-${campo}"><span>${e(testo)}</span></label>`).join('')}</fieldset>${note().map((t) => `<p class="pref-n muto">${e(t)}</p>`).join('')}`,
    cambia: (el) => {
      const campo = Object.keys(voci()).find((c) => el.dataset.pref === `${id}-${c}`)
      if (!campo) return false
      campi = { ...campi, [campo]: el.checked }
      void salva()
      return true
    }
  }
  try {
    storage?.onDidChange?.((cambio) => {
      if (cambio && typeof cambio.key === 'string' && cambio.key !== chiave) return
      void leggi().then((nuovi) => {
        if (Object.keys(nuovi).every((k) => nuovi[k] === campi[k])) return
        campi = nuovi
        cambiate(true)
      })
    })
  } catch {
    // Un Orca senza questo evento: la scelta fatta altrove arriva alla prossima apertura.
  }
  return { sezione }
}
