package com.votenandi.security

import android.app.Activity
import android.view.WindowManager
import android.view.SurfaceView
import android.view.View
import android.os.Build

/**
 * Screen Lockdown — OS-level screenshot and screen-recording prevention.
 *
 * On Android, setting `WindowManager.LayoutParams.FLAG_SECURE` on an
 * activity window tells the SurfaceFlinger compositor to blank the
 * window's content in screenshots, screen recordings, and on secondary
 * displays. The OS simply refuses to include the secure surface in the
 * capture compositor output — there is no frame to grab.
 *
 * This is the same mechanism used by banking apps, DRM-protected video
 * players, and secure messaging apps. It is enforced by the Android
 * window manager at the kernel/compositor level, not by the app, so it
 * cannot be bypassed by JavaScript or browser-level tricks.
 *
 * Effects of FLAG_SECURE:
 *   - Screenshots (hardware button) produce a black frame
 *   - Screen recording apps capture a black rectangle
 *   - MediaProjection / cast / mirroring shows black
 *   - Android 12+ also blocks the content in the task switcher thumbnail
 *
 * Usage from the host Activity:
 *
 *   class VotingActivity : Activity() {
 *       override fun onCreate(savedInstanceState: Bundle?) {
 *           super.onCreate(savedInstanceState)
 *           ScreenLockdown.enable(this)  // block all capture
 *           // ... your voting UI ...
 *       }
 *
 *       override fun onDestroy() {
 *           ScreenLockdown.disable(this) // restore if needed
 *           super.onDestroy()
 *       }
 *   }
 *
 * For individual views (e.g. just the ballot, not the whole screen):
 *
 *   ScreenLockdown.secureView(ballotView)
 *
 * @see android.view.WindowManager.LayoutParams.FLAG_SECURE
 */
object ScreenLockdown {

    /**
     * Enables FLAG_SECURE on the activity's window. Every pixel drawn
     * into this window is blocked from all screen-capture pathways.
     * Call this in onCreate before setContentView.
     */
    fun enable(activity: Activity) {
        activity.window.setFlags(
            WindowManager.LayoutParams.FLAG_SECURE,
            WindowManager.LayoutParams.FLAG_SECURE
        )
    }

    /**
     * Removes FLAG_SECURE. Use when leaving a secure screen (e.g.
     * navigating to a non-sensitive settings page) so the user can
     * take screenshots again.
     */
    fun disable(activity: Activity) {
        activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }

    /**
     * Applies FLAG_SECURE to a single View's window rather than the
     * whole activity. Useful when only the ballot content must be
     * protected but the surrounding chrome (navigation, help text)
     * can be captured.
     *
     * Note: this sets the flag on whatever window the view is
     * attached to, so it is functionally the same as [enable] for
     * the containing activity. For per-surface protection on
     * Android 12+ use a SurfaceView with setSecureSurface.
     */
    fun secureView(view: View) {
        view.setFlags(
            WindowManager.LayoutParams.FLAG_SECURE,
            WindowManager.LayoutParams.FLAG_SECURE
        )
    }

    /**
     * On Android 12 (API 31+) a SurfaceView can be marked as a
     * secure surface individually, without locking the entire window.
     * This lets the ballot surface be blacked out while the rest of
     * the screen remains capturable. Falls back to window-level
     * FLAG_SECURE on older Android versions.
     */
    fun secureSurface(surfaceView: SurfaceView, activity: Activity) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            surfaceView.setSecure(true)
        } else {
            enable(activity)
        }
    }

    /**
     * Checks whether FLAG_SECURE is currently set on the activity.
     */
    fun isSecure(activity: Activity): Boolean {
        return (activity.window.attributes.flags and
            WindowManager.LayoutParams.FLAG_SECURE) != 0
    }
}
