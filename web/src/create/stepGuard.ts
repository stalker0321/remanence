export type CreateStep = 'content' | 'composition' | 'postcard'

/** Moving to another step is refused while a voice/video take (or its permission prompt) is open. */
export function recordingBlocksStep(recordingActive: boolean, current: CreateStep, target: CreateStep): boolean {
  return recordingActive && target !== current
}
