import Capacitor
import NetworkExtension

@objc(SignalViewController)
final class SignalViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        let wifi = BoardWiFiPlugin()
        let capture = IOSCapturePlugin()
        wifi.capture = capture
        capture.wifi = wifi
        capture.observeLifecycle()
        bridge?.registerPluginInstance(wifi)
        bridge?.registerPluginInstance(capture)
    }
}

@objc(BoardWiFiPlugin)
public final class BoardWiFiPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BoardWiFiPlugin"
    public let jsName = "BoardWiFi"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "openStream", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "closeStream", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "join", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "leave", returnType: CAPPluginReturnPromise)
    ]
    var capture: IOSCapturePlugin!

    @objc func openStream(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.capture.openStream(call) }
    }

    @objc func closeStream(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.capture.closeStream(call) }
    }

    private let ssid = "ESP32-Graph"
    private var requestedHere = false
    private var joining = false

    @objc func join(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard !self.joining else {
                call.reject("A Wi-Fi request is already open.")
                return
            }
            guard let boardKey = self.getConfig().getString("passphrase"), !boardKey.isEmpty else {
                call.reject("Join ESP32-Graph in Wi-Fi settings, then check the connection.")
                return
            }
            self.joining = true
            let config = NEHotspotConfiguration(ssid: self.ssid, passphrase: boardKey, isWEP: false)
            config.joinOnce = true
            NEHotspotConfigurationManager.shared.apply(config) { error in
                DispatchQueue.main.async {
                    self.joining = false
                    guard let error = error as NSError? else {
                        self.requestedHere = true
                        call.resolve()
                        return
                    }
                    if error.domain == NEHotspotConfigurationErrorDomain {
                        switch error.code {
                        case NEHotspotConfigurationError.alreadyAssociated.rawValue:
                            call.resolve()
                            return
                        case NEHotspotConfigurationError.userDenied.rawValue:
                            call.reject("Wi-Fi request cancelled. Tap Join ESP32-Graph to try again.")
                            return
                        default:
                            break
                        }
                    }
                    call.reject("Could not join ESP32-Graph. Check Wi-Fi and board power, or join in Settings.")
                }
            }
        }
    }

    @objc func leave(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            // Leave configurations originally joined in Settings alone.
            if self.requestedHere {
                NEHotspotConfigurationManager.shared.removeConfiguration(forSSID: self.ssid)
                self.requestedHere = false
            }
            call.resolve()
        }
    }
}
