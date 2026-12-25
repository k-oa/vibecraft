package app.vibecraft;

import android.app.Activity;
import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Bundle;
import android.view.Surface;
import android.view.View;
import android.webkit.*;

/**
 * Full-screen WebView host.
 *  - Serves assets/ at https://app.local/ (Project 1): ES modules, module workers and fetch() of the JSON resources
 *    need a real origin, file:// does not work for them.
 *  - Native.gyro() (Project 2): gyro rotation since the last poll, used to aim the bow.
 *  - Droid.mem() (Project 1): RAM line in the Stats panel.
 *  - Droid.share(name, text, title): saves a problem report (client/debug/Recorder.js) and opens the share sheet (Reports.java serves it).
 *  - Lan: local network multiplayer (Lan.java; used by client/net/lan.js). Broadcast discovery needs a Wi-Fi
 *    multicast lock (some phones drop broadcasts without it); the host keeps it while the game runs.
 */
public class Main extends Activity implements SensorEventListener {
  private WebView w;
  private SensorManager sm;
  private float ux = 0, uy = 0, uz = 1;   // "up" in screen coordinates (from gravity)
  private double yaw = 0, pitch = 0;      // gyro angle accumulated since last JS poll (radians)
  private long last = 0;
  private Lan lan;
  private android.net.wifi.WifiManager.MulticastLock multicast;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    sm = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
    w = new WebView(this);
    w.getSettings().setJavaScriptEnabled(true);
    w.getSettings().setDomStorageEnabled(true);
    w.addJavascriptInterface(this, "Native");
    w.addJavascriptInterface(new Object() {
      @JavascriptInterface public String mem() {
        android.app.ActivityManager.MemoryInfo m = new android.app.ActivityManager.MemoryInfo();
        ((android.app.ActivityManager) getSystemService("activity")).getMemoryInfo(m);
        return "Device RAM " + (m.totalMem - m.availMem) / 1048576 + " / " + m.totalMem / 1048576
            + " MB\nApp process " + android.os.Debug.getPss() / 1024 + " MB (without WebView renderer)";
      }
      /** the screen stays on while the speed is measured */
      @JavascriptInterface public void awake(final boolean on) { runOnUiThread(new Runnable() { public void run() { w.setKeepScreenOn(on); } }); }
      @JavascriptInterface public void share(String name, String text, String title) {
        try {
          final android.net.Uri uri = Reports.save(Main.this, name, text);
          android.content.Intent i = new android.content.Intent(android.content.Intent.ACTION_SEND);
          i.setType("application/json"); i.putExtra(android.content.Intent.EXTRA_STREAM, uri); i.putExtra(android.content.Intent.EXTRA_SUBJECT, title); i.putExtra(android.content.Intent.EXTRA_TEXT, title);
          i.setClipData(android.content.ClipData.newRawUri(name, uri)); i.addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
          final android.content.Intent chooser = android.content.Intent.createChooser(i, "Send the report"); chooser.addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
          runOnUiThread(new Runnable() { public void run() { startActivity(chooser); } });
        } catch (Exception e) { throw new RuntimeException(e.toString()); }
      }
    }, "Droid");
    // no haptic "long press" buzz and no long-click handling: hold gestures belong to the game
    lan = new Lan(android.os.Build.MODEL);
    android.net.wifi.WifiManager wifi = (android.net.wifi.WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
    if (wifi != null) { multicast = wifi.createMulticastLock("vibecraft-lan"); multicast.setReferenceCounted(false); }
    w.addJavascriptInterface(new Object() {
      @JavascriptInterface public String name() { return lan.name(); }
      @JavascriptInterface public void discover(int ms) { lock(); lan.discover(ms); }
      @JavascriptInterface public String found() { return lan.found(); }
      @JavascriptInterface public int host(String fingerprint) { lock(); return lan.host(fingerprint); }
      @JavascriptInterface public boolean join(String ip, int port) { return lan.join(ip, port); }
      @JavascriptInterface public void send(int id, String b64) { lan.send(id, b64); }
      @JavascriptInterface public void close(int id) { lan.close(id); }
      @JavascriptInterface public String poll() { return lan.poll(); }
      @JavascriptInterface public String addresses() { return lan.addresses(); }
    }, "Lan");
    w.setHapticFeedbackEnabled(false);
    w.setLongClickable(false);
    w.setOnLongClickListener(new View.OnLongClickListener() { public boolean onLongClick(View v) { return true; } });
    w.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
        if (!"app.local".equals(r.getUrl().getHost())) return null;
        String path = r.getUrl().getPath().substring(1);
        String mime = path.endsWith(".js") || path.endsWith(".mjs") ? "text/javascript" : path.endsWith(".css") ? "text/css"
            : path.endsWith(".json") ? "application/json" : path.endsWith(".png") ? "image/png" : path.endsWith(".woff2") ? "font/woff2" : "text/html";
        try { return new WebResourceResponse(mime, "utf-8", getAssets().open(path)); }
        catch (Exception e) { return null; }
      }
    });
    setContentView(w);
    w.loadUrl("https://app.local/client/index.html");
  }

  // Device axes -> screen axes (x right, y up, z out of screen) for the current rotation.
  private float[] scr(float[] v) {
    int r = getWindowManager().getDefaultDisplay().getRotation();
    if (r == Surface.ROTATION_90) return new float[]{v[1], -v[0], v[2]};
    if (r == Surface.ROTATION_270) return new float[]{-v[1], v[0], v[2]};
    if (r == Surface.ROTATION_180) return new float[]{-v[0], -v[1], v[2]};
    return new float[]{v[0], v[1], v[2]};
  }

  public synchronized void onSensorChanged(SensorEvent e) {
    float[] v = scr(e.values);
    if (e.sensor.getType() == Sensor.TYPE_GYROSCOPE) {
      if (last != 0) {
        double dt = (e.timestamp - last) * 1e-9;
        yaw += (v[0] * ux + v[1] * uy + v[2] * uz) * dt;  // rotation about world-up (turn left = +)
        pitch += v[0] * dt;                               // rotation about screen-right (look up = +)
      }
      last = e.timestamp;
    } else {
      float n = (float) Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
      if (n > 0.1f) { ux = v[0] / n; uy = v[1] / n; uz = v[2] / n; }
    }
  }
  public void onAccuracyChanged(Sensor s, int a) {}

  @JavascriptInterface public synchronized String gyro() { String s = yaw + "," + pitch; yaw = 0; pitch = 0; return s; }

  @Override protected void onResume() {
    super.onResume(); w.onResume(); last = 0;
    Sensor g = sm.getDefaultSensor(Sensor.TYPE_GYROSCOPE), up = sm.getDefaultSensor(Sensor.TYPE_GRAVITY);
    if (up == null) up = sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
    if (g != null) sm.registerListener(this, g, SensorManager.SENSOR_DELAY_GAME);
    if (up != null) sm.registerListener(this, up, SensorManager.SENSOR_DELAY_GAME);
  }
  private void lock() { try { if (multicast != null && !multicast.isHeld()) multicast.acquire(); } catch (Exception e) { } }
  @Override protected void onDestroy() {
    lan.stop();
    if (multicast != null && multicast.isHeld()) multicast.release();
    super.onDestroy();
  }
  /** back closes the window that is open, or opens the menu (client/main.js); it leaves only when the game did not start: worlds are not saved */
  @Override public void onBackPressed() {
    w.evaluateJavascript("!!(window.vibecraftBack && vibecraftBack())", new ValueCallback<String>() {
      @Override public void onReceiveValue(String v) { if (!"true".equals(v)) finish(); }
    });
  }
  @Override protected void onPause() { super.onPause(); w.onPause(); sm.unregisterListener(this); }

  @Override public void onWindowFocusChanged(boolean f) {
    super.onWindowFocusChanged(f);
    if (f) getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
      | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION);
  }
}
