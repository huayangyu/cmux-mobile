import Foundation
import Combine

enum ConnectionState: Equatable {
    case disconnected
    case connecting
    case connected(hostName: String, cmuxVersion: String)
    case failed(String)

    var label: String {
        switch self {
        case .disconnected: return "未连接"
        case .connecting: return "连接中..."
        case .connected(let host, _): return "已连接 · \(host)"
        case .failed(let msg): return "连接失败：\(msg)"
        }
    }

    var isConnected: Bool {
        if case .connected = self { return true }
        return false
    }
}

@MainActor
final class BridgeClient: ObservableObject {
    @Published var state: ConnectionState = .disconnected
    @Published var tree: CmuxTree = CmuxTree(active: nil, windows: [])
    @Published var notifications: [CmuxNotification] = []
    @Published var screens: [String: String] = [:]
    @Published var screenHashes: [String: String] = [:]
    @Published var screenLineCounts: [String: Int] = [:]
    @Published var lastScreenUpdate: [String: Date] = [:]
    @Published var toastMessage: String?

    @Published var serverURLString: String {
        didSet { UserDefaults.standard.set(serverURLString, forKey: "cmux.serverURL") }
    }
    @Published var authToken: String {
        didSet { UserDefaults.standard.set(authToken, forKey: "cmux.authToken") }
    }

    private var session: URLSession
    private var webSocketTask: URLSessionWebSocketTask?
    private var receiveTask: Task<Void, Never>?
    private var reconnectTask: Task<Void, Never>?
    private var heartbeatTask: Task<Void, Never>?
    private var isManuallyDisconnected = false
    private var activeSubscription: (workspaceId: String, surfaceId: String, lines: Int)?
    private var toastDismissTask: Task<Void, Never>?

    init() {
        self.serverURLString = UserDefaults.standard.string(forKey: "cmux.serverURL") ?? ""
        self.authToken = UserDefaults.standard.string(forKey: "cmux.authToken") ?? ""
        let config = URLSessionConfiguration.default
        config.waitsForConnectivity = true
        self.session = URLSession(configuration: config)
    }

    func connect() {
        isManuallyDisconnected = false
        reconnectTask?.cancel()
        disconnectSocketOnly()

        guard let url = buildWebSocketURL() else {
            state = .failed("无效的地址")
            return
        }

        state = .connecting
        var request = URLRequest(url: url)
        request.timeoutInterval = 15
        if !authToken.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            request.setValue("Bearer \(authToken.trimmingCharacters(in: .whitespacesAndNewlines))", forHTTPHeaderField: "Authorization")
        }

        let task = session.webSocketTask(with: request)
        self.webSocketTask = task
        task.resume()

        startReceiveLoop(task: task)
        startHeartbeatLoop()
        // Trigger initial hello + tree when connecting through a stateless relay room
        sendJSON(["type": "tree.refresh", "requestId": UUID().uuidString])
    }

    func disconnect() {
        isManuallyDisconnected = true
        reconnectTask?.cancel()
        disconnectSocketOnly()
        state = .disconnected
    }

    private func disconnectSocketOnly() {
        receiveTask?.cancel()
        heartbeatTask?.cancel()
        webSocketTask?.cancel(with: .normalClosure, reason: nil)
        webSocketTask = nil
    }

    private func buildWebSocketURL() -> URL? {
        var raw = serverURLString.trimmingCharacters(in: .whitespacesAndNewlines)
        if raw.isEmpty { return nil }
        if !raw.hasPrefix("ws://") && !raw.hasPrefix("wss://") {
            raw = "ws://\(raw)"
        }
        guard var comps = URLComponents(string: raw) else { return nil }
        let hasRelayQuery = (comps.queryItems ?? []).contains { $0.name == "room" || $0.name == "role" }
        if !hasRelayQuery && (comps.path.isEmpty || comps.path == "/") {
            comps.path = "/ws"
        }
        let token = authToken.trimmingCharacters(in: .whitespacesAndNewlines)
        let alreadyHasToken = (comps.queryItems ?? []).contains { $0.name == "token" && !($0.value ?? "").isEmpty }
        if !token.isEmpty && !alreadyHasToken {
            var items = comps.queryItems ?? []
            items.removeAll { $0.name == "token" }
            items.append(URLQueryItem(name: "token", value: token))
            comps.queryItems = items
        }
        return comps.url
    }

    private func startReceiveLoop(task: URLSessionWebSocketTask) {
        receiveTask?.cancel()
        receiveTask = Task { [weak self] in
            while !Task.isCancelled {
                do {
                    let message = try await task.receive()
                    guard let self else { return }
                    switch message {
                    case .string(let text):
                        self.handleServerText(text)
                    case .data(let data):
                        if let text = String(data: data, encoding: .utf8) {
                            self.handleServerText(text)
                        }
                    @unknown default:
                        break
                    }
                } catch {
                    guard let self else { return }
                    if !Task.isCancelled && !self.isManuallyDisconnected {
                        self.state = .failed(error.localizedDescription)
                        self.scheduleReconnect()
                    }
                    return
                }
            }
        }
    }

    private func startHeartbeatLoop() {
        heartbeatTask?.cancel()
        heartbeatTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(20))
                guard let self, self.state.isConnected else { continue }
                self.sendJSON(["type": "ping"])
            }
        }
    }

    private func scheduleReconnect() {
        reconnectTask?.cancel()
        reconnectTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(3))
            guard let self, !Task.isCancelled, !self.isManuallyDisconnected else { return }
            self.connect()
        }
    }

    private func handleServerText(_ text: String) {
        guard let data = text.data(using: .utf8),
              let envelope = try? JSONDecoder().decode(ServerEnvelope.self, from: data) else {
            return
        }

        switch envelope.type {
        case "hello":
            let host = envelope.hostName ?? "Mac"
            let ver = envelope.cmuxVersion ?? "cmux"
            state = .connected(hostName: host, cmuxVersion: ver)
            if let sub = activeSubscription {
                subscribe(workspaceId: sub.workspaceId, surfaceId: sub.surfaceId, lines: sub.lines)
            }

        case "tree":
            if let newTree = envelope.data {
                tree = newTree
            }
            if let notes = envelope.notifications {
                notifications = notes
            }

        case "screen":
            if let surfaceId = envelope.surfaceId, let content = envelope.content {
                let hash = envelope.hash ?? String(content.hashValue)
                if screenHashes[surfaceId] != hash {
                    screens[surfaceId] = content
                    screenHashes[surfaceId] = hash
                    screenLineCounts[surfaceId] = envelope.lineCount ?? content.split(separator: "\n", omittingEmptySubsequences: false).count
                    lastScreenUpdate[surfaceId] = Date()
                }
            }

        case "ack":
            if envelope.ok == false, let err = envelope.error {
                showToast("操作失败：\(err)")
            }

        case "error":
            if let msg = envelope.message {
                showToast(msg)
            }

        default:
            break
        }
    }

    private func sendJSON(_ dict: [String: Any]) {
        guard let task = webSocketTask,
              let data = try? JSONSerialization.data(withJSONObject: dict),
              let text = String(data: data, encoding: .utf8) else {
            return
        }
        task.send(.string(text)) { [weak self] error in
            if let error {
                Task { @MainActor in
                    self?.showToast("发送失败：\(error.localizedDescription)")
                }
            }
        }
    }

    func showToast(_ message: String) {
        toastDismissTask?.cancel()
        toastMessage = message
        toastDismissTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(3))
            guard !Task.isCancelled else { return }
            self?.toastMessage = nil
        }
    }

    // MARK: - Public Actions

    func refreshTree() {
        sendJSON(["type": "tree.refresh", "requestId": UUID().uuidString])
    }

    func subscribe(workspaceId: String, surfaceId: String, lines: Int = 300) {
        activeSubscription = (workspaceId, surfaceId, lines)
        sendJSON([
            "type": "surface.subscribe",
            "workspaceId": workspaceId,
            "surfaceId": surfaceId,
            "lines": lines
        ])
    }

    func unsubscribe() {
        activeSubscription = nil
        sendJSON(["type": "surface.unsubscribe"])
    }

    func sendText(workspaceId: String, surfaceId: String, text: String, submit: Bool = true, force: Bool = false) {
        sendJSON([
            "type": "input.paste",
            "requestId": UUID().uuidString,
            "workspaceId": workspaceId,
            "surfaceId": surfaceId,
            "text": text,
            "submit": submit,
            "force": force
        ])
    }

    func sendKey(workspaceId: String, surfaceId: String, key: String, force: Bool = false) {
        sendJSON([
            "type": "input.key",
            "requestId": UUID().uuidString,
            "workspaceId": workspaceId,
            "surfaceId": surfaceId,
            "key": key,
            "force": force
        ])
    }

    func selectWorkspace(_ workspaceId: String) {
        sendJSON([
            "type": "workspace.select",
            "requestId": UUID().uuidString,
            "workspaceId": workspaceId
        ])
    }

    func focusSurface(workspaceId: String, surfaceId: String) {
        sendJSON([
            "type": "surface.focus",
            "requestId": UUID().uuidString,
            "workspaceId": workspaceId,
            "surfaceId": surfaceId
        ])
    }

    func createWorkspace(name: String, cwd: String? = nil) {
        var payload: [String: Any] = [
            "type": "workspace.create",
            "requestId": UUID().uuidString
        ]
        if !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            payload["name"] = name.trimmingCharacters(in: .whitespacesAndNewlines)
        }
        if let cwd, !cwd.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            payload["cwd"] = cwd.trimmingCharacters(in: .whitespacesAndNewlines)
        }
        sendJSON(payload)
    }

    func unreadCount(for workspaceId: String) -> Int {
        notifications.filter { $0.workspaceId == workspaceId && ($0.read ?? false) == false }.count
    }
}
