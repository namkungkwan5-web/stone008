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
        CAPPluginMethod(name: "pause", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resume", returnType: CAPPluginReturnPromise),
    ]

    private let bookmarkPrefix = "joi.rgss.bookmark."
    private var pendingPickerCalls: [String: CAPPluginCall] = [:]
    private var activeAccessURLs: [String: URL] = [:]
    private var pickerIDsToGameIDs: [String: String] = [:]
    private var activeGameID: String?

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
        pickerIDsToGameIDs[pickerID] = gameId
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [UTType.folder], asCopy: false)
        picker.delegate = self
        picker.allowsMultipleSelection = false
        picker.accessibilityLabel = "RGSS 게임 폴더 선택"
        picker.view.tag = pickerID.hashValue
        bridge?.viewController?.present(picker, animated: true)
    }

    @objc func launch(_ call: CAPPluginCall) {
        guard let gameId = call.getString("gameId"), !gameId.isEmpty,
              let gameType = call.getString("gameType") else {
            call.reject("게임 ID와 RGSS 게임 유형이 필요합니다.", "INVALID_ARGUMENT")
            return
        }
        guard ["rpgm_xp", "rpgm_vx", "rpgm_vxace"].contains(gameType) else {
            call.reject("지원하지 않는 RGSS 게임 유형입니다.", "UNSUPPORTED_GAME_TYPE")
            return
        }
        guard JoiRgssEngineAvailable() else {
            call.reject("mkxp-z iOS 엔진 artifact가 앱 target에 링크되지 않았습니다.", "ENGINE_UNAVAILABLE")
            return
        }

        let rootPath = call.getString("rootPath") ?? resolveBookmarkedURL(for: gameId)?.path
        guard let rootPath, FileManager.default.fileExists(atPath: rootPath) else {
            call.reject("게임 폴더를 찾을 수 없습니다. 먼저 게임 폴더를 선택하세요.", "GAME_ROOT_NOT_FOUND")
            return
        }
        let rootURL = URL(fileURLWithPath: rootPath, isDirectory: true)
        guard rootURL.startAccessingSecurityScopedResource() || activeAccessURLs[gameId] != nil else {
            call.reject("게임 폴더 접근 권한이 없습니다.", "FOLDER_ACCESS_DENIED")
            return
        }
        if activeAccessURLs[gameId] == nil { activeAccessURLs[gameId] = rootURL }

        if activeGameID != nil { JoiRgssEngineStop() }
        let safeID = gameId.replacingOccurrences(of: "[^A-Za-z0-9._-]", with: "_", options: .regularExpression)
        let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let appSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        let userData = documents.appendingPathComponent("Games", isDirectory: true)
            .appendingPathComponent(safeID, isDirectory: true).appendingPathComponent("UserData", isDirectory: true)
        let managedConfig = appSupport.appendingPathComponent("RGSS", isDirectory: true)
            .appendingPathComponent(safeID, isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: userData, withIntermediateDirectories: true)
            try FileManager.default.createDirectory(at: managedConfig, withIntermediateDirectories: true)
        } catch {
            call.reject("게임 저장 폴더를 만들 수 없습니다: \(error.localizedDescription)", "DATA_DIRECTORY_FAILED")
            return
        }

        // XP/RGSS1·VX/RGSS2는 Ruby 1.8, VX Ace/RGSS3는 Ruby 1.9를 사용한다.
        let rubyVersion: Int = gameType == "rpgm_vxace" ? 19 : 18
        guard JoiRgssEngineStart(rootURL.path, managedConfig.path, userData.path, rubyVersion) else {
            call.reject("mkxp-z 엔진을 시작할 수 없습니다.", "ENGINE_START_FAILED")
            return
        }
        activeGameID = gameId
        call.resolve(["gameId": gameId, "rubyVersion": rubyVersion])
    }

    @objc func stop(_ call: CAPPluginCall) {
        JoiRgssEngineStop()
        activeGameID = nil
        activeAccessURLs.values.forEach { $0.stopAccessingSecurityScopedResource() }
        activeAccessURLs.removeAll()
        call.resolve()
    }

    @objc func pause(_ call: CAPPluginCall) {
        JoiRgssEnginePause()
        call.resolve()
    }

    @objc func resume(_ call: CAPPluginCall) {
        JoiRgssEngineResume()
        call.resolve()
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        let pickerID = pickerIDsToGameIDs.first { controller.view.tag == $0.key.hashValue }?.key
        guard let pickerID, let call = pendingPickerCalls.removeValue(forKey: pickerID),
              let gameID = pickerIDsToGameIDs.removeValue(forKey: pickerID), let url = urls.first else {
            controller.dismiss(animated: true); return
        }
        guard url.startAccessingSecurityScopedResource() else {
            call.reject("선택한 게임 폴더에 접근할 수 없습니다.", "FOLDER_ACCESS_DENIED")
            controller.dismiss(animated: true); return
        }
        do {
            let bookmark = try url.bookmarkData(options: .minimalBookmark, includingResourceValuesForKeys: nil, relativeTo: nil)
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
        if let pickerID { pickerIDsToGameIDs.removeValue(forKey: pickerID); pendingPickerCalls.removeValue(forKey: pickerID)?.reject("게임 폴더 선택이 취소되었습니다.", "PICKER_CANCELLED") }
        controller.dismiss(animated: true)
    }

    private func bookmarkKey(for gameID: String) -> String { bookmarkPrefix + gameID }

    private func resolveBookmarkedURL(for gameID: String) -> URL? {
        guard let data = UserDefaults.standard.data(forKey: bookmarkKey(for: gameID)) else { return nil }
        var stale = false
        do {
            let url = try URL(resolvingBookmarkData: data, options: [], relativeTo: nil, bookmarkDataIsStale: &stale)
            guard url.startAccessingSecurityScopedResource() else { return nil }
            activeAccessURLs[gameID] = url
            if stale, let refreshed = try? url.bookmarkData(options: .minimalBookmark, includingResourceValuesForKeys: nil, relativeTo: nil) { UserDefaults.standard.set(refreshed, forKey: bookmarkKey(for: gameID)) }
            return url
        } catch {
            UserDefaults.standard.removeObject(forKey: bookmarkKey(for: gameID)); return nil
        }
    }
}

public final class JoiBridgeViewController: CAPBridgeViewController {
    override public func capacitorDidLoad() { bridge?.registerPluginInstance(JoiNativeRgssPlugin()) }
}
