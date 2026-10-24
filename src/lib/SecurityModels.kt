package com.votenandi.security

/**
 * Result of a single integrity check.
 *
 * @param name human-readable identifier, logged (never shown verbatim to the user)
 * @param passed true if no compromise was detected
 * @param scoreDelta how much to subtract from the baseline TrustScore if [passed] is false
 * @param instantLock if true, a failure here zeroes the TrustScore immediately regardless of delta
 * @param detail optional internal diagnostic string (for audit logs, not for end-user display)
 */
data class CheckResult(
    val name: String,
    val passed: Boolean,
    val scoreDelta: Int = 0,
    val instantLock: Boolean = false,
    val detail: String? = null
)

/**
 * Final verdict returned to the caller after all checks run and are folded
 * into the Trust Score Evaluation Matrix.
 */
data class TrustVerdict(
    val score: Int,
    val threshold: Int,
    val results: List<CheckResult>,
    val allowed: Boolean
) {
    val failedChecks: List<CheckResult> get() = results.filterNot { it.passed }
}

/** Thrown to short-circuit evaluation when an instant-lock condition fires. */
class InstantLockException(val failedCheck: CheckResult) : Exception(failedCheck.name)
