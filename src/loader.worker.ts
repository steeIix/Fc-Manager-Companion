/// <reference lib="webworker" />
// Decodes a save and builds the world off the main thread, so the page stays responsive while a
// career file is read. The result is structured-cloned back (shared references survive).
import { decodeSave, type Assets } from './decode'

const json = (n: string) => fetch(`/data/${n}.json`).then(r => { if (!r.ok) throw new Error(`Could not load ${n}.json`); return r.json() })
let assets: Promise<Assets> | null = null, names27: Promise<Record<string, string>> | null = null
const loadAssets = () => assets ??= Promise.all(['meta', 'names', 'nations', 'valuemodel'].map(json)).then(([meta, names, nations, vm]) => ({ meta, names, nations, vm }))

self.onmessage = async (e: MessageEvent<{ id: number; buf: ArrayBuffer; overrides: Record<string, string> }>) => {
  const { id, buf, overrides } = e.data
  try {
    const a = await loadAssets()
    postMessage({ id, stage: 'Decoding databases…' })
    const world = await decodeSave(buf, a, overrides, () => names27 ??= json('names-fc27'), stage => postMessage({ id, stage }))
    postMessage({ id, stage: 'Opening…' })
    postMessage({ id, world })
  } catch (err) {
    assets = null
    postMessage({ id, error: err instanceof Error ? err.message : String(err) })
  }
}
