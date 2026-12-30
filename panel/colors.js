// I template di colore del pannello: Orca (quello di serie), Terminal e High contrast, in colors.css, e Classic, in
// regia.css. Il template scelto sta su <html> come `data-colori`; il CSS fa il resto, quindi il cambio si
// vede subito, senza ricaricare.
//
// Dove si salva la scelta:
//   - nell'impostazione `colors` del plugin, se il manifest la dichiara (così si sceglie anche da Settings →
//     Plugins di Orca);
//   - se no, nello storage del plugin, chiave `colori`, come le corsie chiuse della coda: niente di nuovo nel
//     manifest, quindi nessuna nuova approvazione per chi aggiorna.
// In tutti e due i casi la sezione «colors» del riquadro «preferences» la cambia (regia.js la monta con prefs.js), e una
// scelta fatta altrove (Settings, un'altra finestra del pannello) arriva qui da sola.
//
// Pura all'import, come viste.js: niente DOM e niente `orca` finché non si chiama `avviaColori`.

/** I template, nell'ordine del menu. */
export const COLORI = ['orca', 'classic', 'terminal', 'contrast']
/**
 * Il template di chi non ne ha scelto uno: Orca dalla 0.13.0, prima Classic. Non si salva mai da
 * solo: chi ha scelto Classic ha `classic` nello storage e lo tiene. Lo stesso nome sta su <html> nelle due index.html, per
 * il primo disegno, prima che questo modulo si carichi.
 */
export const COLORI_PREDEFINITI = 'orca'
/** La chiave nello storage del plugin. */
export const CHIAVE_COLORI = 'colori'
/** La chiave dell'impostazione, se il manifest la dichiara. */
export const IMPOSTAZIONE_COLORI = 'colors'

export const coloreValido = (v) => typeof v === 'string' && COLORI.includes(v)

const e = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

/**
 * La sezione «colors» del riquadro «preferences»: un radio per template, che prefs.css veste da interruttore.
 * `t` è il blocco `colori` di testi.js. Ogni radio ha `data-pref="colori"`, così dopo un ridisegno il focus torna su
 * quello scelto (prefs.js).
 */
export function sezioneColori(attuale, t) {
  const scelto = coloreValido(attuale) ? attuale : COLORI_PREDEFINITI
  const voce = (v) =>
    `<label class="pref-r"><input type="radio" name="pref-colori" value="${v}"${v === scelto ? ' checked' : ''} data-pref="colori"><span>${e(t.nomi[v])} <span class="muto">${e(t.brevi[v])}</span></span></label>`
  return `<fieldset class="pref" title="${e(t.hint)}"><legend class="pref-t">${e(t.head)}</legend><div class="pref-gruppo" role="radiogroup" aria-label="${e(t.label)}">${COLORI.map(voce).join('')}</div></fieldset>`
}

/**
 * Legge la scelta, la mette su <html>, segue i cambi fatti altrove e dà `scegli`, che il menu chiama.
 * `cambiato(v)` si chiama quando il template cambia senza `scegli`: da fuori, o alla prima lettura (anche se arriva
 * tardi, dopo il primo disegno).
 * Restituisce `{ pronto, attuale, scegli }`: `pronto` si risolve quando la prima lettura è finita.
 */
export function avviaColori(api, { radice = globalThis.document?.documentElement, cambiato = () => {} } = {}) {
  let attuale = COLORI_PREDEFINITI
  // 'impostazione' se il manifest dichiara `colors` (get ne dà il valore), 'storage' se no.
  let fonte = 'storage'
  // L'ultimo che si sa salvato: è lì che si torna se una scelta non si salva.
  let salvato = COLORI_PREDEFINITI
  const metti = (v) => {
    attuale = coloreValido(v) ? v : COLORI_PREDEFINITI
    if (radice) radice.dataset.colori = attuale
  }
  const leggi = async () => {
    try {
      const v = await api?.settings?.get?.(IMPOSTAZIONE_COLORI)
      if (coloreValido(v)) {
        fonte = 'impostazione'
        return v
      }
    } catch {
      // Nessuna impostazione da leggere: si guarda lo storage.
    }
    fonte = 'storage'
    try {
      const v = await api?.storage?.get?.(CHIAVE_COLORI)
      if (coloreValido(v)) return v
    } catch {
      // Lo storage non risponde: il template di serie.
    }
    return COLORI_PREDEFINITI
  }
  // Più letture possono incrociarsi (un cambio da Settings mentre si sceglie dal menu): vale l'ultima partita.
  let giro = 0
  const rileggi = async () => {
    const mio = ++giro
    const v = await leggi()
    if (mio !== giro) return
    const prima = attuale
    metti(v)
    salvato = attuale
    if (attuale !== prima) cambiato(attuale)
  }
  const pronto = rileggi()
  const segui = (chiave) => (cambio) => {
    if (cambio && typeof cambio.key === 'string' && cambio.key !== chiave) return
    void rileggi()
  }
  try {
    api?.settings?.onDidChange?.(segui(IMPOSTAZIONE_COLORI))
    api?.storage?.onDidChange?.(segui(CHIAVE_COLORI))
  } catch {
    // Un Orca senza questi eventi: la scelta fatta altrove arriva alla prossima apertura del pannello.
  }

  /** Mette subito il template scelto e lo salva; se il salvataggio non riesce torna l'ultimo salvato. */
  async function scegli(v) {
    if (!coloreValido(v)) return { ok: false, errore: String(v) }
    const mio = ++giro
    metti(v)
    try {
      if (fonte === 'impostazione') await api.settings.set(IMPOSTAZIONE_COLORI, v)
      else await api.storage.set(CHIAVE_COLORI, v)
      salvato = v
      return { ok: true }
    } catch (errore) {
      // Se intanto si è scelto altro, decide quella scelta.
      if (mio === giro) metti(salvato)
      return { ok: false, errore: errore?.code || errore?.message || String(errore) }
    }
  }
  return { pronto, attuale: () => attuale, scegli }
}
