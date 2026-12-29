/**
 * Same-origin frozen-matcher assets (the ONNX card localizer and the visual
 * vocabulary), loaded once per page next to the pinned OpenCV.js runtime.
 */
import { fetchAsset } from '../../auth/reach'
import { loadOpenCvModule } from '../opencvRuntime'
import { createLocalizer, createVocabulary, networkLocalizer, type Cv, type Localizer, type Vocabulary } from './frozenMatcher'
import { startLocalizerWorker } from './localizerClient'

const BASE = `${import.meta.env.BASE_URL}frozen-matcher/v1/`

export interface FrozenMatcherAssets {
  readonly cv: Cv
  readonly vocabulary: Vocabulary
  /** Both sides; loads the 13 MB model on first use. */
  localizer(): Promise<Localizer>
}

let assets: Promise<FrozenMatcherAssets> | null = null

async function fetchBytes(name: string, signal?: AbortSignal): Promise<Uint8Array> {
  return fetchAsset(`${BASE}${name}`, { credentials: 'omit', redirect: 'error' }, signal)
}

/** One onnxruntime session in a worker for the whole page; OpenCV's own runtime where that cannot start. */
async function openLocalizer(cv: Cv, model: Uint8Array, lost: () => void): Promise<Localizer> {
  const network = await startLocalizerWorker(model, lost).catch(() => null)
  return network ? networkLocalizer(cv, network.run, network.close) : createLocalizer(cv, model)
}

export function loadFrozenMatcher(signal?: AbortSignal): Promise<FrozenMatcherAssets> {
  if (!assets) {
    assets = (async () => {
      const cv = await loadOpenCvModule(signal)
      const vocab = await fetchBytes('s3_vocabulary.bin', signal)
      const vocabulary = createVocabulary(cv, new Float32Array(vocab.buffer, vocab.byteOffset, vocab.byteLength / 4))
      let localizer: Promise<Localizer> | null = null
      return {
        cv,
        vocabulary,
        localizer() {
          if (!localizer) {
            localizer = fetchBytes('model_fold0_seed0.onnx').then((model) => openLocalizer(cv, model, () => { localizer = null }))
            localizer.catch(() => { localizer = null })
          }
          return localizer
        },
      }
    })()
    assets.catch(() => { assets = null })
  }
  return assets
}
