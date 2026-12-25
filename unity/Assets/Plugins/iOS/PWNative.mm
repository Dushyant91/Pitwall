// iPhone features Unity has no built-in call for: taptic feedback and the share sheet.
#import <UIKit/UIKit.h>
#import "UnityInterface.h"

extern "C" void _pwHaptic(float strength) {
    static UIImpactFeedbackGenerator *gen;
    if (!gen) gen = [[UIImpactFeedbackGenerator alloc] initWithStyle:UIImpactFeedbackStyleMedium];
    [gen impactOccurredWithIntensity:MAX(0.1, MIN(1.0, strength))];
    [gen prepare];
}

extern "C" void _pwShare(const char *path) {
    UIImage *img = [UIImage imageWithContentsOfFile:[NSString stringWithUTF8String:path]];
    if (!img) return;
    UIActivityViewController *vc = [[UIActivityViewController alloc] initWithActivityItems:@[img] applicationActivities:nil];
    UIViewController *root = UnityGetGLViewController();
    if (vc.popoverPresentationController) {   // iPad shows it as a bubble that needs a place to point at
        vc.popoverPresentationController.sourceView = root.view;
        vc.popoverPresentationController.sourceRect = CGRectMake(CGRectGetMidX(root.view.bounds), CGRectGetMaxY(root.view.bounds) - 40, 1, 1);
    }
    [root presentViewController:vc animated:YES completion:nil];
}
