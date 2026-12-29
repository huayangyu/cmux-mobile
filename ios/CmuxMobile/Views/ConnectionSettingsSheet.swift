import SwiftUI

struct ConnectionSettingsSheet: View {
    @EnvironmentObject private var bridge: BridgeClient
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Form {
                Section("Mac Bridge 连接") {
                    TextField("wss://your-domain.com/cmux/ws 或 ws://<LAN-IP>:8787/ws", text: $bridge.serverURLString)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .font(.system(.body, design: .monospaced))

                    SecureField("Auth Token（Bridge 启动时打印）", text: $bridge.authToken)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .font(.system(.body, design: .monospaced))
                }

                Section("快捷模板") {
                    Button {
                        bridge.serverURLString = "wss://your-domain.com/cmux/ws"
                    } label: {
                        LabeledContent("VPS 中继模板（5G / 外网）", value: "wss://...")
                            .font(.subheadline)
                    }

                    Button {
                        bridge.serverURLString = "ws://192.168.1.100:8787/ws"
                    } label: {
                        LabeledContent("局域网 / Tailscale 模板", value: "ws://...")
                            .font(.subheadline)
                    }
                }

                Section("状态") {
                    LabeledContent("连接状态", value: bridge.state.label)
                    LabeledContent("已同步工作区", value: "\(bridge.tree.allWorkspaces.count)")
                }

                Section {
                    Button {
                        bridge.connect()
                        dismiss()
                    } label: {
                        Text(bridge.state.isConnected ? "重新连接" : "立即连接")
                            .frame(maxWidth: .infinity)
                            .fontWeight(.semibold)
                    }

                    if bridge.state.isConnected {
                        Button("断开连接", role: .destructive) {
                            bridge.disconnect()
                        }
                        .frame(maxWidth: .infinity)
                    }
                }

                Section("使用说明") {
                    Text("1. 在 Mac 的 cmux 终端里运行 npm run dev 启动 Bridge。\n2. 手机与 Mac 连同一 Wi-Fi 或 Tailscale。\n3. 填入 Bridge 启动时打印的 ws://<IP>:8787/ws 和 Token 即可同步所有工作区。")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            .navigationTitle("连接设置")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("完成") {
                        dismiss()
                    }
                }
            }
        }
    }
}
