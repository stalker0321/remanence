package dev.hryshyn.remanence.core.crypto

import dev.hryshyn.remanence.protocol.v1.ContentManifest
import dev.hryshyn.remanence.protocol.v1.CapsuleTrackSnapshotV1 as ProtoTrackSnapshot
import dev.hryshyn.remanence.protocol.v1.ExpressionArtwork
import dev.hryshyn.remanence.protocol.v1.ExpressionCrop
import dev.hryshyn.remanence.protocol.v1.ExpressionDecor
import dev.hryshyn.remanence.protocol.v1.ExpressionMusic
import dev.hryshyn.remanence.protocol.v1.ExpressionPlacement
import dev.hryshyn.remanence.protocol.v1.ExpressionProvenance
import dev.hryshyn.remanence.protocol.v1.ExpressionSource
import dev.hryshyn.remanence.protocol.v1.ExpressionStyle
import dev.hryshyn.remanence.protocol.v1.ExpressionTextType
import dev.hryshyn.remanence.protocol.v1.ExpressionV1
import dev.hryshyn.remanence.protocol.v1.MediaEntry
import dev.hryshyn.remanence.protocol.v1.PhotoEntry
import com.google.crypto.tink.KeysetHandle
import java.security.GeneralSecurityException
import java.security.MessageDigest
import java.util.UUID
import dev.hryshyn.remanence.core.model.ArtifactAadInput
import dev.hryshyn.remanence.core.model.CapsuleArtifactKind
import dev.hryshyn.remanence.core.model.CapsuleLetter
import dev.hryshyn.remanence.core.model.CapsuleTrackSnapshotV1
import dev.hryshyn.remanence.core.model.CryptoContextEncoder
import dev.hryshyn.remanence.core.model.GeneratorExpression
import dev.hryshyn.remanence.core.model.GeneratorExpressionProjection
import dev.hryshyn.remanence.core.model.PostcardBackStamp

/** One decrypted photo descriptor in manifest order (sorted ordinal). */
data class ManifestPhoto(
    val blobId: UUID,
    val ordinal: Int,
    val width: Int,
    val height: Int,
)

/** ADR-018 v2: decrypted authenticated expression artifact. */
data class ContentExpression(
    val candidateId: String,
    val projectionHash: String,
    val expression: GeneratorExpression.ResolvedExpression,
)

/** Locally decrypted view of the content manifest (v1 or v2). */
data class ContentManifestContent(
    val protocolVersion: Int,
    val photos: List<ManifestPhoto>,
    val note: String?,
    val expression: ContentExpression? = null,
    /** S2 v2-only own-catalog track snapshot; always null on v1 frames. */
    val trackSnapshot: CapsuleTrackSnapshotV1? = null,
    /** v2-only long note read beside the sheet (field 8); null when absent. */
    val letter: String? = null,
    /** v2-only voice note in the song band (field 9, ADR-021); null when absent. */
    val voice: ManifestVoice? = null,
    /** v2-only video square over its poster's tile (field 10, ADR-021); null when absent. */
    val video: ManifestVideo? = null,
    /** v2-only place, date and stamp on the white back (field 11); null when the sender chose none. */
    val backStamp: PostcardBackStamp? = null,
)

/**
 * The video square: its VIDEO blob, length, square side, and the photo whose
 * tile it plays in (that photo is its first frame and is square too).
 */
data class ManifestVideo(
    val blobId: UUID,
    val durationMs: Int,
    val size: Int,
    val posterContentId: String,
) {
    companion object {
        const val MAX_MS = 30_000
        const val MIN_SIZE = 240
        const val MAX_SIZE = 1080
        const val MIME_TYPE = "video/mp4"
    }
}

/** A voice note: its MEDIA blob, length and the 48 bars the sender measured. */
class ManifestVoice(
    val blobId: UUID,
    val durationMs: Int,
    peaks: ByteArray,
) {
    private val heldPeaks = peaks.copyOf()

    /** 0..255 amplitudes, [PEAKS] of them. */
    val peaks: IntArray get() = IntArray(heldPeaks.size) { heldPeaks[it].toInt() and 0xff }

    override fun equals(other: Any?): Boolean =
        other is ManifestVoice && other.blobId == blobId && other.durationMs == durationMs && other.heldPeaks.contentEquals(heldPeaks)

    override fun hashCode(): Int = (blobId.hashCode() * 31 + durationMs) * 31 + heldPeaks.contentHashCode()

    companion object {
        const val PEAKS = 48
        const val MAX_MS = 60_000
        const val MIME_TYPE = "audio/mp4"
    }
}

/**
 * Builds and encrypts the content manifest (docs/security.md section 6.2).
 * v1 output is byte-frozen; [buildAndEncryptV2] adds the ADR-018 expression
 * artifact as an optional field inside the same AEAD-sealed manifest. A present
 * `TrackAttachment` always fails closed.
 */
class ContentManifestCodec {

    fun buildAndEncrypt(
        capsuleKeyset: KeysetHandle,
        routingContext: RecognitionManifestCodec.RoutingContext,
        photos: List<ManifestPhoto>,
        note: String?,
    ): ByteArray = build(capsuleKeyset, routingContext, photos, note, null, null)

    /**
     * ADR-018 v2: same envelope, protocol_version = 2, plus the authenticated
     * expression artifact. [blobIdByContentId] maps each G1 photo content id to
     * its exact encrypted photo blob id; the projected hash is computed here.
     */
    fun buildAndEncryptV2(
        capsuleKeyset: KeysetHandle,
        routingContext: RecognitionManifestCodec.RoutingContext,
        photos: List<ManifestPhoto>,
        note: String?,
        candidateId: String,
        expression: GeneratorExpression.ResolvedExpression,
        blobIdByContentId: Map<String, ByteArray>,
    ): ByteArray = buildAndEncryptV2(
        capsuleKeyset, routingContext, photos, note,
        candidateId, expression, blobIdByContentId, null,
    )

    /**
     * S2: v2 overload carrying the optional own-catalog track snapshot
     * (proto field 7). The snapshot is independent of the expression —
     * no extra hash; integrity comes from the sealed manifest. Existing
     * callers keep the snapshot-less overload untouched.
     */
    fun buildAndEncryptV2(
        capsuleKeyset: KeysetHandle,
        routingContext: RecognitionManifestCodec.RoutingContext,
        photos: List<ManifestPhoto>,
        note: String?,
        candidateId: String,
        expression: GeneratorExpression.ResolvedExpression,
        blobIdByContentId: Map<String, ByteArray>,
        trackSnapshot: CapsuleTrackSnapshotV1?,
        letter: String? = null,
        voice: ManifestVoice? = null,
        video: ManifestVideo? = null,
        backStamp: PostcardBackStamp? = null,
    ): ByteArray {
        require(
            expression.expressionContractVersion == GeneratorExpression.EXPRESSION_CONTRACT_V2 ||
                expression.expressionContractVersion == GeneratorExpression.EXPRESSION_CONTRACT_V3 ||
                expression.expressionContractVersion == GeneratorExpression.EXPRESSION_CONTRACT_V4,
        ) {
            "expression artifact requires a v2, v3, or v4 expression"
        }
        require(candidateId.isNotBlank() && candidateId.length <= MAX_CANDIDATE_ID_CHARS) {
            "expression candidate id invalid"
        }
        require(
            GeneratorExpression.validateResolved(expression) is GeneratorExpression.InputValidation.Valid,
        ) { "expression artifact requires a structurally valid expression" }
        val projectionHash = GeneratorExpressionProjection.hash(expression, candidateId, blobIdByContentId)
        return build(
            capsuleKeyset, routingContext, photos, note,
            Triple(candidateId, projectionHash, expression), blobIdByContentId,
            trackSnapshot, letter, voice, video, backStamp,
        )
    }

    private fun build(
        capsuleKeyset: KeysetHandle,
        routingContext: RecognitionManifestCodec.RoutingContext,
        photos: List<ManifestPhoto>,
        note: String?,
        expression: Triple<String, String, GeneratorExpression.ResolvedExpression>?,
        blobIdByContentId: Map<String, ByteArray>?,
        trackSnapshot: CapsuleTrackSnapshotV1? = null,
        letter: String? = null,
        voice: ManifestVoice? = null,
        video: ManifestVideo? = null,
        backStamp: PostcardBackStamp? = null,
    ): ByteArray = CapsuleArtifactCryptor().encrypt(
        capsuleKeyset = capsuleKeyset,
        context = contentContext(routingContext),
        plaintext = buildPlaintext(
            routingContext.capsuleId, photos, note,
            expression, blobIdByContentId, trackSnapshot, letter, voice, video, backStamp,
        ),
    )

    /**
     * T186 M12c: framed inner plaintext WITHOUT encryption (v1 bytes).
     * The v2 sender seals these exact bytes under the delivery-target
     * AAD; v1 callers keep the encrypting overloads (output unchanged —
     * pinned by the existing frozen golden/round-trip tests).
     */
    fun buildPlaintext(
        capsuleId: dev.hryshyn.remanence.core.model.CapsuleId,
        photos: List<ManifestPhoto>,
        note: String?,
        expression: Triple<String, String, GeneratorExpression.ResolvedExpression>?,
        blobIdByContentId: Map<String, ByteArray>?,
        trackSnapshot: CapsuleTrackSnapshotV1? = null,
        letter: String? = null,
        voice: ManifestVoice? = null,
        video: ManifestVideo? = null,
        backStamp: PostcardBackStamp? = null,
    ): ByteArray {
        validatePhotos(photos)
        validateNote(note)
        require(trackSnapshot == null || expression != null) {
            "track snapshot requires the v2 expression frame"
        }
        require(letter == null || expression != null) { "a letter requires the v2 expression frame" }
        require(letter == null || CapsuleLetter.valid(letter)) { "letter must be 1..${CapsuleLetter.MAX_UTF8_BYTES} UTF-8 bytes" }
        // One sound per card: a voice note fills a voice band, never beside a song.
        val voiceBand = expression?.third?.musicRegion?.mode in GeneratorExpression.VOICE_BAND_MODES
        require((voice != null) == voiceBand) { "voice band and voice note must match" }
        require(voice == null || (trackSnapshot == null && expression?.third?.input?.music == null)) {
            "a card carries a song or a voice note, not both"
        }
        require(voice == null || (voice.durationMs in 1..ManifestVoice.MAX_MS && voice.peaks.size == ManifestVoice.PEAKS)) {
            "voice note is out of bounds"
        }
        require(video == null || videoValid(video, expression?.third)) { "video square is out of bounds" }
        // An empty stamp is no stamp: nothing is written, so the bytes stay what older builds wrote.
        val stamp = backStamp?.takeUnless { it.isEmpty }
        require(stamp == null || expression != null) { "a postcard back stamp requires the v2 expression frame" }
        require(stamp == null || stamp.isValid) { "postcard back stamp is out of bounds" }

        val builder = ContentManifest.newBuilder()
            .setProtocolVersion(if (expression == null) PROTOCOL_VERSION else PROTOCOL_VERSION_V2)
            .setCapsuleId(capsuleId.toProtoBytes())
        photos.sortedBy { it.ordinal }.forEach { photo ->
            builder.addPhotos(
                PhotoEntry.newBuilder()
                    .setBlobId(com.google.protobuf.ByteString.copyFrom(longToBytes(photo.blobId)))
                    .setOrdinal(photo.ordinal)
                    .setMediaType(MEDIA_TYPE_JPEG)
                    .setWidth(photo.width)
                    .setHeight(photo.height),
            )
        }
        note?.takeIf { it.isNotEmpty() }?.let(builder::setNote)
        expression?.let { (candidateId, projectionHash, resolved) ->
            builder.setExpression(
                toProtoExpression(
                    candidateId,
                    projectionHash,
                    resolved,
                    blobIdByContentId ?: emptyMap(),
                ),
            )
        }
        // TrackAttachment is deliberately left unset in MVP.
        trackSnapshot?.let { snapshot ->
            val snapshotBuilder = ProtoTrackSnapshot.newBuilder()
                .setSnapshotVersion(CapsuleTrackSnapshotV1.SCHEMA_VERSION)
                .setTrackId(snapshot.trackId.toString())
                .setTitle(snapshot.title)
                .setArtistDisplay(snapshot.artistDisplay)
            snapshot.version?.let(snapshotBuilder::setVersion)
            snapshot.durationMs?.let(snapshotBuilder::setDurationMs)
            builder.setTrackSnapshot(snapshotBuilder.build())
        }
        letter?.let(builder::setLetter)
        voice?.let { held ->
            builder.setMedia(
                MediaEntry.newBuilder()
                    .setKind(MediaEntry.Kind.VOICE)
                    .setBlobId(com.google.protobuf.ByteString.copyFrom(longToBytes(held.blobId)))
                    .setMimeType(ManifestVoice.MIME_TYPE)
                    .setDurationMs(held.durationMs)
                    .setPeaks(com.google.protobuf.ByteString.copyFrom(ByteArray(ManifestVoice.PEAKS) { held.peaks[it].toByte() })),
            )
        }
        video?.let { held ->
            builder.setVideo(
                MediaEntry.newBuilder()
                    .setKind(MediaEntry.Kind.VIDEO)
                    .setBlobId(com.google.protobuf.ByteString.copyFrom(longToBytes(held.blobId)))
                    .setMimeType(ManifestVideo.MIME_TYPE)
                    .setDurationMs(held.durationMs)
                    .setWidth(held.size)
                    .setHeight(held.size)
                    .setPosterContentId(held.posterContentId),
            )
        }

        // Field 11 is framed by hand after the generated fields (1..10), the
        // order protobuf writes them in; zero bytes when there is no stamp.
        return builder.build().toByteArray() + PostcardBackStamp.field(stamp)
    }

    fun decryptAndParse(
        capsuleKeyset: KeysetHandle,
        routingContext: RecognitionManifestCodec.RoutingContext,
        ciphertext: ByteArray,
    ): ContentManifestContent = try {
        val bytes = CapsuleArtifactCryptor().decrypt(
            capsuleKeyset,
            contentContext(routingContext),
            ciphertext,
        )
        parseAndValidate(bytes, routingContext.capsuleId.toProtoBytes().toByteArray())
    } catch (failure: GeneralSecurityException) {
        throw failure
    } catch (failure: Exception) {
        throw GeneralSecurityException("content manifest failed structural validation").apply {
            initCause(failure)
        }
    }

    /**
     * T186 M14c: framed plaintext validation WITHOUT decryption (v1
     * bytes). The v2 receiver path decrypts under the delivery-target
     * AAD first, then shares these exact checks — one validation body
     * for both protocol versions, unchanged inner semantics.
     */
    fun parseAndValidate(
        plaintext: ByteArray,
        expectedCapsuleId: ByteArray,
    ): ContentManifestContent = try {
        val manifest = ContentManifest.parseFrom(plaintext)
        if (manifest.protocolVersion != PROTOCOL_VERSION &&
            manifest.protocolVersion != PROTOCOL_VERSION_V2
        ) {
            throw GeneralSecurityException("unsupported content manifest version")
        }
        if (manifest.capsuleId.size() != expectedCapsuleId.size ||
            !MessageDigest.isEqual(manifest.capsuleId.toByteArray(), expectedCapsuleId)
        ) {
            throw GeneralSecurityException("content manifest capsule id does not match routing")
        }
        if (manifest.hasTrack()) throw GeneralSecurityException("track attachment forbidden in v1")
        if (manifest.hasNote() &&
            manifest.note.toByteArray(Charsets.UTF_8).size > MAX_NOTE_BYTES
        ) {
            throw GeneralSecurityException("content manifest note exceeds byte limit")
        }

        val parsed = manifest.photosList.map { entry ->
            if (entry.mediaType != MEDIA_TYPE_JPEG) {
                throw GeneralSecurityException("content manifest photo media type is not JPEG")
            }
            val photoBytes = entry.blobId.toByteArray()
            if (photoBytes.size != PHOTO_BLOB_ID_BYTES) {
                throw GeneralSecurityException("content manifest photo blob id has invalid length")
            }
            val buffer = java.nio.ByteBuffer.wrap(photoBytes)
            ManifestPhoto(
                blobId = UUID(buffer.long, buffer.long),
                ordinal = entry.ordinal,
                width = entry.width,
                height = entry.height,
            )
        }
        if (parsed.size !in MIN_PHOTOS..MAX_PHOTOS) {
            throw GeneralSecurityException("content manifest photo count out of v1 range")
        }
        val ordinals = parsed.map { it.ordinal }
        if (ordinals != (0 until parsed.size).toList()) {
            throw GeneralSecurityException("content manifest photo ordinals are not a 0-based sequence")
        }
        if (parsed.map { it.blobId }.toSet().size != parsed.size) {
            throw GeneralSecurityException("content manifest photo blob ids are not unique")
        }
        parsed.forEach {
            if (it.width !in 1..MAX_DIMENSION_PX || it.height !in 1..MAX_DIMENSION_PX) {
                throw GeneralSecurityException("content manifest photo dimensions out of range")
            }
        }

        val note = if (manifest.hasNote()) manifest.note else null
        // Field 11 is not in the generated descriptor: protobuf keeps it as an
        // unknown field, so read it from the root bytes (strict, like the site).
        val backStamp = try {
            PostcardBackStamp.fromManifest(plaintext)
        } catch (failure: IllegalArgumentException) {
            throw GeneralSecurityException("content manifest postcard back stamp is malformed").apply { initCause(failure) }
        }
        if (manifest.protocolVersion == PROTOCOL_VERSION) {
            // ADR-018 contract hygiene: a v1 manifest must NOT silently drop a
            // present v2 expression artifact (field 6). Unknown/extra v2-only
            // fields on a v1 frame are a version-confusion attempt, so reject
            // rather than render a v1 layout over a v2-intended capsule.
            if (manifest.hasExpression()) {
                throw GeneralSecurityException("v1 content manifest must not carry an expression artifact")
            }
            // S2: same rule for the v2-only track snapshot (field 7).
            if (manifest.hasTrackSnapshot()) {
                throw GeneralSecurityException("v1 content manifest must not carry a track snapshot")
            }
            if (manifest.hasLetter()) {
                throw GeneralSecurityException("v1 content manifest must not carry a letter")
            }
            if (manifest.hasMedia() || manifest.hasVideo()) {
                throw GeneralSecurityException("v1 content manifest must not carry media")
            }
            if (backStamp != null) {
                throw GeneralSecurityException("v1 content manifest must not carry a postcard back stamp")
            }
            ContentManifestContent(protocolVersion = manifest.protocolVersion, photos = parsed, note = note)
        } else {
            if (!manifest.hasExpression()) {
                throw GeneralSecurityException("v2 content manifest is missing its expression artifact")
            }
            // One sound per card: a voice band carries the voice note and no song.
            if (manifest.hasMedia() && manifest.hasTrackSnapshot()) {
                throw GeneralSecurityException("content manifest carries both a song and media")
            }
            val voiceBand = manifest.expression.hasMusic() &&
                manifest.expression.music.mode in GeneratorExpression.VOICE_BAND_MODES
            if (voiceBand != manifest.hasMedia()) {
                throw GeneralSecurityException("expression voice band and media must match")
            }
            if ((manifest.expression.expressionVersion == EXPRESSION_VERSION_V3 ||
                    manifest.expression.expressionVersion == EXPRESSION_VERSION_V4) &&
                !voiceBand && manifest.expression.hasMusic() != manifest.hasTrackSnapshot()
            ) {
                throw GeneralSecurityException("expression music region and track snapshot must match")
            }
            if (manifest.hasLetter() && !CapsuleLetter.valid(manifest.letter)) {
                throw GeneralSecurityException("content manifest letter is out of bounds")
            }
            val expression = parseExpression(manifest.expression, parsed, note)
            val video = if (manifest.hasVideo()) parseVideo(manifest.video) else null
            if (video != null && !videoValid(video, expression.expression)) {
                throw GeneralSecurityException("video square poster is not a square photo of this card")
            }
            ContentManifestContent(
                protocolVersion = manifest.protocolVersion,
                photos = parsed,
                note = note,
                expression = expression,
                trackSnapshot = if (manifest.hasTrackSnapshot()) {
                    parseTrackSnapshot(manifest.trackSnapshot)
                } else {
                    null
                },
                letter = if (manifest.hasLetter()) manifest.letter else null,
                voice = if (manifest.hasMedia()) parseVoice(manifest.media) else null,
                video = video,
                backStamp = backStamp,
            )
        }
    } catch (failure: GeneralSecurityException) {
        throw failure
    } catch (failure: Exception) {
        throw GeneralSecurityException("content manifest failed structural validation").apply {
            initCause(failure)
        }
    }

    private fun toProtoExpression(
        candidateId: String,
        projectionHash: String,
        expression: GeneratorExpression.ResolvedExpression,
        blobIdByContentId: Map<String, ByteArray>,
    ): ExpressionV1 {
        val builder = ExpressionV1.newBuilder()
            .setExpressionVersion(
                when (expression.expressionContractVersion) {
                    GeneratorExpression.EXPRESSION_CONTRACT_V4 -> EXPRESSION_VERSION_V4
                    GeneratorExpression.EXPRESSION_CONTRACT_V3 -> EXPRESSION_VERSION_V3
                    else -> EXPRESSION_VERSION
                },
            )
            .setCandidateId(candidateId)
            .setExpressionHash(projectionHash)
            .setCanvasVersion(expression.canvasVersion)
            .setGrammarId(expression.grammarId)
            .setGrammarVersion(expression.grammarVersion)
            .setBranchId(expression.branchId)
            .setNoteTreatment(expression.noteTreatment)
            .setFontVersion(expression.fontVersion)
            .setPaletteVersion(expression.paletteVersion)
        expression.input.photos.forEach { photo ->
            val blobId = blobIdByContentId[photo.contentId]
                ?: throw GeneralSecurityException("expression source is missing its photo blob id")
            if (blobId.size != PHOTO_BLOB_ID_BYTES) {
                throw GeneralSecurityException("expression source blob id has invalid length")
            }
            builder.addSources(
                ExpressionSource.newBuilder()
                    .setOrdinal(photo.ordinal)
                    .setBlobId(com.google.protobuf.ByteString.copyFrom(blobId))
                    .setContentId(photo.contentId)
                    .setContentHash(photo.contentHash)
                    .setWidthPx(photo.widthPx)
                    .setHeightPx(photo.heightPx),
            )
        }
        expression.noteRegion?.let {
            builder.setHasNoteRegion(true)
                .setNrX(it.x).setNrY(it.y).setNrWidth(it.width).setNrHeight(it.height)
        }
        expression.placements.forEach { placement ->
            val p = ExpressionPlacement.newBuilder()
                .setContentId(placement.contentId)
                .setX(placement.x).setY(placement.y)
                .setWidth(placement.width).setHeight(placement.height)
            placement.contentRect?.let { rect ->
                p.setHasContentRect(true)
                    .setRectX(rect.x).setRectY(rect.y)
                    .setRectWidth(rect.width).setRectHeight(rect.height)
            }
            if (expression.expressionContractVersion == GeneratorExpression.EXPRESSION_CONTRACT_V3 ||
                expression.expressionContractVersion == GeneratorExpression.EXPRESSION_CONTRACT_V4
            ) {
                val crop = requireNotNull(placement.crop) {
                    "v3/v4 expression must carry crop on ${placement.contentId}"
                }
                p.setCrop(
                    ExpressionCrop.newBuilder()
                        .setX(crop.x).setY(crop.y)
                        .setWidth(crop.width).setHeight(crop.height),
                )
                placement.maskId?.let(p::setMaskId)
            }
            if (expression.expressionContractVersion == GeneratorExpression.EXPRESSION_CONTRACT_V4) {
                p.setShape(placement.shape.name.lowercase())
            }
            builder.addPlacements(p)
        }
        if (expression.expressionContractVersion == GeneratorExpression.EXPRESSION_CONTRACT_V3 ||
            expression.expressionContractVersion == GeneratorExpression.EXPRESSION_CONTRACT_V4
        ) {
            val style = requireNotNull(expression.style) { "v3/v4 expression must carry style" }
            builder.setStyle(
                ExpressionStyle.newBuilder()
                    .setStyleId(style.styleId)
                    .setStyleVersion(style.styleVersion)
                    .setStyleDigest(com.google.protobuf.ByteString.copyFrom(style.digest)),
            )
            val noteType = requireNotNull(expression.noteType) { "v3/v4 expression must carry noteType" }
            builder.setNoteType(toProtoTextType(noteType))
            expression.musicRegion?.let { music ->
                val musicBuilder = ExpressionMusic.newBuilder()
                    .setX(music.x).setY(music.y)
                    .setWidth(music.width).setHeight(music.height)
                    .setMode(music.mode)
                    .setType(toProtoTextType(music.type))
                music.artwork?.let { artwork ->
                    musicBuilder.setArtwork(
                        ExpressionArtwork.newBuilder()
                            .setProvider(artwork.provider)
                            .setUrl(artwork.url)
                            .setSha256(com.google.protobuf.ByteString.copyFrom(artwork.sha256))
                            .setMimeType(artwork.mimeType)
                            .setWidth(artwork.width)
                            .setHeight(artwork.height),
                    )
                }
                builder.setMusic(musicBuilder.build())
            }
            if (expression.expressionContractVersion == GeneratorExpression.EXPRESSION_CONTRACT_V4) {
                expression.provenance?.forEach { mark ->
                    builder.addProvenance(
                        ExpressionProvenance.newBuilder()
                            .setKind(mark.kind.name.lowercase())
                            .setText(mark.text)
                            .setX(mark.x).setY(mark.y)
                            .setWidth(mark.width).setHeight(mark.height)
                            .setFamily(mark.family)
                            .setSize(mark.size)
                            .setWeight(mark.weight)
                            .setItalic(mark.italic)
                            .setLine(mark.line)
                            .setOrientation(mark.orientation.name.lowercase().replace('_', '-'))
                            .setAlign(mark.align.name.lowercase())
                            .build(),
                    )
                }
                expression.decor?.forEach { plane ->
                    builder.addDecor(
                        ExpressionDecor.newBuilder()
                            .setKind(plane.kind.name.lowercase().replace('_', '-'))
                            .setX(plane.x).setY(plane.y)
                            .setWidth(plane.width).setHeight(plane.height)
                            .build(),
                    )
                }
            }
        }
        return builder.build()
    }

    private fun toProtoTextType(type: GeneratorExpression.TextType): ExpressionTextType =
        ExpressionTextType.newBuilder()
            .setFamily(type.family)
            .setSize(type.size)
            .setWeight(type.weight)
            .setItalic(type.italic)
            .setLine(type.line)
            .build()

    private fun fromProtoTextType(type: ExpressionTextType): GeneratorExpression.TextType =
        GeneratorExpression.TextType(
            family = type.family,
            size = type.size,
            weight = type.weight,
            italic = type.italic,
            line = type.line,
        )

    private fun fromProtoProvenance(mark: ExpressionProvenance): GeneratorExpression.ProvenanceMark {
        val kind = when (mark.kind) {
            "brand" -> GeneratorExpression.ProvenanceKind.BRAND
            "sender" -> GeneratorExpression.ProvenanceKind.SENDER
            else -> throw GeneralSecurityException("expression provenance kind unknown")
        }
        val orientation = when (mark.orientation) {
            "horizontal" -> GeneratorExpression.MarkOrientation.HORIZONTAL
            "vertical-up" -> GeneratorExpression.MarkOrientation.VERTICAL_UP
            "vertical-down" -> GeneratorExpression.MarkOrientation.VERTICAL_DOWN
            else -> throw GeneralSecurityException("expression provenance orientation unknown")
        }
        val align = when (mark.align) {
            "left" -> GeneratorExpression.MarkAlign.LEFT
            "center" -> GeneratorExpression.MarkAlign.CENTER
            "right" -> GeneratorExpression.MarkAlign.RIGHT
            else -> throw GeneralSecurityException("expression provenance align unknown")
        }
        if (mark.text.length > GeneratorExpression.MAX_PROVENANCE_TEXT_CHARS) {
            throw GeneralSecurityException("expression provenance text too long")
        }
        return GeneratorExpression.ProvenanceMark(
            kind = kind,
            text = mark.text,
            x = mark.x, y = mark.y, width = mark.width, height = mark.height,
            family = mark.family,
            size = mark.size,
            weight = mark.weight,
            italic = mark.italic,
            line = mark.line,
            orientation = orientation,
            align = align,
        )
    }

    private fun fromProtoDecor(plane: ExpressionDecor): GeneratorExpression.SceneDecor {
        val kind = when (plane.kind) {
            "carrier" -> GeneratorExpression.DecorKind.CARRIER
            "acid-ribbon" -> GeneratorExpression.DecorKind.ACID_RIBBON
            "print-plane" -> GeneratorExpression.DecorKind.PRINT_PLANE
            else -> throw GeneralSecurityException("expression decor kind unknown")
        }
        return GeneratorExpression.SceneDecor(
            kind = kind,
            x = plane.x, y = plane.y, width = plane.width, height = plane.height,
        )
    }

    private fun parseExpression(
        proto: ExpressionV1,
        photos: List<ManifestPhoto>,
        note: String?,
    ): ContentExpression {
        if (proto.expressionVersion !in setOf(EXPRESSION_VERSION, EXPRESSION_VERSION_V3, EXPRESSION_VERSION_V4)) {
            throw GeneralSecurityException("unsupported expression artifact version")
        }
        if (proto.expressionVersion == EXPRESSION_VERSION &&
            (proto.hasStyle() || proto.hasNoteType() || proto.hasMusic() ||
                proto.placementsList.any { it.hasCrop() || it.hasMaskId() || it.hasShape() } ||
                proto.provenanceCount > 0 || proto.decorCount > 0)
        ) {
            throw GeneralSecurityException("expression artifact version 1 must not carry version 2 fields")
        }
        if (proto.expressionVersion == EXPRESSION_VERSION_V3 &&
            (proto.provenanceCount > 0 || proto.decorCount > 0 ||
                proto.placementsList.any { it.hasShape() })
        ) {
            throw GeneralSecurityException("expression artifact version 2 must not carry version 3 fields")
        }
        val isArtifactV2 = proto.expressionVersion == EXPRESSION_VERSION_V3
        val isArtifactV3 = proto.expressionVersion == EXPRESSION_VERSION_V4
        val isFinishedCollage = isArtifactV2 || isArtifactV3
        if (isFinishedCollage) {
            if (!proto.hasStyle() || !proto.hasNoteType() ||
                proto.placementsList.any { !it.hasCrop() }
            ) {
                throw GeneralSecurityException("expression artifact version 2 requires style, note type, and per-placement crop")
            }
            if (isArtifactV3 && proto.placementsList.any { !it.hasShape() }) {
                throw GeneralSecurityException("expression artifact version 3 requires per-placement shape")
            }
            if (proto.hasMusic() && !proto.music.hasType()) {
                throw GeneralSecurityException("expression music region requires its resolved type")
            }
        }
        val candidateId = proto.candidateId
        if (candidateId.isBlank() || candidateId.length > MAX_CANDIDATE_ID_CHARS) {
            throw GeneralSecurityException("expression candidate id invalid")
        }
        if (!EXPRESSION_HASH_RE.matches(proto.expressionHash)) {
            throw GeneralSecurityException("expression projection hash is not canonical hex")
        }
        if (proto.sourcesCount != photos.size || proto.placementsCount != photos.size) {
            throw GeneralSecurityException("expression sources/placements must match the photo count")
        }
        val blobIdByContentId = HashMap<String, ByteArray>(photos.size)
        val sourcePhotos = ArrayList<GeneratorExpression.PhotoRef>(photos.size)
        proto.sourcesList.forEachIndexed { index, source ->
            val blobId = source.blobId.toByteArray()
            if (blobId.size != PHOTO_BLOB_ID_BYTES) {
                throw GeneralSecurityException("expression source blob id has invalid length")
            }
            if (source.ordinal != index) throw GeneralSecurityException("expression source ordinals are not authored order")
            if (!MessageDigest.isEqual(blobId, longToBytes(photos[index].blobId))) {
                throw GeneralSecurityException("expression source blob id does not match manifest photo")
            }
            if (!CONTENT_HASH_RE.matches(source.contentHash)) {
                throw GeneralSecurityException("expression source content hash is not canonical hex")
            }
            if (source.contentId.isBlank()) throw GeneralSecurityException("expression source content id blank")
            if (source.widthPx !in 1..MAX_DIMENSION_PX || source.heightPx !in 1..MAX_DIMENSION_PX) {
                throw GeneralSecurityException("expression source dimensions out of range")
            }
            if (blobIdByContentId.put(source.contentId, blobId) != null) {
                throw GeneralSecurityException("duplicate expression source content id")
            }
            sourcePhotos += GeneratorExpression.PhotoRef(
                contentId = source.contentId,
                ordinal = source.ordinal,
                widthPx = source.widthPx,
                heightPx = source.heightPx,
                contentHash = source.contentHash,
            )
        }
        val placements = proto.placementsList.map { p ->
            val rect = if (p.hasContentRect) {
                GeneratorExpression.ContentRect(p.rectX, p.rectY, p.rectWidth, p.rectHeight)
            } else {
                null
            }
            val crop = if (isFinishedCollage) {
                GeneratorExpression.CropWindow(p.crop.x, p.crop.y, p.crop.width, p.crop.height)
            } else {
                null
            }
            val maskId = if (isFinishedCollage && p.hasMaskId()) p.maskId else null
            val shape = if (isArtifactV3) {
                if (!p.hasShape()) throw GeneralSecurityException("expression placement shape missing")
                when (p.shape) {
                    "rect" -> GeneratorExpression.PhotoShape.RECT
                    "round" -> GeneratorExpression.PhotoShape.ROUND
                    "ellipse" -> GeneratorExpression.PhotoShape.ELLIPSE
                    else -> throw GeneralSecurityException("expression placement shape unknown")
                }
            } else {
                GeneratorExpression.PhotoShape.RECT
            }
            GeneratorExpression.Placement(
                contentId = p.contentId,
                x = p.x, y = p.y, width = p.width, height = p.height,
                crop = crop, maskId = maskId, contentRect = rect, shape = shape,
            )
        }
        if (placements.map { it.contentId } != sourcePhotos.map { it.contentId }) {
            throw GeneralSecurityException("expression placements must match source order")
        }
        val input = GeneratorExpression.GeneratorInput(
            ownerId = RECEIVER_PLACEHOLDER_OWNER,
            epoch = 0L,
            photos = sourcePhotos,
            note = note?.takeIf { it.isNotEmpty() },
            music = null,
        )
        val region = if (proto.hasNoteRegion) {
            GeneratorExpression.NoteRegion(proto.nrX, proto.nrY, proto.nrWidth, proto.nrHeight)
        } else {
            null
        }
        val style = if (isFinishedCollage) {
            val s = proto.style
            GeneratorExpression.StyleBinding(
                styleId = s.styleId,
                styleVersion = s.styleVersion,
                digest = s.styleDigest.toByteArray(),
            )
        } else {
            null
        }
        val noteType = if (isFinishedCollage) {
            fromProtoTextType(proto.noteType)
        } else {
            null
        }
        val musicRegion = if (isFinishedCollage && proto.hasMusic()) {
            val m = proto.music
            GeneratorExpression.MusicRegion(
                x = m.x, y = m.y, width = m.width, height = m.height,
                mode = m.mode,
                type = fromProtoTextType(m.type),
                artwork = if (m.hasArtwork()) {
                    val a = m.artwork
                    GeneratorExpression.ArtworkRef(
                        provider = a.provider,
                        url = a.url,
                        sha256 = a.sha256.toByteArray(),
                        mimeType = a.mimeType,
                        width = a.width,
                        height = a.height,
                    )
                } else {
                    null
                },
            )
        } else {
            null
        }
        val provenance = if (isArtifactV3 && proto.provenanceCount > 0) {
            proto.provenanceList.map { m -> fromProtoProvenance(m) }
        } else {
            null
        }
        val decor = if (isArtifactV3 && proto.decorCount > 0) {
            proto.decorList.map { d -> fromProtoDecor(d) }
        } else {
            null
        }
        val expression = GeneratorExpression.ResolvedExpression(
            canvasVersion = proto.canvasVersion,
            grammarId = proto.grammarId,
            grammarVersion = proto.grammarVersion,
            branchId = proto.branchId,
            input = input,
            placements = placements,
            noteTreatment = proto.noteTreatment,
            diagnostics = emptyList(),
            fontVersion = proto.fontVersion,
            paletteVersion = proto.paletteVersion,
            expressionContractVersion = when {
                isArtifactV3 -> GeneratorExpression.EXPRESSION_CONTRACT_V4
                isArtifactV2 -> GeneratorExpression.EXPRESSION_CONTRACT_V3
                else -> GeneratorExpression.EXPRESSION_CONTRACT_V2
            },
            noteRegion = region,
            style = style,
            noteType = noteType,
            musicRegion = musicRegion,
            provenance = provenance,
            decor = decor,
        )
        if (GeneratorExpression.validateResolved(expression) !is GeneratorExpression.InputValidation.Valid) {
            throw GeneralSecurityException("expression artifact failed validation")
        }
        val recomputed = GeneratorExpressionProjection.hash(expression, candidateId, blobIdByContentId)
        if (!MessageDigest.isEqual(
                recomputed.toByteArray(Charsets.US_ASCII),
                proto.expressionHash.toByteArray(Charsets.US_ASCII),
            )
        ) {
            throw GeneralSecurityException("expression projection hash mismatch")
        }
        return ContentExpression(candidateId = candidateId, projectionHash = proto.expressionHash, expression = expression)
    }

    private fun parseVoice(proto: MediaEntry): ManifestVoice {
        // Field 9 holds only a voice note; the video square has field 10.
        if (proto.kind != MediaEntry.Kind.VOICE) throw GeneralSecurityException("content manifest media kind is not a voice note")
        if (proto.hasWidth() || proto.hasHeight() || proto.hasPosterContentId()) {
            throw GeneralSecurityException("voice media must not carry video fields")
        }
        val blob = proto.blobId.toByteArray()
        if (blob.size != PHOTO_BLOB_ID_BYTES || proto.mimeType != ManifestVoice.MIME_TYPE ||
            proto.durationMs !in 1..ManifestVoice.MAX_MS || proto.peaks.size() != ManifestVoice.PEAKS
        ) {
            throw GeneralSecurityException("voice media is out of bounds")
        }
        val buffer = java.nio.ByteBuffer.wrap(blob)
        return ManifestVoice(UUID(buffer.long, buffer.long), proto.durationMs, proto.peaks.toByteArray())
    }

    private fun parseVideo(proto: MediaEntry): ManifestVideo {
        if (proto.kind != MediaEntry.Kind.VIDEO || !proto.peaks.isEmpty ||
            !proto.hasWidth() || !proto.hasHeight() || !proto.hasPosterContentId() || proto.width != proto.height
        ) {
            throw GeneralSecurityException("content manifest video is malformed")
        }
        val blob = proto.blobId.toByteArray()
        if (blob.size != PHOTO_BLOB_ID_BYTES || proto.mimeType != ManifestVideo.MIME_TYPE) {
            throw GeneralSecurityException("content manifest video is out of bounds")
        }
        val buffer = java.nio.ByteBuffer.wrap(blob)
        return ManifestVideo(UUID(buffer.long, buffer.long), proto.durationMs, proto.width, proto.posterContentId)
    }

    private fun videoValid(video: ManifestVideo, expression: GeneratorExpression.ResolvedExpression?): Boolean {
        val poster = expression?.input?.photos?.firstOrNull { it.contentId == video.posterContentId } ?: return false
        return video.durationMs in 1..ManifestVideo.MAX_MS &&
            video.size in ManifestVideo.MIN_SIZE..ManifestVideo.MAX_SIZE &&
            poster.widthPx == poster.heightPx
    }

    private fun parseTrackSnapshot(proto: ProtoTrackSnapshot): CapsuleTrackSnapshotV1 {
        if (proto.snapshotVersion != CapsuleTrackSnapshotV1.SCHEMA_VERSION) {
            throw GeneralSecurityException("unsupported track snapshot version")
        }
        return try {
            CapsuleTrackSnapshotV1.parse(
                trackId = proto.trackId,
                title = proto.title,
                artistDisplay = proto.artistDisplay,
                version = if (proto.hasVersion()) proto.version else null,
                durationMs = if (proto.hasDurationMs()) proto.durationMs else null,
            )
        } catch (failure: IllegalArgumentException) {
            throw GeneralSecurityException("content manifest track snapshot invalid").apply {
                initCause(failure)
            }
        }
    }

    private fun validatePhotos(photos: List<ManifestPhoto>) {
        if (photos.size !in MIN_PHOTOS..MAX_PHOTOS) {
            throw IllegalArgumentException("exactly $MIN_PHOTOS..$MAX_PHOTOS photos required")
        }
        val ordinals = photos.map { it.ordinal }.sorted()
        if (ordinals != (0 until photos.size).toList()) {
            throw IllegalArgumentException("photo ordinals must be unique and sequential from 0")
        }
        if (photos.map { it.blobId }.toSet().size != photos.size) {
            throw IllegalArgumentException("photo blob ids must be unique")
        }
        photos.forEach {
            require(it.width in 1..MAX_DIMENSION_PX && it.height in 1..MAX_DIMENSION_PX) {
                "photo dimensions out of range"
            }
        }
    }

    private fun validateNote(note: String?) {
        note?.let {
            require(it.toByteArray(Charsets.UTF_8).size <= MAX_NOTE_BYTES) { "note exceeds byte limit" }
        }
    }

    private fun contentContext(routing: RecognitionManifestCodec.RoutingContext): ArtifactAadInput =
        ArtifactAadInput(
            capsuleId = routing.capsuleId,
            blobId = routing.blobId,
            artifactKind = CapsuleArtifactKind.CONTENT_MANIFEST,
            ordinal = NON_PHOTO_ORDINAL,
            senderUserId = routing.senderUserId,
            recipientUserId = routing.recipientUserId,
        )

    private fun longToBytes(uuid: UUID): ByteArray {
        val buffer = java.nio.ByteBuffer.allocate(16)
        buffer.putLong(uuid.mostSignificantBits)
        buffer.putLong(uuid.leastSignificantBits)
        return buffer.array()
    }

    internal companion object {
        const val PROTOCOL_VERSION = 1
        const val PROTOCOL_VERSION_V2 = 2
        const val EXPRESSION_VERSION = 1
        const val EXPRESSION_VERSION_V3 = 2
        const val EXPRESSION_VERSION_V4 = 3
        const val MEDIA_TYPE_JPEG = "image/jpeg"
        const val MIN_PHOTOS = 3
        const val MAX_PHOTOS = 5
        const val MAX_DIMENSION_PX = 10_000
        const val MAX_NOTE_BYTES = 1000
        const val MAX_CANDIDATE_ID_CHARS = 256
        const val NON_PHOTO_ORDINAL = -1
        const val PHOTO_BLOB_ID_BYTES = 16
        const val RECEIVER_PLACEHOLDER_OWNER = "receiver"
        val EXPRESSION_HASH_RE = Regex("[0-9a-f]{64}")
        val CONTENT_HASH_RE = Regex("[0-9a-f]{64}")
    }
}
