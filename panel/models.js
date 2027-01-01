// Su cosa gira un agente, a parole: la piattaforma (Claude, Codex, Cursor…) e il modello. Corta, «Claude · Opus 5.5»;
// lunga, «Claude Code · claude-opus-5-5 · effort xhigh». Solo quello che il quadro dice: un modello o uno sforzo che non
// si sanno non si scrivono (resta «Claude»), e non si indovinano dal tipo di agente. Funzioni pure, come viste.js; in fondo la sezione
// «platform and model» del riquadro «preferences» (prefs.js), che regia.js monta.
// Le preferenze (mostrare sì o no, corta o lunga) stanno nello storage del pannello (storage:own, già concesso):
// sono di chi guarda, non cambiano quello che il worker legge, e non chiedono una nuova approvazione del plugin.
import { T } from './testi.js'

const e = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

/** La chiave nello storage del pannello. */
export const CHIAVE_MODELLI = 'modelli.preferenze'
/** Le preferenze di partenza: si vede, in breve. */
export const PREF_MODELLI = Object.freeze({ vedi: true, lunga: false })
/** Le preferenze da quello che c'è nello storage: un valore che non torna vale come quello di partenza. */
export function prefModelli(x) {
  const ok = x && typeof x === 'object'
  return { vedi: ok && typeof x.vedi === 'boolean' ? x.vedi : PREF_MODELLI.vedi, lunga: ok && typeof x.lunga === 'boolean' ? x.lunga : PREF_MODELLI.lunga }
}
/** Le preferenze che regia.js mette nel quadro prima di disegnarlo (`q.prefModelli`); senza, quelle di partenza. */
export const prefDi = (q) => prefModelli(q && q.prefModelli)

/** La piattaforma in breve: «Claude Code» si legge «Claude»; le altre hanno già un nome corto. */
const CORTE = { 'claude code': 'Claude', 'cursor-agent': 'Cursor', 'gemini cli': 'Gemini', 'grok cli': 'Grok' }
export const piattaforma = (agente, lunga = false) => {
  const s = String(agente ?? '').trim()
  return lunga ? s : CORTE[s.toLowerCase()] || s
}

/**
 * Il nome di un modello Claude, in breve: `claude-opus-5-5` e `opus-5-5` → «Opus 5.5», `claude-sonnet-4-20250514` →
 * «Sonnet 4», `[1m]` in fondo → « 1M». Un id che non ha questa forma (`gpt-5-codex`, `gemini-2.5-pro`) resta com'è.
 */
export function nomeModello(id) {
  const s = String(id ?? '').trim()
  const m = /^(?:claude-)?(opus|sonnet|haiku|fable|mythos)-(\d{1,2})(?:-(\d{1,2}))?(?:-\d{8})?(\[1m\])?$/i.exec(s)
  if (!m) return s
  return `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2]}${m[3] ? '.' + m[3] : ''}${m[4] ? ' 1M' : ''}`
}

/**
 * Su cosa gira, in una riga. `x`: `{ agente, modello, sforzo }` com'è nel quadro (`agente` a parole, «Claude Code»).
 * Quello che non si sa non si scrive, né il modello né lo sforzo (che sta solo nella lunga). Vuota se non si sa niente.
 */
export function etichettaModello(x, lunga = false) {
  const p = piattaforma(x && x.agente, lunga)
  const modello = x && x.modello ? String(x.modello) : ''
  const m = lunga ? modello : nomeModello(modello)
  const sforzo = lunga && x && x.sforzo ? T.modelli.effort(x.sforzo) : ''
  return [p, m, sforzo].filter(Boolean).join(' · ')
}

/**
 * L'etichetta «su cosa gira» di una scheda: la forma scelta a schermo, la lunga nel `title`. Niente, se le
 * preferenze dicono di non mostrarlo o se non si sa niente (mai un bordo vuoto). `classe`: dove sta (`etichetta` tra le etichette dei figli di un bot).
 */
export function suCosa(x, q, classe = '') {
  const p = prefDi(q)
  const lunga = etichettaModello(x, true)
  const mostrata = etichettaModello(x, p.lunga)
  if (!p.vedi || !mostrata) return ''
  return `<span class="su-cosa${p.lunga ? ' a-capo' : ''}${classe ? ' ' + classe : ''}" title="${e(lunga)}">${e(mostrata)}</span>`
}

/** Per i fumetti (`data-info`): sempre la lunga, che dice tutto. Vuota se le preferenze dicono di non mostrarlo. */
export const suCosaInfo = (x, q) => (prefDi(q).vedi ? etichettaModello(x, true) : '')

/** Il riquadro delle preferenze, sotto l'ingranaggio della barra: mostrare sì o no, etichetta corta o lunga. */
export function pannelloPref(pref) {
  const p = prefModelli(pref)
  const scelta = (valore, nome, esempio) =>
    `<label class="pref-r"><input type="radio" name="pref-forma" value="${valore}"${(valore === 'lunga') === p.lunga ? ' checked' : ''}${p.vedi ? '' : ' disabled'} data-pref="forma"><span>${e(nome)} <span class="muto">${e(esempio)}</span></span></label>`
  return `<fieldset class="pref"><legend class="pref-t">${e(T.modelli.prefsHead)}</legend>
    <label class="pref-r"><input type="checkbox" role="switch"${p.vedi ? ' checked' : ''} data-pref="vedi"><span>${e(T.modelli.show)}</span></label>
    <div class="pref-gruppo pref-forma" role="radiogroup" aria-label="${e(T.modelli.form)}">${scelta('corta', T.modelli.short, T.modelli.shortEg)}${scelta('lunga', T.modelli.long, T.modelli.longEg)}</div></fieldset>
    <p class="pref-n muto">${e(T.modelli.where)}</p>`
}

/**
 * La sezione «platform and model» del riquadro «preferences» (prefs.js). Legge le preferenze dallo storage del pannello, le
 * salva quando cambiano e chiama `cambiate(pref)` perché regia.js ridisegni. Una scelta che non si salva torna com'era
 * (`cambiate(pref, true)`), e `fallita(perché)` lo fa dire. Una scelta fatta altrove (un altro
 * pannello) arriva da sola, con `cambiate(pref, true)`. Torna `{ sezione, pref }`, con le preferenze lette o
 * quelle di partenza.
 */
export async function sezioneModelli({ storage, cambiate, fallita = () => {} }) {
  let pref = { ...PREF_MODELLI }
  try {
    pref = prefModelli(await storage?.get(CHIAVE_MODELLI))
  } catch {
    // Lo storage non risponde: valgono quelle di partenza.
  }
  // L'ultima che si sa salvata, e quante volte si è scelto: conta solo l'esito dell'ultima scelta.
  let salvata = pref, scelte = 0
  const sezione = {
    id: 'modelli',
    disegna: () => pannelloPref(pref),
    cambia: (el) => {
      if (el.dataset.pref === 'vedi') pref = { ...pref, vedi: el.checked }
      else if (el.dataset.pref === 'forma') pref = { ...pref, lunga: el.value === 'lunga' }
      else return false
      const mia = pref, questa = ++scelte
      void (async () => {
        try {
          await storage?.set(CHIAVE_MODELLI, mia)
          salvata = mia
        } catch (errore) {
          if (questa === scelte) {
            pref = salvata
            cambiate(pref, true)
          }
          fallita(errore?.code || errore?.message || String(errore))
        }
      })()
      cambiate(pref)
      return true
    }
  }
  let giro = 0
  try {
    storage?.onDidChange?.((cambio) => {
      if (cambio && typeof cambio.key === 'string' && cambio.key !== CHIAVE_MODELLI) return
      const questo = ++giro
      Promise.resolve(storage.get(CHIAVE_MODELLI))
        .then((v) => {
          const nuove = prefModelli(v)
          if (questo !== giro || (nuove.vedi === pref.vedi && nuove.lunga === pref.lunga)) return
          pref = salvata = nuove
          cambiate(pref, true)
        })
        .catch(() => {})
    })
  } catch {
    // Un Orca senza questo evento: la scelta fatta altrove arriva alla prossima apertura.
  }
  return { sezione, pref }
}
