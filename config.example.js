// Add these entries to your ~/MagicMirror/config/config.js modules array.

{
  module: "MMM-Wallpaper",
  position: "fullscreen_below",
  config: {
    // Point directly to the local folder synced by scripts/sync_google_photos_picker.py
    source: "local:/home/pi/MagicMirror/modules/MMM-PhotoCalendarToggle/photos",
    slideInterval: 60 * 1000, // Change photo every 60 seconds
    crossfade: true,
    shuffle: true,
    caption: false,
    fillRegion: true
  }
},
{
  module: "MMM-PhotoCalendarToggle",
  position: "fullscreen_above",
  config: {
    timeoutMs: 5 * 60 * 1000, // Return to wallpaper after 5 minutes of no taps
    defaultMode: "wallpaper",
    wallpaperModules: ["MMM-Wallpaper"],
    calendarModules: ["calendar", "MMM-CalendarExt3"],
    alwaysVisibleModules: ["clock", "weather"], // Move "weather" to calendarModules to hide it in wallpaper mode
    hideWallpaperInCalendarMode: false,
    showReturnButton: true,
    returnButtonLabel: "Photos",
    showCountdownHint: false,
    photosPath: "/home/pi/MagicMirror/modules/MMM-PhotoCalendarToggle/photos"
  }
}
