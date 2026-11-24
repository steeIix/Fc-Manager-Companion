// Decodes the EA "fifa_ng_db" (T3DB) databases embedded in an FC 26 / FC 27 career save (FBCHUNKS container).
// FC 27 compresses the save body as one zstd frame and adds a directory of tagged sections; see unpackSave.
import { decompress } from 'fzstd'
export type Row = Record<string, number | string>
export type Meta = { tables: Record<string, string>; fields: Record<string, Record<string, [string, number]>> }

const DB_SIG = [0x44, 0x42, 0x00, 0x08, 0x00, 0x00, 0x00, 0x00]

function findSig(d: Uint8Array, from: number): number {
  outer: for (let i = from; i <= d.length - 8; i++) {
    if (d[i] !== 0x44 || d[i + 1] !== 0x42) continue
    for (let k = 2; k < 8; k++) if (d[i + k] !== DB_SIG[k]) continue outer
    return i
  }
  return -1
}

function readBits(d: Uint8Array, pos: number, bitOff: number, depth: number): number {
  let byte = pos + (bitOff >> 3), sb = bitOff & 7, v = 0, got = 0
  while (got < depth) {
    const b = d[byte], take = Math.min(8 - sb, depth - got)
    v += ((b >> sb) & ((1 << take) - 1)) * 2 ** got
    got += take; sb = 0; byte++
  }
  return v
}

const td = new TextDecoder('utf-8')

export function parseSave(buf: ArrayBuffer, meta: Meta): Record<string, Row[]> {
  const d = new Uint8Array(buf)
  const dv = new DataView(buf)
  const out: Record<string, Row[]> = {}
  let off = 0
  while (true) {
    const i = findSig(d, off)
    if (i < 0) break
    if (i + 24 > d.length) throw new Error('Truncated database header.')
    const size = dv.getUint32(i + 8, true)
    if (size < 24 || i + size > d.length) throw new Error('Invalid or truncated database size.')
    const base = i
    off = i + size
    const tc = dv.getUint32(base + 16, true)
    if (24 + tc * 8 + 4 > size) throw new Error('Invalid database directory.')
    let p = base + 24
    const ents: [string, number][] = []
    for (let t = 0; t < tc; t++) { ents.push([td.decode(d.subarray(p, p + 4)), dv.getUint32(p + 4, true)]); p += 8 }
    p += 4
    const start = p
    for (const [short, o] of ents) {
      const name = meta.tables[short]
      if (!name) continue
      if (start + o + 36 > base + size) throw new Error('Invalid table header.')
      let q = start + o + 4
      const rs = dv.getUint32(q, true); q += 14
      const vr = dv.getUint16(q, true); q += 6
      const fc = d[q]; q += 12
      if (!rs || q + fc * 16 + vr * rs > base + size) throw new Error('Invalid table record bounds.')
      const fm = meta.fields[name] || {}
      const fl: { t: number; bo: number; n: string; bd: number; rl: number }[] = []
      for (let f = 0; f < fc; f++) {
        const t = dv.getUint32(q, true), bo = dv.getUint32(q + 4, true)
        const fs = td.decode(d.subarray(q + 8, q + 12)), bd = dv.getUint32(q + 12, true)
        q += 16
        if (bo + bd > rs * 8 || (t === 4 && bo + 32 > rs * 8)) throw new Error('Invalid field bounds.')
        const m = fm[fs]
        fl.push({ t, bo, n: m ? m[0] : fs, bd, rl: m ? m[1] : 0 })
      }
      const rows: Row[] = []
      for (let r = 0; r < vr; r++) {
        const rp = q + r * rs
        const rec: Row = {}
        for (const f of fl) {
          if (f.t === 0) {
            const b = rp + (f.bo >> 3), max = b + (f.bd >> 3)
            let e = b; while (e < max && d[e] !== 0) e++
            rec[f.n] = td.decode(d.subarray(b, e))
          } else if (f.t === 4) rec[f.n] = dv.getFloat32(rp + (f.bo >> 3), true)
          else rec[f.n] = readBits(d, rp, f.bo, f.bd) + f.rl
        }
        rows.push(rec)
      }
      out[name] = rows
    }
  }
  return out
}

const ZSTD = [0x28, 0xb5, 0x2f, 0xfd]
function findZstd(d: Uint8Array, limit = 1 << 16): number {
  for (let i = 16; i < Math.min(d.length - 4, limit); i++) if (d[i] === ZSTD[0] && d[i + 1] === ZSTD[1] && d[i + 2] === ZSTD[2] && d[i + 3] === ZSTD[3]) return i
  return -1
}
export function isCareerSave(buf: ArrayBuffer): boolean {
  const all = new Uint8Array(buf), d = all.subarray(0, Math.min(8, buf.byteLength))
  return td.decode(d) === 'FBCHUNKS' && (findZstd(all) >= 0 || findSig(all, 0) >= 0)
}

export type Sections = Map<string, [number, number]>
export interface Unpacked { data: ArrayBuffer; version: 26 | 27; sections: Sections; title: string }
/**
 * FC 26 saves hold their databases as plain bytes. FC 27 saves hold one zstd frame (preceded by its
 * uncompressed and compressed sizes as u64) and a directory of 4-letter tagged sections after the
 * "LTLE" marker; directory offsets are in logical file space, calibrated here against a tag that
 * is written literally at the start of its section.
 */
export function unpackSave(buf: ArrayBuffer): Unpacked {
  const all = new Uint8Array(buf), dv = new DataView(buf)
  const title = td.decode(all.subarray(0x12, 0x80)).split('\0')[0].replace(/[\u0000-\u001f]/g, '').trim()
  const z = findZstd(all)
  if (z < 0) return { data: buf, version: 26, sections: new Map(), title }
  const raw = Number(dv.getBigUint64(z - 16, true)), comp = Number(dv.getBigUint64(z - 8, true))
  if (!raw || !comp || z + comp > all.length) throw new Error('This save looks compressed but its size header is damaged.')
  const out = decompress(all.subarray(z, z + comp))
  if (out.length !== raw) throw new Error('The save did not decompress to the expected size.')
  const sections: Sections = new Map()
  let lt = -1; for (let i = 0x400; i < Math.min(all.length, 0x2000) - 4; i++) if (all[i] === 0x4c && all[i + 1] === 0x54 && all[i + 2] === 0x4c && all[i + 3] === 0x45) { lt = i; break }
  if (lt > 0) {
    const dir: [string, number][] = []
    for (let p = lt + 14; p + 8 <= all.length; p += 8) { const v = dv.getUint32(p + 4, true); if (!v) break; dir.push([td.decode(all.subarray(p, p + 4)), v]) }
    let delta: number | null = null
    for (const [tag, v] of dir) { if (!/^m[a-z]{3}$/.test(tag)) continue
      const want = new TextEncoder().encode(tag)
      for (const guess of [v - 1595, v]) if (guess >= 0 && guess + 4 <= out.length && want.every((c, k) => out[guess + k] === c)) { delta = v - guess; break }
      if (delta === null) { // search near the expected place
        for (let g = Math.max(0, v - 65536); g < Math.min(out.length - 4, v + 65536); g++) if (want.every((c, k) => out[g + k] === c)) { delta = v - g; break } }
      if (delta !== null) break }
    if (delta !== null) dir.forEach(([tag, v], i) => sections.set(tag, [v - delta!, i + 1 < dir.length ? dir[i + 1][1] - delta! : out.length]))
  }
  return { data: out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer, version: 27, sections, title }
}
