package iq.darbak.maps;

import android.content.Intent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** A place that another app handed to us: a tapped location, a map link, or text from the share sheet.
 *  It is passed on as it came; the web part reads it, so new kinds of links need no new APK. */
@CapacitorPlugin(name = "Incoming")
public class Incoming extends Plugin {
    private String waiting = "";

    private static String read(Intent i) {
        if (i == null || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return "";
        String s = Intent.ACTION_VIEW.equals(i.getAction()) ? i.getDataString() : Intent.ACTION_SEND.equals(i.getAction()) ? i.getStringExtra(Intent.EXTRA_TEXT) : null;
        return s == null ? "" : s.length() > 4000 ? s.substring(0, 4000) : s;
    }
    @Override public void load() { waiting = read(getActivity().getIntent()); }
    @Override protected void handleOnNewIntent(Intent i) { super.handleOnNewIntent(i); String s = read(i); if (s.isEmpty()) return; waiting = s; notifyListeners("place", new JSObject()); }
    /** the phone's own page where a person allows Darbak to open map links */
    @PluginMethod public void links(PluginCall call) {
        android.net.Uri me = android.net.Uri.parse("package:" + getContext().getPackageName());
        try { getActivity().startActivity(new Intent(android.os.Build.VERSION.SDK_INT >= 31 ? android.provider.Settings.ACTION_APP_OPEN_BY_DEFAULT_SETTINGS : android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, me)); }
        catch (Exception e) { getActivity().startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, me)); }
        call.resolve();
    }
    /** what came in, once */
    @PluginMethod public void take(PluginCall call) { JSObject o = new JSObject(); o.put("text", waiting); waiting = ""; call.resolve(o); }
}
