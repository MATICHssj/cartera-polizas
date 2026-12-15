package mx.cartera.polizas;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.util.ArrayList;
import java.util.List;

public class MainActivity extends Activity {

    static final String HOST = "matichssj.github.io";
    static final String PATH = "/cartera-polizas";
    static final String URL = "https://" + HOST + PATH + "/index.html";
    static final int FILE_REQ = 7;

    WebView web;
    ValueCallback<Uri[]> fileCb;

    static final String OFFLINE =
        "<html><head><meta name='viewport' content='width=device-width,initial-scale=1'></head>" +
        "<body style='font-family:sans-serif;padding:32px;text-align:center'>" +
        "<h2>Sin conexión</h2><p>La primera vez la app necesita internet para descargarse. " +
        "Después funciona sin conexión.</p>" +
        "<p><a href='" + URL + "' style='display:inline-block;padding:14px 22px;background:#ff4a1c;color:#fff;" +
        "border-radius:10px;text-decoration:none;font-weight:bold'>Reintentar</a></p></body></html>";

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUserAgentString(s.getUserAgentString() + " CarteraPolizasApp/1");

        web.addJavascriptInterface(new Bridge(this), "AndroidApp");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (isOwn(u)) return false;
                openExternal(u);
                return true;
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) {
                    v.loadDataWithBaseURL("https://" + HOST + PATH + "/offline", OFFLINE, "text/html", "utf-8", null);
                }
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                List<String> mimes = new ArrayList<>();
                boolean anyExt = false;
                for (String t : p.getAcceptTypes()) {
                    for (String one : t.split(",")) {
                        one = one.trim();
                        if (one.isEmpty()) continue;
                        if (one.startsWith(".")) anyExt = true; else mimes.add(one);
                    }
                }
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                if (!anyExt && !mimes.isEmpty()) i.putExtra(Intent.EXTRA_MIME_TYPES, mimes.toArray(new String[0]));
                i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try {
                    startActivityForResult(Intent.createChooser(i, "Elegir archivo"), FILE_REQ);
                } catch (ActivityNotFoundException ex) {
                    fileCb = null;
                    return false;
                }
                return true;
            }
        });

        String target = URL;
        if (getIntent() != null && getIntent().getBooleanExtra("avisos", false)) target = URL + "#avisos";
        if (state != null) web.restoreState(state); else web.loadUrl(target);
    }

    boolean isOwn(Uri u) {
        return "https".equals(u.getScheme()) && HOST.equals(u.getHost())
            && u.getPath() != null && u.getPath().startsWith(PATH);
    }

    void openExternal(Uri u) {
        try {
            Intent i = "tel".equals(u.getScheme()) ? new Intent(Intent.ACTION_DIAL, u) : new Intent(Intent.ACTION_VIEW, u);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception e) {
            Toast.makeText(this, "No hay una app para abrir esto", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req != FILE_REQ || fileCb == null) return;
        Uri[] out = null;
        if (res == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                int n = data.getClipData().getItemCount();
                out = new Uri[n];
                for (int k = 0; k < n; k++) out[k] = data.getClipData().getItemAt(k).getUri();
            } else if (data.getData() != null) {
                out = new Uri[]{data.getData()};
            }
        }
        fileCb.onReceiveValue(out);
        fileCb = null;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent.getBooleanExtra("avisos", false) && web != null) {
            web.evaluateJavascript("location.hash='avisos'", null);
        }
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.appBack ? String(window.appBack()) : 'false'", v -> {
            if (!"\"true\"".equals(v)) {
                if (web.canGoBack()) web.goBack(); else finish();
            }
        });
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
    }
}
