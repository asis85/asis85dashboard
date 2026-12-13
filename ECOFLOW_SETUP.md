# Digitaloxide Home Energy — EcoFlow setup

The Home Energy widget supports **read-only EcoFlow device telemetry** through the **official EcoFlow developer Open API**. The connection is saved encrypted on your private Digitaloxide server (the same persistent volume used by Calendar Connect). No EcoFlow access or secret keys are committed to this public repository or saved in browser local storage.

## Quick start

1. Redeploy the latest GitHub `main` branch in Dokploy. The existing `calendar` service handles authentication and encrypted storage for both Calendar Connect and EcoFlow. The service runs internally; your dashboard domain continues pointing to `dashboard` on port `80`.
2. Visit `https://dashboard.digitaloxide.online` and open **Settings → Calendars**. Unlock the private Digitaloxide Connect password. If you have not completed initial setup, use the one-time setup code in the `calendar` service's private container logs.
3. Visit the [EcoFlow Developer Portal](https://developer.ecoflow.com/) and request or generate an **Access Key** and **Secret Key**. These are *developer API credentials*, not your EcoFlow mobile app password.
4. Open **Settings → Home Energy** and paste the EcoFlow Access Key and Secret Key. Click **Connect EcoFlow**. The server tests device discovery before saving credentials.
5. If EcoFlow lists your devices, choose the desired device and click **Refresh readings**. The page shows available numeric telemetry fields.
6. Use **Battery charge (%)**, **Solar input (W)**, **Total input (W)**, **Total output (W)**, and **System load (W)** selectors to map your device's specific raw sensor names. **Only select fields whose units and meaning you have verified against your model's documentation or the EcoFlow app.**
7. Click **Save EcoFlow sensor mapping**. Home Energy updates the values every five minutes while the webpage is open. The most recent reading is also labeled with its fetch time.

## Limitations and safety

- **Model compatibility is not guaranteed.** EcoFlow's public API may not enumerate or permit quota access for every power station; some models require special approval or expose different keys. In particular, **TITAN series support has not been verified for this integration**.
- Device list and full numeric telemetry come from EcoFlow directly. The integration does **not** control the power station, change settings, or send commands.
- The browser obtains readings only after unlocking the private Digitaloxide Connect session. If your dashboard is publicly accessible, others may still see locally saved manual Home Energy fields; protect the whole website if you need household privacy.
- The numeric sensor list is deliberately **not automatically interpreted** because various models report scaled values (for example, tenths of watts or percent). Confirm sensor meaning and scale before relying on estimates. The fields are currently used as raw displayed values without scaling. Runtime is an estimate and omits inverter and battery losses.
- Developer API access may require EcoFlow account approval. Incorrect keys, offline devices, unsupported models, rate limits and quota restrictions will produce an error in the Settings panel.
- The connection is encrypted in the persistent `calendar_data` Docker volume. Disconnecting EcoFlow deletes the saved keys. Do not delete the volume if you wish to retain the connection.
- If you want a no-developer-key route, a **Home Assistant integration or local compatible model API** could be implemented separately, but is not included in this release.

## Reference
- EcoFlow developer portal: https://developer.ecoflow.com/
- EcoFlow API docs: https://cdn-fe.ecoflow.com/69dc953de3f384f94257f6a2/20261117/index.html
- Device list API: `GET https://api.ecoflow.com/iot-open/sign/device/list`
- Quota API: `GET https://api.ecoflow.com/iot-open/sign/device/quota/all?sn=DEVICE_SN`
