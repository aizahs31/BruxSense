# Bench hardware

Signal Studio targets the classic ESP32 Dev Module with a Muscle BioAmp Patchy v0.2 sensor. The wiring guide does not apply to the ESP32-S3.

Open **Signal settings → Setup guide → Help me wire my sensor** for the illustrated sequence. Keep the pads off skin. Disconnect power before changing wiring and use a power bank disconnected from its charger.

Verify a regulated 5 V supply before attaching VCC. Use two 10 kΩ resistors in series from OUT to common ground. Measure the junction and confirm half the OUT voltage before connecting it to GPIO 32 with power off. Never connect OUT directly to the input. The divider provides no body isolation. If you lack a meter or resistors, leave the sensor disconnected and test only the board connection.
