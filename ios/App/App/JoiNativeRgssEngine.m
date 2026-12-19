#import "JoiNativeRgssEngine.h"

#include "../../../native/engines/mkxp-z-apple-mobile/src/app_bridge.h"
#include <dispatch/dispatch.h>
#include <dlfcn.h>

// 엔진 archive가 없는 일반 Capacitor 빌드에서도 링크되도록 심볼을
// 약한 링커 참조가 아닌 런타임 lookup으로 해석한다. 통합 빌드에서는
// mkxp-z static archive가 제공한 동일한 심볼을 RTLD_DEFAULT에서 찾는다.
static void *joiSymbol(const char *name) {
    return dlsym(RTLD_DEFAULT, name);
}

typedef int (*JoiRunAppFn)(int, char **);
typedef void (*JoiVoidStringFn)(const char *);
typedef void (*JoiVoidTwoStringFn)(const char *, const char *);
typedef void (*JoiVoidBoolFn)(bool);
typedef void (*JoiVoidRubyFn)(MKXPRubyVersion);
typedef void (*JoiVoidSyntaxFn)(MKXPSyntaxTransformMode);
typedef void (*JoiVoidNoArgFn)(void);
typedef void (*JoiVoidKeyFn)(int, int);
typedef void (*JoiVoidPointerFn)(int, int, MKXPPointerPhase);

#define JOI_FN(name, type) ((type)joiSymbol(#name))

static BOOL hasEngine(void) {
    return JOI_FN(mkxp_run_app, JoiRunAppFn) != NULL &&
           JOI_FN(mkxp_setGamePath, JoiVoidStringFn) != NULL;
}

BOOL JoiRgssEngineAvailable(void) {
    return hasEngine();
}

BOOL JoiRgssEngineStart(NSString *gamePath,
                        NSString *managedConfigPath,
                        NSString *userDataPath,
                        NSInteger rubyVersion) {
    JoiRunAppFn runApp = JOI_FN(mkxp_run_app, JoiRunAppFn);
    JoiVoidStringFn setGamePath = JOI_FN(mkxp_setGamePath, JoiVoidStringFn);
    if (!runApp || !setGamePath || gamePath.length == 0) return NO;

    JoiVoidNoArgFn resetSession = JOI_FN(mkxp_resetSessionState, JoiVoidNoArgFn);
    if (resetSession) resetSession();
    setGamePath(gamePath.fileSystemRepresentation);

    JoiVoidStringFn setManagedConfig = JOI_FN(mkxp_setManagedConfigDir, JoiVoidStringFn);
    if (setManagedConfig) setManagedConfig(managedConfigPath.length ? managedConfigPath.fileSystemRepresentation : NULL);

    JoiVoidStringFn setUserData = JOI_FN(mkxp_setUserDataDirectory, JoiVoidStringFn);
    if (setUserData) setUserData(userDataPath.length ? userDataPath.fileSystemRepresentation : NULL);

    JoiVoidRubyFn setRuby = JOI_FN(mkxp_setActiveRubyVersion, JoiVoidRubyFn);
    if (setRuby) {
        MKXPRubyVersion version = MKXP_RUBY_UNSET;
        if (rubyVersion == 18) version = MKXP_RUBY_18;
        else if (rubyVersion == 19) version = MKXP_RUBY_19;
        else if (rubyVersion == 30) version = MKXP_RUBY_30;
        else if (rubyVersion == 31) version = MKXP_RUBY_31;
        setRuby(version);
    }

    JoiVoidSyntaxFn setSyntax = JOI_FN(mkxp_setSyntaxTransformMode, JoiVoidSyntaxFn);
    if (setSyntax) setSyntax(MKXP_SYNTAX_TRANSFORM_LEGACY);

    JoiVoidBoolFn setTouch = JOI_FN(mkxp_setTouchMouseEnabled, JoiVoidBoolFn);
    if (setTouch) setTouch(true);
    JoiVoidBoolFn setController = JOI_FN(mkxp_setGameControllerCaptureEnabled, JoiVoidBoolFn);
    if (setController) setController(true);
    JoiVoidTwoStringFn setIdentity = JOI_FN(mkxp_setLauncherIdentity, JoiVoidTwoStringFn);
    if (setIdentity) setIdentity("joiplayweb", "1.0");

    // mkxp_run_app는 main thread를 실행 중 점유하므로 main queue block이
    // 아니라 main run-loop timer에서 시작한다. SDL UIKit delegate와 같은 방식이다.
    void (^startOnMainRunLoop)(void) = ^{
        [NSTimer scheduledTimerWithTimeInterval:0.0 repeats:NO block:^(NSTimer * _Nonnull timer) {
            @autoreleasepool {
                char *argv[] = { (char *)"JoiPlayWeb", NULL };
                (void)runApp(1, argv);
            }
        }];
    };
    if ([NSThread isMainThread]) startOnMainRunLoop();
    else dispatch_async(dispatch_get_main_queue(), startOnMainRunLoop);
    return YES;
}

void JoiRgssEngineStop(void) {
    JoiVoidNoArgFn fn = JOI_FN(mkxp_requestTerminate, JoiVoidNoArgFn);
    if (fn) fn();
}

void JoiRgssEnginePause(void) {
    JoiVoidNoArgFn fn = JOI_FN(mkxp_requestPause, JoiVoidNoArgFn);
    if (fn) fn();
}

void JoiRgssEngineResume(void) {
    JoiVoidNoArgFn fn = JOI_FN(mkxp_requestResume, JoiVoidNoArgFn);
    if (fn) fn();
}

void JoiRgssEngineKey(NSInteger scancode, BOOL pressed) {
    JoiVoidKeyFn fn = JOI_FN(mkxp_injectKeyEvent, JoiVoidKeyFn);
    if (fn) fn((int)scancode, pressed ? 1 : 0);
}

void JoiRgssEnginePointer(NSInteger x, NSInteger y, NSInteger phase) {
    JoiVoidPointerFn fn = JOI_FN(mkxp_injectPointerEvent, JoiVoidPointerFn);
    if (fn) fn((int)x, (int)y, (MKXPPointerPhase)phase);
}

#undef JOI_FN
