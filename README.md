# BruxSense

BruxSense is a bench prototype for viewing signals from an ESP32 and a Muscle BioAmp Patchy sensor. **Signal Studio** is the Android and iOS companion app. It connects directly to the board over Wi-Fi, displays incoming samples and saves recordings on the phone.

## Signal Studio · 1.0, build 8

| Setup | Board connection | Signal views | Alert threshold |
| --- | --- | --- | --- |
| ![Opening waveform](docs/screenshots/android-setup-welcome.png) | ![Wi-Fi confirmation](docs/screenshots/android-setup-connected.png) | ![Tour of the signal selector](docs/screenshots/monitor-view.png) | ![Tour of the threshold slider](docs/screenshots/monitor-threshold.png) |

Screenshots use simulated board data.

- Switch between Raw, Filtered and RMS views. Zoom in on a peak or pause the plot to review recent activity.
- Set a threshold and minimum duration to log events. Sound and vibration are optional.
- Record up to five minutes per session, review saved recordings and export CSV files.
- Open **Signal settings → Monitor tour** for eight tips on the actual controls.

## Run the app

Use Node.js 24. From the repository root, run

```sh
cd app
npm ci
npm test
npm run dev
```

Open the local URL printed by Vite. To explore without a board, tap the source status and choose **Use demo**. The app defaults to live input.

For a physical board, use the native app. Run `npm run android` with Android Studio, JDK 21 and Android SDK 36, or `npm run ios` on macOS with Xcode 26 or newer. See the [app guide](app/README.md) for signing, permissions and platform limitations.

## Connect the board

The ESP32 provides the **ESP32-Graph** Wi-Fi network. Join it in phone settings, stay connected without internet and tap **Check connection**. The app expects 2,000 samples per second over WebSocket at `ws://192.168.4.1:81/`. See the [packet format](app/README.md#board-protocol).

| Directory | Contents |
| --- | --- |
| [app](app/) | Capacitor project, native code and tests |
| [firmware](firmware/) | ESP32 V4.5 reference sketch and build instructions |
| [hardware](hardware/) | Bench hardware and electrical precautions |
| [docs/preview](docs/preview/) | Original V4.5 browser demo with simulated data |
| [docs/screenshots](docs/screenshots/) | Setup and monitor screenshots |

## Safety

Keep the pads off skin and use a power bank disconnected from its charger. The voltage divider provides no body isolation. Do not use this prototype during sleep. Threshold crossings cannot diagnose bruxism.
