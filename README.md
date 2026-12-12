# Health'car

A personal car-health app for a 2009 Ford Fiesta: fuel log first, then consumption-change alerts,
maintenance reminders and live OBD-II data. It is a PWA, so the same app installs on a phone,
a desktop browser and the car's Android head unit.

All data stays on the device (IndexedDB). Use **Backup** in the app to export it.

## Status

Steps 1 and 2 of 5: the fuel log and consumption-change alerts.

- Car profile (name, fuel, tank size, currency)
- Fill-ups: date, odometer, litres, total paid, full tank or partial, "missed one before", station, note
- Decimal commas and French CSV files are accepted
- L/100 km per full-to-full tank, with partial fill-ups added in
- Average, last, best and worst tank, cost per km, price per litre, km per day
- Consumption chart and per-tank table
- JSON backup and restore, CSV export and import
- Works offline and installs from Chrome ("Add to home screen" / "Install app")

- Trip tags on each fill-up (city, motorway, cold weather, roof box…)
- Alerts when a tank is 15% or more above the usual (median of the previous 6 tanks; threshold set on the Car tab)
- Drift alerts when 3 tanks in a row sit clearly above the usual level
- A tagged tank counts as explained; any alert can be dismissed

Next: maintenance reminders (step 3), OBD-II over Web Bluetooth (step 4),
a car mode for the head unit (step 5).

## Develop

```sh
npm install
npm run dev        # http://localhost:5173
npm test           # unit and UI tests (Vitest)
npm run typecheck
npm run build      # production build in dist/
```

Stack: Vite, TypeScript, Preact, Dexie (IndexedDB), uPlot, vite-plugin-pwa.

## Deploy

Every push to `develop` builds and publishes to GitHub Pages through `.github/workflows/deploy.yml`.
Turn it on once in the repo's Settings → Pages → Source: **GitHub Actions**.
Web Bluetooth and offline mode need HTTPS, which Pages provides.

## How consumption is worked out

A tank runs from one full fill-up to the next. Its litres are everything put in after the first full
fill-up, up to and including the next one, so partial fill-ups in between count. If any fill-up in a
tank is marked "I forgot to log a fill-up before this one", that tank is left out of the figures.
The average is weighted by distance (total litres ÷ total km), not an average of tank figures.
