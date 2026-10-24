package com.votenandi.security

import java.io.File

/**
 * Layer 1a — Root / jailbreak detection via filesystem heuristics.
 *
 * Checks for well-known root-management artifacts on the filesystem and
 * in installed-package names. None of these individually proves a device
 * is rooted (a user could theoretically create a decoy file), but the
 * combination is a strong signal. Each failed check subtracts from the
 * TrustScore; none is an instant-lock on its own.
 */
object RootDetection {

    private val suspiciousPaths = listOf(
        "/system/app/Superuser.apk",
        "/sbin/su",
        "/system/bin/su",
        "/system/xbin/su",
        "/data/local/xbin/su",
        "/data/local/bin/su",
        "/data/local/su",
        "/su/bin/su",
        "/system/sd/xbin/su",
        "/system/bin/failsafe/su",
        "/data/local/su",
        "/system/.su",
        "/system/app/SuperSU",
        "/system/etc/init.d/99SuperSUDaemon",
        "/dev/com.koushikdutta.superuser.daemon/",
        "/system/xbin/daemonsu",
        "/sbin/.magisk",
        "/data/adb/magisk",
        "/data/adb/modules",
        "/debug_ramdisk"
    )

    private val suspiciousPackages = listOf(
        "com.topjohnwu.magisk",
        "eu.chainfire.supersu",
        "com.koushikdutta.superuser",
        "com.thirdrockstudios.superuser",
        "com.kingouser.com",
        "com.kingroot.kinguser",
        "com.kingo.root",
        "com.smedialink.oneclickroot",
        "com.zhiqupk.root",
        "com.alephzain.framaroot"
    )

    fun checkFilesystemPaths(): CheckResult {
        val hit = suspiciousPaths.firstOrNull { File(it).exists() }
        return CheckResult(
            name = "root_filesystem_paths",
            passed = hit == null,
            scoreDelta = 50,
            detail = hit
        )
    }

    fun checkSuBinary(): CheckResult {
        val suPaths = listOf("/system/bin/su", "/system/xbin/su", "/sbin/su", "/su/bin/su", "/data/local/xbin/su")
        val hit = suPaths.firstOrNull { File(it).exists() && File(it).canExecute() }
        return CheckResult(
            name = "su_binary",
            passed = hit == null,
            scoreDelta = 50,
            detail = hit
        )
    }

    fun checkSuspiciousPackages(): CheckResult {
        // In a real implementation, query PackageManager for installed packages.
        // This stub checks /data/app and /system/app directory names as a heuristic.
        val appDirs = listOf("/data/app", "/system/app", "/system/priv-app")
        var hit: String? = null
        for (dir in appDirs) {
            val parent = File(dir)
            if (!parent.exists()) continue
            val children = parent.listFiles() ?: continue
            for (child in children) {
                val name = child.name.lowercase()
                if (suspiciousPackages.any { name.contains(it) }) {
                    hit = child.name
                    break
                }
            }
            if (hit != null) break
        }
        return CheckResult(
            name = "root_suspicious_packages",
            passed = hit == null,
            scoreDelta = 40,
            detail = hit
        )
    }

    /**
     * Attempts to execute `su` — on a stock device this fails with
     * "Permission denied" or "not found". On a rooted device it returns
     * successfully. This is the strongest filesystem-level signal.
     */
    fun checkSuExecution(): CheckResult {
        return try {
            val process = ProcessBuilder("su", "-c", "id").redirectErrorStream(true).start()
            val completed = process.waitFor()
            // Exit code 0 means `su` ran successfully — device is rooted.
            val rooted = completed == 0
            CheckResult(
                name = "su_execution",
                passed = !rooted,
                scoreDelta = 50,
                instantLock = !rooted == false, // instant lock if rooted
                detail = if (rooted) "su_exit_code=$completed" else null
            )
        } catch (e: Exception) {
            // `su` not found or couldn't execute — not rooted (or hidden root)
            CheckResult(name = "su_execution", passed = true, detail = "su_not_executable")
        }
    }

    fun runAll(): List<CheckResult> = listOf(
        checkFilesystemPaths(),
        checkSuBinary(),
        checkSuspiciousPackages(),
        checkSuExecution()
    )
}
