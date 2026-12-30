# Signal Studio

Signal Studio is a Capacitor app for Android and iOS. It uses the supplied Signal Studio monitor layout, waveform renderer, simulator, alert rules and ESP32 binary protocol. The mobile app version is 1.0, build 8. The app starts with the board as its source. It never switches to the built-in demo automatically.

## First run

Setup remembers your last step if interrupted. Tap **Skip** to finish without requesting permissions. An update preserves completed setup. Use **Signal settings → Setup guide** to start again.

1. The opening ribbon becomes an illustrative waveform. Choose **My board is already wired** or **Help me wire my sensor**. **Already powered? Go to Wi-Fi** jumps directly to the network step.
2. **Wiring** covers the classic ESP32 Dev Module with Muscle BioAmp Patchy v0.2 only. Never wire an ESP32-S3 using this guide. With power off and pads off skin, connect GND to GND and OUT through two series 10 kΩ resistors to the same GND. Only attach VCC after verifying a regulated 5 V output. Check that the resistor junction measures half of OUT before attaching the junction to D32. Always disconnect power before changing wiring. REF is a separate pad snap. The divider provides no body isolation. Keep this bench prototype off the body and use a power bank disconnected from its charger. Without a meter and resistors, test only the ESP32.
3. **Connect to your ESP32** checks for packets when the app previously received data after a network access request. Tap **Join ESP32-Graph** to request Wi-Fi access, or **Check connection** after joining manually. Stay connected without internet. The blue check requires valid port 81 packets. Continue offline if needed.
4. **Keep monitoring** on Android starts with the switch on for first-time setup. Confirm with **Allow and continue** to request access. Turn it off to decline. Skipping never grants access. On iPhone the corresponding step offers recording notifications only.
5. **Explore your monitor** opens an optional eight-tip tour on your actual monitor. Choose **Show me around** for tips or **Open monitor** to skip. The tour highlights controls without changing them, and the live signal continues. Back and Next move between tips. Skip or Done restores the panel and scroll position. Reopen it directly under **Signal settings → Monitor tour**. An interrupted tour resumes at the same tip.

Once set up, the app tries `ws://192.168.4.1:81/` or the last saved private address on port 81. On iPhone, skipping the network step defers first access until you choose Join or Connect. To change the address, tap the source status and enter the router address from the phone’s Wi-Fi settings.

This is an app-only update. It uses the existing ESP32 firmware and never writes to the board. Android requires the same signing key for in-place updates. Export recordings before uninstalling a build signed with a different key.

## Wi-Fi behavior

- **Android 10 or later** uses a local Wi-Fi request. Android 13 and later can ask for Nearby devices permission. Android 10–12 may require Location to be enabled and precise location permission for Wi-Fi selection. The app does not collect location coordinates. The socket uses the selected Wi-Fi network even when the system routes internet traffic over mobile data.
- **Android 7–9** opens Wi-Fi settings for manual selection. Return to the app after joining.
- **iOS** uses Hotspot Configuration to request a temporary connection. The operating system can ask for approval or remove the connection after the app is backgrounded. If needed, tap Join again on your return.
- For one-tap joining, set `ESP32_WIFI_PASSPHRASE` in an ignored `.env.local` file at the project root before running `npm run sync`. Without a passphrase, join ESP32-Graph manually in Wi-Fi settings and tap **Check connection**. Compiled apps contain any configured passphrase. Keep those builds private.
- After denial, retry from the guide or the source menu. To switch sources, stop recording and turn off background monitoring first.

Start with low media volume. Under **Phone alerts**, use **Test beep** and optionally enable vibration. The foreground app logs threshold crossings even with alerts off. Sound and vibration depend on device capabilities and settings.

The hosted HTTPS preview shows setup and keeps the monitor offline. For a manual demo on any platform, tap the status button and choose **Use demo**. This choice only lasts until the next fresh launch. Use a native build for the local, unencrypted board connection. Use a trusted network. This is a bench viewer. Threshold crossings do not diagnose grinding or confirm muscle activity. Never use this prototype on the face or during sleep.

## Using the monitor

**Filtered** removes the moving baseline and applies a soft deadband. **Raw** displays ADC counts. **RMS** displays the AC signal's root mean square over each 40 ms batch and marks the threshold in amber. Gain and deadband affect only the graph. The time menu covers 100 ms to 5 s. Pause freezes the graph while acquisition, alerts and recording continue. Zoom in and drag the slider to inspect earlier samples. Reset restores 2 s and 1× gain.

The default trigger is 350 counts for at least 160 ms. A new event requires a drop below threshold and expiration of the four-second cooldown. The supplied 740 Hz test tone defaults to 150 ms and 12% volume. Tap **Activity log → Events CSV** to save the most recent 100 events from this session.

**Record** starts a capture. **Stop** saves it on the device and reveals **Save CSV**. Sessions are limited to five minutes or 600,000 samples. Find previous sessions in **Activity log → Saved recordings** and tap a recording to rename, delete or export it. Save important CSVs before uninstalling or clearing app data.

## Screen lock and recording

**Android** can monitor the active board connection while the app is hidden. Confirm **Background monitoring** during setup, or use **Phone alerts → Background monitoring**. Android 13 and later may ask to show notifications. The service starts only with live data and notifications enabled. The ongoing notification indicates monitoring, recording or reconnecting. Tap **Stop** to end the service, including an active recording. Use the in-app **Stop** recording button to finish just the capture. Monitoring uses a Wi-Fi lock and CPU wake lock. It retries a dropped stream for up to two minutes. Force-stop, device power management and loss of Wi-Fi can interrupt monitoring. The app remembers your confirmed choice. With monitoring enabled, reopening the app and receiving live data can start it again. The notification Stop action and switching off in the app clear that choice. No monitoring starts at boot.

**iPhone** uses a native socket and a finite iOS background task only for an already active recording. If iOS suspends the app, takes away Wi-Fi or expires that task, Signal Studio finalizes available samples and marks the recording interrupted. Optional notifications report recording completion or interruption while hidden. Continuous monitoring and threshold alerts require keeping Signal Studio visible. Return to reconnect and rejoin Wi-Fi if prompted.

Native recordings write complete batches to a temporary app-private file. Completed or interrupted files are imported into Saved recordings on return, then removed only after the local database commits. Dropped connections and changes of board mode interrupt the current recording. Android without background monitoring, the app demo and browser recordings are foreground-only and checkpoint about every two seconds. Termination can lose the last unsaved samples.

The app sends no sample data to a cloud service. It stores recordings in local IndexedDB. The system share sheet uses temporary CSV files in the app cache, cleared on next launch. Device backup settings may affect stored data. Deleting a recording cannot remove exported copies.

## Board protocol

The supplied Arduino sketch serves a web page on port 80. The native app bundles its own monitor and connects directly to `ws://192.168.4.1:81/` by default. Each 172-byte frame contains little-endian integers.

| Byte offsets | Content |
| --- | --- |
| 0–3 | Unsigned 32-bit missed tick count |
| 4–7 | Unsigned 32-bit overwritten sample count |
| 8–11 | Unsigned 32-bit simulation flag, 1 for test mode and 0 for bench input |
| 12–171 | 80 unsigned 16-bit readings in the range 0–4095 |

The sketch schedules samples every 500 μs, giving a nominal 2 kHz rate. The app resets the baseline on changed loss counters or a gap over 500 ms. The CSV preserves the original header `received_index,batch_unix_ms,missed_ticks,buffer_losses,simulation,ac_rms,adc`. The phone timestamps each batch on arrival. All 80 readings share a timestamp, which cannot establish the precise acquisition time of an individual reading.

## Build

Use Node.js 22.13 or newer. The project was built with Node 24 and Capacitor 8. From the extracted project folder, run the following commands.

```sh
npm ci
npm test
npm run sync
```

**Android** requires Android Studio with SDK platform 36, compatible build tools and JDK 21. Open with `npm run android`. For a command-line debug build after syncing, run the following commands.

```sh
cd android
./gradlew :app:assembleDebug
```

The APK is written to `android/app/build/outputs/apk/debug/`. Use a current Android System WebView. The app allows cleartext traffic for the board, validates private IPv4 addresses, and exposes only the export cache directory to the system share provider.

**iOS** requires macOS and Xcode 26 or newer. After installing dependencies on the Mac, run `npm run ios`. Xcode opens the App project and resolves its Swift packages. Select the App target and a signing team that supports Hotspot Configuration. Check that the provisioning profile permits the Hotspot Configuration entitlement in App/App.entitlements. Then select your iPhone and run. Use a unique bundle identifier if the provisional `app.signalstudio.monitor` is unavailable. For a permanent change, update the Capacitor configuration and native identifiers together. The app targets iOS 15 and later.

## Tests and release status

For local development use `npm run dev`. The browser tests require a built web bundle. They use a temporary WebSocket fixture on the loopback interface.

```sh
npm run build
CHROME_BIN=/usr/bin/chromium npm run test:mobile
CHROME_BIN=/usr/bin/chromium npm run test:connection
CHROME_BIN=/usr/bin/chromium npm run test:setup
CHROME_BIN=/usr/bin/chromium npm run test:tour
sh tests/native.sh
npx playwright-core install webkit
ENGINE=webkit npm run test:mobile
ENGINE=webkit npm run test:connection
ENGINE=webkit npm run test:setup
```

Set CHROME_BIN to your installed Chromium executable. The WebKit tests require Playwright's WebKit dependencies. The native detector and archive tests use the JDK. The tests exercise graph controls, alerts, packet decoding, capture, persistence, export, mode changes and reconnect behavior. The connection suite simulates the Android and iOS bridges for permission cancellation, retry, source selection and initial connection. The setup tests use simulated permission responses and native capture files. Physical Wi-Fi joining, locking the screen, audio and vibration require phone testing.

The Android package is debug signed for testing. The iOS project and property lists were checked on Linux. Neither distribution signing nor App Store or Google Play submission has been performed. Before release, verify a native iOS build, local Wi-Fi permissions, actual ESP32 reception, native sharing and haptics on both devices. Review the application identifiers, signing and privacy disclosures.
