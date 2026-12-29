import SwiftUI

struct SessionCardListView: View {
    let blocks: [SessionBlock]
    let isWaitingResponse: Bool
    let fontSize: Double
    @Binding var isPinnedToBottom: Bool
    @Binding var scrollToBottomTrigger: Int

    @State private var expandedBlockIds: Set<String> = []
    @State private var bottomVisible: Bool = true

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView(.vertical, showsIndicators: true) {
                LazyVStack(alignment: .leading, spacing: 10) {
                    if blocks.isEmpty {
                        VStack(spacing: 10) {
                            Image(systemName: "text.bubble")
                                .font(.largeTitle)
                                .foregroundStyle(.tertiary)
                            Text("正在等待终端输出...")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.top, 60)
                    } else {
                        ForEach(blocks) { block in
                            SessionBlockCard(
                                block: block,
                                fontSize: fontSize,
                                isExpanded: expandedBlockIds.contains(block.id),
                                onToggleExpand: {
                                    if expandedBlockIds.contains(block.id) {
                                        expandedBlockIds.remove(block.id)
                                    } else {
                                        expandedBlockIds.insert(block.id)
                                    }
                                }
                            )
                        }
                    }

                    if isWaitingResponse {
                        HStack(spacing: 8) {
                            ProgressView()
                                .controlSize(.small)
                            Text("Agent 处理 / 输出中…")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .background(Color.white.opacity(0.06), in: Capsule())
                        .padding(.top, 4)
                    }

                    Color.clear
                        .frame(height: 16)
                        .id("session-bottom-anchor")
                        .onAppear {
                            bottomVisible = true
                            isPinnedToBottom = true
                        }
                        .onDisappear {
                            bottomVisible = false
                            isPinnedToBottom = false
                        }
                }
                .padding(.horizontal, 12)
                .padding(.top, 10)
            }
            .simultaneousGesture(
                DragGesture(minimumDistance: 8).onChanged { value in
                    // If user drags downward (scrolling up toward history), immediately unpin
                    if value.translation.height > 12 {
                        isPinnedToBottom = false
                    }
                }
            )
            .onChange(of: blocks.last?.body) { _, _ in
                if isPinnedToBottom && bottomVisible {
                    proxy.scrollTo("session-bottom-anchor", anchor: .bottom)
                }
            }
            .onChange(of: blocks.count) { _, _ in
                if isPinnedToBottom && bottomVisible {
                    proxy.scrollTo("session-bottom-anchor", anchor: .bottom)
                }
            }
            .onChange(of: scrollToBottomTrigger) { _, _ in
                isPinnedToBottom = true
                withAnimation(.easeOut(duration: 0.2)) {
                    proxy.scrollTo("session-bottom-anchor", anchor: .bottom)
                }
            }
            .onAppear {
                proxy.scrollTo("session-bottom-anchor", anchor: .bottom)
            }
        }
    }
}

private struct SessionBlockCard: View {
    let block: SessionBlock
    let fontSize: Double
    let isExpanded: Bool
    let onToggleExpand: () -> Void

    var body: some View {
        switch block.kind {
        case .userPrompt:
            userPromptCard
        case .toolLog:
            collapsibleToolCard
        case .codeOrDiff:
            codeOrDiffCard
        case .assistantText, .statusLine:
            assistantCard
        }
    }

    private var userPromptCard: some View {
        HStack {
            Spacer(minLength: 32)
            VStack(alignment: .leading, spacing: 4) {
                Text(block.body)
                    .font(.system(size: fontSize + 1.5, weight: .regular))
                    .foregroundStyle(.white)
                    .textSelection(.enabled)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .background(
                LinearGradient(
                    colors: [Color(red: 0.16, green: 0.40, blue: 0.88), Color(red: 0.13, green: 0.32, blue: 0.74)],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                ),
                in: RoundedRectangle(cornerRadius: 16, style: .continuous)
            )
        }
    }

    private var collapsibleToolCard: some View {
        let shouldCollapse = block.lineCount > 3 && !isExpanded
        return VStack(alignment: .leading, spacing: 6) {
            Button(action: onToggleExpand) {
                HStack(spacing: 8) {
                    Image(systemName: block.isError ? "exclamationmark.triangle.fill" : (block.isSuccess ? "checkmark.circle.fill" : "wrench.and.screwdriver.fill"))
                        .font(.caption)
                        .foregroundStyle(block.isError ? .red : (block.isSuccess ? .green : .orange))

                    Text(block.title)
                        .font(.system(size: 12, weight: .medium, design: .monospaced))
                        .foregroundStyle(.primary)
                        .lineLimit(1)

                    Spacer()

                    Text("\(block.lineCount) 行")
                        .font(.caption2)
                        .foregroundStyle(.secondary)

                    if block.lineCount > 3 {
                        Image(systemName: isExpanded ? "chevron.up" : "chevron.down")
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(.secondary)
                    }
                }
            }
            .buttonStyle(.plain)

            if !shouldCollapse {
                Text(block.body)
                    .font(.system(size: max(fontSize - 1, 10), design: .monospaced))
                    .foregroundStyle(Color(white: 0.76))
                    .textSelection(.enabled)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.top, 2)
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 9)
        .background(
            Color.white.opacity(0.055),
            in: RoundedRectangle(cornerRadius: 12, style: .continuous)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .stroke(block.isError ? Color.red.opacity(0.35) : Color.white.opacity(0.08), lineWidth: 0.8)
        )
    }

    private var codeOrDiffCard: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Image(systemName: "chevron.left.forwardslash.chevron.right")
                    .font(.caption2)
                    .foregroundStyle(.cyan)
                Text(block.title)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.cyan)
                Spacer()
                Button {
                    UIPasteboard.general.string = block.body
                } label: {
                    Image(systemName: "doc.on.doc")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }

            ScrollView(.horizontal, showsIndicators: false) {
                VStack(alignment: .leading, spacing: 1) {
                    ForEach(Array(block.body.components(separatedBy: "\n").enumerated()), id: \.offset) { _, line in
                        Text(line.isEmpty ? " " : line)
                            .font(.system(size: max(fontSize - 0.5, 10), design: .monospaced))
                            .foregroundStyle(diffColor(for: line))
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
                .textSelection(.enabled)
            }
        }
        .padding(11)
        .background(Color(red: 0.08, green: 0.10, blue: 0.14), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .stroke(Color.cyan.opacity(0.2), lineWidth: 0.8)
        )
    }

    private var assistantCard: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(block.body)
                .font(.system(size: fontSize + 1.5, weight: .regular))
                .lineSpacing(4)
                .foregroundStyle(Color(white: 0.92))
                .textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, 13)
        .padding(.vertical, 11)
        .background(
            Color(red: 0.11, green: 0.12, blue: 0.15),
            in: RoundedRectangle(cornerRadius: 14, style: .continuous)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(
                    block.isError ? Color.red.opacity(0.4) : (block.isSuccess ? Color.green.opacity(0.3) : Color.white.opacity(0.06)),
                    lineWidth: 0.8
                )
        )
    }

    private func diffColor(for line: String) -> Color {
        if line.hasPrefix("+") && !line.hasPrefix("+++") {
            return Color(red: 0.42, green: 0.88, blue: 0.56)
        } else if line.hasPrefix("-") && !line.hasPrefix("---") {
            return Color(red: 1.0, green: 0.48, blue: 0.48)
        } else if line.hasPrefix("@@ ") {
            return Color.cyan
        }
        return Color(white: 0.86)
    }
}
