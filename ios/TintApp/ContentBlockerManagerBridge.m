#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(ContentBlockerManager, NSObject)

RCT_EXTERN_METHOD(getSafariExtensionState:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(composeMail:(NSString *)to
                  subject:(NSString *)subject
                  body:(NSString *)body
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

@end
