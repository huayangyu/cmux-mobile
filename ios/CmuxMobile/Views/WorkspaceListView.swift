import SwiftUI

struct WorkspaceListView: View {
    @EnvironmentObject private var bridge: BridgeClient
    @State private var searchText = ""
    @State private var showingSettings = false
    @State private var showingNewWorkspace = false
    @State private var newWorkspaceName = ""
    @State private var newWorkspaceCwd = ""

    private var filteredWorkspaces: [CmuxWorkspace] {
        let all = bridge.tree.allWorkspaces
        let q = searchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return all }
        return all.filter { ws in
            ws.title.lowercased().contains(q)
                || ws.allSurfaces.contains { $0.title.lowercased().contains(q) }
        }
    }

    var body: some View {
        NavigationStack {
            List {
                connectionStatusSection

                if filteredWorkspaces.isEmpty {
                    ContentUnavailableView(
                        bridge.state.isConnected ? "没有匹配的工作区" : "未连接到 Mac cmux",
                        systemImage: bridge.state.isConnected ? "terminal" : "wifi.slash",
                        description: Text(
                            bridge.state.isConnected
                                ? "下拉刷新，或点击右上角新建工作区。"
                                : "请先在 Mac 上启动 cmux-mobile-bridge，再点击右上角配置地址和 Token。"
                        )
                    )
                    .listRowBackground(Color.clear)
                } else {
                    Section("Workspaces (\(filteredWorkspaces.count))") {
                        ForEach(filteredWorkspaces) { ws in
                            NavigationLink(value: ws) {
                                WorkspaceRow(
                                    workspace: ws,
                                    unreadCount: bridge.unreadCount(for: ws.id)
                                )
                            }
                        }
                    }
                }
            }
            .listStyle(.insetGrouped)
            .navigationTitle("cmux")
            .searchable(text: $searchText, prompt: "搜索工作区或终端标题")
            .refreshable {
                bridge.refreshTree()
            }
            .navigationDestination(for: CmuxWorkspace.self) { ws in
                SurfaceDetailView(workspace: ws)
            }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button {
                        showingSettings = true
                    } label: {
                        Image(systemName: "gearshape")
                    }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showingNewWorkspace = true
                    } label: {
                        Image(systemName: "plus")
                    }
                    .disabled(!bridge.state.isConnected)
                }
            }
            .sheet(isPresented: $showingSettings) {
                ConnectionSettingsSheet()
                    .environmentObject(bridge)
            }
            .alert("新建 Workspace", isPresented: $showingNewWorkspace) {
                TextField("名称（可选）", text: $newWorkspaceName)
                TextField("工作目录路径（可选，如 ~/HYY）", text: $newWorkspaceCwd)
                Button("取消", role: .cancel) {
                    newWorkspaceName = ""
                    newWorkspaceCwd = ""
                }
                Button("创建") {
                    bridge.createWorkspace(name: newWorkspaceName, cwd: newWorkspaceCwd)
                    newWorkspaceName = ""
                    newWorkspaceCwd = ""
                }
            }
            .overlay(alignment: .bottom) {
                if let toast = bridge.toastMessage {
                    Text(toast)
                        .font(.footnote.weight(.medium))
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .background(.ultraThinMaterial, in: Capsule())
                        .padding(.bottom, 16)
                        .transition(.move(edge: .bottom).combined(with: .opacity))
                }
            }
            .animation(.easeInOut(duration: 0.2), value: bridge.toastMessage)
        }
    }

    private var connectionStatusSection: some View {
        Section {
            Button {
                showingSettings = true
            } label: {
                HStack(spacing: 10) {
                    Circle()
                        .fill(statusColor)
                        .frame(width: 10, height: 10)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(bridge.state.label)
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(.primary)
                        Text(bridge.serverURLString)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                    }
                    Spacer()
                    if !bridge.state.isConnected {
                        Text("配置")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(.tint)
                    }
                }
            }
        }
    }

    private var statusColor: Color {
        switch bridge.state {
        case .connected: return .green
        case .connecting: return .orange
        case .disconnected: return .gray
        case .failed: return .red
        }
    }
}

private struct WorkspaceRow: View {
    let workspace: CmuxWorkspace
    let unreadCount: Int

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: workspace.active ? "terminal.fill" : "terminal")
                .font(.title3)
                .foregroundStyle(workspace.active ? Color.green : Color.secondary)
                .frame(width: 26)

            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 6) {
                    Text(workspace.title.isEmpty ? workspace.ref : workspace.title)
                        .font(.headline)
                        .lineLimit(1)
                    if workspace.pinned == true {
                        Image(systemName: "pin.fill")
                            .font(.caption2)
                            .foregroundStyle(.orange)
                    }
                    if workspace.active {
                        Text("活跃")
                            .font(.caption2.weight(.semibold))
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2)
                            .background(Color.green.opacity(0.2), in: Capsule())
                            .foregroundStyle(.green)
                    }
                }

                if let primary = workspace.primarySurface {
                    Text(primary.title)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }

                Text("\(workspace.panes.count) 窗格 · \(workspace.allSurfaces.count) 终端")
                    .font(.caption2)
                    .foregroundStyle(.tertiary)
            }

            Spacer()

            if unreadCount > 0 {
                Text("\(unreadCount)")
                    .font(.caption2.bold())
                    .foregroundStyle(.white)
                    .padding(.horizontal, 7)
                    .padding(.vertical, 3)
                    .background(Color.red, in: Capsule())
            }
        }
        .padding(.vertical, 2)
    }
}
