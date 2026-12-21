import type { Plugin } from 'vite'
export function staticShell(): Plugin
export function shellBundleFiles(bundle: Record<string, { type: 'chunk' | 'asset'; fileName: string; code?: string; source?: string | Uint8Array }>): Map<string, string | Uint8Array>
export function isLandingOutput(fileName: string): boolean
