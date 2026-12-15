package mx.cartera.polizas;

import android.content.Context;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashSet;
import java.util.Set;

/**
 * Entrega los archivos de la app. Con internet baja la versión más nueva publicada
 * (así los cambios llegan sin reinstalar); sin internet usa la última guardada o la
 * que viene dentro del APK. Todo se sirve desde la misma dirección interna, así que
 * los datos guardados nunca cambian de lugar.
 */
public class Updater {
    static final String REMOTE = "https://raw.githubusercontent.com/MATICHssj/cartera-polizas/main";
    // Archivos que cambian con las actualizaciones; los demás (iconos, lector de Excel) van dentro del APK.
    static final String[] LIVE = {"/index.html", "/app.js", "/manifest.webmanifest"};
    static final Set<String> tried = new HashSet<>();

    static synchronized void newSession() { tried.clear(); }

    static boolean isLive(String path) {
        for (String p : LIVE) if (p.equals(path)) return true;
        return false;
    }

    static byte[] get(Context c, String path) throws Exception {
        File cache = new File(c.getFilesDir(), "www" + path);
        if (isLive(path)) {
            boolean first;
            synchronized (Updater.class) { first = tried.add(path); }
            if (first) {
                byte[] fresh = download(REMOTE + path);
                if (fresh != null && fresh.length > 0 && looksValid(path, fresh)) {
                    File dir = cache.getParentFile();
                    if (dir != null) dir.mkdirs();
                    try (FileOutputStream fo = new FileOutputStream(cache)) { fo.write(fresh); }
                    return fresh;
                }
            }
            if (cache.exists()) return read(new java.io.FileInputStream(cache));
        }
        try {
            return read(c.getAssets().open("www" + path));
        } catch (Exception e) {
            return null;
        }
    }

    static boolean looksValid(String path, byte[] b) {
        String head = new String(b, 0, Math.min(b.length, 200)).toLowerCase();
        if (path.endsWith(".html")) return head.contains("<!doctype html");
        return !head.contains("<!doctype html");
    }

    static byte[] download(String u) {
        HttpURLConnection con = null;
        try {
            con = (HttpURLConnection) new URL(u).openConnection();
            con.setConnectTimeout(3500);
            con.setReadTimeout(6000);
            con.setUseCaches(false);
            con.setRequestProperty("Cache-Control", "no-cache");
            if (con.getResponseCode() != 200) return null;
            return read(con.getInputStream());
        } catch (Exception e) {
            return null;
        } finally {
            if (con != null) con.disconnect();
        }
    }

    static byte[] read(InputStream in) throws Exception {
        try (InputStream is = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[16384];
            int n;
            while ((n = is.read(buf)) > 0) out.write(buf, 0, n);
            return out.toByteArray();
        }
    }
}
