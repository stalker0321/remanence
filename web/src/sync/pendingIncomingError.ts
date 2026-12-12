/** The pending list could not be read (server 5xx, network, odd reply): never "nothing arrived". */
export class PendingIncomingError extends Error {
  constructor(readonly status: number | null = null) {
    super('PENDING_INCOMING_UNAVAILABLE')
    this.name = 'PendingIncomingError'
  }
}
