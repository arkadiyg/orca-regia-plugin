// La mira (0.13.3): un clic che manda qualcosa vale solo se quel tasto stava già sotto il puntatore quando lo si è mirato.
//
// La Queue si ridisegna da sola. Se tra la mira e il clic una riga entra sopra, i tasti scendono, e sotto il puntatore c'è
// un'altra opzione o la domanda di un altro bot: valida, quindi i controlli su item e impronta non la fermano. Qui si
// ricorda com'era la pagina prima di ogni cambiamento (l'ultima dipinta, cioè quella che si stava guardando), e quando si
// preme si guarda che cosa c'era allora in quel punto:
//   - lo stesso tasto, anche spostato di poco: vale, è quello che si è mirato;
//   - un altro tasto protetto, o niente: non parte niente, e accanto al tasto si legge «click again».
// Un tasto coperto da un riquadro (l'elenco in testata, per esempio) non era lì: nessuno poteva mirarlo.
// Un mouse che era fermo e parte quando il cambiamento si è già visto ha mirato la pagina nuova, e vale.
// Un cambiamento fatto da chi sta cliccando (aprire una riga) non è una sorpresa: se poi il puntatore si è mosso, e in quel
// punto non c'era un altro tasto protetto, vale subito. Chi scorre dopo il cambiamento ha rimirato, e vale.
// La tastiera non passa di qui: il fuoco segue il tasto per chiave, non per posizione.

/**
 * Per quanto un cambiamento conta. Dalla mira al clic passa circa mezzo secondo (portare il puntatore su un tasto, 300-600
 * ms); chi vede la pagina muoversi ci mette almeno 250 ms a reagire. Più lungo rifiuterebbe chi ha già rimirato.
 */
export const MEMORIA_MS = 600
/** Lo stesso, se dal cambiamento il mouse non si è mosso: allora il punto è per forza quello mirato prima. Leggere una domanda nuova e decidere chiede di più. */
export const FERMO_MS = 1500
/**
 * Un mouse fermo che parte così tanto dopo il cambiamento lo ha visto: a un'immagine che cambia si reagisce in 200-250 ms.
 * Chi risponde a una domanda e passa alla successiva, che intanto è salita, non deve aspettare tutta la memoria.
 */
export const VISTO_MS = 250
/** Senza un movimento da così tanto, il mouse è fermo; se no è in volo verso qualcosa, mirato prima. */
const RIPOSO_MS = 100
/** Di quanti pixel il puntatore deve essersi spostato per dire che si è rimirato: meno è il tremito di una mano ferma. */
export const MOSSO_PX = 8
/** Quanto fuori dal bordo un punto vale ancora come sul tasto: le opzioni distano almeno 4 px, quindi non tocca quella accanto se non a metà strada. */
export const BORDO_PX = 4
/** Uno scorrimento più lungo di così, dopo il cambiamento, è una mira nuova. Meno è il dito che sfiora il mouse mentre preme. */
export const SCORSO_PX = 24
/** Il secondo clic vale sempre, ma non quello di un doppio clic, che non ha letto niente: 500 ms è quanto macOS e Windows lo aspettano di solito. */
export const RIPROVA_MS = 500
/** Per quanto resta scritto «click again», e per quanto quel tasto non viene rifiutato un'altra volta. */
export const DICE_MS = 4000

/**
 * I tasti protetti: quelli che mandano qualcosa a un bot o a Orca, e la priorità, che si salva e riordina la fila per tutti i
 * pannelli. Della vista «Chats»: «close», che apre la domanda su quella riga, e la conferma, che chiude il terminale.
 */
export const PROTETTI = '[data-scelta], [data-board-conferma="si"], [data-fila-chiedi="conferma"], [data-ger="conferma"], [data-fila-p-set], [data-apri], [data-chat-chiudi]:not([data-chat-chiudi=""]), [data-chat-conferma]'
/**
 * I riquadri che stanno sopra la pagina, dal più basso al più alto (gli `z-index` in regia.css e prefs.css): ognuno copre
 * la pagina e i riquadri prima di lui. Tranne l'avviso non si muovono quando la pagina scorre. Un riquadro nuovo va messo
 * qui: lo controlla una prova.
 */
export const RIQUADRI = ['#avviso', '.scheda-agente', '.piede', '.testa', '.tab-chi', '.pref-riquadro', '.scheda-prova']
/**
 * Che cosa fa quel tasto, per intero: due tasti con lo stesso nome qui fanno la stessa cosa, ovunque siano. Una domanda
 * cambiata, o un item in più nella riga, è un altro tasto anche se sta nello stesso punto. Vuoto: non è protetto.
 */
export function chi(el) {
  const d = el && el.dataset
  if (!d) return ''
  if ('scelta' in d) return ['scelta', d.scelta, d.evento, d.impronta || '', d.anche || '', d.ancheImpronte || '', d.q, d.o, 'confermata' in d ? 'send' : ''].join('|')
  if (d.boardConferma === 'si') return `mossa|${d.id}`
  if (d.filaChiedi === 'conferma') return `chiedi|${d.id}`
  if (d.ger === 'conferma') return `regole|${d.id}`
  if ('filaPSet' in d) return ['priorita', d.filaPSet, d.p, d.anche || ''].join('|')
  if (d.apri) return `apri|${d.apri}`
  if (d.chatChiudi) return `chiedi-chiusura|${d.chatChiudi}`
  // Con la domanda che si legge: «sta lavorando, e si ferma» non è la domanda di prima.
  if (d.chatConferma) return ['chiudi', d.chatConferma, 'lavora' in d ? 'lavora' : ''].join('|')
  return ''
}
/** L'elemento che un clic su `bersaglio` preme: lo stesso per chi preme (pointerdown) e per chi clicca (regia.js). */
export const premuto = (bersaglio) => (bersaglio && typeof bersaglio.closest === 'function' ? bersaglio.closest('button, [data-apri], [data-vai], [data-vista], [data-scegli], [data-scavalco]') : null)

const dentro = (r, x, y, bordo) => x >= r.l - bordo && x <= r.r + bordo && y >= r.t - bordo && y <= r.b + bordo

/**
 * `dice()`: la frase accanto al tasto, nella lingua di adesso. Il resto è l'ambiente, che le prove sostituiscono.
 * Dà: `prima()`, da chiamare subito prima di cambiare la pagina; `scorre(fai)`, attorno a uno scorrimento fatto dal
 * pannello; `ferma(el, evento)`, in cima al gestore dei clic: vero se quel clic non deve fare niente; `dimentica()`, se il
 * clic è stato di qualcos'altro che stava dentro il tasto.
 */
export function creaMira({ dice, documento = document, adesso = () => performance.now(), fotogramma = globalThis.requestAnimationFrame ?? ((f) => setTimeout(f, 16)), dopo = (f, ms) => setTimeout(f, ms), alto = () => globalThis.scrollY || 0, finestra = globalThis }) {
  // I cambiamenti recenti, dal più vecchio. `foto`: dove stavano i tasti protetti nell'ultima pagina dipinta prima.
  let voci = []
  // La voce del cambiamento non ancora dipinto: quello che succede prima del prossimo fotogramma è lo stesso cambiamento.
  let aperta = null
  // Fino a quando uno scorrimento può essere quello del browser che tiene ferma la pagina dopo un cambiamento, o del pannello.
  let assesta = false, motoFino = 0, moto = null
  let gesto = false, scorso = alto()
  // `fuori`: il mouse non è sul pannello, e non si sa se è fermo.
  const puntatore = { x: -1e4, y: -1e4, mossoIl: -1e4, fuori: true }
  let pressione = null, rifiutato = null

  /** I cambiamenti fatti nel giro di un gesto sono di chi lo fa. */
  function suo() {
    gesto = true
    dopo(() => { gesto = false }, 0)
  }
  /** Il posto di un elemento a schermo, o niente se non si vede. `fermo`: non segue lo scorrimento della pagina. */
  const posto = (el, livello) => {
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0 ? { l: r.left, t: r.top, r: r.right, b: r.bottom, fermo: livello > 0 } : null
  }
  const fotografa = () => {
    const sopra = RIQUADRI.flatMap((quale, livello) => [...documento.querySelectorAll(quale)].map((n) => ({ n, livello, q: posto(n, livello) }))).filter(({ q }) => q)
    const foto = []
    for (const el of documento.querySelectorAll(PROTETTI)) {
      // Il riquadro in cui sta, il più alto: fuori da quello è tagliato (un elenco lungo scorre), e lo copre solo chi sta più su.
      const suo = sopra.filter(({ n }) => n.contains(el)).at(-1), livello = suo ? suo.livello : -1, r = posto(el, livello)
      if (r) foto.push({ id: chi(el), ...r, dentroA: suo ? suo.q : null, sotto: sopra.filter((s) => s.livello > livello).map(({ q }) => q) })
    }
    return foto
  }
  function prima() {
    if (aperta) {
      if (!gesto) aperta.tua = false
      return
    }
    const ora = adesso()
    voci = voci.filter((v) => ora - v.quando < FERMO_MS)
    aperta = { quando: ora, foto: fotografa(), tua: gesto, x: puntatore.x, y: puntatore.y, fermo: gesto || (!puntatore.fuori && ora - puntatore.mossoIl > RIPOSO_MS), mosso: 0, scorso: 0, assestato: 0, altrove: false }
    voci.push(aperta)
    assesta = true
    // Conta da quando si vede. Il browser può correggere lo scorrimento nel fotogramma dopo: per due non è chi guarda.
    fotogramma(() => {
      if (aperta) aperta.quando = adesso()
      aperta = null
      fotogramma(() => { assesta = Boolean(aperta) })
      segui()
    })
  }
  function scorre(fai) {
    prima()
    moto = voci.at(-1)
    motoFino = adesso() + 200
    fai()
  }
  function haScorso(evento) {
    const ora = adesso(), di = alto() - scorso
    scorso += di
    segui()
    // Il pannello che scorre da solo: la pagina si sta ancora muovendo, e il tempo riparte da qui.
    if (ora < motoFino) {
      motoFino = ora + 150
      moto.quando = ora
    } else if (assesta) for (const v of voci) v.assestato += di
    // Un riquadro che scorre dentro la pagina: lo ha fatto chi guarda.
    else if (evento && evento.target && evento.target !== documento) for (const v of voci) v.altrove = true
    else for (const v of voci) v.scorso += di
  }

  /** Vero se in quel punto, prima di ogni cambiamento recente, c'era già lo stesso tasto (o se lo si è appena scelto). `dopo`: contano solo i cambiamenti arrivati più tardi. */
  function vale(id, x, y, quando, tipo, dopo = -Infinity) {
    for (const v of voci) {
      if (v.quando <= dopo) continue
      const topo = tipo === 'mouse'
      // Un cambiamento non ancora dipinto non lo ha visto nessuno: conta comunque.
      const passato = quando - v.quando >= (topo && !v.mosso ? FERMO_MS : MEMORIA_MS) || (topo && v.fermo && v.mosso - v.quando >= VISTO_MS)
      if ((passato && v !== aperta) || v.altrove || Math.abs(v.scorso) > SCORSO_PX) continue
      // Dov'era allora quel punto della pagina, senza lo scorrimento di chi guarda; e la stessa cosa con la correzione del browser.
      const punti = v.assestato ? [y + v.scorso, y + v.scorso + v.assestato] : [y + v.scorso]
      // Un tasto c'era se in quel punto si vedeva: dentro il suo riquadro, e non sotto un altro.
      const cera = (r, bordo) => punti.some((p) => {
        const su = (q, b) => dentro(q, x, q.fermo ? y : p, b)
        return su(r, bordo) && (!r.dentroA || su(r.dentroA, 0)) && !r.sotto.some((q) => su(q, 0))
      })
      const stesso = (bordo) => v.foto.some((r) => r.id === id && cera(r, bordo))
      const altro = v.foto.some((r) => r.id !== id && cera(r, 0))
      if (stesso(0) || (stesso(BORDO_PX) && !altro)) continue
      if (v.tua && v.mosso && v !== aperta && !altro && quando >= motoFino) continue
      return false
    }
    return true
  }
  function premi(evento) {
    segnaPuntatore(evento)
    if (evento.isPrimary === false || evento.button > 0) return
    // Un tasto spento riceve la pressione, ma non darà un clic.
    const el = premuto(evento.target), id = el && el.disabled ? '' : chi(el), ora = adesso()
    const giusto = (dopo) => vale(id, evento.clientX, evento.clientY, Math.min(ora, evento.timeStamp || ora), evento.pointerType || 'mouse', dopo)
    pressione = { id, x: evento.clientX, y: evento.clientY, vale: !id || giusto() }
    if (pressione.vale || !rifiutato || rifiutato.id !== id) return
    // Già rifiutato un attimo fa: chi lo ripreme lo ha letto. Il secondo colpo di un doppio clic no.
    const da = ora - rifiutato.quando
    // Chiudere un terminale non si disfa: lì il secondo clic non vale se dopo il rifiuto la pagina si è mossa ancora.
    if (da >= RIPROVA_MS && da < DICE_MS) pressione.vale = !id.startsWith('chiudi|') || giusto(rifiutato.quando)
  }
  function segnaPuntatore(evento) {
    // Quando si è mosso, non quando la pagina se n'è accorta: occupata a disegnare, lo saprebbe tardi, e sembrerebbe partito dopo.
    const ora = Math.min(adesso(), (evento.getCoalescedEvents?.()[0] ?? evento).timeStamp || Infinity)
    if (evento.clientX !== puntatore.x || evento.clientY !== puntatore.y) puntatore.mossoIl = ora
    puntatore.x = evento.clientX
    puntatore.y = evento.clientY
    puntatore.fuori = false
    for (const v of voci) if (!v.mosso && Math.hypot(puntatore.x - v.x, puntatore.y - v.y) > MOSSO_PX) v.mosso = ora
  }
  /** La pressione è già servita a qualcos'altro, o non darà un clic. */
  function dimentica() {
    pressione = null
  }
  function ferma(el, evento) {
    const p = pressione, id = chi(el)
    pressione = null
    // Senza un puntatore che ha premuto è la tastiera, o un lettore di schermo: passa sempre. Premuto su un tasto e
    // lasciato su un altro non passa: è lo stesso nodo della pagina, che intanto è diventato un altro tasto.
    if (p && evento.detail !== 0 && !(p.id === id && p.vale)) {
      rifiuta(p.id || id)
      return true
    }
    if (p && id) zitto()
    suo()
    return false
  }
  function rifiuta(id) {
    const da = rifiutato && rifiutato.id === id ? adesso() - rifiutato.quando : Infinity
    // «Close terminal» rifiutato ancora perché la pagina si è mossa: il prossimo clic si misura da questo rifiuto, non dal primo.
    if (da >= DICE_MS || (da >= RIPROVA_MS && id.startsWith('chiudi|'))) rifiutato = { id, quando: adesso() }
    mostra(id)
  }

  // ---------- «click again»: un'etichetta sul bordo basso del tasto, perché sopra c'è la domanda da rileggere. Non occupa posto e non riceve clic ----------
  const nota = documento.createElement('div')
  nota.className = 'ancora'
  nota.setAttribute('role', 'status')
  nota.hidden = true
  documento.body.append(nota)
  let detto = ''
  function zitto() {
    rifiutato = null
    detto = ''
    nota.hidden = true
  }
  function mostra(id) {
    detto = id
    nota.textContent = dice()
    nota.hidden = false
    segui()
    const questo = rifiutato
    dopo(() => { if (rifiutato === questo) zitto() }, DICE_MS)
  }
  /** L'etichetta sta sul suo tasto anche se la pagina si muove; se il tasto non c'è più resta accanto al puntatore. */
  function segui() {
    if (!detto) return
    const tasti = [...documento.querySelectorAll(PROTETTI)].filter((el) => chi(el) === detto).map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0)
    // Lo stesso tasto può esserci due volte (in cima alle corsie e nella sua corsia): quello più vicino al puntatore.
    const lontano = (r) => Math.abs((r.top + r.bottom) / 2 - puntatore.y) + Math.abs((r.left + r.right) / 2 - puntatore.x)
    const r = tasti.sort((a, b) => lontano(a) - lontano(b))[0]
    const larga = documento.documentElement.clientWidth || globalThis.innerWidth, destra = r ? r.right - 6 : puntatore.x + nota.offsetWidth / 2
    nota.style.left = Math.max(4, Math.min(destra, larga - 4) - nota.offsetWidth) + 'px'
    nota.style.top = Math.max(4, Math.min(r ? r.bottom - 7 : puntatore.y + 12, (globalThis.innerHeight || Infinity) - nota.offsetHeight - 4)) + 'px'
  }

  const prendi = (tipo, f) => documento.addEventListener(tipo, f, { capture: true, passive: true })
  prendi('pointermove', segnaPuntatore)
  prendi('pointerdown', premi)
  prendi('pointerout', (evento) => { if (!evento.relatedTarget) puntatore.fuori = true })
  // Ctrl e clic sul Mac apre un menu: da lì non arriva un clic.
  for (const tipo of ['pointercancel', 'contextmenu']) prendi(tipo, dimentica)
  prendi('pointerup', (evento) => {
    segnaPuntatore(evento)
    const p = pressione
    // Premuto su un tasto protetto, e il clic non è arrivato: la pagina gli si è mossa sotto, o la riga è stata rifatta e il
    // tasto, anche se sta dov'era, è un altro nodo. Il clic è perso, e lo si dice. Se invece si è spostato il puntatore, chi
    // ha premuto ci ha ripensato. Col dito il clic arriva più tardi del rilascio: lo si aspetta.
    if (p) dopo(() => {
      if (pressione !== p) return
      dimentica()
      if (p.id && Math.hypot(evento.clientX - p.x, evento.clientY - p.y) <= MOSSO_PX) rifiuta(p.id)
    }, evento.pointerType === 'mouse' ? 0 : 500)
  })
  prendi('scroll', haScorso)
  // Larghezza e zoom: quando lo si sa la pagina si è già ridisposta, e dov'erano i tasti non si può più guardare. Per un
  // attimo non vale niente. Se cambia solo l'altezza i tasti restano dove sono, e non c'è niente da dimenticare.
  const misure = () => `${finestra.innerWidth} ${finestra.devicePixelRatio}`
  let misura = misure()
  finestra.addEventListener?.('resize', () => {
    if (misura === misure()) return
    misura = misure()
    prima()
    Object.assign(aperta, { foto: [], tua: false, fermo: false })
  })
  for (const tipo of ['wheel', 'touchmove', 'keydown']) prendi(tipo, () => { motoFino = 0 })
  for (const tipo of ['keydown', 'change']) prendi(tipo, suo)
  // Passare sopra un numero in testata ne apre l'elenco (regia.js).
  prendi('pointerover', (evento) => { if (evento.target?.closest?.('[data-tab]')) suo() })
  return { prima, scorre, ferma, dimentica }
}
