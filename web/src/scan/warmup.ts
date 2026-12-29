import type { FrozenMatcherAssets } from './s3/s3Assets'

export interface WarmupPorts {
  code(): Promise<unknown>
  matcher(): Promise<Pick<FrozenMatcherAssets, 'localizer'>>
}

const browserPorts: WarmupPorts = {
  code: () => Promise.all([import('./recognitionEngine'), import('./recognitionIndex'), import('./receive'), import('../collage/stage')]),
  matcher: () => import('./s3/s3Assets').then((assets) => assets.loadFrozenMatcher()),
}

/**
 * Fetches the recognition code, OpenCV and models (about 22 MB) while the
 * person is still aiming. The loaders keep one copy per page, so a repeat visit
 * or the scan itself joins the same download.
 *
 * Leaving stops before the next file and never aborts the current one: a scan
 * may already be waiting for it. A failure stays silent; the scan retries and reports.
 */
export async function warmRecognition(signal: AbortSignal, ports: WarmupPorts = browserPorts): Promise<void> {
  try {
    if (signal.aborted) return
    await ports.code()
    if (signal.aborted) return
    const matcher = await ports.matcher()
    if (signal.aborted) return
    await matcher.localizer()
  } catch { /* The scan loads again and tells the person. */ }
}
