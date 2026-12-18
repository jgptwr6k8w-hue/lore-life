import Foundation
import Capacitor
import WidgetKit

/// Saves the user's goals where the home-screen widget can read them
/// (the shared App Group) and asks iOS to redraw the widget.
@objc(LoreWidgetPlugin)
public class LoreWidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LoreWidgetPlugin"
    public let jsName = "LoreWidget"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setGoals", returnType: CAPPluginReturnPromise)
    ]

    static let appGroup = "group.com.lorelife.app"

    @objc func setGoals(_ call: CAPPluginCall) {
        let json = call.getString("json") ?? "{\"goals\":[]}"
        guard let defaults = UserDefaults(suiteName: LoreWidgetPlugin.appGroup) else {
            call.reject("App Group is not available")
            return
        }
        defaults.set(json, forKey: "goals")
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }
}
