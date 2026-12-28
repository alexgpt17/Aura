import Foundation
import React

/// The app's Safari extension status (Session 26: the content blocker is gone;
/// the module keeps its name so the project file is unchanged).
@objc(ContentBlockerManager)
class ContentBlockerManager: NSObject {
  
  private let appGroupID = "group.com.theauradevs.aura"
  private let extensionHeartbeatKey = "auraExtensionHeartbeat"
  
  @objc static func requiresMainQueueSetup() -> Bool {
    return false
  }

  /// The app's version and build number from its bundle, for Settings → About.
  @objc func constantsToExport() -> [AnyHashable: Any]! {
    let info = Bundle.main.infoDictionary ?? [:]
    return [
      "appVersion": info["CFBundleShortVersionString"] as? String ?? "",
      "buildNumber": info["CFBundleVersion"] as? String ?? ""
    ]
  }
  
  /// Reports whether the Safari Web Extension has run recently.
  ///
  /// iOS has no API to query Safari web extension enablement before iOS 26.2
  /// (SFSafariExtensionManager is macOS-only), so the extension writes a
  /// heartbeat into the App Group each time Safari invokes it and we read it here.
  /// `isEnabled` is therefore "seen running recently", used only to decide whether
  /// to surface setup guidance — never to gate functionality.
  @objc func getSafariExtensionState(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    let maxAgeSeconds: TimeInterval = 14 * 24 * 60 * 60

    guard let defaults = UserDefaults(suiteName: appGroupID) else {
      resolve(["isEnabled": false, "lastSeen": 0])
      return
    }

    let lastSeenMs = defaults.double(forKey: extensionHeartbeatKey)
    guard lastSeenMs > 0 else {
      resolve(["isEnabled": false, "lastSeen": 0])
      return
    }

    let age = Date().timeIntervalSince1970 - (lastSeenMs / 1000)
    resolve([
      "isEnabled": age <= maxAgeSeconds,
      "lastSeen": lastSeenMs
    ])
  }
}
