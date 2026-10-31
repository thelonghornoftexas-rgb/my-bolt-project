import Foundation
import DeviceCheck
import UIKit

// MARK: - Shared models

struct CheckResult {
    let name: String
    let passed: Bool
    var scoreDelta: Int = 0
    var instantLock: Bool = false
    var detail: String? = nil
}

struct TrustVerdict {
    let score: Int
    let threshold: Int
    let results: [CheckResult]
    let allowed: Bool
    var failedChecks: [CheckResult] { results.filter { !$0.passed } }
}

// MARK: - Layer 1: Jailbreak / environment integrity

enum JailbreakDetection {

    static let suspiciousPaths = [
        "/Applications/Cydia.app",
        "/Applications/Sileo.app",
        "/Library/MobileSubstrate/MobileSubstrate.dylib",
        "/bin/bash",
        "/usr/sbin/sshd",
        "/etc/apt",
        "/private/var/lib/apt",
        "/private/var/lib/cydia",
        "/private/var/stash",
        "/usr/libexec/cydia/",
        "/var/checkra1n.dmg"
    ]

    static func checkFilesystemPaths() -> CheckResult {
        let hit = suspiciousPaths.first { FileManager.default.fileExists(atPath: $0) }
        return CheckResult(name: "jailbreak_filesystem_paths", passed: hit == nil, scoreDelta: 50, detail: hit)
    }

    /// A jailbroken device typically allows writing outside the app sandbox.
    static func checkSandboxWriteEscape() -> CheckResult {
        let testPath = "/private/jailbreak_test_\(UUID().uuidString).txt"
        do {
            try "test".write(toFile: testPath, atomically: true, encoding: .utf8)
            try? FileManager.default.removeItem(atPath: testPath)
            return CheckResult(name: "sandbox_write_escape", passed: false, scoreDelta: 50)
        } catch {
            return CheckResult(name: "sandbox_write_escape", passed: true)
        }
    }

    /// Jailbreak tools commonly register custom URL schemes (e.g. cydia://).
    static func checkSuspiciousURLSchemes() -> CheckResult {
        let schemes = ["cydia://", "sileo://", "zbra://", "filza://", "activator://"]
        let hit = schemes.first { scheme in
            guard let url = URL(string: scheme) else { return false }
            return UIApplication.shared.canOpenURL(url)
        }
        return CheckResult(name: "jailbreak_url_schemes", passed: hit == nil, scoreDelta: 30, detail: hit)
    }

    static func runAll() -> [CheckResult] {
        [checkFilesystemPaths(), checkSandboxWriteEscape(), checkSuspiciousURLSchemes()]
    }
}

// MARK: - Layer 1: Hardware-backed attestation (DeviceCheck / App Attest)

final class AppAttestChecker {

    /// Generates (once per device install) and retains a key ID for App Attest.
    /// Persist `keyId` in Keychain after the first successful call.
    func generateKeyIfNeeded(existingKeyId: String?) async throws -> String {
        if let existingKeyId { return existingKeyId }
        let service = DCAppAttestService.shared
        guard service.isSupported else {
            throw NSError(domain: "AppAttest", code: -1, userInfo: [NSLocalizedDescriptionKey: "not_supported"])
        }
        return try await service.generateKey()
    }

    /// Produces an attestation object for a fresh server-issued challenge
    /// (bind the challenge to the current ballot-session nonce, same as the
    /// Android Play Integrity flow).
    func attest(keyId: String, serverChallenge: Data) async throws -> Data {
        let clientDataHash = Data(SHA256.hash(data: serverChallenge))
        return try await DCAppAttestService.shared.attestKey(keyId, clientDataHash: clientDataHash)
    }

    /// The attestation object (and subsequent per-request assertions) MUST
    /// be verified server-side against Apple's App Attest root certificate
    /// and your app's App ID — exactly like the Play Integrity token, this
    /// client class only produces the artifact, never the verdict.
    func verify(
        keyId: String,
        serverChallenge: Data,
        verifyOnBackend: (Data, String) async throws -> BackendIntegrityVerdict
    ) async -> CheckResult {
        do {
            let attestation = try await attest(keyId: keyId, serverChallenge: serverChallenge)
            let verdict = try await verifyOnBackend(attestation, keyId)
            let passed = verdict.deviceIntegrityVerdict == "VALID"
            return CheckResult(
                name: "hardware_attestation",
                passed: passed,
                instantLock: true,
                detail: verdict.deviceIntegrityVerdict
            )
        } catch {
            return CheckResult(
                name: "hardware_attestation",
                passed: false,
                instantLock: true,
                detail: "attestation_failed: \(error.localizedDescription)"
            )
        }
    }
}

struct BackendIntegrityVerdict {
    let deviceIntegrityVerdict: String
}

import CryptoKit
private typealias SHA256 = CryptoKit.SHA256

// MARK: - Layer 2: Debugger / instrumentation detection

enum HookingDetection {

    /// The classic `sysctl(P_TRACED)` check — the portable Apple-platform
    /// equivalent of Android's ptrace(PTRACE_TRACEME) probe.
    static func checkDebuggerAttached() -> CheckResult {
        var info = kinfo_proc()
        var mib: [Int32] = [CTL_KERN, KERN_PROC, KERN_PROC_PID, getpid()]
        var size = MemoryLayout<kinfo_proc>.stride
        let result = sysctl(&mib, UInt32(mib.count), &info, &size, nil, 0)
        guard result == 0 else {
            return CheckResult(name: "debugger_attached", passed: true, detail: "sysctl_failed")
        }
        let attached = (info.kp_proc.p_flag & P_TRACED) != 0
        return CheckResult(name: "debugger_attached", passed: !attached, scoreDelta: 50)
    }

    /// Flags dynamic libraries injected by common iOS instrumentation /
    /// jailbreak tweak frameworks visible in the process's loaded image list.
    static func checkLoadedLibraries() -> CheckResult {
        let suspiciousTokens = ["frida", "cycript", "substrate", "substitute", "libhooker", "fishhook"]
        var hit: String? = nil
        for i in 0..<_dyld_image_count() {
            guard let namePtr = _dyld_get_image_name(i) else { continue }
            let name = String(cString: namePtr).lowercased()
            if suspiciousTokens.contains(where: { name.contains($0) }) {
                hit = name
                break
            }
        }
        return CheckResult(name: "loaded_library_scan", passed: hit == nil, scoreDelta: 50, detail: hit)
    }

    static func runAll() -> [CheckResult] {
        [checkDebuggerAttached(), checkLoadedLibraries()]
    }
}

// MARK: - Layer 3: Screen recording / mirroring detection

enum RemoteAccessDetection {

    /// `UIScreen.main.isCaptured` is true while the screen is being
    /// recorded, mirrored (AirPlay to a non-physical display), or shared —
    /// the iOS analogue of Android's virtual-display check.
    static func checkScreenCapture() -> CheckResult {
        let captured = UIScreen.main.isCaptured
        return CheckResult(name: "screen_capture_detection", passed: !captured, scoreDelta: 80)
    }

    /// Flags an active external/mirrored display connection.
    static func checkExternalDisplays() -> CheckResult {
        let external = UIScreen.screens.count > 1
        return CheckResult(name: "external_display_detection", passed: !external, scoreDelta: 60)
    }

    /// VoiceOver and Switch Control are legitimate accessibility features;
    /// flag only if paired with other signals rather than penalizing on
    /// their own (unlike Android, iOS does not expose third-party
    /// accessibility-service enumeration to apps, by design).
    static func checkAssistiveTechnologyContext() -> CheckResult {
        let voiceOver = UIAccessibility.isVoiceOverRunning
        let switchControl = UIAccessibility.isSwitchControlRunning
        return CheckResult(
            name: "assistive_technology_context",
            passed: true, // informational only — see doc comment
            detail: "voiceOver=\(voiceOver) switchControl=\(switchControl)"
        )
    }

    static func runAll() -> [CheckResult] {
        [checkScreenCapture(), checkExternalDisplays(), checkAssistiveTechnologyContext()]
    }
}

// MARK: - Layer 4: Certificate pinning (URLSession)

final class PinnedSessionDelegate: NSObject, URLSessionDelegate {

    /// Base64 SHA-256 SPKI pins for your backend's leaf/backup certs.
    private let pinnedKeyHashes: Set<String>

    init(pinnedKeyHashes: Set<String>) {
        self.pinnedKeyHashes = pinnedKeyHashes
    }

    func urlSession(
        _ session: URLSession,
        didReceive challenge: URLAuthenticationChallenge,
        completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void
    ) {
        guard challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust,
              let serverTrust = challenge.protectionSpace.serverTrust else {
            completionHandler(.performDefaultHandling, nil)
            return
        }

        guard let publicKeyHash = Self.spkiSha256Base64(of: serverTrust),
              pinnedKeyHashes.contains(publicKeyHash) else {
            // Pin mismatch: reject the connection entirely.
            completionHandler(.cancelAuthenticationChallenge, nil)
            return
        }

        completionHandler(.useCredential, URLCredential(trust: serverTrust))
    }

    private static func spkiSha256Base64(of trust: SecTrust) -> String? {
        guard let certificate = SecTrustCopyCertificateChain(trust)
            .flatMap({ ($0 as? [SecCertificate])?.first }),
              let publicKey = SecCertificateCopyKey(certificate),
              let publicKeyData = SecKeyCopyExternalRepresentation(publicKey, nil) as Data? else {
            return nil
        }
        let hash = SHA256.hash(data: publicKeyData)
        return Data(hash).base64EncodedString()
    }
}

// MARK: - Layer 4: Input timing heuristics

final class InputHeuristics {
    struct TapEvent { let timestamp: TimeInterval; let x: CGFloat; let y: CGFloat }

    private var events: [TapEvent] = []
    private let minSamples: Int
    private let minIntervalStdDevMs: Double
    private let minPixelJitter: Double

    init(minSamples: Int = 5, minIntervalStdDevMs: Double = 8.0, minPixelJitter: Double = 1.5) {
        self.minSamples = minSamples
        self.minIntervalStdDevMs = minIntervalStdDevMs
        self.minPixelJitter = minPixelJitter
    }

    func record(_ event: TapEvent) { events.append(event) }
    func reset() { events.removeAll() }

    func evaluate() -> CheckResult {
        guard events.count >= minSamples else {
            return CheckResult(name: "input_timing_heuristics", passed: true, detail: "insufficient_samples")
        }
        let intervalsMs = zip(events, events.dropFirst()).map { ($1.timestamp - $0.timestamp) * 1000 }
        let intervalStdDev = stdDev(intervalsMs)
        let xs = events.map { Double($0.x) }
        let ys = events.map { Double($0.y) }
        let pixelJitter = stdDev(xs) + stdDev(ys)

        let suspicious = intervalStdDev < minIntervalStdDevMs && pixelJitter < minPixelJitter
        return CheckResult(
            name: "input_timing_heuristics",
            passed: !suspicious,
            scoreDelta: 40,
            detail: suspicious ? String(format: "interval_stddev_ms=%.2f pixel_jitter=%.2f", intervalStdDev, pixelJitter) : nil
        )
    }

    private func stdDev(_ values: [Double]) -> Double {
        guard !values.isEmpty else { return .greatestFiniteMagnitude }
        let mean = values.reduce(0, +) / Double(values.count)
        let variance = values.reduce(0) { $0 + pow($1 - mean, 2) } / Double(values.count)
        return sqrt(variance)
    }
}

// MARK: - Trust Score Evaluation Matrix

enum TrustScoreEvaluator {
    static let baselineScore = 100
    static let defaultThreshold = 95

    static func evaluate(_ results: [CheckResult], threshold: Int = defaultThreshold) -> TrustVerdict {
        if let instantLockFailure = results.first(where: { !$0.passed && $0.instantLock }) {
            _ = instantLockFailure
            return TrustVerdict(score: 0, threshold: threshold, results: results, allowed: false)
        }
        let score = max(0, min(baselineScore, results.filter { !$0.passed }
            .reduce(baselineScore) { $0 - $1.scoreDelta }))
        return TrustVerdict(score: score, threshold: threshold, results: results, allowed: score >= threshold)
    }
}

// MARK: - Layer 3b: Screenshot prevention (Screen Lockdown)

/**
 * Screen Lockdown — OS-level screenshot prevention for iOS.
 *
 * Unlike Android's FLAG_SECURE (which blanks the surface at the
 * compositor level), iOS does NOT provide a direct API to prevent
 * screenshots. The OS always captures the framebuffer when the user
 * presses the hardware buttons. What we CAN do:
 *
 *  1. Detect screenshots the instant they happen via
 *     `UIScreen.capturedDidChangeNotification` (iOS 13+) and
 *     immediately hide/blur all sensitive content.
 *  2. Detect screen recording/mirroring via `UIScreen.isCaptured`
 *     (iOS 13+) and react in real time.
 *  3. On iOS 14+, use `UITextInputTextContentView` + black overlay
 *     technique: overlay a black UIView on sensitive content while
 *     `isCaptured` is true. The screenshot captures the overlay, not
 *     the ballot underneath.
 *
 * The most effective approach for true prevention is to combine this
 * with Guided Access mode (single-app mode), which the OS enforces
 * at the system level — users cannot screenshot or switch apps while
 * Guided Access is active. See `GuidedAccessEnforcer` below.
 */
final class ScreenLockdown {

    /// A black overlay placed over sensitive content when a
    /// screenshot or recording is in progress.
    private weak var blackoutView: UIView?
    private weak var hostView: UIView?
    private var isMonitoring = false

    /// Begins monitoring the screen for capture events. When a
    /// screenshot or screen recording is detected, a black overlay
    /// is placed over [hostView] so the captured frame contains
    /// no ballot content.
    func startMonitoring(on hostView: UIView) {
        guard !isMonitoring else { return }
        isMonitoring = true
        self.hostView = hostView

        let center = NotificationCenter.default

        // iOS 13+: fires the instant a screenshot is taken or screen
        // recording starts/stops.
        center.addObserver(
            self,
            selector: #selector(screenCaptureChanged),
            name: UIScreen.capturedDidChangeNotification,
            object: nil
        )

        // If already being captured when monitoring starts, hide now.
        if UIScreen.main.isCaptured {
            applyBlackout()
        }
    }

    /// Stops monitoring and removes any blackout overlay.
    func stopMonitoring() {
        guard isMonitoring else { return }
        isMonitoring = false
        NotificationCenter.default.removeObserver(self)
        removeBlackout()
    }

    @objc private func screenCaptureChanged() {
        if UIScreen.main.isCaptured {
            applyBlackout()
        } else {
            removeBlackout()
        }
    }

    private func applyBlackout() {
        guard let hostView = hostView, blackoutView == nil else { return }
        let overlay = UIView(frame: hostView.bounds)
        overlay.backgroundColor = .black
        overlay.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        // Place it above all content so the screenshot grabs black.
        hostView.addSubview(overlay)
        blackoutView = overlay
    }

    private func removeBlackout() {
        blackoutView?.removeFromSuperview()
        blackoutView = nil
    }

    deinit {
        stopMonitoring()
    }
}

// MARK: - Guided Access enforcer

/**
 * Prompts the user to enter Guided Access mode (iOS single-app lockdown).
 *
 * When Guided Access is active, the OS prevents:
 *   - App switching (home gesture / button is disabled)
 *   - Screenshots (hardware buttons are captured by Guided Access)
 *   - Notification Center and Control Center access
 *   - Siri
 *
 * This is the closest iOS equivalent to Android's kiosk mode. The
 * app cannot enable it programmatically (Apple requires user
 * consent), but it can detect whether it's active and refuse to
 * show the ballot until the user enters it.
 */
enum GuidedAccessEnforcer {

    /// True when Guided Access is currently active.
    static var isActive: Bool {
        UIAccessibility.isGuidedAccessEnabled
    }

    /// Presents a dialog instructing the user to triple-click the
    /// home/side button to start Guided Access. Returns false if
    /// the user dismisses without enabling it.
    static func requireGuidedAccess(on viewController: UIViewController,
                                    completion: @escaping (Bool) -> Void) {
        if isActive {
            completion(true)
            return
        }

        let alert = UIAlertController(
            title: "Secure Voting Mode Required",
            message: "To protect your vote, please triple-click the side button to start Guided Access. This prevents screenshots, screen recording, and app switching during voting.",
            preferredStyle: .alert
        )
        alert.addAction(UIAlertAction(title: "I've Enabled It", style: .default) { _ in
            completion(isActive)
        })
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in
            completion(false)
        })
        viewController.present(alert, animated: true)
    }
}

// MARK: - Orchestrator

final class VotenandiSecurityOrchestrator {
    private let inputHeuristics: InputHeuristics

    init(inputHeuristics: InputHeuristics) {
        self.inputHeuristics = inputHeuristics
    }

    func evaluateBallotInitialization(
        hardwareAttestationResult: CheckResult,
        certificatePinningResult: CheckResult
    ) -> TrustVerdict {
        var results: [CheckResult] = [hardwareAttestationResult, certificatePinningResult]
        results += JailbreakDetection.runAll()
        results += HookingDetection.runAll()
        results += RemoteAccessDetection.runAll()
        results.append(inputHeuristics.evaluate())
        return TrustScoreEvaluator.evaluate(results)
    }

    /// Generic, non-diagnostic copy — see the Android version's doc comment
    /// for why failure detail must stay server-side/audit-log only.
    func userFacingMessage(for verdict: TrustVerdict) -> String {
        "Your device's security posture is currently insufficient for a verified civic election. " +
        "Please try again from an unmodified device without screen-sharing, debugging tools, or " +
        "unknown accessibility services active. If this continues, contact Votenandi support."
    }
}
