#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(ContentBlockerManager, NSObject)

RCT_EXTERN_METHOD(getSafariExtensionState:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

@end
