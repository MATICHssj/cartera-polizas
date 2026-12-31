# Cartera de pólizas

App para llevar la cartera de seguros: renovaciones, pagos, comisiones, avisos y mensajes por WhatsApp.

- **Web:** https://matichssj.github.io/cartera-polizas/
- **App Android:** https://github.com/MATICHssj/cartera-polizas/releases/latest/download/cartera-polizas.apk

Los datos se guardan en el dispositivo y, si la persona inicia sesión, con Google, en su cuenta en la nube. Se guardan cifrados con una llave por cuenta que custodia el servicio, así que quien administra ese servicio técnicamente podría abrirlos. Este repositorio contiene únicamente el código de la app; el servicio de cuentas vive en Floot ("Cartera de pólizas nube").

- `index.html`, `app.js`, `sw.js`, `manifest.webmanifest`: la app web.
- `android/`: la app de Android, que abre la app web y agrega avisos del teléfono, archivos y compartir.
- `.github/workflows/android.yml`: genera y publica el APK cada vez que cambia algo en `android/`.
