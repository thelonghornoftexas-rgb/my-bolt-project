package com.votenandi.security

/**
 * Folds a list of [CheckResult]s into the ballot-initialization
 * Trust Score Evaluation Matrix described in the spec:
 *
 *   baseline = 100
 *   hardware attestation failure -> instant 0
 *   unknown accessibility service -> -60
 *   virtual display detected      -> -80
 *   suspicious loaded library     -> -50
 *   ... (every other failed check subtracts its own scoreDelta)
 *
 *   score < threshold (default 95) -> vote token refused
 */
object TrustScoreEvaluator {

    const val BASELINE_SCORE = 100
    const val DEFAULT_THRESHOLD = 95

    fun evaluate(results: List<CheckResult>, threshold: Int = DEFAULT_THRESHOLD): TrustVerdict {
        val instantLockFailure = results.firstOrNull { !it.passed && it.instantLock }
        if (instantLockFailure != null) {
            return TrustVerdict(
                score = 0,
                threshold = threshold,
                results = results,
                allowed = false
            )
        }

        val score = results.filterNot { it.passed }
            .fold(BASELINE_SCORE) { acc, result -> acc - result.scoreDelta }
            .coerceIn(0, BASELINE_SCORE)

        return TrustVerdict(
            score = score,
            threshold = threshold,
            results = results,
            allowed = score >= threshold
        )
    }
}

/**
 * Top-level entry point the ballot-initialization screen calls before
 * requesting a voting token from the backend. Runs the synchronous local
 * layers immediately; the caller is responsible for awaiting the async
 * [PlayIntegrityChecker] result (network round trip) and passing it in,
 * since that check requires a server call and a fresh per-session nonce.
 */
class VotenandiSecurityOrchestrator(
    private val rootDetection: RootDetection,
    private val hookingDetection: HookingDetection,
    private val remoteAccessDetection: RemoteAccessDetection,
    private val inputHeuristics: InputHeuristics
) {

    /**
     * @param hardwareAttestationResult result of [PlayIntegrityChecker.verify],
     *   already awaited by the caller before ballot submission.
     * @param certificatePinningResult result attached from the last pinned
     *   network call made during this session (see [CertificatePinning.callPinned]).
     */
    fun evaluateBallotInitialization(
        hardwareAttestationResult: CheckResult,
        certificatePinningResult: CheckResult
    ): TrustVerdict {
        val allResults = buildList {
            add(hardwareAttestationResult)
            add(certificatePinningResult)
            addAll(rootDetection.runAll())
            addAll(hookingDetection.runAll())
            addAll(remoteAccessDetection.runAll())
            add(inputHeuristics.evaluate())
        }

        return TrustScoreEvaluator.evaluate(allResults)
    }

    /**
     * User-facing copy for a refused session. Deliberately generic — do not
     * leak which specific check failed, since that tells an attacker what
     * to fix on their next attempt. Failure detail (`verdict.failedChecks`)
     * should go to your audit/security log, not the UI.
     */
    fun userFacingMessageFor(verdict: TrustVerdict): String =
        "Your device's security posture is currently insufficient for a verified civic election. " +
            "Please try again from an unmodified device without screen-sharing, debugging tools, or " +
            "unknown accessibility services active. If this continues, contact Votenandi support."
}
