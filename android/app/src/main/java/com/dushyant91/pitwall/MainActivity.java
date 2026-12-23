package com.dushyant91.pitwall;

import android.graphics.Rect;
import android.os.Bundle;
import androidx.core.view.ViewCompat;
import com.getcapacitor.BridgeActivity;
import java.util.Arrays;
import java.util.Collections;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Held sideways, the steering buttons sit beside the screen edge, where a sliding thumb would
        // count as Android's Back swipe. Keep that swipe off the lower part of both edges; it still
        // works higher up, and everywhere when the phone is upright.
        bridge
            .getWebView()
            .addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> {
                int w = r - l;
                int h = b - t;
                int top = h * 45 / 100;
                int edge = Math.round(48 * getResources().getDisplayMetrics().density);
                ViewCompat.setSystemGestureExclusionRects(
                    v,
                    w > h
                        ? Arrays.asList(new Rect(0, top, edge, h), new Rect(w - edge, top, w, h))
                        : Collections.<Rect>emptyList()
                );
            });
    }
}
