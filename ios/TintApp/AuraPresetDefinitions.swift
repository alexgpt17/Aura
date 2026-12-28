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
        ThemeDefinition(id: "dark", name: "Dark Mode", theme: SafariTheme(background: "#1F1F1F", text: "#E3E3E3", link: "#99C3FF", visited: "#C58AF9", muted: "#C4C7C5")),
        ThemeDefinition(id: "dim", name: "Dim", theme: SafariTheme(background: "#2A2C30", text: "#E2E4E8", link: "#8AB4F8")),
        ThemeDefinition(id: "true-black", name: "True Black", theme: SafariTheme(background: "#000000", text: "#E3E3E3", link: "#99C3FF", visited: "#C58AF9", muted: "#C4C7C5")),
        ThemeDefinition(id: "light", name: "Light Mode", theme: SafariTheme(background: "#FFFFFF", text: "#1F1F1F", link: "#1A0DAB", visited: "#681DA8", muted: "#4D5156")),
        ThemeDefinition(id: "high-contrast-dark", name: "High Contrast Dark", theme: SafariTheme(background: "#000000", text: "#FFFFFF", link: "#FFE066", visited: "#FFB3FF", muted: "#E6E6E6")),
        ThemeDefinition(id: "high-contrast-light", name: "High Contrast Light", theme: SafariTheme(background: "#FFFFFF", text: "#000000", link: "#0000EE", visited: "#551A8B", muted: "#262626")),
        ThemeDefinition(id: "dark-mint", name: "Dark Mode · Mint", theme: SafariTheme(background: "#1F1F1F", text: "#E3E3E3", link: "#8FD6A8", visited: "#C58AF9", muted: "#C4C7C5")),
        ThemeDefinition(id: "dark-amber", name: "Dark Mode · Amber", theme: SafariTheme(background: "#1F1F1F", text: "#E3E3E3", link: "#F2C46D", visited: "#D9A0F5", muted: "#C4C7C5")),
        ThemeDefinition(id: "dark-rose", name: "Dark Mode · Rose", theme: SafariTheme(background: "#1F1F1F", text: "#E3E3E3", link: "#F4A3B8", visited: "#C9A8FF", muted: "#C4C7C5")),
        ThemeDefinition(id: "dark-violet", name: "Dark Mode · Violet", theme: SafariTheme(background: "#1F1F1F", text: "#E3E3E3", link: "#C9A8FF", visited: "#F4A3B8", muted: "#C4C7C5")),
        ThemeDefinition(id: "dark-teal", name: "Dark Mode · Teal", theme: SafariTheme(background: "#1F1F1F", text: "#E3E3E3", link: "#4FD1C5", visited: "#C58AF9", muted: "#C4C7C5")),
        ThemeDefinition(id: "dark-warm", name: "Dark Mode · Warm", theme: SafariTheme(background: "#1F1F1F", text: "#EDE3D6", link: "#E9B27A", visited: "#D9A0F5", muted: "#CFC6BA")),
        ThemeDefinition(id: "forest", name: "Forest", theme: SafariTheme(background: "#1A3D1A", text: "#C8E6C9", link: "#6FBF73")),
        ThemeDefinition(id: "ocean", name: "Ocean", theme: SafariTheme(background: "#001F3F", text: "#B3D9FF", link: "#4DA6FF")),
        ThemeDefinition(id: "lagoon", name: "Lagoon", theme: SafariTheme(background: "#062A2A", text: "#D6F5F2", link: "#4FE3D3")),
        ThemeDefinition(id: "aurora", name: "Aurora", theme: SafariTheme(background: "#0B1A2A", text: "#E0FFF8", link: "#5EF0C0")),
        ThemeDefinition(id: "moss", name: "Moss", theme: SafariTheme(background: "#1A2E1A", text: "#DCE8C8", link: "#8BC34A")),
        ThemeDefinition(id: "desert", name: "Desert", theme: SafariTheme(background: "#3E2A14", text: "#F5E6D3", link: "#E8A87C")),
        ThemeDefinition(id: "coral", name: "Coral", theme: SafariTheme(background: "#3A1520", text: "#FFE8E0", link: "#FF6F61")),
        ThemeDefinition(id: "sunset", name: "Sunset", theme: SafariTheme(background: "#2A1030", text: "#FFE4C4", link: "#FF8C42")),
        ThemeDefinition(id: "slate", name: "Slate", theme: SafariTheme(background: "#222831", text: "#E2E6EC", link: "#7CC4FA")),
        ThemeDefinition(id: "warm-dark", name: "Warm Dark", theme: SafariTheme(background: "#1E1B18", text: "#EDE6DD", link: "#E3A86B")),
        ThemeDefinition(id: "midnight", name: "Midnight", theme: SafariTheme(background: "#0A0E27", text: "#E8E6FF", link: "#6C5CE7")),
        ThemeDefinition(id: "lavender", name: "Lavender", theme: SafariTheme(background: "#1E1630", text: "#F3EEFF", link: "#C9B6FF")),
        ThemeDefinition(id: "ultraviolet", name: "Ultraviolet", theme: SafariTheme(background: "#22075A", text: "#EFE6FF", link: "#4CF2B6")),
        ThemeDefinition(id: "orchid", name: "Orchid", theme: SafariTheme(background: "#2C0B30", text: "#FBE6FF", link: "#7FE7C4")),
        ThemeDefinition(id: "wine", name: "Wine", theme: SafariTheme(background: "#1E060D", text: "#F9E3E8", link: "#FF8FA8")),
        ThemeDefinition(id: "chroma", name: "Chroma", theme: SafariTheme(background: "#1A1A2E", text: "#F0F0F0", link: "#FF6B6B")),
        ThemeDefinition(id: "neon", name: "Neon", theme: SafariTheme(background: "#12081F", text: "#F4E8FF", link: "#FF5CDB")),
        ThemeDefinition(id: "cobalt", name: "Cobalt", theme: SafariTheme(background: "#0B2A6B", text: "#EEF3FF", link: "#FFD166")),
        ThemeDefinition(id: "amber", name: "Amber", theme: SafariTheme(background: "#140E02", text: "#FFB54D", link: "#7CC7FF")),
        ThemeDefinition(id: "phosphor", name: "Phosphor", theme: SafariTheme(background: "#030A04", text: "#8CFF9E", link: "#FFE36E")),
        ThemeDefinition(id: "magma", name: "Magma", theme: SafariTheme(background: "#120404", text: "#FF9C7A", link: "#FFE27A")),
        ThemeDefinition(id: "sepia", name: "Sepia", theme: SafariTheme(background: "#EADBC0", text: "#33261A", link: "#8A2F0C", muted: "#5A4530")),
        ThemeDefinition(id: "butter", name: "Butter", theme: SafariTheme(background: "#FAF0C2", text: "#2B2610", link: "#1F4FB0")),
        ThemeDefinition(id: "peach", name: "Peach", theme: SafariTheme(background: "#FFE3D1", text: "#3A1C0C", link: "#0E6B5E")),
        ThemeDefinition(id: "clay", name: "Clay", theme: SafariTheme(background: "#E9C9B4", text: "#2E150A", link: "#1F4E8C", muted: "#4F2A18")),
        ThemeDefinition(id: "blossom", name: "Blossom", theme: SafariTheme(background: "#FBE3EA", text: "#3A1622", link: "#A3124A")),
        ThemeDefinition(id: "warm-light", name: "Warm Light", theme: SafariTheme(background: "#FBF8F3", text: "#2B2520", link: "#9A3E1C")),
        ThemeDefinition(id: "cool-light", name: "Cool Light", theme: SafariTheme(background: "#F4F7FB", text: "#1A2230", link: "#1458C8")),
        ThemeDefinition(id: "lilac", name: "Lilac", theme: SafariTheme(background: "#ECE4FB", text: "#26193F", link: "#5A2FC2")),
        ThemeDefinition(id: "sky", name: "Sky", theme: SafariTheme(background: "#D6E6F7", text: "#10233A", link: "#8A1F6B")),
        ThemeDefinition(id: "sage", name: "Sage", theme: SafariTheme(background: "#E1EBDD", text: "#1D2B1C", link: "#1F5FA8", muted: "#384737")),
    ]
    static let retiredIDs: [String: String] = [
        "soft-light": "cool-light",
        "cool-dark": "slate",
        "graphite": "dark",
        "black": "true-black",
        "gray": "dim",
        "green": "forest",
        "red": "wine",
        "orange": "desert",
        "yellow": "amber",
        "blue": "ocean",
        "purple": "lavender",
        "pink": "blossom",
        "teal": "lagoon",
        "monochrome": "high-contrast-dark",
        "navy": "ocean",
        "indigo": "midnight",
        "plum": "orchid",
        "olive": "moss",
        "mint": "sage",
        "blush": "blossom",
        "meadow": "forest",
        "pine": "moss",
        "deep-sea": "lagoon",
        "autumn": "desert",
        "stone": "warm-dark",
        "sand": "warm-light",
        "espresso": "warm-dark",
        "ice": "slate",
        "paper": "warm-light",
        "nord": "slate",
        "dracula": "dim",
        "rose": "coral",
        "dusk": "lavender",
        "night-sky": "midnight",
        "ember": "coral",
        "parchment": "sepia",
    ]
    // END GENERATED PRESETS

    // MARK: - Lookup Methods

    /// Find a theme by its ID (exact match)
    static func getTheme(byID rawID: String) -> ThemeDefinition? {
        // A retired preset id resolves to the preset that replaced it.
        let id = retiredIDs[rawID] ?? rawID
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
        let appGroupID = "group.com.theauradevs.aura"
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
