package app.ellify.player;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.widget.FrameLayout;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.LinkedHashSet;
import java.util.Collections;

/** Offline reader for Ellify's shared player, not a remote website or general browser. */
public final class MainActivity extends Activity {
    private static final int PICK_AUDIO = 17;
    private static final int PICK_NATIVE = 18;
    private String nativeRequest;
    private AndroidBridge bridge;
    private static final int SURFACE = Color.rgb(19, 23, 19);
    private WebView player;
    private ValueCallback<Uri[]> pending;
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        setVolumeControlStream(android.media.AudioManager.STREAM_MUSIC);
        player = new WebView(this);
        player.setBackgroundColor(SURFACE);
        FrameLayout surface = new FrameLayout(this);
        surface.setBackgroundColor(SURFACE);
        surface.addView(player, new FrameLayout.LayoutParams(-1, -1));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
            surface.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets pad = insets.getInsets(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(pad.left, pad.top, pad.right, pad.bottom);
                return insets;
            });
        }
        setContentView(surface);
        WebSettings settings = player.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        // Native imports use ContentResolver only for explicit system-picker selections.
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(player, false);
        player.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest req) {
                // No external protocols or top-level navigation to user-provided documents.
                return !isHome(req.getUrl());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest req) {
                Uri u = req.getUrl();
                String key = AssetPolicy.asset(u.getScheme(), u.getHost(), u.getPort(), req.getMethod(), u.getEncodedPath());
                if (key == null) return unavailable();
                try {
                    String mime = AssetPolicy.mime(key);
                    String encoding = (mime.startsWith("text/") || mime.contains("javascript")
                        || mime.contains("json") || mime.contains("svg")) ? "UTF-8" : null;
                    return new WebResourceResponse(mime, encoding, 200, "OK",
                        assetHeaders(), getAssets().open(key));
                } catch (IOException missing) { return unavailable(); }
            }
        });
        player.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams params) {
                // Only trusted, packaged foreground UI can open the system picker.
                if (w.getUrl() == null || !isHome(Uri.parse(w.getUrl())) || pending != null) {
                    cb.onReceiveValue(null);
                    return true;
                }
                pending = cb;
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"audio/*", "application/ogg", "application/flac"});
                i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try { startActivityForResult(i, PICK_AUDIO); }
                catch (ActivityNotFoundException e) {
                    finishPick(null);
                    Toast.makeText(MainActivity.this, "No audio document picker is available.", Toast.LENGTH_LONG).show();
                }
                return true;
            }
        });
        bridge=new AndroidBridge(this); player.addJavascriptInterface(bridge,"EllifyNative"); player.loadUrl(AssetPolicy.HOME);
    }
    private static java.util.Map<String,String> assetHeaders() {
        java.util.Map<String,String> h=new java.util.HashMap<>();
        h.put("Cache-Control","no-store");
        h.put("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'");
        return h;
    }
    void deliverNative(String key,org.json.JSONObject result) {
        if(player!=null&&player.getUrl()!=null&&isHome(Uri.parse(player.getUrl()))) player.evaluateJavascript("globalThis.__ellifyAndroidResult?.("+org.json.JSONObject.quote(key)+","+result.toString()+")",null);
    }
    void pickNative(String key) {
        if(nativeRequest!=null){bridge.reply(key,null,"Picker already open");return;}
        nativeRequest=key;
        Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");i.putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"audio/*","application/ogg","application/flac"});
        i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try{startActivityForResult(i,PICK_NATIVE);}catch(ActivityNotFoundException e){nativeRequest=null;bridge.reply(key,null,"No audio document picker is available");}
    }
    private static boolean isHome(Uri u) {
        return u != null && AssetPolicy.HOME.equals(u.buildUpon().fragment(null).build().toString());
    }
    private static WebResourceResponse unavailable() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
            Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }
    private static void addPick(LinkedHashSet<Uri> picks, Uri u) {
        if (u != null && "content".equals(u.getScheme()) && u.getAuthority() != null
            && !u.getAuthority().isEmpty()) picks.add(u);
    }
    @Override public void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != PICK_AUDIO && requestCode != PICK_NATIVE) return;
        LinkedHashSet<Uri> picks = new LinkedHashSet<>();
        if (resultCode == RESULT_OK && data != null) {
            ClipData clips = data.getClipData();
            if (clips != null) for (int i = 0; i < clips.getItemCount(); i++)
                addPick(picks, clips.getItemAt(i).getUri());
            addPick(picks, data.getData());
        }
        if(requestCode==PICK_NATIVE){String key=nativeRequest;nativeRequest=null;if(key!=null)bridge.imported(key,new java.util.ArrayList<>(picks));return;} finishPick(picks.isEmpty() ? null : picks.toArray(new Uri[0]));
    }
    private void finishPick(Uri[] items) {
        ValueCallback<Uri[]> cb = pending;
        pending = null;
        if (cb != null) cb.onReceiveValue(items);
    }
    @Override public void onDestroy() {
        finishPick(null);
        if (player != null) {
            player.stopLoading();
            player.setWebChromeClient(null); player.removeJavascriptInterface("EllifyNative"); if(bridge!=null)bridge.close();
            player.destroy();
            player = null;
        }
        super.onDestroy();
    }
}
