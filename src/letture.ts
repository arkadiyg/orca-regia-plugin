// Leggere un file che non è nostro (il bot.json di un bot, il file di stato facoltativo, i file condivisi tra chi
// mostra il pannello) senza fidarsi di lui: si apre, e sul file aperto si controlla che sia un file normale e quanto è
// grande; poi si legge al massimo quella misura. Una pipe, un dispositivo, una cartella o un file oltre il tetto si
// scartano dicendo perché, e non si legge un byte. Un collegamento simbolico si segue: conta il file a cui porta.
import { constants } from 'node:fs'
import { open } from 'node:fs/promises'

/** Un file che non si è voluto leggere: `perche` dice se è troppo grande o se non è un file normale. */
export class FileScartato extends Error {
  perche: 'grande' | 'tipo'
  constructor(perche: 'grande' | 'tipo', messaggio: string) {
    super(messaggio)
    this.name = 'FileScartato'
    this.perche = perche
  }
}

/** Una misura in byte, per chi legge: «221 bytes», «64 KB», «4 MB». */
export const misura = (byte: number): string => (byte < 1024 ? `${byte} bytes` : byte < 1024 * 1024 ? `${Math.round(byte / 1024)} KB` : `${Math.round(byte / (1024 * 1024))} MB`)

/**
 * I byte di un file normale, al massimo `massimo`. Si apre senza restare in attesa (una pipe senza nessuno che scrive
 * terrebbe fermo il giro per sempre), e tipo e misura si leggono sul file aperto: tra il controllo e la lettura non può
 * cambiare sotto. Si legge al massimo la misura vista, anche se intanto il file cresce.
 */
export async function leggiByteDiFile(percorso: string, massimo: number): Promise<Uint8Array> {
  if (!Number.isFinite(massimo) || massimo < 0) throw new Error('no size limit given: not read')
  const f = await open(percorso, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0))
  try {
    const s = await f.stat()
    if (!s.isFile()) throw new FileScartato('tipo', `not a regular file (${s.isDirectory() ? 'a folder' : s.isFIFO() ? 'a pipe' : s.isSocket() ? 'a socket' : 'a device'}): not read`)
    if (s.size > massimo) {
      // Appena sopra il tetto le due misure arrotondate sono uguali («64 KB» e «64 KB»): allora si dicono i byte.
      const tonde = misura(massimo) !== misura(s.size)
      throw new FileScartato('grande', `larger than ${tonde ? misura(massimo) : `${massimo} bytes`} (it is ${tonde ? misura(s.size) : `${s.size} bytes`}): not read`)
    }
    const buffer = Buffer.alloc(s.size)
    let letti = 0
    while (letti < s.size) {
      const { bytesRead } = await f.read(buffer, letti, s.size - letti, letti)
      if (!bytesRead) break
      letti += bytesRead
    }
    return buffer.subarray(0, letti)
  } finally {
    await f.close()
  }
}

/** Lo stesso, come testo UTF-8. */
export const leggiTestoDiFile = async (percorso: string, massimo: number): Promise<string> => new TextDecoder().decode(await leggiByteDiFile(percorso, massimo))
