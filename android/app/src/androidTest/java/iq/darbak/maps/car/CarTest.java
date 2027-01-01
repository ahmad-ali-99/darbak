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

    @Test public void hold() throws Exception {
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext(); HandlerThread th = new HandlerThread("car"); th.start();
        ImageReader r = ImageReader.newInstance(1280, 720, PixelFormat.RGBA_8888, 3);
        r.setOnImageAvailableListener(q -> { try (Image i = q.acquireLatestImage()) { if (i == null) return; Image.Plane p = i.getPlanes()[0]; Bitmap b = Bitmap.createBitmap(p.getRowStride() / p.getPixelStride(), 720, Bitmap.Config.ARGB_8888); b.copyPixelsFromBuffer(p.getBuffer()); seen = Bitmap.createBitmap(b, 0, 0, 1280, 720); } catch (Exception e) { Log.w("DarbakCar", e); } }, new Handler(th.getLooper()));
        main(() -> { s = new MapScreen(TestCarContext.createCarContext(app)); s.map.onSurfaceAvailable(new SurfaceContainer(r.getSurface(), 1280, 720, 200)); s.map.onVisibleAreaChanged(new Rect(420, 0, 1280, 720)); });
        Log.i("DarbakCar", "holding"); for (int k = 0; k < 130; k++) { Thread.sleep(1000); if (k % 20 == 19) Log.i("DarbakCar", "colours on the car screen " + colours()); } save("car1"); main(() -> s.map.release());
    }
    @Test public void drives() throws Exception {
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext(); HandlerThread th = new HandlerThread("car"); th.start();
        ImageReader r = ImageReader.newInstance(1280, 720, PixelFormat.RGBA_8888, 3);
        r.setOnImageAvailableListener(q -> { try (Image i = q.acquireLatestImage()) { if (i == null) return; Image.Plane p = i.getPlanes()[0]; Bitmap b = Bitmap.createBitmap(p.getRowStride() / p.getPixelStride(), 720, Bitmap.Config.ARGB_8888); b.copyPixelsFromBuffer(p.getBuffer()); seen = Bitmap.createBitmap(b, 0, 0, 1280, 720); } catch (Exception e) { Log.w("DarbakCar", e); } }, new Handler(th.getLooper()));
        main(() -> { s = new MapScreen(TestCarContext.createCarContext(app)); s.map.onSurfaceAvailable(new SurfaceContainer(r.getSurface(), 1280, 720, 200)); s.map.onVisibleAreaChanged(new Rect(420, 0, 1280, 720)); });
        long t = System.currentTimeMillis(); while (colours() < 40 && System.currentTimeMillis() - t < 45_000) Thread.sleep(500); Log.i("DarbakCar", "map on the car screen after " + (System.currentTimeMillis() - t) + " ms, colours " + colours()); save("car1"); String[] st = new String[1]; main(() -> s.map.ask("[location.href,document.readyState,!!window.Car,!!window.__map,window.__map&&__map.loaded(),window.__map&&__map.getZoom(),innerWidth,innerHeight,document.body.innerText.slice(0,200)].join(' | ')", v -> st[0] = v)); Thread.sleep(3000); Log.i("DarbakCar", "page says " + st[0]); String[] o = new String[2]; main(() -> s.map.ask("(()=>{const px=(m,k)=>m.once('render',()=>{const c=m.getCanvas(),g=c.getContext('webgl2')||c.getContext('webgl'),b=new Uint8Array(4),o=new Set();for(let i=0;i<40;i++){g.readPixels(Math.floor(c.width*(i%8+.5)/8),Math.floor(c.height*(Math.floor(i/8)+.5)/5),1,1,g.RGBA,g.UNSIGNED_BYTE,b);o.add([...b].join())}window.__o[k]=[...o].slice(0,5).join(' ')+' err'+g.getError()+' fb'+(g.getParameter(g.FRAMEBUFFER_BINDING)?1:0)+' '+c.width+'x'+c.height+' aa'+g.getContextAttributes().antialias});window.__o={};__map.on('error',e=>{window.__o.err=String(e.error&&e.error.message)});px(__map,'main');__map.triggerRepaint();const G=__map.constructor,st={version:8,sources:{},layers:[{id:'b',type:'background',paint:{'background-color':'#ff0000'}}]};[[false,1]].forEach(([a,r],i)=>{const d=document.createElement('div');d.style.cssText='position:fixed;z-index:99;width:200px;height:120px;top:20px;left:'+(20+i*210)+'px';document.body.append(d);const m=new G({container:d,style:st,center:[44,33],zoom:9,attributionControl:false,pixelRatio:r,canvasContextAttributes:{antialias:a}});px(m,'t'+i);setTimeout(()=>{px(m,'t'+i);m.triggerRepaint()},2500)});return __map.style&&Object.keys(__map.style.tileManagers||__map.style.sourceCaches||{}).map(k=>k+':'+((__map.style.tileManagers||__map.style.sourceCaches)[k].getIds?.().length)).join()+' | '+['background','water','road'].map(l=>__map.getStyle().layers.filter(x=>x.id.startsWith(l)).length)})()", v -> o[0] = v)); Thread.sleep(6000); main(() -> s.map.ask("JSON.stringify(window.__o)", v -> o[1] = v)); Thread.sleep(1500); Log.i("DarbakCar", "sources " + o[0]); Log.i("DarbakCar", "pixels " + o[1]); save("car2"); assertTrue("the map is drawn", colours() >= 40);
        for (int i = 0; i < 4; i++) { main(() -> s.map.call("fix", 44.34, 33.31, 5, -1, 0)); Thread.sleep(1000); } save("car1"); assertNull(now().getNavigationInfo());
        main(() -> s.open(new Intent("androidx.car.app.action.NAVIGATE", Uri.parse("geo:33.3258,44.4137?q=33.3258,44.4137(Tahrir)")))); t = System.currentTimeMillis(); while (now().getNavigationInfo() == null && System.currentTimeMillis() - t < 60_000) Thread.sleep(500);
        NavigationTemplate n = now(); assertNotNull("guidance is shown", n.getNavigationInfo()); RoutingInfo i = (RoutingInfo) n.getNavigationInfo(); Log.i("DarbakCar", "guidance after " + (System.currentTimeMillis() - t) + " ms: " + i.getCurrentStep().getCue() + " in " + i.getCurrentDistance() + "; left " + n.getDestinationTravelEstimate().getRemainingTimeSeconds() + " s"); Thread.sleep(6000); save("car2");
        main(() -> s.map.call("dark", true)); Thread.sleep(4000); save("car3"); SearchScreen[] q = new SearchScreen[1]; main(() -> { q[0] = new SearchScreen(s.getCarContext(), s); q[0].onGetTemplate(); new ReportScreen(s.getCarContext(), s).onGetTemplate(); s.map.call("stop"); }); t = System.currentTimeMillis(); while (now().getNavigationInfo() != null && System.currentTimeMillis() - t < 15_000) Thread.sleep(300); assertNull("the trip ends", now().getNavigationInfo()); Log.i("DarbakCar", "trip ended, all screens built"); main(() -> s.map.release());
    }
}
