package com.joiplay.web;

import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

/**
 * mkxp-z native target과 연결되는 Android 브리지 골격.
 * 실제 엔진은 native/engines/mkxp-z-android-reworked에서 별도 빌드한다.
 */
@CapacitorPlugin(name = "JoiNativeRgss")
public class JoiNativeRgssPlugin extends Plugin {
    private static final String PREFS = "joi_native_rgss";
    private static final String ROOT_PREFIX = "root.";

    @PluginMethod
    public void resolveGameRoot(PluginCall call) {
        String gameId = call.getString("gameId", "");
        if (gameId.isEmpty()) {
            call.reject("gameId가 필요합니다.");
            return;
        }

        String saved = prefs().getString(ROOT_PREFIX + gameId, null);
        if (saved != null) {
            call.resolve(rootResult(saved));
            return;
        }

        PluginCall pending = call;
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        startActivityForResult(pending, intent, "folderPickerResult");
    }

    @ActivityCallback
    private void folderPickerResult(PluginCall call, ActivityResult result) {
        if (result == null || result.getResultCode() != android.app.Activity.RESULT_OK
                || result.getData() == null || result.getData().getData() == null) {
            call.resolve(rootResult(null));
            return;
        }

        Uri uri = result.getData().getData();
        try {
            requireContext().getContentResolver().takePersistableUriPermission(
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        } catch (SecurityException ignored) {
            // 일부 파일 제공자는 영구 권한을 지원하지 않지만 현재 세션에서는 사용할 수 있다.
        }

        String gameId = call.getString("gameId", "");
        prefs().edit().putString(ROOT_PREFIX + gameId, uri.toString()).apply();
        call.resolve(rootResult(uri.toString()));
    }

    @PluginMethod
    public void launch(PluginCall call) {
        call.reject(
                "ENGINE_UNAVAILABLE",
                "mkxp-z Android native target이 아직 이 앱에 링크되지 않았습니다. "
                        + "native/engines/mkxp-z-android-reworked를 빌드한 뒤 launch를 연결하세요.");
    }

    @PluginMethod
    public void stop(PluginCall call) {
        // 엔진 target 연결 후 현재 mkxp-z 세션 종료를 호출한다.
        call.resolve();
    }

    private SharedPreferences prefs() {
        return requireContext().getSharedPreferences(PREFS, android.content.Context.MODE_PRIVATE);
    }

    private JSObject rootResult(String rootPath) {
        JSObject result = new JSObject();
        if (rootPath == null) {
            result.put("rootPath", JSONObject.NULL);
        } else {
            result.put("rootPath", rootPath);
        }
        return result;
    }
}
