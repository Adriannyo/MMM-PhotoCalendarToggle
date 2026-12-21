// Add this entry to your ~/MagicMirror/config/config.js modules array.
// You no longer need MMM-Wallpaper—MMM-PhotoCalendarToggle includes a built-in fullscreen slideshow.

{
  module: "MMM-PhotoCalendarToggle",
  position: "fullscreen_above",
  config: {
    timeoutMs: 5 * 60 * 1000, // Return to wallpaper after 5 minutes of no taps
    defaultMode: "wallpaper",
    enableSlideshow: true,
    slideInterval: 60 * 1000, // Advance photo every 60 seconds
    shuffle: true,
    imageFit: "cover", // "cover" fills screen, "contain" shows full photo without cropping
    photosPath: "/home/magic/MagicMirror/modules/MMM-PhotoCalendarToggle/photos",
    calendarModules: ["calendar", "MMM-CalendarExt3"],
    alwaysVisibleModules: ["clock", "weather"], // Move "weather" to calendarModules to hide it on wallpaper
    hideWallpaperInCalendarMode: false,
    showReturnButton: true,
    returnButtonLabel: "Photos",
    showCountdownHint: false
  }
},
