import Foundation

enum SessionBlockKind: String, Equatable {
    case userPrompt
    case assistantText
    case toolLog
    case codeOrDiff
    case statusLine
}

struct SessionBlock: Identifiable, Equatable {
    let id: String
    let kind: SessionBlockKind
    let title: String
    let body: String
    let lineCount: Int
    let isError: Bool
    let isSuccess: Bool
}

enum SessionParser {
    /// Parses raw cmux terminal screen text into structured mobile-friendly blocks.
    static func parse(_ raw: String) -> [SessionBlock] {
        let normalized = raw
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")

        var lines = normalized.components(separatedBy: "\n")

        // Trim leading and trailing blank lines
        while let first = lines.first, first.trimmingCharacters(in: .whitespaces).isEmpty {
            lines.removeFirst()
        }
        while let last = lines.last, last.trimmingCharacters(in: .whitespaces).isEmpty {
            lines.removeLast()
        }

        guard !lines.isEmpty else { return [] }

        var blocks: [SessionBlock] = []
        var currentKind: SessionBlockKind?
        var currentTitle: String = ""
        var currentLines: [String] = []
        var inFencedCode = false

        func flush() {
            guard let kind = currentKind else { return }
            var cleaned = currentLines
            while let f = cleaned.first, f.trimmingCharacters(in: .whitespaces).isEmpty { cleaned.removeFirst() }
            while let l = cleaned.last, l.trimmingCharacters(in: .whitespaces).isEmpty { cleaned.removeLast() }
            guard !cleaned.isEmpty else {
                currentKind = nil
                currentTitle = ""
                currentLines = []
                return
            }

            let body = cleaned.joined(separator: "\n")
            let lower = body.lowercased()
            let isErr = lower.contains("error:") || lower.contains("failed") || lower.contains("exception") || body.contains("✗") || body.contains("❌")
            let isOk = !isErr && (body.contains("✓") || body.contains("✔") || body.contains("✅") || lower.contains("passed") || lower.contains("succeeded"))

            let index = blocks.count
            let title = currentTitle.isEmpty ? defaultTitle(for: kind, firstLine: cleaned[0], lineCount: cleaned.count) : currentTitle
            blocks.append(
                SessionBlock(
                    id: "\(index)-\(kind.rawValue)",
                    kind: kind,
                    title: title,
                    body: body,
                    lineCount: cleaned.count,
                    isError: isErr,
                    isSuccess: isOk
                )
            )
            currentKind = nil
            currentTitle = ""
            currentLines = []
        }

        for rawLine in lines {
            let trimmed = rawLine.trimmingCharacters(in: .whitespaces)

            // Skip pure horizontal box borders / dividers to reduce mobile noise
            if isPureBorderLine(trimmed) {
                continue
            }

            // Handle fenced code blocks ```
            if trimmed.hasPrefix("```") {
                if !inFencedCode {
                    flush()
                    inFencedCode = true
                    currentKind = .codeOrDiff
                    let lang = String(trimmed.dropFirst(3)).trimmingCharacters(in: .whitespaces)
                    currentTitle = lang.isEmpty ? "代码" : lang
                } else {
                    inFencedCode = false
                    flush()
                }
                continue
            }

            if inFencedCode {
                currentLines.append(rawLine)
                continue
            }

            // Classify line
            if isUserPromptLine(trimmed) {
                flush()
                let promptText = stripPromptPrefix(trimmed)
                if !promptText.isEmpty {
                    currentKind = .userPrompt
                    currentTitle = "输入"
                    currentLines.append(promptText)
                    flush()
                }
                continue
            }

            if isToolHeaderLine(trimmed) {
                flush()
                currentKind = .toolLog
                currentTitle = cleanToolTitle(trimmed)
                currentLines.append(trimmed)
                continue
            }

            if isDiffLine(rawLine) {
                if currentKind != .codeOrDiff {
                    flush()
                    currentKind = .codeOrDiff
                    currentTitle = "Diff"
                }
                currentLines.append(rawLine)
                continue
            }

            if isToolOutputContinuation(rawLine, currentKind: currentKind) {
                currentLines.append(rawLine)
                continue
            }

            if isAssistantMarkerLine(trimmed) {
                flush()
                currentKind = .assistantText
                currentTitle = "回复"
                currentLines.append(stripAssistantMarker(trimmed))
                continue
            }

            if trimmed.isEmpty {
                // Keep single blank line inside assistant/tool blocks, avoid excessive blanks
                if currentKind != nil, let last = currentLines.last, !last.trimmingCharacters(in: .whitespaces).isEmpty {
                    currentLines.append("")
                }
                continue
            }

            // Default: append to current block or start an assistantText block
            if currentKind == nil {
                currentKind = .assistantText
                currentTitle = "输出"
            } else if currentKind == .codeOrDiff && !isDiffLine(rawLine) {
                flush()
                currentKind = .assistantText
                currentTitle = "输出"
            }
            currentLines.append(rawLine)
        }

        flush()

        // Collapse very long pure output blocks into toolLog if > 25 lines and looks like logs
        return blocks.enumerated().map { idx, block in
            if block.kind == .assistantText && block.lineCount >= 24 && looksLikeRawLog(block.body) {
                return SessionBlock(
                    id: "\(idx)-toolLog",
                    kind: .toolLog,
                    title: "终端日志 · \(block.lineCount) 行",
                    body: block.body,
                    lineCount: block.lineCount,
                    isError: block.isError,
                    isSuccess: block.isSuccess
                )
            }
            return block
        }
    }

    private static func defaultTitle(for kind: SessionBlockKind, firstLine: String, lineCount: Int) -> String {
        switch kind {
        case .userPrompt: return "输入"
        case .assistantText: return "回复"
        case .toolLog: return "命令/工具 · \(lineCount) 行"
        case .codeOrDiff: return "代码 / Diff"
        case .statusLine: return "状态"
        }
    }

    private static func isPureBorderLine(_ trimmed: String) -> Bool {
        guard !trimmed.isEmpty else { return false }
        let borderChars = CharacterSet(charactersIn: "─━═╭╮╰╯┌┐└┘├┤┬┴┼│┃╌╍┄┅┈┉ ")
        return trimmed.unicodeScalars.allSatisfy { borderChars.contains($0) }
    }

    private static func isUserPromptLine(_ trimmed: String) -> Bool {
        // Claude Code / Codex / agy / shell prompt markers
        if trimmed.hasPrefix("❯ ") || trimmed.hasPrefix("› ") || trimmed.hasPrefix("➜ ") {
            return true
        }
        if trimmed.hasPrefix("> ") && trimmed.count > 2 && !trimmed.hasPrefix(">>") {
            return true
        }
        // Standard shell prompt like `user@host dir % cmd` or `$ cmd`
        if trimmed.hasPrefix("$ ") && trimmed.count > 2 {
            return true
        }
        if let range = trimmed.range(of: " % "), trimmed.distance(from: trimmed.startIndex, to: range.lowerBound) < 48 {
            return true
        }
        return false
    }

    private static func stripPromptPrefix(_ trimmed: String) -> String {
        for prefix in ["❯ ", "› ", "➜ ", "> ", "$ "] {
            if trimmed.hasPrefix(prefix) {
                return String(trimmed.dropFirst(prefix.count)).trimmingCharacters(in: .whitespaces)
            }
        }
        if let range = trimmed.range(of: " % ") {
            return String(trimmed[range.upperBound...]).trimmingCharacters(in: .whitespaces)
        }
        return trimmed
    }

    private static func isToolHeaderLine(_ trimmed: String) -> Bool {
        let prefixes = [
            "● Bash(", "● Read(", "● Edit(", "● Write(", "● Search(", "● Glob(", "● Grep(", "● Task(",
            "⏺ Bash(", "⏺ Read(", "⏺ Edit(", "⏺ Write(", "⏺ Search(",
            "• Ran ", "• Edited ", "• Read ", "• Explored ", "• Searched ",
            "▸ ", "⚙ ", "🔧 ", "Command exited with code"
        ]
        return prefixes.contains { trimmed.hasPrefix($0) }
    }

    private static func cleanToolTitle(_ trimmed: String) -> String {
        let stripped = trimmed
            .replacingOccurrences(of: "^[●⏺•▸⚙🔧]\\s*", with: "", options: .regularExpression)
        if stripped.count > 42 {
            return String(stripped.prefix(42)) + "…"
        }
        return stripped
    }

    private static func isToolOutputContinuation(_ rawLine: String, currentKind: SessionBlockKind?) -> Bool {
        guard currentKind == .toolLog else { return false }
        let trimmed = rawLine.trimmingCharacters(in: .whitespaces)
        if trimmed.hasPrefix("⎿") || trimmed.hasPrefix("└") || trimmed.hasPrefix("├") || trimmed.hasPrefix("│") {
            return true
        }
        if rawLine.hasPrefix("  ") || rawLine.hasPrefix("\t") {
            return true
        }
        return false
    }

    private static func isAssistantMarkerLine(_ trimmed: String) -> Bool {
        (trimmed.hasPrefix("● ") || trimmed.hasPrefix("⏺ ") || trimmed.hasPrefix("• ")) && !isToolHeaderLine(trimmed)
    }

    private static func stripAssistantMarker(_ trimmed: String) -> String {
        trimmed.replacingOccurrences(of: "^[●⏺•]\\s*", with: "", options: .regularExpression)
    }

    private static func isDiffLine(_ rawLine: String) -> Bool {
        rawLine.hasPrefix("@@ ") || rawLine.hasPrefix("diff --git ") || rawLine.hasPrefix("+++ ") || rawLine.hasPrefix("--- ")
            || (rawLine.hasPrefix("+") && !rawLine.hasPrefix("+++"))
            || (rawLine.hasPrefix("-") && !rawLine.hasPrefix("---") && !rawLine.hasPrefix("- "))
    }

    private static func looksLikeRawLog(_ body: String) -> Bool {
        let lines = body.components(separatedBy: "\n")
        let logLikeCount = lines.filter { line in
            let t = line.trimmingCharacters(in: .whitespaces)
            return t.hasPrefix("[") || t.hasPrefix("at ") || t.contains("0x") || t.contains("INFO") || t.contains("WARN") || t.contains("ERROR") || t.contains("/Users/") || t.hasPrefix("│")
        }.count
        return Double(logLikeCount) / Double(max(lines.count, 1)) > 0.3
    }
}
