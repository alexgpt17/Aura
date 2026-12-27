import Foundation

/// Shared theme definitions for the Focus Filter Extension.
/// The list is generated from src/constants/presetThemes.js (the app's
/// PRESET_THEMES) by tools/gen-presets-swift.js; a unit test fails if it differs.
/// The extension runs independently of React Native, so it needs its own copy.
struct AuraPresetDefinitions {

    struct SafariTheme {
        let background: String
        let text: String
        let link: String
        let backgroundType: String?
        let backgroundGradient: String?
        /// Optional: a visited link's color and secondary text (Session 24).
        let visited: String?
        let muted: String?

        init(background: String, text: String, link: String, visited: String? = nil, muted: String? = nil, backgroundType: String? = nil, backgroundGradient: String? = nil) {
            self.background = background
            self.text = text
            self.link = link
            self.visited = visited
            self.muted = muted
            self.backgroundType = backgroundType
            self.backgroundGradient = backgroundGradient
        }
    }

    struct ThemeDefinition {
        let id: String
        let name: String
        let theme: SafariTheme
    }

    // MARK: - Built-in Themes (generated from src/constants/presetThemes.js)

    // BEGIN GENERATED PRESETS (tools/gen-presets-swift.js; edit src/constants/presetThemes.js)
    static let themes: [ThemeDefinition] = [
        ThemeDefinition(id: "light", name: "Light Mode", theme: SafariTheme(background: "#FFFFFF", text: "#1F1F1F", link: "#1A0DAB", visited: "#681DA8", muted: "#4D5156")),
        ThemeDefinition(id: "dark", name: "Dark Mode", theme: SafariTheme(background: "#1F1F1F", text: "#E3E3E3", link: "#99C3FF", visited: "#C58AF9", muted: "#C4C7C5")),
        ThemeDefinition(id: "dim", name: "Dim", theme: SafariTheme(background: "#2A2C30", text: "#E2E4E8", link: "#8AB4F8")),
        ThemeDefinition(id: "true-black", name: "True Black", theme: SafariTheme(background: "#000000", text: "#E3E3E3", link: "#99C3FF", visited: "#C58AF9", muted: "#C4C7C5")),
        ThemeDefinition(id: "high-contrast-dark", name: "High Contrast Dark", theme: SafariTheme(background: "#000000", text: "#FFFFFF", link: "#FFE066", visited: "#FFB3FF", muted: "#E6E6E6")),
        ThemeDefinition(id: "high-contrast-light", name: "High Contrast Light", theme: SafariTheme(background: "#FFFFFF", text: "#000000", link: "#0000EE", visited: "#551A8B", muted: "#262626")),
        ThemeDefinition(id: "soft-light", name: "Soft Light", theme: SafariTheme(background: "#ECEDEF", text: "#222326", link: "#2F5DB8")),
        ThemeDefinition(id: "warm-dark", name: "Warm Dark", theme: SafariTheme(background: "#1E1B18", text: "#EDE6DD", link: "#E3A86B")),
        ThemeDefinition(id: "cool-dark", name: "Cool Dark", theme: SafariTheme(background: "#171C24", text: "#E4EAF1", link: "#6CB0FF")),
        ThemeDefinition(id: "graphite", name: "Graphite", theme: SafariTheme(background: "#232323", text: "#E0E0E0", link: "#9AC1FF")),
        ThemeDefinition(id: "slate", name: "Slate", theme: SafariTheme(background: "#222831", text: "#E2E6EC", link: "#7CC4FA")),
        ThemeDefinition(id: "warm-light", name: "Warm Light", theme: SafariTheme(background: "#FBF8F3", text: "#2B2520", link: "#9A3E1C")),
        ThemeDefinition(id: "cool-light", name: "Cool Light", theme: SafariTheme(background: "#F4F7FB", text: "#1A2230", link: "#1458C8")),
        ThemeDefinition(id: "black", name: "Black", theme: SafariTheme(background: "#000000", text: "#FFFFFF", link: "#0A84FF")),
        ThemeDefinition(id: "gray", name: "Gray", theme: SafariTheme(background: "#3A3A3C", text: "#F2F2F7", link: "#64D2FF")),
        ThemeDefinition(id: "sepia", name: "Sepia", theme: SafariTheme(background: "#F1EADF", text: "#4A3F35", link: "#006A71", muted: "#6B5D4F")),
        ThemeDefinition(id: "green", name: "Green", theme: SafariTheme(background: "#0B3D0B", text: "#D4F5D4", link: "#30D158")),
        ThemeDefinition(id: "red", name: "Red", theme: SafariTheme(background: "#3B0A0A", text: "#FFE5E5", link: "#FF453A")),
        ThemeDefinition(id: "orange", name: "Orange", theme: SafariTheme(background: "#3B1D05", text: "#FFE8D1", link: "#FF9F0A")),
        ThemeDefinition(id: "yellow", name: "Yellow", theme: SafariTheme(background: "#2C2500", text: "#FFF6C2", link: "#E8B800")),
        ThemeDefinition(id: "blue", name: "Blue", theme: SafariTheme(background: "#001F3F", text: "#D6EBFF", link: "#4FC3F7")),
        ThemeDefinition(id: "purple", name: "Purple", theme: SafariTheme(background: "#1C0A2E", text: "#F0E6FF", link: "#BF5AF2")),
        ThemeDefinition(id: "pink", name: "Pink", theme: SafariTheme(background: "#2E0A1C", text: "#FFE5F0", link: "#FF375F")),
        ThemeDefinition(id: "teal", name: "Teal", theme: SafariTheme(background: "#003333", text: "#D4FFFA", link: "#64D2FF")),
        ThemeDefinition(id: "monochrome", name: "Monochrome", theme: SafariTheme(background: "#000000", text: "#FFFFFF", link: "#007AFF")),
        ThemeDefinition(id: "navy", name: "Navy", theme: SafariTheme(background: "#0F1A2E", text: "#DDE6F5", link: "#7FB2FF")),
        ThemeDefinition(id: "indigo", name: "Indigo", theme: SafariTheme(background: "#15163A", text: "#E3E4FF", link: "#9EA8FF")),
        ThemeDefinition(id: "plum", name: "Plum", theme: SafariTheme(background: "#2A1630", text: "#F3E4F7", link: "#E39CF5")),
        ThemeDefinition(id: "olive", name: "Olive", theme: SafariTheme(background: "#262A14", text: "#EDEFD8", link: "#C5D86D")),
        ThemeDefinition(id: "mint", name: "Mint", theme: SafariTheme(background: "#EAF7F1", text: "#123227", link: "#0B6E4F", muted: "#3A5A4E")),
        ThemeDefinition(id: "sky", name: "Sky", theme: SafariTheme(background: "#EAF3FC", text: "#10233A", link: "#0B5CAD")),
        ThemeDefinition(id: "blush", name: "Blush", theme: SafariTheme(background: "#FCEEF0", text: "#3A1820", link: "#B3264E")),
        ThemeDefinition(id: "butter", name: "Butter", theme: SafariTheme(background: "#FDF8E1", text: "#2E2A12", link: "#7A5A00")),
        ThemeDefinition(id: "forest", name: "Forest", theme: SafariTheme(background: "#1A3D1A", text: "#C8E6C9", link: "#6FBF73")),
        ThemeDefinition(id: "ocean", name: "Ocean", theme: SafariTheme(background: "#001F3F", text: "#B3D9FF", link: "#4DA6FF")),
        ThemeDefinition(id: "sunset", name: "Sunset", theme: SafariTheme(background: "#2A1030", text: "#FFE4C4", link: "#FF8C42")),
        ThemeDefinition(id: "meadow", name: "Meadow", theme: SafariTheme(background: "#1E3A1E", text: "#E8F5E9", link: "#A5D6A7")),
        ThemeDefinition(id: "desert", name: "Desert", theme: SafariTheme(background: "#3E2A14", text: "#F5E6D3", link: "#E8A87C")),
        ThemeDefinition(id: "aurora", name: "Aurora", theme: SafariTheme(background: "#0B1A2A", text: "#E0FFF8", link: "#5EF0C0")),
        ThemeDefinition(id: "coral", name: "Coral", theme: SafariTheme(background: "#3A1520", text: "#FFE8E0", link: "#FF6F61")),
        ThemeDefinition(id: "moss", name: "Moss", theme: SafariTheme(background: "#1A2E1A", text: "#DCE8C8", link: "#8BC34A")),
        ThemeDefinition(id: "pine", name: "Pine", theme: SafariTheme(background: "#0F2A22", text: "#DCEFE6", link: "#5FC99A")),
        ThemeDefinition(id: "deep-sea", name: "Deep Sea", theme: SafariTheme(background: "#04202B", text: "#D3EEF5", link: "#3FC1D9")),
        ThemeDefinition(id: "autumn", name: "Autumn", theme: SafariTheme(background: "#2B160C", text: "#F6E3D3", link: "#F29E5A")),
        ThemeDefinition(id: "stone", name: "Stone", theme: SafariTheme(background: "#2B2926", text: "#E8E4DE", link: "#C9B48A")),
        ThemeDefinition(id: "sand", name: "Sand", theme: SafariTheme(background: "#F3EBDD", text: "#3A2E20", link: "#8A4B12", muted: "#5E4E3C")),
        ThemeDefinition(id: "midnight", name: "Midnight", theme: SafariTheme(background: "#0A0E27", text: "#E8E6FF", link: "#6C5CE7")),
        ThemeDefinition(id: "chroma", name: "Chroma", theme: SafariTheme(background: "#1A1A2E", text: "#F0F0F0", link: "#FF6B6B")),
        ThemeDefinition(id: "espresso", name: "Espresso", theme: SafariTheme(background: "#1A120C", text: "#F0E6DA", link: "#D4A574")),
        ThemeDefinition(id: "lavender", name: "Lavender", theme: SafariTheme(background: "#1E1630", text: "#F3EEFF", link: "#C9B6FF")),
        ThemeDefinition(id: "ice", name: "Ice", theme: SafariTheme(background: "#0E1A22", text: "#E8F4FA", link: "#7FDBFF")),
        ThemeDefinition(id: "paper", name: "Paper", theme: SafariTheme(background: "#FAF7F2", text: "#2C2C2C", link: "#1A5F7A", muted: "#5E5B57")),
        ThemeDefinition(id: "nord", name: "Polar", theme: SafariTheme(background: "#2E3440", text: "#ECEFF4", link: "#88C0D0")),
        ThemeDefinition(id: "dracula", name: "Nightshade", theme: SafariTheme(background: "#282A36", text: "#F8F8F2", link: "#BD93F9")),
        ThemeDefinition(id: "rose", name: "Rose", theme: SafariTheme(background: "#2A1218", text: "#FFE8EE", link: "#FF85A1")),
        ThemeDefinition(id: "dusk", name: "Dusk", theme: SafariTheme(background: "#1F1A2B", text: "#EAE4F5", link: "#F0A6CA")),
        ThemeDefinition(id: "night-sky", name: "Night Sky", theme: SafariTheme(background: "#0B1020", text: "#DDE3F3", link: "#8FB8FF")),
        ThemeDefinition(id: "ember", name: "Ember", theme: SafariTheme(background: "#1F0F0B", text: "#F5E1D8", link: "#FF8A65")),
        ThemeDefinition(id: "parchment", name: "Parchment", theme: SafariTheme(background: "#F4ECD8", text: "#3B2F1E", link: "#7A3E00", muted: "#5E4E38")),
    ]
    // END GENERATED PRESETS

    // MARK: - Lookup Methods

    /// Find a theme by its ID (exact match)
    static func getTheme(byID id: String) -> ThemeDefinition? {
        // First check built-in themes
        if let theme = themes.first(where: { $0.id == id }) {
            return theme
        }
        // Then check custom themes from App Group storage
        return getCustomTheme(byID: id)
    }

    /// Find a theme by name (case-insensitive)
    static func getTheme(byName name: String) -> ThemeDefinition? {
        let lowered = name.lowercased()
        if let theme = themes.first(where: { $0.name.lowercased() == lowered || $0.id.lowercased() == lowered }) {
            return theme
        }
        return getCustomTheme(byName: name)
    }

    /// Load a custom theme from App Group storage by ID
    private static func getCustomTheme(byID id: String) -> ThemeDefinition? {
        guard let customThemes = loadCustomThemes() else { return nil }
        return customThemes.first(where: { $0.id == id })
    }

    private static func getCustomTheme(byName name: String) -> ThemeDefinition? {
        guard let customThemes = loadCustomThemes() else { return nil }
        let lowered = name.lowercased()
        return customThemes.first(where: { $0.name.lowercased() == lowered })
    }

    /// Load custom themes from App Group storage
    private static func loadCustomThemes() -> [ThemeDefinition]? {
        let appGroupID = "group.com.alexmartens.tint"
        let themeDataKey = "tintThemeData"

        guard let defaults = UserDefaults(suiteName: appGroupID) else { return nil }
        defaults.synchronize()

        var themeData: [String: Any]?
        if let dict = defaults.dictionary(forKey: themeDataKey) {
            themeData = dict
        } else if let jsonString = defaults.string(forKey: themeDataKey),
                  let jsonData = jsonString.data(using: .utf8),
                  let parsed = try? JSONSerialization.jsonObject(with: jsonData) as? [String: Any] {
            themeData = parsed
        }

        guard let data = themeData,
              let customThemesArray = data["customThemes"] as? [[String: Any]] else {
            return nil
        }

        return customThemesArray.compactMap { dict -> ThemeDefinition? in
            guard let id = dict["id"] as? String,
                  let name = dict["name"] as? String,
                  let bg = dict["background"] as? String,
                  let text = dict["text"] as? String,
                  let link = dict["link"] as? String else {
                return nil
            }

            return ThemeDefinition(
                id: id,
                name: name,
                theme: SafariTheme(
                    background: bg,
                    text: text,
                    link: link,
                    visited: dict["visited"] as? String,
                    muted: dict["muted"] as? String,
                    backgroundType: dict["backgroundType"] as? String,
                    backgroundGradient: dict["backgroundGradient"] as? String
                )
            )
        }
    }
}
