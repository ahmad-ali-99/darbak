package iq.darbak.maps;

import android.app.PictureInPictureParams;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Rational;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {
    static volatile boolean shown; private boolean driving; private long born;

    @Override public void onCreate(Bundle state) {
        shown = false; born = SystemClock.uptimeMillis(); SplashScreen first = SplashScreen.installSplashScreen(this); first.setKeepOnScreenCondition(() -> !shown && SystemClock.uptimeMillis() - born < 4000); // no empty screen between our picture and the map
        Update.guard(this); registerPlugin(Update.class); registerPlugin(Incoming.class); registerPlugin(Phone.class); super.onCreate(state); if (bridge == null) return;
        WebView w = bridge.getWebView(); w.getSettings().setUseWideViewPort(true); w.getSettings().setLoadWithOverviewMode(true); // the page chooses its own size for the screen it is on
        if (Build.VERSION.SDK_INT >= 26) w.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false); // guidance goes on with the screen off
        bridge.addWebViewListener(new WebViewListener() { /** short of memory: start the page again instead of closing; it offers to go on with the trip */ @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { new Handler(Looper.getMainLooper()).post(MainActivity.this::recreate); return true; } });
    }

    private boolean small() { return Build.VERSION.SDK_INT >= 26 && getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE) && !Phone.unit(this); }
    private PictureInPictureParams window(boolean on) { PictureInPictureParams.Builder b = new PictureInPictureParams.Builder().setAspectRatio(new Rational(4, 5)); if (Build.VERSION.SDK_INT >= 31) b.setAutoEnterEnabled(on).setSeamlessResizeEnabled(false); return b.build(); }
    /** while a trip is on, leaving the app keeps a small map with the next turn on the screen */
    void driving(boolean on) { if (on == driving) return; driving = on; if (small()) runOnUiThread(() -> { try { setPictureInPictureParams(window(on)); } catch (IllegalStateException e) { /* this phone does not do it */ } }); }
    @Override protected void onUserLeaveHint() { super.onUserLeaveHint(); if (driving && Build.VERSION.SDK_INT < 31 && small()) try { enterPictureInPictureMode(window(true)); } catch (IllegalStateException e) { /* this phone does not do it */ } }
    @Override public void onPictureInPictureModeChanged(boolean in, Configuration c) { super.onPictureInPictureModeChanged(in, c); if (bridge != null) bridge.getWebView().evaluateJavascript("document.documentElement.classList.toggle('pip'," + in + ")", null); }
}
