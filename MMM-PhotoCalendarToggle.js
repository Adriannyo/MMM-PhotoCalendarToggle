/* MagicMirror² Module: MMM-PhotoCalendarToggle
 * Displays a fullscreen photo wallpaper slideshow by default.
 * Tap anywhere on the screen to reveal the calendar (and optional widgets),
 * then automatically returns to wallpaper mode after an inactivity timeout.
 */

Module.register("MMM-PhotoCalendarToggle", {
  defaults: {
    timeoutMs: 5 * 60 * 1000,          // 5 minutes inactivity timeout
    fadeSpeed: 600,                    // Module show/hide animation speed (ms)
    defaultMode: "wallpaper",          // "wallpaper" or "calendar"
    wallpaperModules: ["MMM-Wallpaper"],
    calendarModules: ["calendar", "MMM-CalendarExt3"],
    alwaysVisibleModules: ["clock", "weather"],
    hideWallpaperInCalendarMode: false, // Keep wallpaper dimmed behind calendar
    showReturnButton: true,            // Subtle corner button in calendar mode
    returnButtonLabel: "Photos",
    showCountdownHint: false,          // Optional corner hint in wallpaper mode
    tapDebounceMs: 350,                // Prevent double-firing on touch screens
    photosPath: null                   // Optional path for helper status check
  },

  start: function () {
    Log.info(`Starting module: ${this.name}`);
    this.mode = this.config.defaultMode;
    this.inactivityTimer = null;
    this.lastTapAt = 0;
    this.lockString = this.name;
    this.boundPointerHandler = this.handleScreenTap.bind(this);
    window.addEventListener("pointerdown", this.boundPointerHandler, { passive: true });
  },

  suspend: function () {
    this.clearTimer();
  },

  notificationReceived: function (notification) {
    if (notification === "DOM_OBJECTS_CREATED") {
      this.applyMode(this.mode, 0);
      if (this.config.photosPath) {
        this.sendSocketNotification("CHECK_PHOTOS_DIR", { photosPath: this.config.photosPath });
      }
    }
  },

  socketNotificationReceived: function (notification, payload) {
    if (notification === "PHOTOS_DIR_STATUS") {
      Log.info(`[${this.name}] Found ${payload.count} local photo(s) in ${payload.path}`);
    }
  },

  getStyles: function () {
    return ["MMM-PhotoCalendarToggle.css"];
  },

  getDom: function () {
    const wrapper = document.createElement("div");
    wrapper.className = "pct-root";

    if (this.mode === "calendar" && this.config.showReturnButton) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pct-return-btn";
      btn.textContent = this.config.returnButtonLabel;
      btn.addEventListener("pointerdown", (event) => {
        event.stopPropagation();
        this.switchToWallpaper();
      });
      wrapper.appendChild(btn);
    }

    if (this.mode === "wallpaper" && this.config.showCountdownHint) {
      const hint = document.createElement("div");
      hint.className = "pct-wallpaper-hint";
      hint.textContent = "Tap screen for calendar";
      wrapper.appendChild(hint);
    }

    return wrapper;
  },

  handleScreenTap: function () {
    const now = Date.now();
    if (now - this.lastTapAt < this.config.tapDebounceMs) {
      return;
    }
    this.lastTapAt = now;

    if (this.mode === "wallpaper") {
      this.switchToCalendar();
    } else {
      // Any tap while viewing the calendar resets the 5-minute timeout.
      this.resetInactivityTimer();
    }
  },

  switchToCalendar: function () {
    this.mode = "calendar";
    this.applyMode("calendar", this.config.fadeSpeed);
    this.resetInactivityTimer();
    this.updateDom(200);
    this.sendNotification("PCT_MODE_CHANGED", { mode: "calendar" });
  },

  switchToWallpaper: function () {
    this.clearTimer();
    this.mode = "wallpaper";
    this.applyMode("wallpaper", this.config.fadeSpeed);
    this.updateDom(200);
    this.sendNotification("PCT_MODE_CHANGED", { mode: "wallpaper" });
  },

  resetInactivityTimer: function () {
    this.clearTimer();
    this.inactivityTimer = setTimeout(() => {
      this.switchToWallpaper();
    }, this.config.timeoutMs);
  },

  clearTimer: function () {
    if (this.inactivityTimer) {
      clearTimeout(this.inactivityTimer);
      this.inactivityTimer = null;
    }
  },

  applyMode: function (targetMode, speed) {
    const showCalendar = targetMode === "calendar";
    const body = document.body;

    body.classList.toggle("pct-mode-wallpaper", !showCalendar);
    body.classList.toggle("pct-mode-calendar", showCalendar);

    MM.getModules().enumerate((module) => {
      if (module.name === this.name) {
        return;
      }

      if (this.config.alwaysVisibleModules.includes(module.name)) {
        module.show(speed, { lockString: this.lockString });
        return;
      }

      if (this.config.calendarModules.includes(module.name)) {
        if (showCalendar) {
          module.show(speed, { lockString: this.lockString });
        } else {
          module.hide(speed, { lockString: this.lockString });
        }
        return;
      }

      if (this.config.wallpaperModules.includes(module.name)) {
        if (showCalendar && this.config.hideWallpaperInCalendarMode) {
          module.hide(speed, { lockString: this.lockString });
        } else {
          module.show(speed, { lockString: this.lockString });
        }
      }
    });
  }
});
