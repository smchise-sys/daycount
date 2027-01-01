package com.daycount.tv;

import android.app.Activity;
import android.app.UiModeManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

/** Shows the bundled TV page (assets/) full screen and feeds it remote-control keys. */
public class MainActivity extends Activity {
    /** The page needs an https origin: the YouTube player refuses file:// pages. Never hits the network. */
    private static final String HOST = "appassets.androidplatform.net";

    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.setWebViewClient(new Client());
        setContentView(web);

        UiModeManager ui = (UiModeManager) getSystemService(UI_MODE_SERVICE);
        boolean tv = ui != null && ui.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION;
        web.loadUrl("https://" + HOST + "/index.html?app" + (tv ? "&remote" : ""));
    }

    private final class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (!HOST.equals(u.getHost())) return null;
            if ("/net".equals(u.getPath())) return fetch(u.getQueryParameter("u"), r.getRequestHeaders().get("Range"));
            String path = u.getPath() == null ? "" : u.getPath().substring(1);
            String type = path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css" : "text/html";
            try {
                return new WebResourceResponse(type, "utf-8", getAssets().open(path));
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null,
                        new ByteArrayInputStream(new byte[0]));
            }
        }

        private WebResourceResponse fetch(String url, String range) {
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-store");
            try {
                Net.Reply n = Net.get(url, range);
                headers.put("X-Final-Url", n.url);
                return new WebResourceResponse(n.type, n.charset, n.status, n.reason, headers, n.body);
            } catch (IOException | RuntimeException e) {
                return new WebResourceResponse("text/plain", "utf-8", 502, "Bad Gateway", headers,
                        new ByteArrayInputStream(new byte[0]));
            }
        }

        /** Links inside a player must not replace the TV page. */
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            return r.isForMainFrame() && !HOST.equals(r.getUrl().getHost());
        }
    }

    /** Handled here, not in the page, because a focused player iframe would swallow the keys. */
    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        final String a = action(e.getKeyCode());
        if (a == null) return super.dispatchKeyEvent(e);
        if (e.getAction() == KeyEvent.ACTION_DOWN) {
            web.evaluateJavascript("window.tvKey ? tvKey('" + a + "') : false", new ValueCallback<String>() {
                @Override
                public void onReceiveValue(String result) {
                    if ("close".equals(a) && !"true".equals(result)) finish();
                }
            });
        }
        return true;
    }

    private static String action(int k) {
        if (k >= KeyEvent.KEYCODE_0 && k <= KeyEvent.KEYCODE_9) return "" + (k - KeyEvent.KEYCODE_0);
        if (k >= KeyEvent.KEYCODE_NUMPAD_0 && k <= KeyEvent.KEYCODE_NUMPAD_9) return "" + (k - KeyEvent.KEYCODE_NUMPAD_0);
        switch (k) {
            case KeyEvent.KEYCODE_DPAD_UP: return "up";
            case KeyEvent.KEYCODE_DPAD_DOWN: return "down";
            case KeyEvent.KEYCODE_DPAD_LEFT: return "left";
            case KeyEvent.KEYCODE_DPAD_RIGHT: return "right";
            case KeyEvent.KEYCODE_CHANNEL_UP: case KeyEvent.KEYCODE_PAGE_UP: return "chup";
            case KeyEvent.KEYCODE_CHANNEL_DOWN: case KeyEvent.KEYCODE_PAGE_DOWN: return "chdown";
            case KeyEvent.KEYCODE_DPAD_CENTER: case KeyEvent.KEYCODE_ENTER: return "ok";
            case KeyEvent.KEYCODE_LAST_CHANNEL: return "back";
            case KeyEvent.KEYCODE_GUIDE: case KeyEvent.KEYCODE_MENU: return "list";
            case KeyEvent.KEYCODE_BACK: return "close";
            default: return null;
        }
    }

    @Override
    public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus) {
            web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        }
    }

    @Override
    protected void onStop() {
        web.onPause();
        super.onStop();
    }

    @Override
    protected void onStart() {
        super.onStart();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
