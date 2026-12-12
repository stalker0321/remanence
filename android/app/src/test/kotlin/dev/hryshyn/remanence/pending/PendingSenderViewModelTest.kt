package dev.hryshyn.remanence.pending

import com.google.crypto.tink.KeyTemplates
import com.google.crypto.tink.KeysetHandle
import dev.hryshyn.remanence.core.crypto.TinkPrimitives
import dev.hryshyn.remanence.core.data.network.PendingBlobResult
import dev.hryshyn.remanence.core.data.network.PendingDraftResult
import dev.hryshyn.remanence.core.data.network.PendingFinalizeResult
import dev.hryshyn.remanence.core.data.network.SendRouteFailure
import dev.hryshyn.remanence.core.data.network.SendRouteResult
import dev.hryshyn.remanence.core.data.network.SessionRequestLease
import dev.hryshyn.remanence.core.model.UserId
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * T186 M12: actual sender caller — R1 freeze branches (known-v1
 * handoff with zero escrow vs pending publication to a 5-char code),
 * pin/identity/content fences, owner/lease fencing.
 */
class PendingSenderViewModelTest {

    private val senderId = "01010101-0202-0303-0404-050505050505"
    private val senderBundle = "0b0b0b0b-1c1c-2d2d-3e3e-4f4f4f4f4f4f"
    private val target = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"

    private fun frozenPending() = SendRouteResult.FrozenPending(
        routeId = "0198f0a0-0000-7000-8000-00000000b301",
        deliveryTargetId = target,
        normalizedDestination = "a42@example.test",
        channel = "email",
        claimDeadline = 1814317432L,
        serviceKeyId = "9f9f9f9f-8e8e-7d7d-6c6c-5b5b5b5b5b5b",
        expiresAt = 1798765432L,
    )

    private fun frozenV1() = SendRouteResult.FrozenV1(
        routeId = "0198f0a0-0000-7000-8000-00000000b302",
        userId = "33333333-4444-5555-6666-777777777777",
        keyBundleId = senderBundle,
        bindingRevision = 3L,
        expiresAt = 1798765432L,
    )

    private inner class FakeGate(
        val owner: String,
        var live: Boolean = true,
    ) : PendingRetirementSessionGate {
        override fun capture(): SessionRequestLease =
            SessionRequestLease(UserId.parseRest(owner), 1L)

        override fun accessTokenFor(lease: SessionRequestLease): String? = "token"

        override fun isLive(lease: SessionRequestLease): Boolean =
            live && lease.ownerUserId == UserId.parseRest(owner)
    }

    private inner class SwitchingGate(
        var owner: String = senderId,
        var epoch: Long = 1L,
    ) : PendingRetirementSessionGate {
        override fun capture(): SessionRequestLease =
            SessionRequestLease(UserId.parseRest(owner), epoch)

        override fun accessTokenFor(lease: SessionRequestLease): String? = "token"

        override fun isLive(lease: SessionRequestLease): Boolean =
            lease.ownerUserId == UserId.parseRest(owner) && lease.incarnation == epoch
    }

    private fun kotlinx.coroutines.test.TestScope.vm(
        freeze: SendRouteResult = frozenPending(),
        account: ProofAccount? = ProofAccount(senderId, senderBundle),
        gateOwner: String = senderId,
        live: Boolean = true,
        pin: PendingServicePin? = null,
        pinProvider: (() -> PendingServicePin?)? = null,
        identityProvider: (suspend () -> PendingSenderIdentity?)? = null,
        content: PendingSenderContent? = PendingSenderContent(
            listOf("photo-bytes".toByteArray()),
        ),
        contentCalled: (() -> Unit)? = null,
        switchingGate: SwitchingGate? = null,
        accountOf: (() -> ProofAccount?)? = null,
        onDraft: (() -> Unit)? = null,
        onFrozen: ((PendingSendRouteFlow.FrozenIdentity) -> Unit)? = null,
        resolveSnapshot: dev.hryshyn.remanence.core.data.network.ResolvedHandleSnapshot? = null,
        onResolved: ((dev.hryshyn.remanence.core.data.network.ResolvedHandleSnapshot) -> Unit)? = null,
        capsuleIdProvider: (() -> String)? = null,
        freezeSeen: ((String) -> Unit)? = null,
        draftSeen: ((String) -> Unit)? = null,
        finalizer: (suspend () -> PendingFinalizeResult)? = null,
    ): PendingSenderViewModel {
        TinkPrimitives.ensureRegistered()
        val signing = KeysetHandle.generateNew(KeyTemplates.get("ED25519"))
        val fallbackIdentity = PendingSenderIdentity(senderId, senderBundle, signing)
        // Real usable service pin (generated Ed25519 public keyset, not
        // a fixture string): publication must never run under a pin that
        // cannot authenticate.
        val servicePin = pin ?: PendingServicePin(
            "9f9f9f9f-8e8e-7d7d-6c6c-5b5b5b5b5b5b",
            java.util.Base64.getEncoder().encodeToString(
                com.google.crypto.tink.TinkProtoKeysetFormat.serializeKeysetWithoutSecret(
                    KeysetHandle.generateNew(KeyTemplates.get("ED25519")).publicKeysetHandle,
                ),
            ),
        )
        val scope = kotlinx.coroutines.CoroutineScope(
            kotlinx.coroutines.test.UnconfinedTestDispatcher(testScheduler),
        )
        val sharedGate: PendingRetirementSessionGate = switchingGate ?: FakeGate(gateOwner, live)
        val sharedAccount: suspend () -> ProofAccount? = { accountOf?.invoke() ?: account }
        // Absent provider ⇒ default ARK-ready identity; a PROVIDED
        // provider returning null ⇒ genuine recovery fence (never the
        // fallback). Collapsing the two would hide the RECOVERY path.
        val resolvedIdentity: suspend () -> PendingSenderIdentity? =
            identityProvider ?: { fallbackIdentity }
        return PendingSenderViewModel(
            freezePort = PendingSendRouteFlow.SendRoutePort { capsule, kind, value, key, token ->
                freezeSeen?.invoke(capsule)
                freeze
            },
            publishFlowFactory = { materialPort ->
                PendingPublishFlow(
                    draftPort = PendingPublishFlow.DraftPort { _, capsule, _, _, _, _, _, _, _, _ ->
                        onDraft?.invoke()
                        draftSeen?.invoke(capsule)
                        PendingDraftResult.Draft(
                            "0198f0a0-0000-7000-8000-00000000d401",
                            "0f".repeat(32),
                            1798765432L,
                        )
                    },
                    blobPort = PendingPublishFlow.BlobPort { _, blobId, _, _, _, _ ->
                        PendingBlobResult.Uploaded(blobId, 11L)
                    },
                    finalizePort = PendingPublishFlow.FinalizePort { deliveryId, _, _, _, _, _, _, _ ->
                        finalizer?.invoke() ?: PendingFinalizeResult.Finalized(
                            deliveryId, "AB3DE", 1814317432L, "a•••@•••",
                        )
                    },
                    materialPort = materialPort,
                    sessionGate = sharedGate,
                    accountProvider = sharedAccount,
                    scope = null,
                )
            },
            contentPort = PendingSenderContentPort {
                contentCalled?.invoke()
                content
            },
            identityPort = PendingSenderIdentityPort { resolvedIdentity() },
            servicePinProvider = pinProvider ?: { servicePin },
            sessionGate = sharedGate,
            accountProvider = sharedAccount,
            onFrozenRoute = onFrozen ?: {},
            v1ResolvePort = PendingV1ResolvePort { _, _, _ -> resolveSnapshot },
            onResolvedHandle = { onResolved?.invoke(it) },
            capsuleIdProvider = capsuleIdProvider ?: { java.util.UUID.randomUUID().toString() },
            scope = scope,
        )
    }

    @Test fun bothAccessOutcomesAndUnknownBlockSameCapsuleEvenAfterReset() = runTest {
        for ((failure, expected) in listOf(
            dev.hryshyn.remanence.core.data.network.PendingPublishFailure.SEND_LIMIT_REACHED to PendingSenderViewModel.Message.SEND_LIMIT_REACHED,
            dev.hryshyn.remanence.core.data.network.PendingPublishFailure.SEND_ACCESS_UNAVAILABLE to PendingSenderViewModel.Message.SEND_ACCESS_UNAVAILABLE,
            dev.hryshyn.remanence.core.data.network.PendingPublishFailure.NETWORK to PendingSenderViewModel.Message.FINALIZE_UNKNOWN,
        )) {
            var drafts = 0
            var finalizes = 0
            var freezes = 0
            val model = vm(capsuleIdProvider = { "11111111-2222-3333-4444-555555555555" },
                freezeSeen = { freezes++ }, onDraft = { drafts++ }, finalizer = {
                    finalizes++
                    PendingFinalizeResult.Failure(failure, if (failure.name == "SEND_LIMIT_REACHED") 409 else 503,
                        failure.name != "SEND_LIMIT_REACHED")
                })
            model.onDestinationChange("a42@example.test"); model.send()
            assertEquals(PendingSenderViewModel.State.Failed(expected), model.state.value)
            model.reset(); model.onDestinationChange("another@example.test"); model.send()
            assertEquals(PendingSenderViewModel.State.Failed(expected), model.state.value)
            assertEquals(1, freezes); assertEquals(1, drafts); assertEquals(1, finalizes)
        }
    }

    @Test
    fun pendingRoutePublishesToCode() = runTest {
        val viewModel = vm()
        viewModel.onKindChange("email")
        viewModel.onDestinationChange("a42@example.test")
        viewModel.send()
        testScheduler.advanceUntilIdle()
        val published = viewModel.state.value as PendingSenderViewModel.State.Published
        assertEquals("AB3DE", published.locatorCode)
        assertEquals("a•••@•••", published.hint)
    }

    @Test
    fun knownV1HandsOffWithZeroEscrow() = runTest {
        var contentTouched = false
        val viewModel = vm(
            freeze = frozenV1(),
            resolveSnapshot = resolvedSnapshot(),
            contentCalled = { contentTouched = true },
        )
        viewModel.onDestinationChange("known@example.test")
        viewModel.send()
        testScheduler.advanceUntilIdle()
        val known = viewModel.state.value as PendingSenderViewModel.State.KnownV1
        assertEquals("33333333-4444-5555-6666-777777777777", known.identity.userId)
        // Zero escrow: no pending content was ever built.
        assertTrue(!contentTouched)
    }

    @Test
    fun missingPinBlocksService() = runTest {
        val viewModel = vm(pinProvider = { null })
        viewModel.onDestinationChange("a42@example.test")
        viewModel.send()
        testScheduler.advanceUntilIdle()
        assertEquals(
            PendingSenderViewModel.State.Failed(PendingSenderViewModel.Message.SERVICE_UNAVAILABLE),
            viewModel.state.value,
        )
    }

    @Test
    fun malformedPinBlocksService() = runTest {
        val viewModel = vm(
            pin = PendingServicePin(
                "9f9f9f9f-8e8e-7d7d-6c6c-5b5b5b5b5b5b",
                java.util.Base64.getEncoder().encodeToString("not-a-keyset".toByteArray()),
            ),
        )
        viewModel.onDestinationChange("a42@example.test")
        viewModel.send()
        testScheduler.advanceUntilIdle()
        // A configured pin that cannot authenticate never mints S.
        assertEquals(
            PendingSenderViewModel.State.Failed(PendingSenderViewModel.Message.SERVICE_UNAVAILABLE),
            viewModel.state.value,
        )
    }

    @Test
    fun missingIdentityRequiresRecovery() = runTest {
        val viewModel = vm(identityProvider = { null })
        viewModel.onDestinationChange("a42@example.test")
        viewModel.send()
        testScheduler.advanceUntilIdle()
        assertEquals(
            PendingSenderViewModel.State.Failed(PendingSenderViewModel.Message.RECOVERY_REQUIRED),
            viewModel.state.value,
        )
    }

    @Test
    fun switchedOwnerFailsSessionChanged() = runTest {
        val viewModel = vm(
            account = ProofAccount("99999999-2222-3333-4444-555555555555", senderBundle),
            gateOwner = senderId,
        )
        viewModel.onDestinationChange("a42@example.test")
        viewModel.send()
        testScheduler.advanceUntilIdle()
        assertEquals(
            PendingSenderViewModel.State.Failed(PendingSenderViewModel.Message.SESSION_CHANGED),
            viewModel.state.value,
        )
    }

    @Test
    fun blankDestinationValidates() = runTest {
        val viewModel = vm()
        viewModel.onDestinationChange("   ")
        viewModel.send()
        testScheduler.advanceUntilIdle()
        assertEquals(
            PendingSenderViewModel.State.Failed(PendingSenderViewModel.Message.VALIDATION),
            viewModel.state.value,
        )
    }

    @Test
    fun routeFailureMaps() = runTest {
        val viewModel = vm(
            freeze = SendRouteResult.Failure(SendRouteFailure.ADDRESS_UNAVAILABLE, 400, false),
        )
        viewModel.onDestinationChange("gone@example.test")
        viewModel.send()
        testScheduler.advanceUntilIdle()
        assertEquals(
            PendingSenderViewModel.State.Failed(PendingSenderViewModel.Message.VALIDATION),
            viewModel.state.value,
        )
    }

    /**
     * T186 M12b (T188 C3): A→B switch while the identity await is in
     * flight ⇒ the ORIGINAL-owner fence fires before content is even
     * read — no content, no publication.
     */
    @Test
    fun identityAwaitSwitchBuildsNothing() = runTest {
        val switching = SwitchingGate()
        val other = "99999999-2222-3333-4444-555555555555"
        var contentTouched = false
        val viewModel = vm(
            switchingGate = switching,
            accountOf = { ProofAccount(switching.owner, senderBundle) },
            identityProvider = {
                switching.owner = other
                PendingSenderIdentity(
                    other, senderBundle,
                    KeysetHandle.generateNew(KeyTemplates.get("ED25519")),
                )
            },
            contentCalled = { contentTouched = true },
        )
        viewModel.onDestinationChange("a42@example.test")
        viewModel.send()
        testScheduler.advanceUntilIdle()
        assertEquals(
            PendingSenderViewModel.State.Failed(PendingSenderViewModel.Message.SESSION_CHANGED),
            viewModel.state.value,
        )
        assertTrue(!contentTouched)
    }

    /**
     * T186 M12b (T188 C3): A→B switch while the content await is in
     * flight ⇒ no R3 draft ever leaves for the previous owner's route.
     */
    @Test
    fun contentAwaitSwitchStartsNoFlow() = runTest {
        val switching = SwitchingGate()
        val other = "99999999-2222-3333-4444-555555555555"
        var drafts = 0
        val viewModel = vm(
            switchingGate = switching,
            accountOf = { ProofAccount(switching.owner, senderBundle) },
            onDraft = { drafts += 1 },
            content = PendingSenderContent(listOf("photo-bytes".toByteArray())),
            contentCalled = { switching.owner = other },
        )
        viewModel.onDestinationChange("a42@example.test")
        viewModel.send()
        testScheduler.advanceUntilIdle()
        assertEquals(
            PendingSenderViewModel.State.Failed(PendingSenderViewModel.Message.SESSION_CHANGED),
            viewModel.state.value,
        )
        assertEquals(0, drafts)
    }

    /**
     * T186 M12d: the frozen route is handed out at freeze time for the
     * normal publish boundary — both modes — and an empty sheet defers
     * instead of faking an empty publication.
     */
    @Test
    fun frozenPendingHandedOutAndDeferredWithoutContent() = runTest {
        val handed = mutableListOf<PendingSendRouteFlow.FrozenIdentity>()
        val viewModel = vm(
            content = PendingSenderContent(emptyList()),
            onFrozen = handed::add,
        )
        viewModel.onDestinationChange("a42@example.test")
        viewModel.send()
        testScheduler.advanceUntilIdle()
        assertEquals(1, handed.size)
        val deferred = viewModel.state.value as PendingSenderViewModel.State.DeferredForAuthoring
        assertEquals(target, deferred.identity.deliveryTargetId)
    }

    @Test
    fun frozenV1HandedOut() = runTest {
        val handed = mutableListOf<PendingSendRouteFlow.FrozenIdentity>()
        val viewModel = vm(
            freeze = frozenV1(),
            resolveSnapshot = resolvedSnapshot(),
            onFrozen = handed::add,
        )
        viewModel.onDestinationChange("known@example.test")
        viewModel.send()
        testScheduler.advanceUntilIdle()
        assertEquals(1, handed.size)
        assertTrue(viewModel.state.value is PendingSenderViewModel.State.KnownV1)
    }

    /**
     * T186 M12e-fence2 (T188 B3 REDO F1): the lease dies DURING the
     * post-content account await while the account still returns the
     * ORIGINAL owner — only the post-await liveness re-read catches it,
     * so no R3 draft escapes for a dead session.
     */
    @Test
    fun invalidationDuringContentAccountAwaitFails() = runTest {
        val switching = SwitchingGate()
        var calls = 0
        var drafts = 0
        val viewModel = vm(
            switchingGate = switching,
            accountOf = {
                calls += 1
                // VM checkTxn account calls: entry(1), post-freeze(2),
                // post-identity(3), post-content(4). Kill the lease
                // (incarnation bump, same owner/account) inside the last
                // one: the pre-read still passes, the re-read must not.
                if (calls == 4) switching.epoch = 2L
                ProofAccount(switching.owner, senderBundle)
            },
            onDraft = { drafts += 1 },
        )
        viewModel.onDestinationChange("a42@example.test")
        viewModel.send()
        testScheduler.advanceUntilIdle()
        assertEquals(4, calls)
        assertEquals(
            PendingSenderViewModel.State.Failed(PendingSenderViewModel.Message.SESSION_CHANGED),
            viewModel.state.value,
        )
        assertEquals(0, drafts)
    }

    private fun resolvedSnapshot(
        userId: String = "33333333-4444-5555-6666-777777777777",
        bundleId: String = "0b0b0b0b-1c1c-2d2d-3e3e-4f4f4f4f4f4f",
    ) = dev.hryshyn.remanence.core.data.network.ResolvedHandleSnapshot(
        userId = dev.hryshyn.remanence.core.model.UserId.parseRest(userId),
        handle = dev.hryshyn.remanence.core.model.NormalizedHandle.parse("mykola"),
        keyBundleId = dev.hryshyn.remanence.core.model.KeyBundleId.parseRest(bundleId),
        suite = "s",
        protocolVersion = 1,
        encryptionPublicKeysetB64Url = "e",
        signingPublicKeysetB64Url = "s",
        keyBundleStatus = "ACTIVE",
        directoryVersion = "1",
    )

    /**
     * T186 M12e-boundary: a frozen v1 route proven by the directory
     * (frozen UUID+bundle match, ACTIVE) enters the existing
     * confirm→publish path via callback — zero escrow, no fallback.
     */
    @Test
    fun v1ResolveHandsProvenSnapshot() = runTest {
        val resolved = mutableListOf<dev.hryshyn.remanence.core.data.network.ResolvedHandleSnapshot>()
        val viewModel = vm(
            freeze = frozenV1(),
            resolveSnapshot = resolvedSnapshot(),
            onResolved = resolved::add,
        )
        viewModel.onDestinationChange("known@example.test")
        viewModel.send()
        testScheduler.advanceUntilIdle()
        assertTrue(viewModel.state.value is PendingSenderViewModel.State.KnownV1)
        assertEquals(1, resolved.size)
        assertEquals("33333333-4444-5555-6666-777777777777", resolved.single().userId.toRestString())
    }

    /**
     * T186 M12e-boundary: a directory answer that does NOT match the
     * frozen pair (or an inactive bundle) never reaches the existing
     * pipeline — fail closed, frozen display still stands.
     */
    @Test
    fun v1ResolveMismatchNoCallback() = runTest {
        val resolved = mutableListOf<dev.hryshyn.remanence.core.data.network.ResolvedHandleSnapshot>()
        val viewModel = vm(
            freeze = frozenV1(),
            resolveSnapshot = resolvedSnapshot(bundleId = "ffffffff-ffff-ffff-ffff-ffffffffffff"),
            onResolved = resolved::add,
        )
        viewModel.onDestinationChange("known@example.test")
        viewModel.send()
        testScheduler.advanceUntilIdle()
        // No dead "done": an unverified known account returns to the number step with an error.
        assertEquals(
            PendingSenderViewModel.State.Failed(PendingSenderViewModel.Message.RECIPIENT_UNVERIFIED),
            viewModel.state.value,
        )
        assertTrue(resolved.isEmpty())
    }

    /**
     * T186 M12e-gap2: the R1 freeze and the R3 draft carry the SAME
     * caller-supplied capsule id (the Create session capsule — the
     * server requires route.capsule_id == R3 capsule_id).
     */
    @Test
    fun freezeAndDraftShareCallerCapsuleId() = runTest {
        val capsuleId = "11111111-2222-3333-4444-555555555555"
        var frozenCapsule: String? = null
        var draftedCapsule: String? = null
        val viewModel = vm(
            capsuleIdProvider = { capsuleId },
            freeze = SendRouteResult.FrozenPending(
                routeId = "0198f0a0-0000-7000-8000-00000000b301",
                deliveryTargetId = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
                normalizedDestination = "a42@example.test",
                channel = "email",
                claimDeadline = 1814317432L,
                serviceKeyId = "9f9f9f9f-8e8e-7d7d-6c6c-5b5b5b5b5b5b",
                expiresAt = 1798765432L,
            ),
            freezeSeen = { frozenCapsule = it },
            draftSeen = { draftedCapsule = it },
        )
        viewModel.onDestinationChange("a42@example.test")
        viewModel.send()
        testScheduler.advanceUntilIdle()
        // The SAME caller capsule id at R1 freeze and R3 draft.
        assertEquals(capsuleId, frozenCapsule)
        assertEquals(capsuleId, draftedCapsule)
        assertTrue(viewModel.state.value is PendingSenderViewModel.State.Published)
    }
}
