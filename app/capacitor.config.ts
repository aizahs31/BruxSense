import { existsSync } from 'node:fs'
import type { CapacitorConfig } from '@capacitor/cli'

if (existsSync('.env.local')) process.loadEnvFile('.env.local')

const config: CapacitorConfig = {
  "appId": "app.signalstudio.monitor",
  "appName": "Signal Studio",
  "webDir": "dist",
  "backgroundColor": "#ebedef",
  "android": {
    "allowMixedContent": false
  },
  "server": {
    "androidScheme": "http"
  },
  "ios": {
    "contentInset": "never"
  },
  "plugins": {
    "BoardWiFi": {
      "passphrase": process.env.ESP32_WIFI_PASSPHRASE || ""
    },
    "SystemBars": {
      "style": "LIGHT",
      "insetsHandling": "css"
    }
  }
}

export default config
