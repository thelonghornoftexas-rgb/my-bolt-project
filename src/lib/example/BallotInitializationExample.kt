package com.votenandi.security.example

import com.votenandi.security.CheckResult
import com.votenandi.security.CertificatePinning
import com.votenandi.security.HookingDetection
import com.votenandi.security.InputHeuristics
import com.votenandi.security.PlayIntegrityChecker
import com.votenandi.security.RemoteAccessDetection
import com.votenandi.security.RootDetection
import com.votenandi.security.TrustVerdict
import com.votenandi.security.VotenandiSecurityOrchestrator

/**
 * Sample wiring showing how to integrate the Votenandi Device Integrity
 * Module into the ballot initialization flow.
 *
 * In production:
 * 1. Create these objects once at app startup and retain them.
 * 2. Feed every tap event into [InputHeuristics] during the ballot flow.
 * 3. Call [VotenandiSecurityOrchestrator.evaluateBallotInitialization]
 *    right before requesting a voting token from the backend.
 * 4. If `verdict.allowed == false`, refuse to request the token and show
 *    the generic [VotenandiSecurityOrchestrator.userFacingMessageFor] copy.
 * 5. Log `verdict.failedChecks` to your audit/security pipeline — never
 *    surface which specific check failed to the user.
 */
class BallotInitializationExample(
    context: android.content.Context,
    cloudProjectNumber: Long
) {
    private val rootDetection = RootDetection
    private val hookingDetection = HookingDetection
    private val remoteAccessDetection = RemoteAccessDetection(context)
    private val inputHeuristics = InputHeuristics()
    private val playIntegrity = PlayIntegrityChecker(context, cloudProjectNumber)

    private val orchestrator = VotenandiSecurityOrchestrator(
        rootDetection = rootDetection,
        hookingDetection = hookingDetection,
        remoteAccessDetection = remoteAccessDetection,
        inputHeuristics = inputHeuristics
    )

    /**
     * Call this before requesting a voting token.
     *
     * @param serverNonce fresh per-session nonce from your backend
     *   (32+ bytes of random). The Play Integrity token is bound to this
     *   nonce to prevent replay.
     */
    suspend fun checkBeforeBallot(serverNonce: ByteArray): TrustVerdict {
        // 1. Hardware attestation (async — involves a network round trip)
        val hardwareResult = playIntegrity.verify(serverNonce)

        // 2. Certificate pinning result from the last pinned network call
        //    (attach this from your OkHttp call wrapper)
        val pinningResult = CheckResult(name = "certificate_pinning", passed = true)

        // 3. Run all local checks + fold into the Trust Score Matrix
        return orchestrator.evaluateBallotInitialization(
            hardwareAttestationResult = hardwareResult,
            certificatePinningResult = pinningResult
        )
    }

    /**
     * Feed every touch event during the ballot flow into this method.
     */
    fun onUserTap(timestampNanos: Long, x: Float, y: Float) {
        inputHeuristics.record(InputHeuristics.TapEvent(timestampNanos, x, y))
    }

    /**
     * After the ballot is sealed or the session ends, reset input heuristics.
     */
    fun reset() {
        inputHeuristics.reset()
    }

    /**
     * Returns the generic, non-diagnostic message for a failed verdict.
     * Never expose which specific check failed — that helps an attacker
     * figure out what to defeat on their next attempt.
     */
    fun messageFor(verdict: TrustVerdict): String =
        orchestrator.userFacingMessageFor(verdict)
}
