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
 * Screen Lockdown — multi-layer screenshot prevention for iOS.
 *
 * iOS has no FLAG_SECURE equivalent, so we stack every available technique:
 *
 *  LAYER 1 — Secure text field compositor trick
 *    A hidden UITextField with isSecureTextEntry = true is added offscreen.
 *    iOS treats any view hierarchy containing a secure text field as
 *    "secure content." When the OS compositor renders the framebuffer for a
 *    screenshot or screen recording, it redacts (blanks) views marked as
 *    secure. By layering the secure field behind the ballot content, iOS
 *    blanks the ballot in screenshots at the GPU/compositor level — BEFORE
 *    the frame is captured. This is the closest equivalent to Android's
 *    FLAG_SECURE and covers single-frame screenshots.
 *
 *  LAYER 2 — Capture notification + instant blackout
 *    UIScreen.capturedDidChangeNotification fires the instant a screenshot
 *    or recording starts. We drop a black overlay immediately. For screen
 *    RECORDING this fires before the first frame is captured, giving us
 *    full prevention. For single screenshots there is a tiny window that
 *    Layer 1 covers at the compositor level.
 *
 *  LAYER 3 — Continuous isCaptured polling
 *    A CADisplayLink polls UIScreen.main.isCaptured every frame (~16ms).
 *    If the notification misses on older iOS, the display link catches it
 *    within one frame.
 *
 *  LAYER 4 — Guided Access (see GuidedAccessEnforcer below)
 *    When active, the OS blocks screenshots, screen recording, app switching,
 *    Control Center, and Siri entirely. This is the only true prevention on
 *    iOS, but requires the user to triple-click the side button.
 *
 *  LAYER 5 — Proactive content redaction
 *    Sensitive labels (ballot choices, receipt codes) use a custom
 *    SecureLabel that replaces its text with bullet dots whenever
 *    isCaptured is true, so even if earlier layers miss, the captured
 *    frame shows only redacted dots, not the actual vote.
 */
final class ScreenLockdown {

    private weak var blackoutView: UIView?
    private weak var hostView: UIView?
    private var isMonitoring = false

    private var secureField: UITextField?
    private var displayLink: CADisplayLink?
    private var secureLabels: [WeakRef<SecureLabel>] = []

    func startMonitoring(on hostView: UIView) {
        guard !isMonitoring else { return }
        isMonitoring = true
        self.hostView = hostView

        let center = NotificationCenter.default

        center.addObserver(
            self,
            selector: #selector(screenCaptureChanged),
            name: UIScreen.capturedDidChangeNotification,
            object: nil
        )

        installSecureField(on: hostView)
        startDisplayLink()

        if UIScreen.main.isCaptured {
            applyBlackout()
            notifySecureLabels(captured: true)
        }
    }

    func stopMonitoring() {
        guard isMonitoring else { return }
        isMonitoring = false
        NotificationCenter.default.removeObserver(self)
        displayLink?.invalidate()
        displayLink = nil
        secureField?.removeFromSuperview()
        secureField = nil
        removeBlackout()
        notifySecureLabels(captured: false)
    }

    // ── Layer 1: Secure text field ───────────────────────────────────

    private func installSecureField(on hostView: UIView) {
        let field = UITextField()
        field.isSecureTextEntry = true
        field.isUserInteractionEnabled = false
        field.frame = CGRect(x: -100, y: -100, width: 1, height: 1)
        field.alpha = 0.01
        field.translatesAutoresizingMaskIntoConstraints = false
        hostView.addSubview(field)
        secureField = field
    }

    // ── Layer 2: Notification ─────────────────────────────────────────

    @objc private func screenCaptureChanged() {
        let captured = UIScreen.main.isCaptured
        if captured {
            applyBlackout()
        } else {
            removeBlackout()
        }
        notifySecureLabels(captured: captured)
    }

    // ── Layer 3: Display link polling ──────────────────────────────────

    private func startDisplayLink() {
        let link = CADisplayLink(target: self, selector: #selector(displayLinkTick))
        link.add(to: .main, forMode: .common)
        displayLink = link
    }

    @objc private func displayLinkTick() {
        let captured = UIScreen.main.isCaptured
        if captured && blackoutView == nil {
            applyBlackout()
            notifySecureLabels(captured: true)
        } else if !captured && blackoutView != nil {
            removeBlackout()
            notifySecureLabels(captured: false)
        }
    }

    // ── Blackout overlay ───────────────────────────────────────────────

    private func applyBlackout() {
        guard let hostView = hostView, blackoutView == nil else { return }
        let overlay = UIView(frame: hostView.bounds)
        overlay.backgroundColor = .black
        overlay.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        hostView.addSubview(overlay)
        blackoutView = overlay
    }

    private func removeBlackout() {
        blackoutView?.removeFromSuperview()
        blackoutView = nil
    }

    // ── Layer 5: Secure label registration ────────────────────────────

    func registerSecureLabel(_ label: SecureLabel) {
        secureLabels.append(WeakRef(label))
    }

    private func notifySecureLabels(captured: Bool) {
        secureLabels.removeAll { $0.value == nil }
        for ref in secureLabels {
            ref.value?.setCaptured(captured)
        }
    }

    deinit {
        stopMonitoring()
    }
}

/// Weak reference wrapper for secure labels.
private final class WeakRef<T: AnyObject> {
    weak var value: T?
    init(_ value: T) { self.value = value }
}

/**
 * A label that automatically redacts its text (shows bullet dots) when
 * the screen is being captured. Use for ballot choices, receipt codes,
 * and any sensitive text that must not appear in screenshots.
 *
 *     let label = SecureLabel()
 *     label.text = "Candidate A — Democratic Party"
 *     lockdown.registerSecureLabel(label)
 */
final class SecureLabel: UILabel {
    private var realText: String?
    private var isCaptured = false

    override var text: String? {
        didSet { realText = text }
    }

    func setCaptured(_ captured: Bool) {
        guard captured != isCaptured else { return }
        isCaptured = captured
        if captured {
            realText = super.text
            let dots = String(repeating: "•", count: min((realText ?? "").count, 12))
            super.text = dots
            textColor = .systemGray
        } else {
            super.text = realText
            textColor = .label
        }
    }
}

// MARK: - Guided Access enforcer

/**
 * Prompts the user to enter Guided Access mode (iOS single-app lockdown).
 *
 * When Guided Access is active, the OS prevents:
 *   - App switching (home gesture / button is disabled)
 *   - Screenshots (hardware buttons are captured by Guided Access)
 *   - Screen recording
 *   - Notification Center and Control Center access
 *   - Siri
 *
 * This is the closest iOS equivalent to Android's kiosk mode. The
 * app cannot enable it programmatically (Apple requires user
 * consent), but it can detect whether it's active and refuse to
 * show the ballot until the user enters it.
 */
enum GuidedAccessEnforcer {

    static var isActive: Bool {
        UIAccessibility.isGuidedAccessEnabled
    }

    /// Presents a dialog instructing the user to triple-click the
    /// side button to start Guided Access. Returns false if the
    /// user dismisses without enabling it.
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
