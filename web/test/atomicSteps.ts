import type { AtomicRegistration } from '../src/auth/atomicRegistration'

/** Test driver for two separate user actions; never a production shortcut. */
export async function completeAtomicSteps(controller: AtomicRegistration): Promise<void> {
  if (['passkey', 'credential-pending'].includes(controller.getSnapshot().phase)) await controller.createPasskey()
  await controller.save()
}
