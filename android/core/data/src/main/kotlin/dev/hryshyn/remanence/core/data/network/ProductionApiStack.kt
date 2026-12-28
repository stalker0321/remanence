package dev.hryshyn.remanence.core.data.network

import dev.hryshyn.remanence.core.data.db.IncomingCapsuleDao
import dev.hryshyn.remanence.core.data.db.IncomingSyncSession
import okhttp3.OkHttpClient

/**
 * Production HTTP stack assembled once per process (FIX-M1-007-06):
 * - a BARE auth repository whose client has neither the bearer interceptor
 *   nor the authenticator - the only shape allowed to call `/v1/auth/refresh`
 *   so a rejected refresh can never recurse;
 * - an AUTHENTICATED client carrying [BearerAuthInterceptor] plus the
 *   serialized one-retry [RefreshingAuthenticator].
 *
 * The concrete client stays internal so consumers never depend on OkHttp
 * directly; later repositories are opened through this stack.
 */
class ProductionApiStack private constructor(
    baseUrl: ApiBaseUrl,
    tokens: AuthTokenHolder,
    refreshTokenReader: RefreshTokenReader,
    rotationSink: SessionRotationSink,
    sessionIds: SessionIdHolder? = null,
) {

    /** Bare repository for register/login/refresh/logout round trips. */
    val bareAuthRepository: AuthRepository =
        AuthRepository.create(baseUrl)

    /** One refresh boundary shared by bootstrap and authenticated requests. */
    val sessionRefreshCoordinator: SessionRefreshCoordinator =
        SessionRefreshCoordinator(
            bareAuthRepository = bareAuthRepository,
            tokens = tokens,
            refreshTokenReader = refreshTokenReader,
            rotationSink = rotationSink,
            sessionIds = sessionIds,
        )

    /** Every resource repository captures an in-memory lease at call entry. */
    private val requestLeaseProvider = SessionRequestLeaseProvider(sessionRefreshCoordinator)

    /** Final worker/root admission bound to the bootstrap lease. */
    fun admitOwnerLease(
        ownerUserId: dev.hryshyn.remanence.core.model.UserId,
        expectedLease: SessionRequestLease?,
    ): Boolean = requestLeaseProvider.admitOwner(ownerUserId, expectedLease) != null

    /** Captures the exact live owner/incarnation for a long-lived operation. */
    fun captureSessionRequestLease(): SessionRequestLease? = requestLeaseProvider.capture()

    /** Selects the bearer only while [lease] still names the live session. */
    fun accessTokenForSessionRequestLease(lease: SessionRequestLease): String? =
        requestLeaseProvider.accessTokenFor(lease)

    /** Read-only liveness check for a prepared operation's session boundary. */
    fun isSessionRequestLeaseLive(lease: SessionRequestLease): Boolean =
        requestLeaseProvider.isLive(lease)

    /** Single process-wide base client sharing one ConnectionPool and Dispatcher. */
    private val sharedBaseClient: OkHttpClient = HttpClientFactory.create()

    /** Fully wired client for every authenticated API surface. */
    private val authenticatedClient: OkHttpClient =
        RefreshingAuthenticator.attach(
            sharedBaseClient.newBuilder(),
            sessionRefreshCoordinator,
        ).build()

    /**
     * Shared authenticated client for v2 pending repositories that supply an
     * explicit `Authorization: Bearer ...` header without pre-tagging a
     * [SessionRequestLease]. Reuses [sharedBaseClient]'s connection pool and
     * dispatcher, binds each authenticated call to the live lease, and attaches
     * [RefreshingAuthenticator] so expired access tokens refresh once on 401.
     */
    private val pendingAuthenticatedClient: OkHttpClient =
        sharedBaseClient.newBuilder()
            .addInterceptor { chain ->
                val request = chain.request()
                if (request.header("Authorization") == null) {
                    chain.proceed(request)
                } else {
                    val lease = request.tag(SessionRequestLease::class.java)
                        ?: requestLeaseProvider.capture()
                        ?: throw RequestLeaseRejectedException()
                    val liveToken = requestLeaseProvider.admit(lease)
                        ?: throw RequestLeaseRejectedException()
                    val bound = request.newBuilder()
                        .tag(SessionRequestLease::class.java, lease)
                        .header("Authorization", RefreshingAuthenticator.BEARER_PREFIX + liveToken)
                        .build()
                    chain.proceed(bound)
                }
            }
            .authenticator(RefreshingAuthenticator.create(sessionRefreshCoordinator, requestLeaseProvider))
            .build()

    val safetyRepository: SafetyRepository = SafetyRepository(authenticatedClient, baseUrl, requestLeaseProvider)

    /** Recovery ceremonies share the authenticated refreshing client. */
    val recoveryRepository: RecoveryRepository =
        RecoveryRepository(baseUrl, authenticatedClient, requestLeaseProvider)

    /** Capsule clients share the serialized authenticated transport boundary. */
    val capsuleDraftRepository: CapsuleDraftRepository =
        CapsuleDraftRepository(authenticatedClient, baseUrl, requestLeaseProvider)

    val capsuleBlobUploadRepository: CapsuleBlobUploadRepository =
        CapsuleBlobUploadRepository(authenticatedClient, baseUrl, requestLeaseProvider)

    val capsuleFinalizeRepository: CapsuleFinalizeRepository =
        CapsuleFinalizeRepository(authenticatedClient, baseUrl, requestLeaseProvider)

    val capsuleRevokeRepository: CapsuleRevokeRepository =
        CapsuleRevokeRepository(authenticatedClient, baseUrl, requestLeaseProvider)

    val outgoingHistoryRepository: OutgoingHistoryRepository =
        OutgoingHistoryRepository(authenticatedClient, baseUrl, requestLeaseProvider, capsuleRevokeRepository)

    val stampsRepository: StampsRepository =
        StampsRepository(authenticatedClient, baseUrl, requestLeaseProvider)

    val sendAccessRepository: SendAccessRepository =
        SendAccessRepository(authenticatedClient, baseUrl, requestLeaseProvider)

    /** Recipient first-open claims share the same authenticated lease boundary. */
    val capsuleFirstOpenRepository: CapsuleFirstOpenRepository =
        CapsuleFirstOpenRepository(authenticatedClient, baseUrl, requestLeaseProvider)

    /** Mutable handle lookup shares the authenticated refreshing client. */
    val directoryRepository: DirectoryRepository =
        DirectoryRepository(authenticatedClient, baseUrl, requestLeaseProvider)

    /** Immutable recipient lookup shares the authenticated refreshing client. */
    val recipientUserLookupRepository: RecipientUserLookupRepository =
        RecipientUserLookupRepository(authenticatedClient, baseUrl, requestLeaseProvider)

    /** Recipient ciphertext transport shares the authenticated refreshing client. */
    val recipientBlobDownloadRepository: RecipientBlobDownloadRepository =
        RecipientBlobDownloadRepository(
            authenticatedClient,
            baseUrl,
            requestLeaseProvider = requestLeaseProvider,
        )

    /** Material acknowledgement transport shares the authenticated refreshing client. */
    internal val recipientMaterialSyncedRepository: RecipientMaterialSyncedRepository =
        RecipientMaterialSyncedRepository(authenticatedClient, baseUrl, requestLeaseProvider)

    /** Creates the public drain surface while retaining the repository internally. */
    fun createIncomingMaterialAckDrain(
        incomingCapsuleDao: IncomingCapsuleDao,
        currentSession: suspend () -> IncomingSyncSession?,
    ): IncomingMaterialAckDrain = IncomingMaterialAckDrain(
        incomingCapsuleDao = incomingCapsuleDao,
        currentSession = currentSession,
        recipientMaterialSyncedRepository = recipientMaterialSyncedRepository,
    )

    /** Account-scoped incoming cursor pages use the same authenticated stack. */
    val incomingCapsuleRepository: IncomingCapsuleRepository =
        IncomingCapsuleRepository(authenticatedClient, baseUrl, requestLeaseProvider)

    /** Redacted recipient tombstones share the authenticated transport. */
    val incomingTombstoneRepository: IncomingTombstoneRepository =
        IncomingTombstoneRepository(authenticatedClient, baseUrl, requestLeaseProvider)

    /** Historical key-bundle lookup must use the same lease-bound client. */
    val keyBundleByIdRepository: KeyBundleByIdRepository =
        KeyBundleByIdRepository(authenticatedClient, baseUrl, requestLeaseProvider)

    /**
     * S1 sample-catalog music search shares the authenticated refreshing
     * client. Wired but never referenced from the release capsule flow
     * until S2 defines the encrypted attachment; DEBUG-only UI only.
     */
    val musicSearchRepository: MusicSearchRepository =
        MusicSearchRepository(authenticatedClient, baseUrl, requestLeaseProvider)

    /**
     * T062 sender artwork descriptor source. The server names the address of a cover;
     * the image is always loaded by an unauthenticated MusicBrainz/CAA client on a
     * **bare** client (no bearer, no authenticator, redirects disabled so every hop is
     * re-validated by the resolver itself), which also looks for the cover on its own
     * when the server is older, silent or in trouble.
     */
    val musicArtworkResolver: MusicArtworkResolver = run {
        val archive = MusicBrainzCoverArtResolver(sharedBaseClient)
        RetryingMusicArtworkResolver(
            HedgedMusicArtworkResolver(
                first = ServerCoverArtResolver(authenticatedClient, baseUrl, archive, requestLeaseProvider),
                second = archive.asMusicArtworkResolver(),
            ),
        )
    }

    /** Shared v2 pending repositories (reuse [pendingAuthenticatedClient] / [sharedBaseClient]). */
    val pendingIncomingRepository: PendingIncomingRepository by lazy {
        PendingIncomingRepository(pendingAuthenticatedClient, baseUrl)
    }

    val pendingOwnedMaterialRepository: PendingOwnedMaterialRepository by lazy {
        PendingOwnedMaterialRepository(pendingAuthenticatedClient, baseUrl)
    }

    val pendingLocatorRetireRepository: PendingLocatorRetireRepository by lazy {
        PendingLocatorRetireRepository(pendingAuthenticatedClient, baseUrl)
    }

    val pendingSendRouteRepository: PendingSendRouteRepository by lazy {
        PendingSendRouteRepository(pendingAuthenticatedClient, baseUrl)
    }

    val pendingDeliveryPublishRepository: PendingDeliveryPublishRepository by lazy {
        PendingDeliveryPublishRepository(pendingAuthenticatedClient, baseUrl)
    }

    val pendingHandleCommitRepository: PendingHandleCommitRepository by lazy {
        PendingHandleCommitRepository(pendingAuthenticatedClient, baseUrl)
    }

    /** Anonymous budgeted R6 lookup — bare shared client, never carries a bearer. */
    val pendingGiftLookupRepository: PendingGiftLookupRepository by lazy {
        PendingGiftLookupRepository(sharedBaseClient, baseUrl)
    }

    val pendingContinueRepository: PendingContinueRepository by lazy {
        PendingContinueRepository(pendingAuthenticatedClient, baseUrl)
    }

    val pendingVerificationRepository: PendingVerificationRepository by lazy {
        PendingVerificationRepository(pendingAuthenticatedClient, baseUrl)
    }

    val pendingClaimRepository: PendingClaimRepository by lazy {
        PendingClaimRepository(pendingAuthenticatedClient, baseUrl)
    }

    val pendingPhoneProofRepository: PendingPhoneProofRepository by lazy {
        PendingPhoneProofRepository(pendingAuthenticatedClient, baseUrl)
    }

    companion object {
        fun create(
            baseUrl: ApiBaseUrl,
            tokens: AuthTokenHolder,
            refreshTokenReader: RefreshTokenReader,
            rotationSink: SessionRotationSink,
            sessionIds: SessionIdHolder? = null,
        ): ProductionApiStack = ProductionApiStack(
            baseUrl = baseUrl,
            tokens = tokens,
            refreshTokenReader = refreshTokenReader,
            rotationSink = rotationSink,
            sessionIds = sessionIds,
        )
    }
}
