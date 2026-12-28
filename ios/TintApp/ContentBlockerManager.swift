import Foundation
import MessageUI
import React
import UIKit

/// The app's Safari extension status (Session 26: the content blocker is gone;
/// the module keeps its name so the project file is unchanged).
@objc(ContentBlockerManager)
class ContentBlockerManager: NSObject, MFMailComposeViewControllerDelegate {
  
  private let appGroupID = "group.com.theauradevs.aura"
  private let extensionHeartbeatKey = "auraExtensionHeartbeat"
  
  @objc static func requiresMainQueueSetup() -> Bool {
    return false
  }

  /// The app's version and build number from its bundle, for Settings → About.
  @objc func constantsToExport() -> [AnyHashable: Any]! {
    let info = Bundle.main.infoDictionary ?? [:]
    var system = utsname()
    uname(&system)
    let model = withUnsafePointer(to: &system.machine) {
      $0.withMemoryRebound(to: CChar.self, capacity: 1) { String(cString: $0) }
    }
    return [
      "appVersion": info["CFBundleShortVersionString"] as? String ?? "",
      "buildNumber": info["CFBundleVersion"] as? String ?? "",
      "deviceModel": model
    ]
  }

  private var mailResolve: RCTPromiseResolveBlock?

  /// Opens the system mail sheet with the report filled in; the user sends it.
  /// Resolves "sent", "saved", "cancelled", "failed", or "unavailable" when
  /// no mail account is set up (the caller then falls back to a mailto: link).
  @objc func composeMail(_ to: String, subject: String, body: String,
                         resolver resolve: @escaping RCTPromiseResolveBlock,
                         rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      guard MFMailComposeViewController.canSendMail(), let presenter = Self.topViewController() else {
        resolve("unavailable")
        return
      }
      let mail = MFMailComposeViewController()
      mail.mailComposeDelegate = self
      mail.setToRecipients([to])
      mail.setSubject(subject)
      mail.setMessageBody(body, isHTML: false)
      self.mailResolve = resolve
      presenter.present(mail, animated: true)
    }
  }

  func mailComposeController(_ controller: MFMailComposeViewController,
                             didFinishWith result: MFMailComposeResult, error: Error?) {
    let outcome: String
    switch result {
    case .sent: outcome = "sent"
    case .saved: outcome = "saved"
    case .cancelled: outcome = "cancelled"
    default: outcome = "failed"
    }
    controller.dismiss(animated: true)
    mailResolve?(outcome)
    mailResolve = nil
  }

  private static func topViewController() -> UIViewController? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    var top = scenes.flatMap { $0.windows }.first { $0.isKeyWindow }?.rootViewController
    while let presented = top?.presentedViewController { top = presented }
    return top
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
      "lastSeen": lastSeenMs,
      // What the extension last reported (a JSON string), or "".
      "status": defaults.string(forKey: "auraExtensionStatus") ?? ""
    ])
  }
}
