package com.votenandi.security

import okhttp3.CertificatePinner
import okhttp3.OkHttpClient
import kotlin.math.abs
import kotlin.math.sqrt

/**
 * Layer 4a — Certificate Pinning.
 *
 * Pins Votenandi's backend to its known-good public key hash(es) so a
 * MITM proxy (including on-device malware acting as a local proxy/VPN)
 * can't intercept ballot traffic even with a locally-trusted rogue CA.
 * Always pin at least two keys (current + backup) so a routine cert
 * rotation doesn't brick the app.
 */
object CertificatePinning {

    private const val HOST = "api.votenandi.example" // replace with real backend host

    // Replace with the real SHA-256 SPKI pins for your leaf/intermediate cert,
    // e.g. via: openssl x509 -in cert.pem -pubkey -noout |
    //           openssl pkey -pubin -outform der |
    //           openssl dgst -sha256 -binary | base64
    private const val PIN_PRIMARY = "sha256/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="
    private const val PIN_BACKUP = "sha256/BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB="

    fun buildClient(): OkHttpClient {
        val pinner = CertificatePinner.Builder()
            .add(HOST, PIN_PRIMARY)
            .add(HOST, PIN_BACKUP)
            .build()

        return OkHttpClient.Builder()
            .certificatePinner(pinner)
            .build()
    }

    /**
     * Wrap real network calls with this so a pin failure is surfaced as a
     * [CheckResult] rather than just a thrown exception that the UI has to
     * remember to catch correctly.
     */
    suspend fun <T> callPinned(block: suspend () -> T): Pair<T?, CheckResult> = try {
        val result = block()
        result to CheckResult(name = "certificate_pinning", passed = true)
    } catch (e: javax.net.ssl.SSLPeerUnverifiedException) {
        null to CheckResult(
            name = "certificate_pinning",
            passed = false,
            scoreDelta = 100, // MITM on ballot traffic is disqualifying, not just a deduction
            instantLock = true,
            detail = "pin_mismatch: ${e.message}"
        )
    }
}

/**
 * Layer 4b — Input Heuristics.
 *
 * Feed this every raw tap event during the ballot flow (timestamp in
 * nanoseconds, x/y in pixels). It flags robotic input: near-zero variance
 * in inter-tap interval and/or repeated taps on the exact same pixel,
 * which is characteristic of scripted/bot input rather than a human finger.
 *
 * This is a heuristic, not a proof — pair it with the other layers rather
 * than gating the vote on this alone, since some accessibility input
 * methods (switch access, some assistive hardware) can also look
 * mechanically regular.
 */
class InputHeuristics(
    private val minSamples: Int = 5,
    private val minIntervalStdDevMs: Double = 8.0,
    private val minPixelJitter: Double = 1.5
) {
    data class TapEvent(val timestampNanos: Long, val x: Float, val y: Float)

    private val events = mutableListOf<TapEvent>()

    fun record(event: TapEvent) {
        events += event
    }

    fun reset() {
        events.clear()
    }

    fun evaluate(): CheckResult {
        if (events.size < minSamples) {
            // Not enough data yet to make a call — don't penalize early taps.
            return CheckResult(name = "input_timing_heuristics", passed = true, detail = "insufficient_samples")
        }

        val intervalsMs = events.zipWithNext { a, b ->
            (b.timestampNanos - a.timestampNanos) / 1_000_000.0
        }
        val intervalStdDev = stdDev(intervalsMs)

        val xs = events.map { it.x.toDouble() }
        val ys = events.map { it.y.toDouble() }
        val pixelJitter = stdDev(xs) + stdDev(ys)

        val roboticTiming = intervalStdDev < minIntervalStdDevMs
        val roboticPositioning = pixelJitter < minPixelJitter

        val suspicious = roboticTiming && roboticPositioning
        return CheckResult(
            name = "input_timing_heuristics",
            passed = !suspicious,
            scoreDelta = 40,
            detail = if (suspicious) {
                "interval_stddev_ms=%.2f pixel_jitter=%.2f".format(intervalStdDev, pixelJitter)
            } else null
        )
    }

    private fun stdDev(values: List<Double>): Double {
        if (values.isEmpty()) return Double.MAX_VALUE
        val mean = values.sum() / values.size
        val variance = values.sumOf { (it - mean) * (it - mean) } / values.size
        return sqrt(variance)
    }
}
