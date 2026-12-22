package dev.hryshyn.remanence.auth

import dev.hryshyn.remanence.wiring.PreparedIdentity

/**
 * Port over the local identity bundle. Implementations must durably wrap the
 * private keysets before any network traffic happens (protocol.md section 5).
 * Google onboarding and atomic Google + passkey registration use it.
 * All creation is flow-scoped: the same flow/target retry reuses its staged
 * candidate, while a new flow or target mints independent keys. There is no
 * global prepare path — a caller without a flow key cannot exist.
 */
interface RegistrationIdentityPort {
    /**
     * Returns the stable identity snapshot for this flow, creating and
     * wrapping a FRESH staged candidate on first use for the key. Throws
     * [IdentityRecoveryRequiredException] when the flow's staged material
     * exists but is unusable.
     */
    fun prepareProvisional(flowKey: String): PreparedIdentity

    /**
     * Idempotent verified move of a staged candidate into its owner's
     * archive. Succeeds trivially when already adopted; refuses when the
     * owner dir already holds different usable keys. Never throws on
     * integrity problems (returns false); staged material is retained.
     */
    fun bindStagedToOwner(bundleId: String, ownerId: String): Boolean
}

/** Thrown by identity adapters when existing material cannot be unwrapped. */
class IdentityRecoveryRequiredException : Exception("local identity requires explicit recovery")
