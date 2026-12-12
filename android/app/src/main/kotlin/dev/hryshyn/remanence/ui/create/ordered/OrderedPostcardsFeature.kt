package dev.hryshyn.remanence.ui.create.ordered

import dev.hryshyn.remanence.BuildConfig

/**
 * Internal/beta-only gate for the "ordered postcard" lab prototype. Never on in
 * the production `release` build type. No payment, backend order or print vendor
 * exists behind it: it is a client-side UX sandbox.
 */
object OrderedPostcardsFeature {
    fun isEnabledFor(debug: Boolean, buildType: String): Boolean = debug || buildType == "beta"

    val enabled: Boolean get() = isEnabledFor(BuildConfig.DEBUG, BuildConfig.BUILD_TYPE)
}
