package mx.cartera.polizas;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

/** Guarda y programa los avisos de renovación con el reloj del sistema. */
public class Reminders {
    static final String PREFS = "avisos";

    static PendingIntent pending(Context c, JSONObject o, int flags) {
        String id = o.optString("id");
        Intent i = new Intent(c, AlarmReceiver.class);
        i.setAction("mx.cartera.polizas.AVISO." + id);
        i.putExtra("title", o.optString("title"));
        i.putExtra("body", o.optString("body"));
        i.putExtra("nid", id.hashCode());
        return PendingIntent.getBroadcast(c, id.hashCode(), i, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    static void replace(Context c, String json) {
        SharedPreferences sp = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        cancel(c, sp.getString("json", "[]"));
        sp.edit().putString("json", json).apply();
        scheduleAll(c);
    }

    static void cancel(Context c, String json) {
        try {
            AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
            JSONArray arr = new JSONArray(json);
            for (int k = 0; k < arr.length(); k++) {
                PendingIntent pi = pending(c, arr.getJSONObject(k), PendingIntent.FLAG_NO_CREATE);
                if (pi != null) { am.cancel(pi); pi.cancel(); }
            }
        } catch (Exception ignored) { }
    }

    static void scheduleAll(Context c) {
        try {
            String json = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("json", "[]");
            AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
            JSONArray arr = new JSONArray(json);
            long now = System.currentTimeMillis();
            int n = 0;
            for (int k = 0; k < arr.length() && n < 400; k++) {
                JSONObject o = arr.getJSONObject(k);
                long at = o.optLong("at");
                if (at <= now) continue;
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending(c, o, PendingIntent.FLAG_UPDATE_CURRENT));
                n++;
            }
        } catch (Exception ignored) { }
    }
}
