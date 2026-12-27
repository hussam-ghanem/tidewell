# Tidewell with workouts: what to do

## 1. Save your data first
In your current app: Settings > Backup > **Export JSON Backup**. Keep that file.

## 2. Add the signing key to GitHub (once)
1. Open your Tidewell repository on github.com (on a phone, choose "Desktop site" in the browser menu).
2. **Settings** > **Secrets and variables** > **Actions** > **New repository secret**.
3. Name: `ANDROID_KEYSTORE_BASE64`
4. Secret: open `ANDROID_KEYSTORE_BASE64.txt`, copy everything, paste.
5. Tap **Add secret**.

Keep `tidewell-signing.keystore` somewhere safe and private. **Never upload either file into the repository.**

## 3. Build
Upload the new files the same way you usually do, replacing the old ones. Include the `.github` folder.
Then open **Actions**, wait for the green tick, and download **Tidewell-Android-APK**.
If it shows a red cross, open the failed step, copy the last lines and send them to me.

## 4. Install (only this once, uninstall first)
1. Uninstall the old Tidewell. This erases its data, so do step 1 first.
2. Install the new APK.
3. Settings > Backup > import your JSON file.

Later updates install straight over the app.

## 5. "Continue with Google" (once, optional)
Google's menu names change now and then.
1. Open console.cloud.google.com and create a project called Tidewell.
2. Search "Google Drive API" and tap **Enable**.
3. Open **Google Auth Platform** > **Get started**: app name Tidewell, your email, audience **External**.
4. Under **Audience**, add your own email as a test user. To let other people use it, publish the app there.
5. Under **Clients** > **Create client** > type **Android**:
   - Package name: `com.tidewell.app`
   - SHA-1: `B9:5F:9C:0A:82:5E:EE:B3:76:4B:BD:54:B9:0A:AE:F3:CA:AA:04:D6`
6. Wait a few minutes. In the app: Settings > Backup > **Continue with Google**.

Backup is not automatic: tap **Back up now**.

## 6. Check on your phone
- [ ] Workout tab: answer the questions; a plan appears
- [ ] Start a workout: the figure moves, the voice speaks, the screen stays on
- [ ] Save it: it shows in History and your water goal goes up
- [ ] My week: change one day to "My own"
- [ ] Change my answers > Where I train: add the gym; only that question appears
- [ ] Set the reminder a few minutes ahead on a training day and close the app
- [ ] Water and sleep work as before, and your old entries are there
- [ ] Widgets still work
- [ ] Continue with Google, then Back up now

## Good to know
- No trainer or health professional has checked the exercises or animations.
- Workout reminders come only on training days, or the day after a missed one.
- The Google Calendar reminder from the earlier workout app is replaced by these phone notifications.
