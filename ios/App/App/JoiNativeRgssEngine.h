#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// mkxp-z 공개 app_bridge를 Swift에서 안전하게 호출하기 위한 얇은 C adapter.
/// 엔진 archive가 링크되지 않은 Simulator 개발 빌드에서도 앱 자체는 빌드된다.
FOUNDATION_EXPORT BOOL JoiRgssEngineAvailable(void);
FOUNDATION_EXPORT BOOL JoiRgssEngineStart(NSString *gamePath,
                                           NSString *managedConfigPath,
                                           NSString *userDataPath,
                                           NSInteger rubyVersion);
FOUNDATION_EXPORT void JoiRgssEngineStop(void);
FOUNDATION_EXPORT void JoiRgssEnginePause(void);
FOUNDATION_EXPORT void JoiRgssEngineResume(void);
FOUNDATION_EXPORT void JoiRgssEngineKey(NSInteger scancode, BOOL pressed);
FOUNDATION_EXPORT void JoiRgssEnginePointer(NSInteger x, NSInteger y, NSInteger phase);

NS_ASSUME_NONNULL_END
