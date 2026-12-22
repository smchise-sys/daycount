package com.daycount.hwp2txt;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.IOException;
import java.io.OutputStream;

/** Shows the bundled converter page (assets/index.html) and gives it file picking, saving and copying. */
public class MainActivity extends Activity {
    private static final int PICK = 1;
    private static final int SAVE = 2;

    private WebView web;
    private ValueCallback<Uri[]> picked;
    private byte[] pending;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (picked != null) {
                    picked.onReceiveValue(null);
                }
                picked = callback;
                // HWP has no MIME type every phone agrees on, so show all files.
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("*/*")
                        .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try {
                    startActivityForResult(intent, PICK);
                } catch (ActivityNotFoundException e) {
                    picked = null;
                    return false;
                }
                return true;
            }
        });

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);

        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == PICK && picked != null) {
            picked.onReceiveValue(result == RESULT_OK ? uris(data) : null);
            picked = null;
        } else if (request == SAVE) {
            final byte[] bytes = pending;
            final Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
            pending = null;
            if (uri == null) {
                saved(false);
                return;
            }
            new Thread(() -> {
                boolean ok = write(uri, bytes);
                runOnUiThread(() -> saved(ok));
            }).start();
        }
    }

    private static Uri[] uris(Intent data) {
        if (data == null) {
            return null;
        }
        ClipData clip = data.getClipData();
        if (clip == null) {
            return data.getData() == null ? null : new Uri[] {data.getData()};
        }
        Uri[] all = new Uri[clip.getItemCount()];
        for (int i = 0; i < all.length; i++) {
            all[i] = clip.getItemAt(i).getUri();
        }
        return all;
    }

    private boolean write(Uri uri, byte[] bytes) {
        if (bytes != null) {
            try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                if (out != null) {
                    out.write(bytes);
                    out.flush();
                    return true;
                }
            } catch (IOException | RuntimeException e) {
                // fall through: remove the empty file the picker made
            }
        }
        try {
            DocumentsContract.deleteDocument(getContentResolver(), uri);
        } catch (Exception ignored) {
            // the provider may not support deleting
        }
        return false;
    }

    private void saved(boolean ok) {
        if (!isDestroyed()) {
            web.evaluateJavascript("window.appSaved && appSaved(" + ok + ")", null);
        }
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    /** Called by the page. These run on a WebView thread, not the UI thread. */
    final class Bridge {
        @JavascriptInterface
        public void copy(String text) {
            ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
            if (cm != null) {
                cm.setPrimaryClip(ClipData.newPlainText(getString(R.string.app_name), text));
            }
        }

        @JavascriptInterface
        public void save(String name, String mime, String base64) {
            final byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            runOnUiThread(() -> {
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType(mime)
                        .putExtra(Intent.EXTRA_TITLE, name);
                pending = bytes;
                try {
                    startActivityForResult(intent, SAVE);
                } catch (ActivityNotFoundException e) {
                    pending = null;
                    saved(false);
                }
            });
        }
    }
}
