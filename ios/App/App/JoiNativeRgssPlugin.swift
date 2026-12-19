import Foundation
import UIKit
import UniformTypeIdentifiers
import Capacitor

/**
 * mkxp-z Apple native target과 연결되는 iOS 브리지.
 * 게임 폴더는 UIDocumentPicker의 security-scoped bookmark으로 보존한다.
 */
@objc(JoiNativeRgssPlugin)
public class JoiNativeRgssPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    public let identifier = "JoiNativeRgssPlugin"
    public let jsName = "JoiNativeRgss"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "resolveGameRoot", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "launch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
    ]

    private let bookmarkPrefix = "joi.rgss.bookmark."
    private var pendingPickerCalls: [String: CAPPluginCall] = [:]
    private var activeAccessURLs: [String: URL] = [:]

    @objc func resolveGameRoot(_ call: CAPPluginCall) {
        guard let gameId = call.getString("gameId"), !gameId.isEmpty else {
            call.reject("게임 ID가 필요합니다.", "INVALID_GAME_ID")
            return
        }

        if let url = resolveBookmarkedURL(for: gameId) {
            call.resolve(["rootPath": url.path])
            return
        }

        let pickerID = UUID().uuidString
        pendingPickerCalls[pickerID] = call
        let picker = UIDocumentPickerViewController(
            forOpeningContentTypes: [UTType.folder],
            asCopy: false
        )
        picker.delegate = self
        picker.allowsMultipleSelection = false
        picker.accessibilityLabel = "RGSS 게임 폴더 선택"
        picker.view.tag = pickerID.hashValue
        // gameId는 picker delegate에서 찾을 수 있도록 별도 매핑에 보관한다.
        pickerIDsToGameIDs[pickerID] = gameId
        bridge?.viewController?.present(picker, animated: true)
    }

    @objc func launch(_ call: CAPPluginCall) {
        call.reject(
            "mkxp-z Apple native target이 아직 이 앱에 링크되지 않았습니다. " +
            "엔진 artifact를 연결한 뒤 launch를 구현합니다.",
            "ENGINE_UNAVAILABLE"
        )
    }

    @objc func stop(_ call: CAPPluginCall) {
        activeAccessURLs.values.forEach { $0.stopAccessingSecurityScopedResource() }
        activeAccessURLs.removeAll()
        call.resolve()
    }

    private var pickerIDsToGameIDs: [String: String] = [:]

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        let pickerID = pickerIDsToGameIDs.first { controller.view.tag == $0.key.hashValue }?.key
        guard let pickerID,
              let call = pendingPickerCalls.removeValue(forKey: pickerID),
              let gameID = pickerIDsToGameIDs.removeValue(forKey: pickerID),
              let url = urls.first else {
            controller.dismiss(animated: true)
            return
        }

        guard url.startAccessingSecurityScopedResource() else {
            call.reject("선택한 게임 폴더에 접근할 수 없습니다.", "FOLDER_ACCESS_DENIED")
            controller.dismiss(animated: true)
            return
        }

        do {
            let bookmark = try url.bookmarkData(
                options: .minimalBookmark,
                includingResourceValuesForKeys: nil,
                relativeTo: nil
            )
            UserDefaults.standard.set(bookmark, forKey: bookmarkKey(for: gameID))
            activeAccessURLs[gameID] = url
            call.resolve(["rootPath": url.path])
        } catch {
            url.stopAccessingSecurityScopedResource()
            call.reject("게임 폴더 접근 권한을 저장하지 못했습니다: \(error.localizedDescription)", "BOOKMARK_FAILED")
        }
        controller.dismiss(animated: true)
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        let pickerID = pickerIDsToGameIDs.first { controller.view.tag == $0.key.hashValue }?.key
        if let pickerID {
            pickerIDsToGameIDs.removeValue(forKey: pickerID)
            pendingPickerCalls.removeValue(forKey: pickerID)?.reject("게임 폴더 선택이 취소되었습니다.", "PICKER_CANCELLED")
        }
        controller.dismiss(animated: true)
    }

    private func bookmarkKey(for gameID: String) -> String {
        bookmarkPrefix + gameID
    }

    private func resolveBookmarkedURL(for gameID: String) -> URL? {
        guard let data = UserDefaults.standard.data(forKey: bookmarkKey(for: gameID)) else { return nil }
        var stale = false
        do {
            let url = try URL(
                resolvingBookmarkData: data,
                // iOS SDK에서는 withSecurityScope가 지원되지 않는다.
                // UIDocumentPicker가 발급한 bookmark 자체가 보안 범위를
                // 보존하므로 해석 시 옵션 없이 복원하고 접근을 시작한다.
                options: [],
                relativeTo: nil,
                bookmarkDataIsStale: &stale
            )
            guard url.startAccessingSecurityScopedResource() else { return nil }
            activeAccessURLs[gameID] = url
            if stale, let refreshed = try? url.bookmarkData(
                options: .minimalBookmark,
                includingResourceValuesForKeys: nil,
                relativeTo: nil
            ) {
                UserDefaults.standard.set(refreshed, forKey: bookmarkKey(for: gameID))
            }
            return url
        } catch {
            UserDefaults.standard.removeObject(forKey: bookmarkKey(for: gameID))
            return nil
        }
    }
}

public final class JoiBridgeViewController: CAPBridgeViewController {
    override public func capacitorDidLoad() {
        bridge?.registerPluginInstance(JoiNativeRgssPlugin())
    }
}
