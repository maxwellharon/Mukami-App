package com.drjp.sculptstudio;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Vibrator;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.*;
import android.widget.Toast;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;

public class MainActivity extends Activity {
  private WebView web;
  private ValueCallback<Uri[]> fileCb;
  private Uri camUri;
  private static final int REQ_FILE = 11, REQ_CAM_PERM = 12, REQ_PICK = 21;
  private Uri pickCamUri; private String pickCb = "onNativeImage";
  private static final String HOST = "https://appassets.androidplatform.net/";

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    web = new WebView(this);
    web.setBackgroundColor(0xff140a10);
    getWindow().setStatusBarColor(0xff140a10); getWindow().setNavigationBarColor(0xff140a10);
    setContentView(web);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setDatabaseEnabled(true);
    s.setAllowFileAccess(true); s.setMediaPlaybackRequiresUserGesture(false);
    s.setLoadWithOverviewMode(true); s.setUseWideViewPort(true);
    web.addJavascriptInterface(new Bridge(), "AndroidBridge");
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl();
        if (u.toString().startsWith(HOST)) {
          String p = u.getPath(); if (p == null || p.equals("/")) p = "/index.html";
          try {
            InputStream in = getAssets().open("www" + p);
            WebResourceResponse wr = new WebResourceResponse(mime(p), mime(p).startsWith("text") ? "utf-8" : null, in);
            java.util.HashMap<String, String> hd = new java.util.HashMap<>(); hd.put("Access-Control-Allow-Origin", "*"); hd.put("Cache-Control", "no-cache"); wr.setResponseHeaders(hd);
            return wr;
          } catch (Exception e) { return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, null); }
        }
        return null;
      }
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        String url = r.getUrl().toString();
        if (url.startsWith(HOST)) return false;
        open(url); return true;
      }
    });
    WebView.setWebContentsDebuggingEnabled(true);
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onConsoleMessage(ConsoleMessage m) { android.util.Log.d("JPSculpt", m.message() + " @" + m.sourceId() + ":" + m.lineNumber()); return true; }
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
        if (fileCb != null) fileCb.onReceiveValue(null);
        fileCb = cb; pick(); return true;
      }
    });
    if (b != null) web.restoreState(b); else web.loadUrl(HOST + "index.html");
  }

  private void pick() {
    Intent gal = new Intent(Intent.ACTION_GET_CONTENT); gal.setType("image/*"); gal.addCategory(Intent.CATEGORY_OPENABLE);
    ArrayList<Intent> extra = new ArrayList<>();
    camUri = null;
    try {
      Intent cam = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
      if (Build.VERSION.SDK_INT >= 29) {
        ContentValues cv = new ContentValues(); cv.put(MediaStore.Images.Media.DISPLAY_NAME, "jp_" + System.currentTimeMillis() + ".jpg");
        cv.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
        camUri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cv);
        if (camUri != null) { cam.putExtra(MediaStore.EXTRA_OUTPUT, camUri); cam.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION); }
      }
      extra.add(cam);
    } catch (Exception e) { camUri = null; }
    Intent ch = Intent.createChooser(gal, "Choose or take a photo");
    ch.putExtra(Intent.EXTRA_INITIAL_INTENTS, extra.toArray(new Intent[0]));
    try { startActivityForResult(ch, REQ_FILE); } catch (Exception e) { fileCb.onReceiveValue(null); fileCb = null; }
  }

  @Override public void onRequestPermissionsResult(int rc, String[] p, int[] g) {
    if (rc == REQ_CAM_PERM) { /* chooser already shown with gallery; camera available next time */ }
  }

  private void pickNative(String src) {
    pickCamUri = null;
    try {
      if ("camera".equals(src)) {
        Intent cam = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        ContentValues cv = new ContentValues(); cv.put(MediaStore.Images.Media.DISPLAY_NAME, "jp_" + System.currentTimeMillis() + ".jpg"); cv.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
        try { pickCamUri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cv); } catch (Exception e) { pickCamUri = null; }
        if (pickCamUri != null) { cam.putExtra(MediaStore.EXTRA_OUTPUT, pickCamUri); cam.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION); }
        getSharedPreferences("jp", 0).edit().putString("camUri", pickCamUri == null ? "" : pickCamUri.toString()).apply();
        startActivityForResult(cam, REQ_PICK);
      } else {
        Intent gal = new Intent(Intent.ACTION_GET_CONTENT); gal.setType("image/*"); gal.addCategory(Intent.CATEGORY_OPENABLE);
        startActivityForResult(Intent.createChooser(gal, "Choose a photo"), REQ_PICK);
      }
    } catch (Exception e) { js("window.onNativeImageError&&window.onNativeImageError('" + e.getClass().getSimpleName() + "')"); }
  }
  private void js(String code) { runOnUiThread(() -> { try { web.evaluateJavascript(code, null); } catch (Exception ignored) {} }); }
  private void deliver(Uri u) {
    new Thread(() -> {
      try {
        android.graphics.BitmapFactory.Options o = new android.graphics.BitmapFactory.Options(); o.inJustDecodeBounds = true;
        try (InputStream in = getContentResolver().openInputStream(u)) { android.graphics.BitmapFactory.decodeStream(in, null, o); }
        int max = Math.max(o.outWidth, o.outHeight), ss = 1; while (max / (ss * 2) >= 1600) ss *= 2;
        android.graphics.BitmapFactory.Options o2 = new android.graphics.BitmapFactory.Options(); o2.inSampleSize = ss;
        android.graphics.Bitmap bm;
        try (InputStream in = getContentResolver().openInputStream(u)) { bm = android.graphics.BitmapFactory.decodeStream(in, null, o2); }
        if (bm == null && Build.VERSION.SDK_INT >= 28) { bm = android.graphics.ImageDecoder.decodeBitmap(android.graphics.ImageDecoder.createSource(getContentResolver(), u), (dec, info, s2) -> { int m = Math.max(info.getSize().getWidth(), info.getSize().getHeight()); if (m > 1600) { float k = 1600f / m; dec.setTargetSize(Math.round(info.getSize().getWidth() * k), Math.round(info.getSize().getHeight() * k)); } dec.setAllocator(android.graphics.ImageDecoder.ALLOCATOR_SOFTWARE); }); }
        if (bm == null) throw new Exception("decode");
        int rot = 0;
        try (InputStream in = getContentResolver().openInputStream(u)) { android.media.ExifInterface ex = new android.media.ExifInterface(in); int or = ex.getAttributeInt(android.media.ExifInterface.TAG_ORIENTATION, 1); rot = or == 6 ? 90 : or == 3 ? 180 : or == 8 ? 270 : 0; } catch (Exception ignored) {}
        float k = Math.min(1f, 1600f / Math.max(bm.getWidth(), bm.getHeight()));
        android.graphics.Matrix mx = new android.graphics.Matrix(); mx.postScale(k, k); if (rot != 0) mx.postRotate(rot);
        android.graphics.Bitmap out = android.graphics.Bitmap.createBitmap(bm, 0, 0, bm.getWidth(), bm.getHeight(), mx, true);
        java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream(); out.compress(android.graphics.Bitmap.CompressFormat.JPEG, 90, bo);
        byte[] by = bo.toByteArray();
        try (java.io.FileOutputStream fo = new java.io.FileOutputStream(new java.io.File(getCacheDir(), "last_pick.jpg"))) { fo.write(by); } catch (Exception ignored) {}
        String b64 = Base64.encodeToString(by, Base64.NO_WRAP);
        js("window.onNativeImage&&window.onNativeImage('data:image/jpeg;base64," + b64 + "')");
      } catch (Throwable e) { js("window.onNativeImageError&&window.onNativeImageError('" + e.getClass().getSimpleName() + "')"); }
    }).start();
  }

  @Override protected void onActivityResult(int rc, int res, Intent data) {
    if (rc == REQ_PICK) {
      Uri cu = pickCamUri; if (cu == null) { String sv = getSharedPreferences("jp", 0).getString("camUri", ""); if (!sv.isEmpty()) cu = Uri.parse(sv); }
      if (res == RESULT_OK) {
        if (data != null && data.getData() != null) deliver(data.getData());
        else if (cu != null && sizeOf(cu) > 0) deliver(cu);
        else if (data != null && data.getExtras() != null && data.getExtras().get("data") instanceof android.graphics.Bitmap) {
          try { android.graphics.Bitmap bm = (android.graphics.Bitmap) data.getExtras().get("data"); java.io.File f = new java.io.File(getCacheDir(), "cam.jpg"); java.io.FileOutputStream fo = new java.io.FileOutputStream(f); bm.compress(android.graphics.Bitmap.CompressFormat.JPEG, 92, fo); fo.close(); deliver(Uri.fromFile(f)); } catch (Exception e) { js("window.onNativeImageError&&window.onNativeImageError('cam')"); }
        } else js("window.onNativeImageError&&window.onNativeImageError('empty')");
      } else js("window.onNativeImageCancel&&window.onNativeImageCancel()");
      getSharedPreferences("jp", 0).edit().putString("camUri", "").apply();
      super.onActivityResult(rc, res, data); return;
    }
    if (rc == REQ_FILE && fileCb != null) {
      Uri[] out = null;
      if (res == RESULT_OK) {
        if (data != null && data.getData() != null) out = new Uri[]{data.getData()};
        else if (camUri != null && sizeOf(camUri) > 0) out = new Uri[]{camUri};
        else if (data != null && data.getExtras() != null && data.getExtras().get("data") instanceof android.graphics.Bitmap) {
          try {
            android.graphics.Bitmap bm = (android.graphics.Bitmap) data.getExtras().get("data");
            java.io.File f = new java.io.File(getCacheDir(), "cam_" + System.currentTimeMillis() + ".jpg");
            java.io.FileOutputStream fo = new java.io.FileOutputStream(f); bm.compress(android.graphics.Bitmap.CompressFormat.JPEG, 92, fo); fo.close();
            out = new Uri[]{Uri.fromFile(f)};
          } catch (Exception ignored) {}
        }
      }
      if (camUri != null && (out == null || !camUri.equals(out[0]))) { try { getContentResolver().delete(camUri, null, null); } catch (Exception ignored) {} }
      fileCb.onReceiveValue(out); fileCb = null;
    }
    super.onActivityResult(rc, res, data);
  }

  private long sizeOf(Uri u) {
    try (android.content.res.AssetFileDescriptor fd = getContentResolver().openAssetFileDescriptor(u, "r")) { return fd == null ? 0 : fd.getLength(); } catch (Exception e) { return 0; }
  }
  private static String mime(String p) {
    p = p.toLowerCase();
    if (p.endsWith(".html")) return "text/html"; if (p.endsWith(".js")) return "text/javascript";
    if (p.endsWith(".css")) return "text/css"; if (p.endsWith(".png")) return "image/png";
    if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg"; if (p.endsWith(".svg")) return "image/svg+xml";
    if (p.endsWith(".json")) return "application/json"; if (p.endsWith(".webp")) return "image/webp";
    if (p.endsWith(".woff2")) return "font/woff2"; if (p.endsWith(".wasm")) return "application/wasm";
    return "application/octet-stream";
  }

  private void open(String url) {
    try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); }
    catch (Exception e) { Toast.makeText(this, "No app to open this", Toast.LENGTH_SHORT).show(); }
  }

  class Bridge {
    @JavascriptInterface public void print() {
      runOnUiThread(() -> {
        PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
        pm.print("JP Sculpt Quote", web.createPrintDocumentAdapter("MG_Sculpt_Quote"), new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
      });
    }
    @JavascriptInterface public void pickImage(String src) { runOnUiThread(() -> pickNative(src)); }
    @JavascriptInterface public String lastPick() {
      try { java.io.File f = new java.io.File(getCacheDir(), "last_pick.jpg"); if (!f.exists() || System.currentTimeMillis() - f.lastModified() > 180000) return "";
        byte[] by = new byte[(int) f.length()]; try (java.io.FileInputStream fi = new java.io.FileInputStream(f)) { int o = 0; while (o < by.length) { int r = fi.read(by, o, by.length - o); if (r < 0) break; o += r; } }
        f.setLastModified(0); return "data:image/jpeg;base64," + Base64.encodeToString(by, Base64.NO_WRAP); } catch (Exception e) { return ""; }
    }
    @JavascriptInterface public void shareImage(String dataUrl, String text) {
      try {
        byte[] bytes = Base64.decode(dataUrl.substring(dataUrl.indexOf(',') + 1), Base64.DEFAULT);
        ContentValues cv = new ContentValues(); cv.put(MediaStore.Images.Media.DISPLAY_NAME, "MG_Sculpt_share_" + System.currentTimeMillis() + ".jpg"); cv.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
        if (Build.VERSION.SDK_INT >= 29) cv.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/JP Sculpt");
        Uri u = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cv); OutputStream os = getContentResolver().openOutputStream(u); os.write(bytes); os.close();
        runOnUiThread(() -> { Intent i = new Intent(Intent.ACTION_SEND); i.setType("image/jpeg"); i.putExtra(Intent.EXTRA_STREAM, u); i.putExtra(Intent.EXTRA_TEXT, text); i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION); startActivity(Intent.createChooser(i, "Share")); });
      } catch (Exception e) { runOnUiThread(() -> Toast.makeText(MainActivity.this, "Could not share image", Toast.LENGTH_SHORT).show()); }
    }
    @JavascriptInterface public void openUrl(String url) { runOnUiThread(() -> open(url)); }
    @JavascriptInterface public void vibrate(int ms) { try { ((Vibrator) getSystemService(VIBRATOR_SERVICE)).vibrate(ms); } catch (Exception ignored) {} }
    @JavascriptInterface public void share(String text) {
      runOnUiThread(() -> { Intent i = new Intent(Intent.ACTION_SEND); i.setType("text/plain"); i.putExtra(Intent.EXTRA_TEXT, text); startActivity(Intent.createChooser(i, "Share")); });
    }
    @JavascriptInterface public void saveImage(String dataUrl) {
      try {
        String b64 = dataUrl.substring(dataUrl.indexOf(',') + 1);
        byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
        boolean png = dataUrl.startsWith("data:image/png");
        ContentValues cv = new ContentValues();
        cv.put(MediaStore.Images.Media.DISPLAY_NAME, "MG_Sculpt_" + System.currentTimeMillis() + (png ? ".png" : ".jpg"));
        cv.put(MediaStore.Images.Media.MIME_TYPE, png ? "image/png" : "image/jpeg");
        if (Build.VERSION.SDK_INT >= 29) cv.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/JP Sculpt");
        Uri u = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cv);
        OutputStream os = getContentResolver().openOutputStream(u); os.write(bytes); os.close();
        runOnUiThread(() -> Toast.makeText(MainActivity.this, "Saved to Pictures", Toast.LENGTH_SHORT).show());
      } catch (Exception e) { runOnUiThread(() -> Toast.makeText(MainActivity.this, "Could not save image", Toast.LENGTH_SHORT).show()); }
    }
  }

  @Override public void onBackPressed() {
    web.evaluateJavascript("(window.appBack&&window.appBack())?'1':'0'", v -> { if (!"\"1\"".equals(v)) finish(); });
  }
  @Override protected void onSaveInstanceState(Bundle o) { super.onSaveInstanceState(o); web.saveState(o); }
}
