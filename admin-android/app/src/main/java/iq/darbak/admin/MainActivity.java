package iq.darbak.admin;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;

/** A window on the management page. The page looks for a newer version of itself, so this shell hardly ever needs replacing. */
public class MainActivity extends Activity {
    static final String HOST = "ahmad-ali-99.github.io", PATH = "/darbak/admin/", HOME = "https://" + HOST + PATH;
    private WebView web; private FrameLayout box; private ValueCallback<Uri[]> wanted; private boolean broken; private ConnectivityManager net; private ConnectivityManager.NetworkCallback watch;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b); box = new FrameLayout(this); box.setBackgroundColor(Color.parseColor("#0b2b36")); setContentView(box);
        box.setOnApplyWindowInsetsListener((v, i) -> { // the page stays clear of the clock, the gesture bar and the keyboard
            if (Build.VERSION.SDK_INT >= 30) { android.graphics.Insets s = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime()); v.setPadding(s.left, s.top, s.right, s.bottom); return WindowInsets.CONSUMED; }
            v.setPadding(i.getSystemWindowInsetLeft(), i.getSystemWindowInsetTop(), i.getSystemWindowInsetRight(), i.getSystemWindowInsetBottom()); return i.consumeSystemWindowInsets();
        });
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        open(); if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        net = getSystemService(ConnectivityManager.class); watch = new ConnectivityManager.NetworkCallback() { @Override public void onAvailable(Network n) { runOnUiThread(() -> { if (broken) home(); }); } };
        try { net.registerDefaultNetworkCallback(watch); } catch (RuntimeException e) { watch = null; }
    }
    private void home() { broken = false; web.loadUrl(HOME); }
    private void open() {
        web = new WebView(this); web.setBackgroundColor(Color.parseColor("#eef3f3")); WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW); s.setTextZoom(100);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { // only our own page opens in here; anything else goes to the phone's browser or dialler
                Uri u = r.getUrl(); if ("https".equals(u.getScheme()) && HOST.equals(u.getHost()) && u.getPath() != null && u.getPath().startsWith(PATH)) return false;
                if (r.isForMainFrame() && ("https".equals(u.getScheme()) || "tel".equals(u.getScheme()))) try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { /* nothing opens it */ } return true;
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) offline(); }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { box.removeView(web); web.destroy(); open(); return true; }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> f, FileChooserParams p) { if (wanted != null) wanted.onReceiveValue(null); wanted = f; try { startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*"), 1); } catch (ActivityNotFoundException e) { wanted = null; return false; } return true; }
        });
        box.addView(web, new FrameLayout.LayoutParams(-1, -1)); home();
    }
    private void offline() {
        broken = true; web.loadDataWithBaseURL(null, "<!doctype html><html lang=ar dir=rtl><meta name=viewport content='width=device-width'><body style='margin:0;height:100vh;display:grid;place-content:center;justify-items:center;gap:14px;background:#eef3f3;color:#12242f;font:600 19px serif;text-align:center'><div id=off>لا يوجد اتصال بالإنترنت</div><div style='font-size:15px;color:#566a76'>تفتح اللوحة وحدها عند عودة الاتصال</div><a href='" + HOME + "' style='background:#0a7f8c;color:#fff;padding:12px 26px;border-radius:16px;text-decoration:none'>إعادة المحاولة</a>", "text/html", "utf-8", null);
    }
    /** closes an open box, then goes up a page, then leaves the app */
    private void back() {
        if (broken) { moveTaskToBack(true); return; }
        web.evaluateJavascript("(()=>{const d=document.querySelector('dialog [data-n], dialog [data-x]'),b=d||document.querySelector('[data-back]')||document.querySelector('nav button:not([aria-current])')&&document.querySelector('nav button:first-of-type:not([aria-current])');if(b){b.click();return 1}return 0})()", r -> { if (!"1".equals(r)) moveTaskToBack(true); });
    }
    @Override public void onBackPressed() { back(); }
    @Override protected void onActivityResult(int q, int r, Intent d) { super.onActivityResult(q, r, d); if (wanted != null) { wanted.onReceiveValue(r == RESULT_OK && d != null && d.getData() != null ? new Uri[]{d.getData()} : null); wanted = null; } }
    @Override protected void onPause() { super.onPause(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() { if (watch != null) net.unregisterNetworkCallback(watch); box.removeView(web); web.destroy(); super.onDestroy(); }
}
