# MMM-PhotoCalendarToggle

A [MagicMirror²](https://magicmirror.builders/) module for touchscreen Raspberry Pi displays:

- **Default state:** Fullscreen photo slideshow (via `MMM-Wallpaper` reading a local folder synced from Google Photos).
- **Tap anywhere on screen:** Reveals your calendar modules (and dims the wallpaper slightly for readability).
- **Inactivity timeout:** Automatically returns to the photo slideshow after 5 minutes (configurable) with no taps. Any tap while viewing the calendar resets the timer.

## Why Local Sync + Google Photos Picker API?

In March 2025, Google removed the `photoslibrary.readonly` and `photoslibrary.sharing` scopes from the Google Photos Library API, breaking passive album polling modules like the original `MMM-GooglePhotos`.

This repo solves that cleanly by decoupling photo syncing from display:

1. `scripts/sync_google_photos_picker.py` uses Google's **Photos Picker API** (`photospicker.mediaitems.readonly`) so you can select photos from an album and download them locally to `photos/`.
2. `MMM-Wallpaper` cycles through that local folder smoothly offline with crossfade and shuffle.
3. `MMM-PhotoCalendarToggle` handles touchscreen tap detection, module show/hide locking, and the 5-minute auto-return timeout.

## Installation on Raspberry Pi

```bash
cd ~/MagicMirror/modules
git clone https://github.com/<your-username>/MMM-PhotoCalendarToggle.git
```

No `npm install` dependencies are required for the MagicMirror² module itself.

## Syncing Photos from Google Photos

1. Install Python dependencies (on the Pi or your main computer):
   ```bash
   pip install google-auth-oauthlib requests
   ```
2. In [Google Cloud Console](https://console.cloud.google.com/), create a project and enable the **Google Photos Picker API**.
3. Under **APIs & Services → Credentials**, create an **OAuth 2.0 Client ID** (type: **Desktop app**) and download the JSON as `scripts/credentials.json`.
4. Run the sync script:
   ```bash
   cd ~/MagicMirror/modules/MMM-PhotoCalendarToggle
   python3 scripts/sync_google_photos_picker.py --clear
   ```
5. Open the printed URL in your browser or phone, select the photos from your album, and press Done. Images download directly into `photos/`.

*(You can run the script again anytime you want to refresh the album selection—or drop any JPEG/PNG/WebP images into `photos/` manually.)*

## MagicMirror² Configuration

Copy the snippet from `config.example.js` into your `~/MagicMirror/config/config.js` `modules` array. Make sure the module names in `calendarModules` match what you run (for example `calendar`, `MMM-CalendarExt3`, or `MMM-CalendarExt2`).

### Configuration Options

| Option | Default | Description |
| --- | --- | --- |
| `timeoutMs` | `300000` (5 min) | Inactivity timeout in ms before returning to wallpaper mode |
| `fadeSpeed` | `600` | Show/hide transition speed in ms |
| `defaultMode` | `"wallpaper"` | Starting screen mode (`"wallpaper"` or `"calendar"`) |
| `wallpaperModules` | `["MMM-Wallpaper"]` | Module name(s) used for the photo slideshow |
| `calendarModules` | `["calendar", "MMM-CalendarExt3"]` | Module name(s) hidden in wallpaper mode and shown on tap |
| `alwaysVisibleModules` | `["clock", "weather"]` | Module name(s) kept visible in both modes |
| `hideWallpaperInCalendarMode` | `false` | Set `true` to completely hide wallpaper behind calendar |
| `showReturnButton` | `true` | Shows a subtle bottom-right button to jump back to photos early |
| `returnButtonLabel` | `"Photos"` | Label for the return button |
| `showCountdownHint` | `false` | Shows a subtle `"Tap screen for calendar"` badge on the wallpaper |

## Push to Your Own GitHub Repo

```bash
cd MMM-PhotoCalendarToggle
git init
git add .
git commit -m "Initial commit: MMM-PhotoCalendarToggle"
git branch -M main
git remote add origin https://github.com/<your-username>/MMM-PhotoCalendarToggle.git
git push -u origin main
```

`.gitignore` already excludes `scripts/credentials.json`, `scripts/token.json`, and your downloaded photos.

## License

MIT
