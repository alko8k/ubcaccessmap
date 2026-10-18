import SwiftUI
import UIKit

/*
 * Design tokens mirroring the website (apps/web/src/index.css and
 * apps/web/src/lib/ranks.ts). The contrast ratios were checked there and
 * carry over because the values are identical.
 */
enum Theme {
    static let accent = Color(hex: 0x1D4ED8)          // links, focus, selection; white on it 6.7:1
    static let accentStrong = Color(hex: 0x1E40AF)
    static let accentTint = Color(hex: 0x1D4ED8).opacity(0.09)

    static let ink = Color(hex: 0x0F172A)             // 17.9:1 on white
    static let ink2 = Color(hex: 0x3F4A5C)            // 9:1
    static let ink3 = Color(hex: 0x536071)            // 6.4:1
    static let line = Color(hex: 0xE3E8EF)
    static let lineStrong = Color(hex: 0x7A8394)      // control borders, 3:1+
    static let surface0 = Color(hex: 0xF3F5F9)
    static let surface2 = Color(hex: 0xF7F9FC)
    static let danger = Color(hex: 0xB42318)

    /// The rank ramp. Every fill is 3.7:1 against white and `rankInk` on it is 5.1:1.
    static func rankColor(_ rank: RankLetter?) -> Color {
        Color(hex: rankHex(rank))
    }

    static func rankHex(_ rank: RankLetter?) -> UInt32 {
        switch rank {
        case .S: 0x249854
        case .A: 0x62931A
        case .B: 0xA58007
        case .C: 0xD46611
        case .D: 0xE35459
        case nil: 0x7E8693
        }
    }

    static let rankInk = Color(hex: 0x14111C)

    /// Atkinson Hyperlegible Next, scaled with Dynamic Type like the system font.
    static func font(_ style: Font.TextStyle, weight: Font.Weight = .regular) -> Font {
        Font.custom("Atkinson Hyperlegible Next", size: style.baseSize, relativeTo: style)
            .weight(weight)
    }
}

extension Color {
    init(hex: UInt32) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255,
        )
    }
}

extension UIColor {
    convenience init(hex: UInt32, alpha: CGFloat = 1) {
        self.init(
            red: CGFloat((hex >> 16) & 0xFF) / 255,
            green: CGFloat((hex >> 8) & 0xFF) / 255,
            blue: CGFloat(hex & 0xFF) / 255,
            alpha: alpha,
        )
    }
}

private extension Font.TextStyle {
    /// Point sizes at the default ("Large") text size; `relativeTo:` scales
    /// them with the user's Dynamic Type setting.
    var baseSize: CGFloat {
        switch self {
        case .largeTitle: 34
        case .title: 28
        case .title2: 22
        case .title3: 20
        case .headline, .body: 17
        case .callout: 16
        case .subheadline: 15
        case .footnote: 13
        case .caption: 12
        case .caption2: 11
        default: 17
        }
    }
}
