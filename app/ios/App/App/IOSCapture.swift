import Foundation
import UIKit
import UserNotifications
import Capacitor

// A single accessory socket serves both the graph and the file writer. A
// background task is requested only to finish an existing finite recording.
// iOS can expire this task or release the join-once network at any time.
@objc(IOSCapturePlugin)
public final class IOSCapturePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "IOSCapturePlugin"
    public let jsName = "BackgroundMonitor"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "authorize", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "record", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "acknowledge", returnType: CAPPluginReturnPromise)
    ]
    weak var wifi: BoardWiFiPlugin?
    private let session = URLSession(configuration: .ephemeral)
    private var socket: URLSessionWebSocketTask?
    private var attached: String?
    private var lastPacket: TimeInterval = 0
    private var baseline: Double?
    private var counters: Data?
    private var file: FileHandle?
    private var path: URL?
    private var count = 0
    private var start: TimeInterval = 0
    private var watchdog: Timer?
    private var grant = UIBackgroundTaskIdentifier.invalid
    private var eventID = 0
    private var events = [[String: Any]]()
    private let root = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("SignalCaptures", isDirectory: true)
    private var uptime: TimeInterval { ProcessInfo.processInfo.systemUptime }

    func observeLifecycle() {
        NotificationCenter.default.addObserver(self, selector: #selector(background),
            name: UIApplication.didEnterBackgroundNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(foreground),
            name: UIApplication.willEnterForegroundNotification, object: nil)
    }

    @objc private func background() {
        guard file != nil, grant == .invalid else { return }
        grant = UIApplication.shared.beginBackgroundTask(withName: "Finish Signal Studio recording") { [weak self] in
            self?.finish(interrupted: true)
        }
        if grant == .invalid { finish(interrupted: true) }
    }

    @objc private func foreground() {
        if file != nil && uptime - lastPacket > 1.2 { finish(interrupted: true) }
        endGrant()
    }

    private func endGrant() {
        if grant != .invalid {
            let old = grant
            grant = .invalid
            UIApplication.shared.endBackgroundTask(old)
        }
    }

    @objc func authorize(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert]) { ok, _ in
            if ok { call.resolve() }
            else { call.reject("Allow notifications in Settings to receive recording updates.") }
        }
    }

    private func isLocal(_ host: String) -> Bool {
        let parts = host.components(separatedBy: ".")
        let ip = parts.compactMap { UInt8($0) }
        guard parts.count == 4, ip.count == 4, ip.map({ String($0) }) == parts else { return false }
        return ip[0] == 10 || (ip[0] == 192 && ip[1] == 168) ||
            (ip[0] == 172 && (16...31).contains(ip[1]))
    }

    func openStream(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let host = call.getString("host"),
              isLocal(host), let url = URL(string: "ws://" + host + ":81/") else {
            call.reject("Invalid board address.")
            return
        }
        if file != nil, socket?.originalRequest?.url != url {
            call.reject("Stop recording before changing boards.")
            return
        }
        attached = id
        if socket == nil || file == nil {
            disconnect()
            let task = session.webSocketTask(with: url)
            task.maximumMessageSize = 4096
            socket = task
            task.resume()
            receive(task)
        }
        call.resolve()
    }

    func closeStream(_ call: CAPPluginCall) {
        if attached == call.getString("id") {
            attached = nil
            if file == nil { disconnect() }
        }
        call.resolve()
    }

    private func disconnect() {
        let previous = socket
        socket = nil
        counters = nil
        baseline = nil
        lastPacket = 0
        previous?.cancel(with: .goingAway, reason: nil)
    }

    private func receive(_ task: URLSessionWebSocketTask) {
        task.receive { [weak self] result in
            DispatchQueue.main.async {
                guard let self = self, task === self.socket else { return }
                guard case .success(.data(let data)) = result else {
                    self.finish(interrupted: true)
                    self.disconnect()
                    if let id = self.attached {
                        self.wifi?.notifyListeners("stream", data: ["id": id, "closed": true])
                    }
                    self.attached = nil
                    return
                }
                self.process(data)
                if let id = self.attached {
                    self.wifi?.notifyListeners("stream", data: ["id": id, "packet": data.base64EncodedString()])
                }
                if task === self.socket { self.receive(task) }
            }
        }
    }

    private func process(_ data: Data) {
        let bytes = [UInt8](data)
        guard bytes.count == 172, bytes[8] <= 1, bytes[9...11].allSatisfy({ $0 == 0 }) else { return }
        let indices = stride(from: 12, to: 172, by: 2)
        guard indices.allSatisfy({ bytes[$0+1] <= 15 }) else { return }
        let now = uptime
        if let old = counters, old[8] != bytes[8] || now - lastPacket > 1.2 {
            finish(interrupted: true)
        }
        if counters != data.prefix(12) || now - lastPacket > 0.5 { baseline = nil }
        counters = Data(data.prefix(12))
        lastPacket = now
        var sum = 0.0
        for i in indices {
            let value = Double(Int(bytes[i]) + 256 * Int(bytes[i+1]))
            let previous = baseline ?? value
            let base = previous + 0.02 * (value - previous)
            baseline = base
            sum += (value - base) * (value - base)
        }
        guard let handle = file else { return }
        if now - start >= 300 { finish(interrupted: false); return }
        var stamp = UInt64(Date().timeIntervalSince1970 * 1000).bigEndian
        var rms = sqrt(sum / 80).bitPattern.bigEndian
        var row = Data()
        withUnsafeBytes(of: &stamp) { row.append(contentsOf: $0) }
        withUnsafeBytes(of: &rms) { row.append(contentsOf: $0) }
        row.append(data)
        do {
            try handle.write(contentsOf: row)
            count += 1
            if count >= 7500 { finish(interrupted: false) }
        } catch { finish(interrupted: true) }
    }

    private func logEvent(_ message: String) {
        eventID += 1
        events.append(["id": eventID, "kind": message, "value": "", "time": Date().timeIntervalSince1970 * 1000])
        if events.count > 100 { events.removeFirst() }
    }

    @objc func record(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard call.getBool("start") == true else {
                self.finish(interrupted: false)
                call.resolve()
                return
            }
            guard self.file == nil, self.socket != nil, self.lastPacket > 0,
                  self.uptime - self.lastPacket < 1.2 else {
                call.reject("Wait for live readings before recording.")
                return
            }
            do {
                var folder = self.root
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                var attributes = URLResourceValues()
                attributes.isExcludedFromBackup = true
                try folder.setResourceValues(attributes)
                let url = folder.appendingPathComponent(UUID().uuidString + ".part")
                try Data().write(to: url, options: .completeFileProtectionUnlessOpen)
                self.file = try FileHandle(forWritingTo: url)
                self.path = url
                self.count = 0
                self.start = self.uptime
                self.logEvent("Recording started")
                self.watchdog = Timer.scheduledTimer(withTimeInterval: 0.4, repeats: true) { [weak self] _ in
                    guard let self = self else { return }
                    if self.uptime - self.lastPacket > 1.2 { self.finish(interrupted: true) }
                    else if self.uptime - self.start >= 300 { self.finish(interrupted: false) }
                }
                call.resolve()
            } catch { call.reject("Check storage and try recording again.") }
        }
    }

    private func finish(interrupted: Bool) {
        guard let handle = file, let url = path else { endGrant(); return }
        file = nil
        path = nil
        watchdog?.invalidate()
        watchdog = nil
        var incomplete = interrupted
        do {
            try handle.close()
            if count == 0 { try FileManager.default.removeItem(at: url) }
            else if !incomplete {
                try FileManager.default.moveItem(at: url, to: url.deletingPathExtension().appendingPathExtension("done"))
            }
        } catch { incomplete = true }
        logEvent(incomplete ? "Recording interrupted" : "Recording stopped")
        if UIApplication.shared.applicationState == .background {
            // Delivery depends on the user's explicit permission in setup.
            let notice = UNMutableNotificationContent()
            notice.title = incomplete ? "Recording interrupted" : "Recording ended"
            notice.body = "Open Signal Studio to check your recordings."
            let request = UNNotificationRequest(identifier: UUID().uuidString, content: notice, trigger: nil)
            UNUserNotificationCenter.current().add(request, withCompletionHandler: nil)
        }
        if attached == nil { disconnect() }
        endGrant()
    }

    private func checked(_ key: String) -> URL? {
        let parts = key.components(separatedBy: ".")
        guard parts.count == 2, UUID(uuidString: parts[0]) != nil,
              ["part","done"].contains(parts[1]), key != path?.lastPathComponent else { return nil }
        return root.appendingPathComponent(key)
    }

    @objc func status(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let keys = (try? FileManager.default.contentsOfDirectory(atPath: self.root.path)) ?? []
            var pending = [[String: Any]]()
            for key in keys {
                guard let url = self.checked(key),
                      let size = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize else { continue }
                if size >= 188 { pending.append(["key": key, "frames": size / 188]) }
                else { try? FileManager.default.removeItem(at: url) }
            }
            let after = call.getInt("after") ?? 0
            call.resolve(["running": false, "recording": self.file != nil, "frames": self.count,
                          "events": self.events.filter { ($0["id"] as? Int ?? 0) > after }, "files": pending])
        }
    }

    @objc func read(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = self.checked(call.getString("key") ?? ""),
                  let offset = call.getInt("offset"), (0..<7500).contains(offset) else {
                call.reject("Invalid recording.")
                return
            }
            do {
                let handle = try FileHandle(forReadingFrom: url)
                defer { try? handle.close() }
                try handle.seek(toOffset: UInt64(offset * 188))
                let data = try handle.read(upToCount: 250 * 188) ?? Data()
                let rows = data.prefix(data.count - data.count % 188)
                call.resolve(["data": rows.base64EncodedString()])
            } catch { call.reject("Recording unavailable.") }
        }
    }

    @objc func acknowledge(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = self.checked(call.getString("key") ?? "") else {
                call.reject("Invalid recording.")
                return
            }
            do {
                try FileManager.default.removeItem(at: url)
                call.resolve()
            } catch { call.reject("Temporary copy could not be removed.") }
        }
    }
}
