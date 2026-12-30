# ESP32 firmware

[SignalStudioV4_5](SignalStudioV4_5/SignalStudioV4_5.ino) is the original V4.5 reference sketch with the Wi-Fi password moved to a local header. The deployed board was edited separately. Its exact revision is unverified. An already compatible board needs no firmware change for app build 8.

## Build for a separate bench board

1. Install the Arduino-ESP32 3.x core and the WebSockets library by Markus Sattler in Arduino IDE. Select **ESP32 Dev Module** for the classic ESP32.
2. In the sketch folder, copy `arduino_secrets.example.h` to `arduino_secrets.h`. Set your private access point passphrase in the copy. Git ignores this file.
3. Open `SignalStudioV4_5.ino` and verify the sketch. The original `TEST_MODE = true` produces simulated bursts. Leave the sensor disconnected for this test.
4. On a test board running this sketch, join **ESP32-Graph** with your chosen password. Stay connected without internet. Check the waveform at http://192.168.4.1/ or use **Check connection** in Signal Studio. Simulation is indicated in the packet header.
5. For real ADC input, follow the [bench wiring checks](../hardware/) before building with `TEST_MODE = false`. This selects GPIO 32.

The bundled browser UI uses port 80. The mobile app reads [172-byte frames](../app/README.md#board-protocol) from port 81 at 25 frames per second. Use an isolated bench network because this stream is unencrypted.
