package mx.cartera.polizas;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Muestra el aviso cuando llega la hora programada. */
public class AlarmReceiver extends BroadcastReceiver {
    static final String CHANNEL = "renovaciones";

    @Override
    public void onReceive(Context c, Intent i) {
        show(c, i.getStringExtra("title"), i.getStringExtra("body"), i.getIntExtra("nid", 1));
    }

    static void show(Context c, String title, String body, int nid) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Renovaciones de pólizas", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Avisos de pólizas por vencer");
        nm.createNotificationChannel(ch);

        Intent open = new Intent(c, MainActivity.class);
        open.putExtra("avisos", true);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, nid, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification n = new Notification.Builder(c, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new Notification.BigTextStyle().bigText(body))
            .setColor(0xFFFF4A1C)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build();
        try { nm.notify(nid, n); } catch (SecurityException ignored) { }
    }
}
