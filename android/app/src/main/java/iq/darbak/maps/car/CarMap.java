package iq.darbak.maps.car;

import android.annotation.SuppressLint;
import android.app.Presentation;
import android.content.Context;
import android.graphics.Rect;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.os.Handler;
import android.os.Looper;
import android.view.ViewGroup;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.annotation.NonNull;
import androidx.car.app.AppManager;
import androidx.car.app.CarContext;
import androidx.car.app.SurfaceCallback;
import androidx.car.app.SurfaceContainer;
import androidx.webkit.WebViewAssetLoader;
import org.json.JSONObject;

/** Draws the same map page the phone uses onto the car's screen, and talks to it in JSON. */
final class CarMap implements SurfaceCallback {
    interface Listener { void onMessage(JSONObject m); }
    // same origin as the phone app: saved places, settings and downloaded maps are shared
    private static final String ORIGIN = "https://localhost";
    private final CarContext car; private final Listener listener; private final Handler ui = new Handler(Looper.getMainLooper());
    private VirtualDisplay display; private Presentation show; private WebView web; private Rect visible; private float density = 1f; private SurfaceContainer last;

    CarMap(CarContext c, Listener l) { car = c; listener = l; car.getCarService(AppManager.class).setSurfaceCallback(this); }

    @SuppressLint("SetJavaScriptEnabled")
    @Override public void onSurfaceAvailable(@NonNull SurfaceContainer s) {
        if (s.getSurface() == null) return;
        release(); last = s;
        // read from an arm away: the page gets about 400 points on the short side whatever the screen, so words and arrows are as large in a small car as in a big one
        float own = Math.max(.75f, s.getDpi() / 160f), k = Math.max(1.1f, Math.min(1.9f, Math.min(s.getWidth(), s.getHeight()) / own / 400f)); int dpi = Math.round(own * k * 160); density = dpi / 160f;
        display = car.getSystemService(DisplayManager.class).createVirtualDisplay("darbak-car", s.getWidth(), s.getHeight(), dpi, s.getSurface(), DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY);
        show = new Presentation(car, display.getDisplay());
        Context c = show.getContext(); web = new WebView(c);
        if ((car.getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        web.getSettings().setJavaScriptEnabled(true); web.getSettings().setDomStorageEnabled(true); web.getSettings().setGeolocationEnabled(true); web.getSettings().setMediaPlaybackRequiresUserGesture(false); web.getSettings().setAllowFileAccess(false); web.getSettings().setAllowContentAccess(false);
        // the same version as the phone screen: updated files when there are any, else those in the APK
        java.io.File live = iq.darbak.maps.Update.current(car);
        WebViewAssetLoader.PathHandler files = live == null ? null : new WebViewAssetLoader.InternalStoragePathHandler(c, live);
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder().setDomain("localhost").addPathHandler("/", p -> { String f = p.isEmpty() ? "index.html" : p; return files != null ? files.handle(f) : new WebViewAssetLoader.AssetsPathHandler(c).handle("public/" + f); }).build();
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return loader.shouldInterceptRequest(r.getUrl()); }
            @Override public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) { ui.post(() -> { SurfaceContainer q = last; release(); if (q != null) onSurfaceAvailable(q); }); return true; } // start the map again, never leave the car's screen empty
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !r.getUrl().toString().startsWith(ORIGIN + "/"); }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(android.webkit.ConsoleMessage m) { if (m.messageLevel() == android.webkit.ConsoleMessage.MessageLevel.ERROR || m.messageLevel() == android.webkit.ConsoleMessage.MessageLevel.WARNING) android.util.Log.w("DarbakCar", "page: " + m.message() + " @" + m.lineNumber()); return true; }
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) { cb.invoke(origin, origin.startsWith(ORIGIN) && MapScreen.canLocate(car), false); }
        });
        web.addJavascriptInterface(new Object() {
            @JavascriptInterface public void post(String s) { ui.post(() -> { try { listener.onMessage(new JSONObject(s)); } catch (Exception ignored) { } }); }
        }, "CarHost");
        // a window opened from a service is drawn without the GPU unless asked: the map itself would stay empty
        show.getWindow().setFlags(android.view.WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED, android.view.WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED);
        show.setContentView(web, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        show.show(); web.loadUrl(ORIGIN + "/?car=2&k=" + String.format(java.util.Locale.US, "%.2f", k) + "&dark=" + (car.isDarkMode() ? 1 : 0)); // 2: this shell brings its own GPS and voice
    }
    /** call window.Car.fn(args...) */
    void call(String fn, Object... args) {
        if (web == null) return; StringBuilder b = new StringBuilder("window.Car&&Car.").append(fn).append('(');
        for (int i = 0; i < args.length; i++) { if (i > 0) b.append(','); b.append(args[i] instanceof String ? JSONObject.quote((String) args[i]) : String.valueOf(args[i])); }
        web.evaluateJavascript(b.append(')').toString(), null);
    }
    boolean gpu() { return web != null && web.isHardwareAccelerated(); }
    void ask(String js, android.webkit.ValueCallback<String> f) { if (web != null) web.evaluateJavascript(js, f); }
    void sendArea() { if (visible != null && display != null) call("area", visible.left / density, visible.top / density, visible.right / density, visible.bottom / density); }
    @Override public void onVisibleAreaChanged(@NonNull Rect r) { visible = r; sendArea(); }
    @Override public void onScroll(float dx, float dy) { call("pan", dx / density, dy / density); }
    @Override public void onScale(float x, float y, float f) { call("zoom", f); }
    @Override public void onSurfaceDestroyed(@NonNull SurfaceContainer s) { last = null; release(); }
    void release() { if (web != null) { web.loadUrl("about:blank"); web.destroy(); web = null; } if (show != null) { show.dismiss(); show = null; } if (display != null) { display.release(); display = null; } }
}
