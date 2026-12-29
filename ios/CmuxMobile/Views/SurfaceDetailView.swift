import SwiftUI

enum SurfaceDisplayMode: String, CaseIterable {
    case session = "Session"
    case terminal = "终端"
}

struct SurfaceDetailView: View {
    @EnvironmentObject private var bridge: BridgeClient
    let workspace: CmuxWorkspace

    @State private var selectedSurfaceId: String = ""
    @State private var displayMode: SurfaceDisplayMode = .session
    @State private var inputText: String = ""
    @State private var submitOnSend: Bool = true
    @State private var forceSend: Bool = false
    @State private var wrapTerminalLines: Bool = true
    @State private var fontSize: Double = 12.5
    @State private var isPinnedToBottom: Bool = true
    @State private var scrollToBottomTrigger: Int = 0
    @State private var parsedBlocks: [SessionBlock] = []
    @State private var lastParsedHash: String = ""
    @State private var isWaitingResponse: Bool = false
    @State private var waitTimeoutTask: Task<Void, Never>?
    @FocusState private var isInputFocused: Bool

    private var liveWorkspace: CmuxWorkspace {
        bridge.tree.allWorkspaces.first(where: { $0.id == workspace.id }) ?? workspace
    }

    private var surfaces: [CmuxSurface] {
        liveWorkspace.allSurfaces
    }

    private var activeSurface: CmuxSurface? {
        surfaces.first(where: { $0.id == selectedSurfaceId }) ?? liveWorkspace.primarySurface
    }

    private var screenText: String {
        guard let sid = activeSurface?.id else { return "" }
        return bridge.screens[sid] ?? ""
    }

    private var screenHash: String {
        guard let sid = activeSurface?.id else { return "" }
        return bridge.screenHashes[sid] ?? ""
    }

    private let quickKeys: [(label: String, key: String)] = [
        ("Enter", "enter"),
        ("Esc", "escape"),
        ("Ctrl+C", "ctrl+c"),
        ("Tab", "tab"),
        ("↑", "up"),
        ("↓", "down"),
        ("y", "y"),
        ("n", "n"),
        ("Ctrl+D", "ctrl+d")
    ]

    var body: some View {
        VStack(spacing: 0) {
            if surfaces.count > 1 {
                surfaceSwitcherBar
                Divider()
            }

            ZStack(alignment: .bottomTrailing) {
                if displayMode == .session {
                    SessionCardListView(
                        blocks: parsedBlocks,
                        isWaitingResponse: isWaitingResponse,
                        fontSize: fontSize,
                        isPinnedToBottom: $isPinnedToBottom,
                        scrollToBottomTrigger: $scrollToBottomTrigger
                    )
                } else {
                    FastTerminalTextView(
                        text: screenText.isEmpty ? "正在同步终端内容..." : screenText,
                        fontSize: fontSize,
                        wrapLines: wrapTerminalLines,
                        isPinnedToBottom: $isPinnedToBottom,
                        scrollToBottomTrigger: $scrollToBottomTrigger
                    )
                }

                // Floating "回到底部" button when user scrolled up to read history
                if !isPinnedToBottom {
                    Button {
                        scrollToBottomTrigger += 1
                    } label: {
                        HStack(spacing: 5) {
                            Image(systemName: "arrow.down")
                                .font(.caption.bold())
                            Text(isWaitingResponse ? "有新输出" : "回到底部")
                                .font(.caption.weight(.semibold))
                        }
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .background(.ultraThinMaterial, in: Capsule())
                        .overlay(Capsule().stroke(Color.white.opacity(0.18), lineWidth: 0.8))
                        .shadow(color: .black.opacity(0.35), radius: 6, y: 3)
                    }
                    .padding(.trailing, 14)
                    .padding(.bottom, 12)
                    .transition(.scale.combined(with: .opacity))
                }
            }
            .animation(.easeInOut(duration: 0.18), value: isPinnedToBottom)

            Divider()

            quickKeyBar

            inputComposerBar
        }
        .background(Color(red: 0.06, green: 0.07, blue: 0.09))
        .navigationTitle(liveWorkspace.title.isEmpty ? liveWorkspace.ref : liveWorkspace.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .principal) {
                Picker("模式", selection: $displayMode) {
                    ForEach(SurfaceDisplayMode.allCases, id: \.self) { mode in
                        Text(mode.rawValue).tag(mode)
                    }
                }
                .pickerStyle(.segmented)
                .frame(width: 150)
            }

            ToolbarItemGroup(placement: .topBarTrailing) {
                Menu {
                    if displayMode == .terminal {
                        Toggle("终端自动换行", isOn: $wrapTerminalLines)
                    }
                    Toggle("发送时自动回车 (--submit)", isOn: $submitOnSend)
                    Toggle("强制覆盖输入 (--force)", isOn: $forceSend)

                    Divider()

                    Button("字体放大") { fontSize = min(fontSize + 1.5, 19) }
                    Button("字体缩小") { fontSize = max(fontSize - 1.5, 9.5) }

                    Divider()

                    Button("在 Mac 上聚焦此工作区") {
                        bridge.selectWorkspace(liveWorkspace.id)
                        if let sid = activeSurface?.id {
                            bridge.focusSurface(workspaceId: liveWorkspace.id, surfaceId: sid)
                        }
                    }

                    Button("复制当前屏幕内容") {
                        UIPasteboard.general.string = screenText
                        bridge.showToast("已复制到剪贴板")
                    }
                } label: {
                    Image(systemName: "ellipsis.circle")
                }
            }
        }
        .onAppear {
            if selectedSurfaceId.isEmpty, let initial = liveWorkspace.primarySurface?.id {
                selectedSurfaceId = initial
            }
            subscribeCurrentSurface()
            reparseIfNeeded(force: true)
        }
        .onChange(of: selectedSurfaceId) { _, _ in
            isPinnedToBottom = true
            subscribeCurrentSurface()
            reparseIfNeeded(force: true)
        }
        .onChange(of: screenHash) { _, _ in
            reparseIfNeeded(force: false)
            refreshStreamingIndicator()
        }
        .onDisappear {
            waitTimeoutTask?.cancel()
            bridge.unsubscribe()
        }
        .overlay(alignment: .top) {
            if let toast = bridge.toastMessage {
                Text(toast)
                    .font(.footnote.weight(.medium))
                    .padding(.horizontal, 14)
                    .padding(.vertical, 8)
                    .background(.ultraThinMaterial, in: Capsule())
                    .padding(.top, 8)
            }
        }
    }

    private var surfaceSwitcherBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(surfaces) { surface in
                    let isSelected = surface.id == activeSurface?.id
                    Button {
                        selectedSurfaceId = surface.id
                    } label: {
                        HStack(spacing: 6) {
                            Image(systemName: surface.type == "browser" ? "globe" : "terminal")
                                .font(.caption2)
                            Text(surface.title.isEmpty ? surface.ref : surface.title)
                                .font(.caption.weight(isSelected ? .semibold : .regular))
                                .lineLimit(1)
                        }
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6)
                        .background(
                            isSelected ? Color.accentColor.opacity(0.25) : Color.white.opacity(0.08),
                            in: Capsule()
                        )
                        .foregroundStyle(isSelected ? Color.accentColor : Color.secondary)
                    }
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
        }
        .background(Color(red: 0.09, green: 0.10, blue: 0.13))
    }

    private var quickKeyBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(quickKeys, id: \.key) { item in
                    Button {
                        guard let sid = activeSurface?.id else { return }
                        bridge.sendKey(
                            workspaceId: liveWorkspace.id,
                            surfaceId: sid,
                            key: item.key,
                            force: forceSend
                        )
                    } label: {
                        Text(item.label)
                            .font(.system(size: 12, weight: .medium, design: .monospaced))
                            .padding(.horizontal, 10)
                            .padding(.vertical, 6)
                            .background(Color.white.opacity(0.1), in: RoundedRectangle(cornerRadius: 7))
                            .foregroundStyle(.white)
                    }
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 6)
        }
        .background(Color(red: 0.09, green: 0.10, blue: 0.13))
    }

    private var inputComposerBar: some View {
        HStack(alignment: .bottom, spacing: 8) {
            Button {
                bridge.showToast("语音 Mic 模式将在下一版接入")
            } label: {
                Image(systemName: "mic.circle.fill")
                    .font(.system(size: 28))
                    .foregroundStyle(.secondary)
            }
            .padding(.bottom, 3)

            TextField("输入指令发送到 cmux...", text: $inputText, axis: .vertical)
                .lineLimit(1...5)
                .textFieldStyle(.plain)
                .font(.system(size: 15))
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(Color.white.opacity(0.1), in: RoundedRectangle(cornerRadius: 16))
                .focused($isInputFocused)
                .submitLabel(.send)
                .onSubmit {
                    sendCurrentInput()
                }

            Button {
                sendCurrentInput()
            } label: {
                Image(systemName: "arrow.up.circle.fill")
                    .font(.system(size: 30))
                    .foregroundStyle(canSend ? Color.accentColor : Color.gray.opacity(0.5))
            }
            .disabled(!canSend)
            .padding(.bottom, 2)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(Color(red: 0.08, green: 0.09, blue: 0.11))
    }

    private var canSend: Bool {
        !inputText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && activeSurface != nil
            && bridge.state.isConnected
    }

    private func subscribeCurrentSurface() {
        guard let sid = activeSurface?.id else { return }
        bridge.subscribe(workspaceId: liveWorkspace.id, surfaceId: sid, lines: 400)
    }

    private func reparseIfNeeded(force: Bool) {
        let currentHash = screenHash
        let raw = screenText
        if !force && !currentHash.isEmpty && currentHash == lastParsedHash {
            return
        }
        lastParsedHash = currentHash
        parsedBlocks = SessionParser.parse(raw)
    }

    private func refreshStreamingIndicator() {
        guard isWaitingResponse else { return }
        waitTimeoutTask?.cancel()
        waitTimeoutTask = Task {
            try? await Task.sleep(for: .seconds(2.2))
            guard !Task.isCancelled else { return }
            isWaitingResponse = false
        }
    }

    private func sendCurrentInput() {
        guard let sid = activeSurface?.id else { return }
        let payload = inputText
        guard !payload.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        bridge.sendText(
            workspaceId: liveWorkspace.id,
            surfaceId: sid,
            text: payload,
            submit: submitOnSend,
            force: forceSend
        )
        inputText = ""
        isWaitingResponse = true
        isPinnedToBottom = true
        scrollToBottomTrigger += 1

        waitTimeoutTask?.cancel()
        waitTimeoutTask = Task {
            try? await Task.sleep(for: .seconds(12))
            guard !Task.isCancelled else { return }
            isWaitingResponse = false
        }
    }
}
