# وكيلي — phone apps (Android and iPhone)

The app is the same page as the website (`../wakeeli`), packaged with Capacitor. Inside the app it signs in
with your «وكيلي» account (Supabase), and uses the phone's own features:

- **Reminders**: scheduled on the phone (local notifications), also when offline. Reminders made on WhatsApp
  or on another device are put on the phone the next time the app opens.
- **Voice input**: the phone's speech recognition (Kuwaiti Arabic or English).
- **Receipts and documents**: camera or photo library.
- **Fingerprint / Face ID lock** (Home → الأمان): locks when you leave the app for more than a minute.
- **Home-screen widget (Android)**: what is left of the budget, today's tasks, and a 🎤 button that opens the
  agent listening (`wakeeli://voice`). Long-press the home screen → Widgets → وكيلي. An iPhone widget needs a
  WidgetKit extension added in Xcode; not included yet.

## Android

The workflow `.github/workflows/wakeeli-android.yml` builds the APK on every change to `wakeeli/` or `mobile/`
(or from the Actions tab → «Wakeeli Android app» → Run workflow). Download `wakeeli-android` from the run, unzip,
copy `app-debug.apk` to the phone and open it (allow "install unknown apps" once).

Locally: install Android Studio, then `npm ci && npm run android`.

## iPhone

Needs a Mac with Xcode and CocoaPods:

```
cd mobile
npm ci
npm run web && npx cap sync ios   # runs pod install
npx cap open ios                   # Xcode: choose your Team under Signing, then Run on your iPhone
```

A free Apple ID runs it on your own iPhone for 7 days at a time; the App Store needs an Apple Developer account.

## After changing the app

Edit `wakeeli/index.html` (and `standalone.js`); the build copies it into `mobile/www/` (`npm run web`).
