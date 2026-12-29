import SwiftUI
import UIKit

/// High-performance UIKit UITextView wrapper for smooth terminal scrolling with syntax coloring
/// and smart auto-scroll that NEVER fights the user's manual scrolling.
struct FastTerminalTextView: UIViewRepresentable {
    let text: String
    let fontSize: CGFloat
    let wrapLines: Bool
    @Binding var isPinnedToBottom: Bool
    @Binding var scrollToBottomTrigger: Int

    func makeCoordinator() -> Coordinator {
        Coordinator(isPinnedToBottom: $isPinnedToBottom)
    }

    func makeUIView(context: Context) -> UITextView {
        let tv = UITextView()
        tv.isEditable = false
        tv.isSelectable = true
        tv.alwaysBounceVertical = true
        tv.backgroundColor = UIColor(red: 0.06, green: 0.07, blue: 0.09, alpha: 1.0)
        tv.textContainerInset = UIEdgeInsets(top: 10, left: 10, bottom: 24, right: 10)
        tv.indicatorStyle = .white
        tv.delegate = context.coordinator
        tv.layoutManager.allowsNonContiguousLayout = true
        return tv
    }

    func updateUIView(_ tv: UITextView, context: Context) {
        let coordinator = context.coordinator

        // Line wrap mode
        if coordinator.lastWrapLines != wrapLines {
            coordinator.lastWrapLines = wrapLines
            tv.textContainer.widthTracksTextView = wrapLines
            tv.textContainer.size = CGSize(
                width: wrapLines ? tv.bounds.width : 10_000,
                height: .greatestFiniteMagnitude
            )
            tv.alwaysBounceHorizontal = !wrapLines
        }

        // Only rebuild attributed text when content or fontSize actually changes
        if coordinator.lastText != text || coordinator.lastFontSize != fontSize {
            let prevOffset = tv.contentOffset
            let wasPinned = coordinator.isPinned

            coordinator.lastText = text
            coordinator.lastFontSize = fontSize
            coordinator.isUpdatingProgrammatically = true

            tv.attributedText = Self.buildAttributedText(text, fontSize: fontSize)

            if wasPinned {
                scrollToBottom(tv, animated: false)
            } else {
                // Keep exact scroll position so user reading history is NEVER interrupted
                let maxY = max(0, tv.contentSize.height - tv.bounds.height + tv.contentInset.bottom)
                tv.setContentOffset(CGPoint(x: prevOffset.x, y: min(prevOffset.y, maxY)), animated: false)
            }

            coordinator.isUpdatingProgrammatically = false
        }

        // Explicit user tap on "回到底部" button
        if coordinator.lastTrigger != scrollToBottomTrigger {
            coordinator.lastTrigger = scrollToBottomTrigger
            coordinator.isPinned = true
            scrollToBottom(tv, animated: true)
        }
    }

    private func scrollToBottom(_ tv: UITextView, animated: Bool) {
        tv.layoutIfNeeded()
        let contentHeight = tv.contentSize.height
        let visibleHeight = tv.bounds.height
        let targetY = max(-tv.contentInset.top, contentHeight - visibleHeight + tv.contentInset.bottom)
        tv.setContentOffset(CGPoint(x: 0, y: targetY), animated: animated)
    }

    private static func buildAttributedText(_ raw: String, fontSize: CGFloat) -> NSAttributedString {
        let result = NSMutableAttributedString()
        let font = UIFont.monospacedSystemFont(ofSize: fontSize, weight: .regular)
        let boldFont = UIFont.monospacedSystemFont(ofSize: fontSize, weight: .semibold)
        let paragraph = NSMutableParagraphStyle()
        paragraph.lineSpacing = 2.5

        let defaultColor = UIColor(white: 0.90, alpha: 1.0)
        let dimColor = UIColor(white: 0.45, alpha: 1.0)
        let promptColor = UIColor(red: 0.42, green: 0.76, blue: 1.0, alpha: 1.0)
        let greenColor = UIColor(red: 0.42, green: 0.86, blue: 0.56, alpha: 1.0)
        let redColor = UIColor(red: 1.0, green: 0.46, blue: 0.46, alpha: 1.0)
        let cyanColor = UIColor(red: 0.45, green: 0.85, blue: 0.92, alpha: 1.0)
        let amberColor = UIColor(red: 0.98, green: 0.78, blue: 0.38, alpha: 1.0)

        let lines = raw.components(separatedBy: "\n")
        for (idx, line) in lines.enumerated() {
            let trimmed = line.trimmingCharacters(in: .whitespaces)
            var color = defaultColor
            var lineFont = font

            if trimmed.hasPrefix("❯") || trimmed.hasPrefix("›") || trimmed.hasPrefix("$ ") || trimmed.hasPrefix("➜") {
                color = promptColor
                lineFont = boldFont
            } else if line.hasPrefix("+") && !line.hasPrefix("+++") {
                color = greenColor
            } else if line.hasPrefix("-") && !line.hasPrefix("---") && !line.hasPrefix("- ") {
                color = redColor
            } else if line.hasPrefix("@@ ") || line.hasPrefix("diff --git") {
                color = cyanColor
                lineFont = boldFont
            } else if trimmed.contains("ERROR") || trimmed.contains("Error:") || trimmed.contains("FAIL") || trimmed.contains("✗") || trimmed.contains("❌") {
                color = redColor
            } else if trimmed.contains("✓") || trimmed.contains("✔") || trimmed.contains("✅") || trimmed.contains("PASS") {
                color = greenColor
            } else if trimmed.hasPrefix("● ") || trimmed.hasPrefix("⏺ ") {
                color = amberColor
                lineFont = boldFont
            } else if trimmed.hasPrefix("╭") || trimmed.hasPrefix("╰") || trimmed.hasPrefix("─") {
                color = dimColor
            }

            let suffix = idx == lines.count - 1 ? "" : "\n"
            result.append(NSAttributedString(string: line + suffix, attributes: [
                .font: lineFont,
                .foregroundColor: color,
                .paragraphStyle: paragraph
            ]))
        }
        return result
    }

    final class Coordinator: NSObject, UITextViewDelegate {
        @Binding var isPinnedToBottom: Bool
        var isPinned: Bool = true
        var lastText: String = ""
        var lastFontSize: CGFloat = 0
        var lastWrapLines: Bool?
        var lastTrigger: Int = 0
        var isUpdatingProgrammatically: Bool = false

        init(isPinnedToBottom: Binding<Bool>) {
            _isPinnedToBottom = isPinnedToBottom
        }

        func scrollViewWillBeginDragging(_ scrollView: UIScrollView) {
            // Immediately release auto-scroll lock as soon as user touches to scroll
            updatePinnedState(scrollView)
        }

        func scrollViewDidScroll(_ scrollView: UIScrollView) {
            guard !isUpdatingProgrammatically else { return }
            updatePinnedState(scrollView)
        }

        private func updatePinnedState(_ scrollView: UIScrollView) {
            let distanceFromBottom = scrollView.contentSize.height - (scrollView.contentOffset.y + scrollView.bounds.height)
            let nearBottom = distanceFromBottom < 48
            if nearBottom != isPinned {
                isPinned = nearBottom
                DispatchQueue.main.async {
                    self.isPinnedToBottom = nearBottom
                }
            }
        }
    }
}
