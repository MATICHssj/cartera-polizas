package mx.cartera.polizas;

import android.Manifest;
import android.app.NotificationManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.widget.Toast;

import java.io.OutputStream;

/** Funciones del teléfono que la página puede usar como window.AndroidApp */
public class Bridge {
    final MainActivity a;

    Bridge(MainActivity a) { this.a = a; }

    @JavascriptInterface
    public boolean isApp() { return true; }

    Uri write(String name, String mime, String b64) throws Exception {
        byte[] data = Base64.decode(b64, Base64.DEFAULT);
        ContentValues cv = new ContentValues();
        cv.put(MediaStore.Downloads.DISPLAY_NAME, name);
        cv.put(MediaStore.Downloads.MIME_TYPE, mime);
        cv.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Cartera de polizas");
        ContentResolver cr = a.getContentResolver();
        Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
        if (uri == null) throw new Exception("no se pudo crear el archivo");
        try (OutputStream os = cr.openOutputStream(uri)) {
            if (os == null) throw new Exception("no se pudo escribir");
            os.write(data);
        }
        return uri;
    }

    /** Guarda en Descargas/Cartera de polizas; si share es true abre el menú de compartir. */
    @JavascriptInterface
    public String saveFile(String name, String mime, String b64, boolean share) {
        try {
            Uri uri = write(name, mime, b64);
            a.runOnUiThread(() -> {
                if (share) {
                    Intent i = new Intent(Intent.ACTION_SEND);
                    i.setType(mime);
                    i.putExtra(Intent.EXTRA_STREAM, uri);
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    a.startActivity(Intent.createChooser(i, "Enviar " + name));
                } else {
                    Toast.makeText(a, "Guardado en Descargas › Cartera de polizas", Toast.LENGTH_LONG).show();
                }
            });
            return "ok";
        } catch (Exception e) {
            return "error: " + e.getMessage();
        }
    }

    /** Abre un archivo (PDF, foto) con la app del teléfono. */
    @JavascriptInterface
    public String openFile(String name, String mime, String b64) {
        try {
            Uri uri = write(name, mime, b64);
            a.runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Intent.ACTION_VIEW);
                    i.setDataAndType(uri, mime);
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    a.startActivity(Intent.createChooser(i, "Abrir " + name));
                } catch (Exception e) {
                    Toast.makeText(a, "No hay una app para abrir este archivo", Toast.LENGTH_SHORT).show();
                }
            });
            return "ok";
        } catch (Exception e) {
            return "error: " + e.getMessage();
        }
    }

    @JavascriptInterface
    public void requestNotif() {
        if (Build.VERSION.SDK_INT >= 33
            && a.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            a.runOnUiThread(() -> a.requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 5));
        }
    }

    @JavascriptInterface
    public boolean notifEnabled() {
        NotificationManager nm = (NotificationManager) a.getSystemService(Context.NOTIFICATION_SERVICE);
        return nm != null && nm.areNotificationsEnabled();
    }

    /** Recibe la lista de avisos [{id,title,body,at}] y los programa en el teléfono. */
    @JavascriptInterface
    public void schedule(String json) {
        Reminders.replace(a, json);
    }

    /** Muestra un aviso de prueba ahora mismo. */
    @JavascriptInterface
    public void testNotif(String title, String body) {
        AlarmReceiver.show(a, title, body, 4242);
    }
}
