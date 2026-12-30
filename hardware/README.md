# Bench hardware

Signal Studio targets the classic ESP32 Dev Module with a Muscle BioAmp Patchy v0.2 sensor. The wiring guide does not apply to the ESP32-S3.

Open **Signal settings → Setup guide → Help me wire my sensor** for the illustrated sequence. Keep the pads off skin. Disconnect power before changing wiring and use a power bank disconnected from its charger.

Verify a regulated 5 V supply before attaching VCC. Use two 10 kΩ resistors in series from OUT to common ground. Measure the junction and confirm half the OUT voltage before connecting it to GPIO 32 with power off. Never connect OUT directly to the input. The divider provides no body isolation. If you lack a meter or resistors, leave the sensor disconnected and test only the board connection.

## Wiring reference

Match the printed labels before relying on cable colors. Disconnect power before each wiring change.

| Patchy lead | Connection |
| --- | --- |
| Red VCC | Verified regulated 5 V output. Check that the board supports output on the selected pin. |
| Black GND | ESP32 GND, shared with the divider |
| Yellow OUT | First resistor of the divider below |
| White REF | Separate reference snap. Never connect to GPIO or GND. |

```text
OUT ---[ 10 kΩ ]---+---[ 10 kΩ ]--- GND
                   |
             GPIO 32 (D32)
```

Leave D32 disconnected during measurement. With a multimeter referenced to GND, check the supply before attaching VCC. Then verify the junction voltage, for example 1 V for 2 V at OUT. If either reading is unclear, stop and recheck the wiring. Disconnect power again before attaching the junction to D32.
