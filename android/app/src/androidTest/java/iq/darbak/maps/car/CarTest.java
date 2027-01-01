package iq.darbak.maps.car;

import static org.junit.Assert.*;

import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.media.Image;
import android.media.ImageReader;
import android.net.Uri;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.Log;
import androidx.car.app.SurfaceContainer;
import androidx.car.app.navigation.model.NavigationTemplate;
import androidx.car.app.navigation.model.RoutingInfo;
import androidx.car.app.testing.TestCarContext;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.io.FileOutputStream;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Stands in for the car: gives the app a screen of a car's size, asks for a place, and drives. */
@RunWith(AndroidJUnit4.class)
public class CarTest {
    private volatile Bitmap seen; private MapScreen s;

    private void main(Runnable r) { InstrumentationRegistry.getInstrumentation().runOnMainSync(r); }
    private NavigationTemplate now() { NavigationTemplate[] t = new NavigationTemplate[1]; main(() -> t[0] = (NavigationTemplate) s.onGetTemplate()); return t[0]; }
    private int colours() { Bitmap b = seen; if (b == null) return 0; java.util.HashSet<Integer> c = new java.util.HashSet<>(); for (int x = 20; x < b.getWidth(); x += 17) for (int y = 20; y < b.getHeight(); y += 13) c.add(b.getPixel(x, y)); return c.size(); }
    private void save(String n) throws Exception { File f = new File(InstrumentationRegistry.getInstrumentation().getTargetContext().getExternalFilesDir(null), n + ".jpg"); try (FileOutputStream o = new FileOutputStream(f)) { Bitmap.createScaledBitmap(seen, 640, 360, true).compress(Bitmap.CompressFormat.JPEG, 60, o); } }

    @Test public void drives() throws Exception {
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext(); HandlerThread th = new HandlerThread("car"); th.start();
        ImageReader r = ImageReader.newInstance(1280, 720, PixelFormat.RGBA_8888, 3);
        r.setOnImageAvailableListener(q -> { try (Image i = q.acquireLatestImage()) { if (i == null) return; Image.Plane p = i.getPlanes()[0]; Bitmap b = Bitmap.createBitmap(p.getRowStride() / p.getPixelStride(), 720, Bitmap.Config.ARGB_8888); b.copyPixelsFromBuffer(p.getBuffer()); seen = Bitmap.createBitmap(b, 0, 0, 1280, 720); } catch (Exception e) { Log.w("DarbakCar", e); } }, new Handler(th.getLooper()));
        main(() -> { s = new MapScreen(TestCarContext.createCarContext(app)); s.map.onSurfaceAvailable(new SurfaceContainer(r.getSurface(), 1280, 720, 200)); s.map.onVisibleAreaChanged(new Rect(420, 0, 1280, 720)); });
        long t = System.currentTimeMillis(); while (colours() < 40 && System.currentTimeMillis() - t < 90_000) Thread.sleep(500); Log.i("DarbakCar", "map on the car screen after " + (System.currentTimeMillis() - t) + " ms, colours " + colours()); save("car1"); String[] e = new String[3]; main(() -> { Log.i("DarbakCar", "gpu window " + s.map.gpu()); s.map.ask("(()=>{const c=document.querySelector('#map canvas'),g=c.getContext('webgl2')||c.getContext('webgl'),d=g.getExtension('WEBGL_debug_renderer_info');window.__px='no render';__map.once('render',()=>{const b=new Uint8Array(4*64),o=new Set();for(let i=0;i<40;i++){g.readPixels(Math.floor(c.width*(i%8+.5)/8),Math.floor(c.height*(Math.floor(i/8)+.5)/5),1,1,g.RGBA,g.UNSIGNED_BYTE,b);o.add(b.slice(0,4).join())}window.__px=[...o].slice(0,12).join(' ; ')});__map.triggerRepaint();return [c.width,c.height,getComputedStyle(c).visibility,g.isContextLost(),d&&g.getParameter(d.UNMASKED_RENDERER_WEBGL),document.visibilityState,document.documentElement.className].join(' | ')})()", v -> e[0] = v); });
        Thread.sleep(3000); main(() -> s.map.ask("window.__px", v -> e[1] = v)); main(() -> s.map.ask("(()=>{const k=document.createElement('canvas');k.width=k.height=200;k.style.cssText='position:fixed;left:40px;top:40px;z-index:99';document.body.append(k);const g=k.getContext('webgl');g.clearColor(1,.5,0,1);g.clear(16384);const t=document.createElement('canvas');t.width=t.height=200;t.style.cssText='position:fixed;left:260px;top:40px;z-index:99';document.body.append(t);const q=t.getContext('2d');q.fillStyle='lime';q.fillRect(0,0,200,200);return 1})()", v -> e[2] = v)); Thread.sleep(3000); Log.i("DarbakCar", "canvas " + e[0]); Log.i("DarbakCar", "drawn inside " + e[1]); save("car2"); String[] st = new String[1]; main(() -> s.map.ask("[location.href,document.readyState,!!window.Car,!!window.__map,window.__map&&__map.loaded(),window.__map&&__map.getZoom(),innerWidth,innerHeight,document.body.innerText.slice(0,200)].join(' | ')", v -> st[0] = v)); Thread.sleep(3000); Log.i("DarbakCar", "page says " + st[0]); assertTrue("the map is drawn", colours() >= 40);
        for (int i = 0; i < 4; i++) { main(() -> s.map.call("fix", 44.34, 33.31, 5, -1, 0)); Thread.sleep(1000); } save("car1"); assertNull(now().getNavigationInfo());
        main(() -> s.open(new Intent("androidx.car.app.action.NAVIGATE", Uri.parse("geo:33.3258,44.4137?q=33.3258,44.4137(Tahrir)")))); t = System.currentTimeMillis(); while (now().getNavigationInfo() == null && System.currentTimeMillis() - t < 60_000) Thread.sleep(500);
        NavigationTemplate n = now(); assertNotNull("guidance is shown", n.getNavigationInfo()); RoutingInfo i = (RoutingInfo) n.getNavigationInfo(); Log.i("DarbakCar", "guidance after " + (System.currentTimeMillis() - t) + " ms: " + i.getCurrentStep().getCue() + " in " + i.getCurrentDistance() + "; left " + n.getDestinationTravelEstimate().getRemainingTimeSeconds() + " s"); Thread.sleep(6000); save("car2");
        main(() -> s.map.call("dark", true)); Thread.sleep(4000); save("car3"); SearchScreen[] q = new SearchScreen[1]; main(() -> { q[0] = new SearchScreen(s.getCarContext(), s); q[0].onGetTemplate(); new ReportScreen(s.getCarContext(), s).onGetTemplate(); s.map.call("stop"); }); t = System.currentTimeMillis(); while (now().getNavigationInfo() != null && System.currentTimeMillis() - t < 15_000) Thread.sleep(300); assertNull("the trip ends", now().getNavigationInfo()); Log.i("DarbakCar", "trip ended, all screens built"); main(() -> s.map.release());
    }
}
