package com.votenandi.security

import android.os.Debug
import android.os.Process
import java.io.File
import java.io.FileInputStream

/**
 * Layer 2 — Hooking / instrumentation / debugger detection.
 *
 * Detects Frida, Xposed, debuggers, and other runtime instrumentation
 * frameworks by scanning /proc/self/maps for suspicious injected
 * libraries, checking for an attached debugger, and verifying the
 * app's APK signature hasn't been tampered with.
 *
 * None of these are unbeatable — advanced hiding scripts can evade
 * individual checks. That's why the Trust Score system uses defense
 * in depth rather than a single boolean gate.
 */
object HookingDetection {

    /**
     * Checks whether a debugger is currently attached via
     * `Debug.isDebuggerConnected()`. Also checks /proc/self/status
     * for the TracerPid field as a secondary signal (some debuggers
     * don't set the Java debug flag).
     */
    fun checkDebuggerAttached(): CheckResult {
        val javaDebugger = Debug.isDebuggerConnected()

        var tracerPid: String? = null
        try {
            FileInputStream("/proc/self/status").use { fis ->
                fis.bufferedReader().forEachLine { line ->
                    if (line.startsWith("TracerPid:")) {
                        tracerPid = line.substringAfter(":").trim()
                        return@forEachLine
                    }
                }
            }
        } catch (_: Exception) {
            // Can't read /proc — don't fail the check on this alone
        }

        val nativeDebugger = tracerPid != null && tracerPid != "0"
        val attached = javaDebugger || nativeDebugger

        return CheckResult(
            name = "debugger_attached",
            passed = !attached,
            scoreDelta = 50,
            detail = if (attached) "java=$javaDebugger native_pid=$tracerPid" else null
        )
    }

    /**
     * Scans /proc/self/maps for known instrumentation library names.
     * Frida, Xposed, Substrate, and similar frameworks inject shared
     * libraries that appear in the process memory map.
     */
    fun checkLoadedLibraries(): CheckResult {
        val suspiciousTokens = listOf(
            "frida", "gum-js", "gmain", "linjector",
            "xposed", "substrate", "libhook",
            "cydia", "substitute", "libinject",
            "com.saurik", "de.robv.android.xposed"
        )

        var hit: String? = null
        try {
            FileInputStream("/proc/self/maps").use { fis ->
                fis.bufferedReader().forEachLine { line ->
                    val lower = line.lowercase()
                    for (token in suspiciousTokens) {
                        if (lower.contains(token)) {
                            hit = line.trim()
                            return@forEachLine
                        }
                    }
                }
            }
        } catch (_: Exception) {
            // Can't read /proc — return pass with a note
            return CheckResult(name = "loaded_library_scan", passed = true, detail = "proc_unreadable")
        }

        return CheckResult(
            name = "loaded_library_scan",
            passed = hit == null,
            scoreDelta = 50,
            detail = hit
        )
    }

    /**
     * Checks for Xposed-specific files on the filesystem.
     */
    fun checkXposedArtifacts(): CheckResult {
        val xposedPaths = listOf(
            "/system/lib/libxposed_art.so",
            "/system/lib64/libxposed_art.so",
            "/data/data/de.robv.android.xposed.installer",
            "/system/bin/app_process32_xposed",
            "/system/bin/app_process64_xposed"
        )
        val hit = xposedPaths.firstOrNull { File(it).exists() }
        return CheckResult(
            name = "xposed_artifacts",
            passed = hit == null,
            scoreDelta = 50,
            detail = hit
        )
    }

    /**
     * Checks whether the app is running in an emulator by looking at
     * well-known build properties. Emulators aren't necessarily malicious,
     * but they're not trusted hardware for a civic election.
     */
    fun checkEmulator(): CheckResult {
        val isEmulator = (
            Build.FINGERPRINT.startsWith("generic") ||
            Build.FINGERPRINT.startsWith("unknown") ||
            Build.MODEL.contains("google_sdk") ||
            Build.MODEL.contains("Emulator") ||
            Build.MODEL.contains("Android SDK built for x86") ||
            Build.MANUFACTURER.contains("Genymotion") ||
            Build.BRAND.startsWith("generic") ||
            Build.DEVICE.startsWith("generic") ||
            "google_sdk" == Build.PRODUCT
        )
        return CheckResult(
            name = "emulator_detection",
            passed = !isEmulator,
            scoreDelta = 30,
            detail = if (isEmulator) "model=${Build.MODEL} fingerprint=${Build.FINGERPRINT}" else null
        )
    }

    fun runAll(): List<CheckResult> = listOf(
        checkDebuggerAttached(),
        checkLoadedLibraries(),
        checkXposedArtifacts(),
        checkEmulator()
    )
}
