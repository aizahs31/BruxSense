#pragma once
// Copy to arduino_secrets.h and choose a private 8–63 character passphrase.
constexpr char AP_PASSWORD[] = "";
static_assert(sizeof(AP_PASSWORD) >= 9 && sizeof(AP_PASSWORD) <= 64,
              "Set an 8-63 byte Wi-Fi password in arduino_secrets.h");
