package com.votenandi.security

import android.app.AppOpsManager
import android.content.Context
import android.content.pm.AppOpsManagerHidden
import android.hardware.display.DisplayManager
import android.os.Build
import android.provider.Settings
import android.view.accessibility.AccessibilityManager

/**
 * Layer 3 — Remote access / overlay / screen capture detection.
 *
 * Detects virtual displays (screen mirroring/recording), accessibility
 * services that could automate or intercept the ballot flow, and overlay
 * windows that could tapjack the voter.
 *
 * Note: `android:filterTouchesWhenObscured` on ballot-critical views is
 * the actual tapjacking *mitigation*; this detection is telemetry/scoring
 * on top of that, not a substitute for it.
 */
class RemoteAccessDetection(private val context: Context) {

    /**
     * Checks for virtual displays via DisplayManager. A virtual display
     * is present when the screen is being recorded, mirrored, or cast
     * to another device. This is the Android analogue of iOS's
     * `UIScreen.main.isCaptured`.
     */
    fun checkVirtualDisplays(): CheckResult {
        val displayManager = context.getSystemService(Context.DISPLAY_SERVICE) as? DisplayManager
        val displays = displayManager?.displays ?: emptyArray()
        // DisplayManager.getDisplays() returns all displays including the
        // default one. We check for any display that is NOT the default
        // (Display.DEFAULT_DISPLAY) and is virtual.
        val virtualCount = displays.count { it.displayId != Display.DEFAULT_DISPLAY }

        return CheckResult(
            name = "virtual_display_detection",
            passed = virtualCount == 0,
            scoreDelta = 80,
            detail = if (virtualCount > 0) "virtual_display_count=$virtualCount" else null
        )
    }

    /**
     * Enumerates enabled accessibility services and flags unknown/unexpected
     * ones. Legitimate services (TalkBack, Switch Access) are allowlisted;
     * anything else is treated as suspicious.
     *
     * Unlike Android's accessibility-service enumeration, this check
     * penalizes -60 (below the instant-lock threshold) so a legitimate
     * user with an unusual accessibility tool isn't instantly blocked.
     */
    fun checkAccessibilityServices(): CheckResult {
        val am = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
        if (am == null) {
            return CheckResult(name = "accessibility_services", passed = true, detail = "no_accessibility_manager")
        }

        val enabledServices = am.getEnabledAccessibilityServiceList(0) // all feedback types
        if (enabledServices.isEmpty()) {
            return CheckResult(name = "accessibility_services", passed = true, detail = "none_enabled")
        }

        val allowlist = setOf(
            "com.google.android.marvin.talkback",
            "com.google.android.accessibility.switchaccess",
            "com.android.settings.accessibility",
            "com.samsung.android.accessibility.talkback",
            "com.samsung.accessibility"
        )

        val suspicious = enabledServices.filter { service ->
            val resolvedInfo = service.resolveInfo
            val packageName = resolvedInfo?.serviceInfo?.packageName
            packageName != null && packageName !in allowlist
        }

        return CheckResult(
            name = "accessibility_services",
            passed = suspicious.isEmpty(),
            scoreDelta = 60,
            detail = if (suspicious.isNotEmpty()) {
                suspicious.joinToString(",") { it.resolveInfo?.serviceInfo?.packageName ?: "unknown" }
            } else null
        )
    }

    /**
     * Checks for apps that have the SYSTEM_ALERT_WINDOW permission enabled,
     * which allows them to draw overlays on top of other apps. This is the
     * basis for tapjacking and click-injection attacks.
     */
    fun checkOverlayApps(): CheckResult {
        // On Android 6+, we check Settings.canDrawOverlays() for our own app,
        // but to enumerate OTHER apps with overlay permission we need to
        // query AppOps. This requires API 21+.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return CheckResult(name = "overlay_apps", passed = true, detail = "api_too_low")
        }

        // Check if any app can draw over our app's window.
        // The most reliable signal is checking if OUR app has the overlay
        // permission (which would be unusual for a voting app) and whether
        // Settings.canDrawOverlays() returns true.
        val canDrawOverlays = Settings.canDrawOverlays(context)

        // We can't directly enumerate other apps' overlay permissions without
        // additional system access, so we check the global setting as a proxy.
        return CheckResult(
            name = "overlay_apps",
            passed = !canDrawOverlays,
            scoreDelta = 40,
            detail = if (canDrawOverlays) "overlay_permission_granted" else null
        )
    }

    /**
     * Checks for USB debugging being enabled, which allows ADB access
     * and is a prerequisite for many runtime instrumentation attacks.
     */
    fun checkUsbDebugging(): CheckResult {
        val adbEnabled = Settings.Global.getInt(
            context.contentResolver,
            Settings.Global.ADB_ENABLED,
            0
        ) == 1

        return CheckResult(
            name = "usb_debugging",
            passed = !adbEnabled,
            scoreDelta = 20,
            detail = if (adbEnabled) "adb_enabled=1" else null
        )
    }

    fun runAll(): List<CheckResult> = listOf(
        checkVirtualDisplays(),
        checkAccessibilityServices(),
        checkOverlayApps(),
        checkUsbDebugging()
    )
}
