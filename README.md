# Tidewell

A personal Android app to track **water, sleep and workouts** in one place.

## Features

**Water**
- Daily goal based on your profile and the weather
- Quick cups and custom drinks
- Reminders, with a cutoff before bedtime

**Sleep**
- Log bed and wake times
- Sleep duration and wake-time consistency

**Workouts**
- A plan built from your answers about goals, equipment and health, for home or gym
- Or build your own week
- Guided player with 3D demonstrations, timers, voice and rest
- History, personal records, streaks and missed-day reminders

**Also**
- Home screen widgets
- Charts for each area
- Export and import your data
- Optional backup to your own Google Drive

## Install

1. On your Android phone, open the [latest release](https://github.com/hussam-ghanem/tidewell/releases/latest).
2. Under **Assets**, download the `.apk` file.
3. Open it, and allow installing from this source if Android asks.

## Build

Every push to `main` builds the APK with GitHub Actions.

To keep the same signature between builds (needed for updates and Google sign-in), add the repository secret `ANDROID_KEYSTORE_BASE64`. Never commit the key itself.

To run the web version locally:

```bash
npm install --legacy-peer-deps
npm run dev
```

## Privacy

Data stays on your phone. There are no ads or analytics. See the [privacy policy](https://hussam-ghanem.github.io/tidewell/privacy.html).

## Health notice

Tidewell is not medical advice. If you have a health condition or feel pain or dizziness, stop and ask a doctor.

## Credits

Exercise demonstrations use [free-exercise-3d](https://github.com/webmatehq/free-exercise-3d) (CC0), plus extra movements made for this app.

Built with React, TypeScript, Vite, Tailwind CSS and Capacitor.
