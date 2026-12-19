#import "JoiNativeRgssEngine.h"

#include "../../../native/engines/mkxp-z-apple-mobile/src/app_bridge.h"
#include <dispatch/dispatch.h>

// 엔진 archive가 아직 Xcode target에 연결되지 않은 개발 빌드도 허용한다.
// artifact를 연결하면 같은 심볼이 강한 정의로 자동 대체된다.
extern int mkxp_run_app(int argc, char **argv) __attribute__((weak_import));
extern void mkxp_setGamePath(const char *path) __attribute__((weak_import));
extern void mkxp_setManagedConfigDir(const char *path) __attribute__((weak_import));
extern void mkxp_setUserDataDirectory(const char *path) __attribute__((weak_import));
extern void mkxp_setActiveRubyVersion(MKXPRubyVersion version) __attribute__((weak_import));
extern void mkxp_setSyntaxTransformMode(MKXPSyntaxTransformMode mode) __attribute__((weak_import));
extern void mkxp_setTouchMouseEnabled(bool enabled) __attribute__((weak_import));
extern void mkxp_setGameControllerCaptureEnabled(bool enabled) __attribute__((weak_import));
extern void mkxp_setLauncherIdentity(const char *name, const char *version) __attribute__((weak_import));
extern void mkxp_resetSessionState(void) __attribute__((weak_import));
extern void mkxp_requestTerminate(void) __attribute__((weak_import));
extern void mkxp_requestPause(void) __attribute__((weak_import));
extern void mkxp_requestResume(void) __attribute__((weak_import));
extern void mkxp_injectKeyEvent(int scancode, int pressed) __attribute__((weak_import));
extern void mkxp_injectPointerEvent(int x, int y, MKXPPointerPhase phase) __attribute__((weak_import));

static BOOL hasEngine(void) {
    return mkxp_run_app != NULL && mkxp_setGamePath != NULL;
}

BOOL JoiRgssEngineAvailable(void) {
    return hasEngine();
}

BOOL JoiRgssEngineStart(NSString *gamePath,
                        NSString *managedConfigPath,
                        NSString *userDataPath,
                        NSInteger rubyVersion) {
    if (!hasEngine() || gamePath.length == 0) return NO;

    if (mkxp_resetSessionState) mkxp_resetSessionState();
    mkxp_setGamePath(gamePath.fileSystemRepresentation);
    if (mkxp_setManagedConfigDir) {
        mkxp_setManagedConfigDir(managedConfigPath.length ? managedConfigPath.fileSystemRepresentation : NULL);
    }
    if (mkxp_setUserDataDirectory) {
        mkxp_setUserDataDirectory(userDataPath.length ? userDataPath.fileSystemRepresentation : NULL);
    }
    if (mkxp_setActiveRubyVersion) {
        MKXPRubyVersion version = MKXP_RUBY_UNSET;
        if (rubyVersion == 18) version = MKXP_RUBY_18;
        else if (rubyVersion == 19) version = MKXP_RUBY_19;
        else if (rubyVersion == 30) version = MKXP_RUBY_30;
        else if (rubyVersion == 31) version = MKXP_RUBY_31;
        mkxp_setActiveRubyVersion(version);
    }
    if (mkxp_setSyntaxTransformMode) {
        mkxp_setSyntaxTransformMode(MKXP_SYNTAX_TRANSFORM_LEGACY);
    }
    if (mkxp_setTouchMouseEnabled) mkxp_setTouchMouseEnabled(true);
    if (mkxp_setGameControllerCaptureEnabled) mkxp_setGameControllerCaptureEnabled(true);
    if (mkxp_setLauncherIdentity) mkxp_setLauncherIdentity("joiplayweb", "1.0");

    // mkxp_run_app는 호출 스레드를 점유하므로 main queue block이 아니라
    // main run-loop timer에서 시작해야 한다. SDL UIKit delegate와 같은 방식이다.
    void (^startOnMainRunLoop)(void) = ^{
        [NSTimer scheduledTimerWithTimeInterval:0.0 repeats:NO block:^(NSTimer * _Nonnull timer) {
        @autoreleasepool {
            char *argv[] = { (char *)"JoiPlayWeb", NULL };
            (void)mkxp_run_app(1, argv);
        }
        }];
    };
    if ([NSThread isMainThread]) startOnMainRunLoop();
    else dispatch_async(dispatch_get_main_queue(), startOnMainRunLoop);
    return YES;
}

void JoiRgssEngineStop(void) {
    if (mkxp_requestTerminate) mkxp_requestTerminate();
}

void JoiRgssEnginePause(void) {
    if (mkxp_requestPause) mkxp_requestPause();
}

void JoiRgssEngineResume(void) {
    if (mkxp_requestResume) mkxp_requestResume();
}

void JoiRgssEngineKey(NSInteger scancode, BOOL pressed) {
    if (mkxp_injectKeyEvent) mkxp_injectKeyEvent((int)scancode, pressed ? 1 : 0);
}

void JoiRgssEnginePointer(NSInteger x, NSInteger y, NSInteger phase) {
    if (mkxp_injectPointerEvent) {
        mkxp_injectPointerEvent((int)x, (int)y, (MKXPPointerPhase)phase);
    }
}
