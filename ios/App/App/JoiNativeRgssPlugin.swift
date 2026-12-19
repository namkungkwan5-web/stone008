import Foundation
import Capacitor

/**
 * mkxp-z Apple native target과 연결되는 iOS 브리지 골격.
 * 실제 엔진은 native/engines/mkxp-z-apple-mobile에서 별도 빌드한다.
 */
@objc(JoiNativeRgssPlugin)
public class JoiNativeRgssPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "JoiNativeRgssPlugin"
    public let jsName = "JoiNativeRgss"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "resolveGameRoot", returnType: CAPPluginReturnType.promise),
        CAPPluginMethod(name: "launch", returnType: CAPPluginReturnType.promise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnType.promise),
    ]

    @objc func resolveGameRoot(_ call: CAPPluginCall) {
        // 다음 단계에서 UIDocumentPickerViewController와 security-scoped bookmark을 연결한다.
        call.resolve(["rootPath": NSNull()])
    }

    @objc func launch(_ call: CAPPluginCall) {
        call.reject(
            "mkxp-z Apple native target이 아직 이 앱에 링크되지 않았습니다. " +
            "native/engines/mkxp-z-apple-mobile을 빌드한 뒤 launch를 연결하세요.",
            "ENGINE_UNAVAILABLE"
        )
    }

    @objc func stop(_ call: CAPPluginCall) {
        call.resolve()
    }
}

public final class JoiBridgeViewController: CAPBridgeViewController {
    override public func capacitorDidLoad() {
        bridge?.registerPluginInstance(JoiNativeRgssPlugin())
    }
}
