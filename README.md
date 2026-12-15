# Cartera de pólizas

App para llevar la cartera de seguros: renovaciones, pagos, comisiones, avisos y mensajes por WhatsApp.

- **Web:** https://matichssj.github.io/cartera-polizas/
- **App Android:** https://github.com/MATICHssj/cartera-polizas/releases/latest/download/cartera-polizas.apk

Los datos de los clientes se guardan solo en el teléfono de cada persona; este repositorio contiene únicamente el código.

- `index.html`, `app.js`, `sw.js`, `manifest.webmanifest`: la app web.
- `android/`: la app de Android, que abre la app web y agrega avisos del teléfono, archivos y compartir.
- `.github/workflows/android.yml`: genera y publica el APK cada vez que cambia algo en `android/`.
