import UIKit
import Capacitor

/// Capacitor's web view controller, plus Lore's own native plugins.
class LoreBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(LoreWidgetPlugin())
    }
}
