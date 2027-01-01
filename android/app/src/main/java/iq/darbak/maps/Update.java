package iq.darbak.maps;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;

/** Keeps the app the same as the website. Only changed files are fetched, each is checked against its fingerprint,
 *  and a version that does not start up properly is thrown away for the one before it. */
@CapacitorPlugin(name = "Update")
public class Update extends Plugin {
    /** what this shell can do; a web version that needs more asks for a new APK */
    static final int LEVEL = 1;
    private static final long PROVE = 60_000, MAX = 40_000_000;
    private static final String CAP = "CapWebViewSettings", PATH = "serverBasePath";
    private final ExecutorService work = Executors.newSingleThreadExecutor();
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final Runnable undo = () -> { if (!revert(getContext())) return; File f = current(getContext()); if (f != null) bridge.setServerBasePath(f.getAbsolutePath()); else bridge.setServerAssetPath("public"); };

    private static SharedPreferences mine(Context c) { return c.getSharedPreferences("darbak-update", Context.MODE_PRIVATE); }
    private static File root(Context c) { return new File(c.getFilesDir(), "www"); }

    /** the folder in use, or null for the files that came with the APK. The car screen asks too */
    public static File current(Context c) { String p = c.getSharedPreferences(CAP, Context.MODE_PRIVATE).getString(PATH, ""); File f = p == null || p.isEmpty() ? null : new File(p); return f != null && new File(f, "index.html").exists() ? f : null; }

    /** before the page opens: a version that was tried and never reported back is not tried again */
    static void guard(Context c) { SharedPreferences s = mine(c); if (s.getString("trial", "").isEmpty()) return; if (s.getInt("tries", 0) >= 1) revert(c); else s.edit().putInt("tries", s.getInt("tries", 0) + 1).commit(); }

    private static boolean revert(Context c) {
        SharedPreferences s = mine(c); String v = s.getString("trial", ""); if (v.isEmpty()) return false;
        c.getSharedPreferences(CAP, Context.MODE_PRIVATE).edit().putString(PATH, s.getString("prev", "")).commit(); s.edit().putString("bad", v).remove("trial").remove("tries").commit(); return true;
    }

    @PluginMethod public void info(PluginCall call) { JSObject o = new JSObject(); o.put("level", LEVEL); o.put("bad", mine(getContext()).getString("bad", "")); call.resolve(o); }

    /** the page is up and working */
    @PluginMethod public void ok(PluginCall call) {
        ui.removeCallbacks(undo); mine(getContext()).edit().remove("trial").remove("tries").commit(); call.resolve();
        work.execute(() -> { File now = current(getContext()); File[] l = root(getContext()).listFiles(); String ready = mine(getContext()).getString("ready", ""); if (l != null) for (File f : l) if (!f.equals(now) && !f.getName().equals(ready)) wipe(f); });
    }

    @PluginMethod public void fetch(PluginCall call) {
        String base = call.getString("base", ""), v = call.getString("v", ""); JSArray files = call.getArray("files");
        if (!base.startsWith("https://") || !v.matches("[A-Za-z0-9_-]{4,64}") || files == null) { call.reject("bad"); return; }
        work.execute(() -> {
            Context c = getContext(); File dir = new File(root(c), v), tmp = new File(root(c), v + ".part");
            try {
                if (!dir.exists()) {
                    wipe(tmp); File old = current(c); long sum = 0;
                    for (int i = 0; i < files.length(); i++) {
                        JSONArray f = files.getJSONArray(i); String p = f.getString(0), sha = f.getString(1); sum += f.getLong(2); File to = new File(tmp, p);
                        if (sum > MAX || !to.getCanonicalPath().startsWith(tmp.getCanonicalPath() + File.separator)) throw new IOException("path"); to.getParentFile().mkdirs();
                        boolean have = false; try (InputStream in = old != null ? new FileInputStream(new File(old, p)) : c.getAssets().open("public/" + p)) { have = copy(in, to, f.getLong(2)).equals(sha); } catch (IOException e) { /* new file */ }
                        if (have) continue;
                        HttpURLConnection h = (HttpURLConnection) new URL(base + p + "?v=" + v).openConnection(); h.setConnectTimeout(20000); h.setReadTimeout(30000); h.setUseCaches(false);
                        try { if (h.getResponseCode() != 200) throw new IOException("http " + h.getResponseCode()); try (InputStream in = h.getInputStream()) { if (!copy(in, to, f.getLong(2)).equals(sha)) throw new IOException("changed " + p); } } finally { h.disconnect(); }
                    }
                    try (OutputStream out = new FileOutputStream(new File(tmp, "app.json"))) { out.write(call.getString("app", "{}").getBytes(java.nio.charset.StandardCharsets.UTF_8)); }
                    if (!tmp.renameTo(dir)) throw new IOException("rename");
                }
                mine(c).edit().putString("ready", v).commit(); call.resolve();
            } catch (Exception e) { wipe(tmp); call.reject(String.valueOf(e.getMessage())); }
        });
    }

    /** switch now; if the new page does not say it is fine, go back by itself */
    @PluginMethod public void apply(PluginCall call) {
        Context c = getContext(); String v = mine(c).getString("ready", ""); File dir = new File(root(c), v); if (v.isEmpty() || !new File(dir, "index.html").exists()) { call.reject("none"); return; }
        mine(c).edit().putString("trial", v).putString("prev", current(c) == null ? "" : current(c).getAbsolutePath()).putInt("tries", 0).remove("ready").commit(); c.getSharedPreferences(CAP, Context.MODE_PRIVATE).edit().putString(PATH, dir.getAbsolutePath()).commit(); call.resolve();
        ui.post(() -> { ui.removeCallbacks(undo); ui.postDelayed(undo, PROVE); bridge.setServerBasePath(dir.getAbsolutePath()); });
    }

    private static String copy(InputStream in, File to, long max) throws IOException {
        try (OutputStream out = new FileOutputStream(to)) { MessageDigest d = MessageDigest.getInstance("SHA-256"); byte[] b = new byte[65536]; long n = 0; for (int k; (k = in.read(b)) > 0; ) { n += k; if (n > max) throw new IOException("size"); d.update(b, 0, k); out.write(b, 0, k); } StringBuilder s = new StringBuilder(); for (byte x : d.digest()) s.append(String.format("%02x", x)); return s.toString(); }
        catch (java.security.NoSuchAlgorithmException e) { throw new IOException(e); }
    }
    private static void wipe(File f) { File[] l = f.listFiles(); if (l != null) for (File x : l) wipe(x); f.delete(); }
}
