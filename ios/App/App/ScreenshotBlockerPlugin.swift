import Capacitor
import UIKit

@objc(ScreenshotBlockerPlugin)
public class ScreenshotBlockerPlugin: CAPPlugin {

    private var secureField: UITextField?
    private var blackoutView: UIView?
    private var displayLink: CADisplayLink?
    private var isBlocked = false

    @objc func enable(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self, let view = self.webView else {
                call.reject("webView not available")
                return
            }

            self.isBlocked = true

            // Layer 1: secure text field — compositor-level redaction
            if self.secureField == nil {
                let field = UITextField()
                field.isSecureTextEntry = true
                field.isUserInteractionEnabled = false
                field.frame = CGRect(x: -100, y: -100, width: 1, height: 1)
                field.alpha = 0.01
                view.addSubview(field)
                self.secureField = field
            }

            // Layer 2: notification-based blackout
            NotificationCenter.default.addObserver(
                self,
                selector: #selector(self.screenCaptureChanged),
                name: UIScreen.capturedDidChangeNotification,
                object: nil
            )

            // Layer 3: display link polling
            if self.displayLink == nil {
                let link = CADisplayLink(target: self, selector: #selector(self.displayLinkTick))
                link.add(to: .main, forMode: .common)
                self.displayLink = link
            }

            if UIScreen.main.isCaptured {
                self.applyBlackout()
            }

            call.resolve()
        }
    }

    @objc func disable(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { call.resolve(); return }

            self.isBlocked = false
            NotificationCenter.default.removeObserver(self, name: UIScreen.capturedDidChangeNotification, object: nil)
            self.displayLink?.invalidate()
            self.displayLink = nil
            self.secureField?.removeFromSuperview()
            self.secureField = nil
            self.removeBlackout()

            call.resolve()
        }
    }

    @objc func isBlocked(_ call: CAPPluginCall) {
        call.resolve(["blocked": self.isBlocked])
    }

    @objc private func screenCaptureChanged() {
        if UIScreen.main.isCaptured {
            applyBlackout()
        } else {
            removeBlackout()
        }
    }

    @objc private func displayLinkTick() {
        if UIScreen.main.isCaptured && blackoutView == nil {
            applyBlackout()
        } else if !UIScreen.main.isCaptured && blackoutView != nil {
            removeBlackout()
        }
    }

    private func applyBlackout() {
        guard let view = self.webView, blackoutView == nil else { return }
        let overlay = UIView(frame: view.bounds)
        overlay.backgroundColor = .black
        overlay.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(overlay)
        blackoutView = overlay
    }

    private func removeBlackout() {
        blackoutView?.removeFromSuperview()
        blackoutView = nil
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
        displayLink?.invalidate()
    }
}
