import Capacitor
import UIKit

@objc(GuidedAccessEnforcerPlugin)
public class GuidedAccessEnforcerPlugin: CAPPlugin {

    @objc func isActive(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            call.resolve(["active": UIAccessibility.isGuidedAccessEnabled])
        }
    }

    @objc func request(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { call.resolve(["enabled": false]); return }

            if UIAccessibility.isGuidedAccessEnabled {
                call.resolve(["enabled": true])
                return
            }

            let alert = UIAlertController(
                title: "Secure Voting Mode Required",
                message: "To protect your vote, please triple-click the side button to start Guided Access. This prevents screenshots, screen recording, and app switching during voting.",
                preferredStyle: .alert
            )
            alert.addAction(UIAlertAction(title: "I've Enabled It", style: .default) { _ in
                call.resolve(["enabled": UIAccessibility.isGuidedAccessEnabled])
            })
            alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in
                call.resolve(["enabled": false])
            })

            self.bridge?.viewController?.present(alert, animated: true)
        }
    }
}
