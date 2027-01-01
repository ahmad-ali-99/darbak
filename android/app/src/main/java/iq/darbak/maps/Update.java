package iq.darbak.maps;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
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
import org.json.JSONObject;

/** Keeps the app the same as the website. Only changed files are fetched, each is checked against its fingerprint,
 *  the list of fingerprints must carry our seal, and a version that does not start up properly is thrown away for the one before it. */
@CapacitorPlugin(name = "Update")
public class Update extends Plugin {
    /** what this shell can do; a web version that needs more asks for a new APK */
    static final int LEVEL = 2;
    /** the public half of the seal. Its private half never leaves our server, which seals only what our own build asks for */
    private static final String SEAL = "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE5QJWz/UUeEDXfoVJV8AOR8aPl4r7qVAodbOuP2aWOuLO5ivHVafYQQGDtVortyyatJ/tAz9RhhKBI2pkiAzbCQ==";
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

    /** the site's list, if it is ours and newer. Nothing the page says can make the shell install anything else */
    @PluginMethod public void sync(PluginCall call) {
        String base = call.getString("base", ""); if (!base.startsWith("https://")) { call.reject("bad"); return; }
        work.execute(() -> {
            Context c = getContext(); File tmp = null;
            try {
                byte[] list = get(base + "app.json?t=" + System.currentTimeMillis(), 400_000), sig = get(base + "app.sig?t=" + System.currentTimeMillis(), 2_000);
                if (!sealed(list, new String(sig, java.nio.charset.StandardCharsets.UTF_8).trim())) throw new IOException("seal");
                JSONObject site = new JSONObject(new String(list, java.nio.charset.StandardCharsets.UTF_8)), mine = new JSONObject(own(c)); String v = site.getString("v"); JSObject o = new JSObject(); o.put("v", v);
                if (!v.matches("[A-Za-z0-9_-]{4,64}")) throw new IOException("name");
                // never backwards: an old list with an old seal is still an old version
                if (v.equals(mine.optString("v")) || site.getLong("t") <= mine.optLong("t") || v.equals(mine(c).getString("bad", ""))) { o.put("state", "same"); call.resolve(o); return; }
                if (site.optInt("level", 1) > LEVEL) { o.put("state", "shell"); call.resolve(o); return; }
                File dir = new File(root(c), v); tmp = new File(root(c), v + ".part"); JSONArray files = site.getJSONArray("files");
                if (!dir.exists()) {
                    wipe(tmp); File old = current(c); long sum = 0;
                    for (int i = 0; i < files.length(); i++) {
                        JSONArray f = files.getJSONArray(i); String p = f.getString(0), sha = f.getString(1); sum += f.getLong(2); File to = new File(tmp, p);
                        if (sum > MAX || !to.getCanonicalPath().startsWith(tmp.getCanonicalPath() + File.separator)) throw new IOException("path"); to.getParentFile().mkdirs();
                        boolean have = false; try (InputStream in = old != null ? new FileInputStream(new File(old, p)) : c.getAssets().open("public/" + p)) { have = copy(in, to, f.getLong(2)).equals(sha); } catch (IOException e) { /* new file */ }
                        if (have) continue;
                        HttpURLConnection h = open(base + p + "?v=" + v);
                        try { if (h.getResponseCode() != 200) throw new IOException("http " + h.getResponseCode()); try (InputStream in = h.getInputStream()) { if (!copy(in, to, f.getLong(2)).equals(sha)) throw new IOException("changed " + p); } } finally { h.disconnect(); }
                    }
                    try (OutputStream out = new FileOutputStream(new File(tmp, "app.json"))) { out.write(list); }
                    if (!tmp.renameTo(dir)) throw new IOException("rename");
                }
                mine(c).edit().putString("ready", v).commit(); o.put("state", "ready"); call.resolve(o);
            } catch (Exception e) { if (tmp != null) wipe(tmp); call.reject(String.valueOf(e.getMessage())); }
        });
    }
    private static HttpURLConnection open(String u) throws IOException { HttpURLConnection h = (HttpURLConnection) new URL(u).openConnection(); h.setConnectTimeout(20000); h.setReadTimeout(30000); h.setUseCaches(false); return h; }
    private static byte[] get(String u, int max) throws IOException {
        HttpURLConnection h = open(u); try { if (h.getResponseCode() != 200) throw new IOException("http " + h.getResponseCode()); java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream(); byte[] b = new byte[16384]; try (InputStream in = h.getInputStream()) { for (int k; (k = in.read(b)) > 0; ) { if (o.size() + k > max) throw new IOException("size"); o.write(b, 0, k); } } return o.toByteArray(); } finally { h.disconnect(); }
    }
    /** the list that came with the version in use */
    private static String own(Context c) { File f = current(c); try (InputStream in = f != null ? new FileInputStream(new File(f, "app.json")) : c.getAssets().open("public/app.json")) { java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream(); byte[] b = new byte[16384]; for (int k; (k = in.read(b)) > 0; ) o.write(b, 0, k); return o.toString("UTF-8"); } catch (IOException e) { return "{}"; } }
    /** ECDSA P-256 over the fingerprint of the list. The server writes the two numbers side by side; Java wants them wrapped */
    static boolean sealed(byte[] list, String sig) {
        try {
            byte[] q = android.util.Base64.decode(sig, android.util.Base64.DEFAULT); if (q.length != 64) return false; StringBuilder hex = new StringBuilder(); for (byte x : MessageDigest.getInstance("SHA-256").digest(list)) hex.append(String.format("%02x", x));
            byte[] r = new java.math.BigInteger(1, java.util.Arrays.copyOfRange(q, 0, 32)).toByteArray(), t = new java.math.BigInteger(1, java.util.Arrays.copyOfRange(q, 32, 64)).toByteArray(); java.io.ByteArrayOutputStream der = new java.io.ByteArrayOutputStream(); der.write(0x30); der.write(4 + r.length + t.length); der.write(2); der.write(r.length); der.write(r, 0, r.length); der.write(2); der.write(t.length); der.write(t, 0, t.length);
            java.security.Signature s = java.security.Signature.getInstance("SHA256withECDSA"); s.initVerify(java.security.KeyFactory.getInstance("EC").generatePublic(new java.security.spec.X509EncodedKeySpec(android.util.Base64.decode(SEAL, android.util.Base64.DEFAULT)))); s.update(("darbak-update\n" + hex).getBytes(java.nio.charset.StandardCharsets.UTF_8)); return s.verify(der.toByteArray());
        } catch (Exception e) { return false; }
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
