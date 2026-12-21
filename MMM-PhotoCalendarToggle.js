/* MagicMirror² Module: MMM-PhotoCalendarToggle
 * Built-in fullscreen local photo slideshow (synced from Google Photos Picker API)
 * with tap-to-reveal calendar and automatic inactivity timeout.
 */

Module.register("MMM-PhotoCalendarToggle", {
  defaults: {
    timeoutMs: 5 * 60 * 1000,            // 5 minutes inactivity timeout
    fadeSpeed: 600,                      // Module show/hide animation speed (ms)
    defaultMode: "wallpaper",            // "wallpaper" or "calendar"
    enableSlideshow: true,               // Built-in fullscreen local slideshow
    photosPath: null,                    // Absolute path to local photos folder
    slideInterval: 60 * 1000,            // Advance photo every 60s
    shuffle: true,                       // Shuffle photo order
    wallpaperModules: ["MMM-Wallpaper"], // Optional external wallpaper module(s)
    calendarModules: ["calendar", "MMM-CalendarExt3"],
    alwaysVisibleModules: ["clock", "weather"],
    hideWallpaperInCalendarMode: false,  // Keep dimmed photo behind calendar
    showReturnButton: true,              // Subtle corner button in calendar mode
    returnButtonLabel: "Photos",
    showCountdownHint: false,
    tapDebounceMs: 350,
    imageFit: "cover"                    // "cover" or "contain"
  },

  start: function () {
    Log.info(`Starting module: ${this.name}`);
    this.mode = this.config.defaultMode;
    this.inactivityTimer = null;
    this.slideTimer = null;
    this.lastTapAt = 0;
    this.lockString = this.name;
    this.photos = [];
    this.photoIndex = 0;
    this.activeLayer = 0;
    this.bgContainer = null;
    this.layers = [];

    this.boundPointerHandler = this.handleScreenTap.bind(this);
    window.addEventListener("pointerdown", this.boundPointerHandler, { passive: true });
  },

  suspend: function () {
    this.clearTimer();
    this.clearSlideTimer();
  },

  notificationReceived: function (notification) {
    if (notification === "DOM_OBJECTS_CREATED") {
      if (this.config.enableSlideshow) {
        this.mountBackgroundLayer();
        this.sendSocketNotification("INIT_PHOTOS", {
          photosPath: this.config.photosPath,
          shuffle: this.config.shuffle
        });
      }
      this.applyMode(this.mode, 0);
    }
  },

  socketNotificationReceived: function (notification, payload) {
    if (notification === "PHOTOS_LIST") {
      this.photos = Array.isArray(payload.files) ? payload.files : [];
      this.photoIndex = 0;
      Log.info(`[${this.name}] Loaded ${this.photos.length} photo(s) from ${payload.path}`);

      if (this.photos.length > 0 && this.config.enableSlideshow) {
        this.showNextPhoto();
        this.startSlideTimer();
      }
    }
  },

  getStyles: function () {
    return ["MMM-PhotoCalendarToggle.css"];
  },

  mountBackgroundLayer: function () {
    if (this.bgContainer) {
      return;
    }

    const container = document.createElement("div");
    container.id = "pct-slideshow-bg";
    container.className = "pct-slideshow-bg";

    for (let i = 0; i < 2; i += 1) {
      const img = document.createElement("img");
      img.className = "pct-slide-img";
      img.style.objectFit = this.config.imageFit;
      img.alt = "";
      container.appendChild(img);
      this.layers.push(img);
    }

    document.body.prepend(container);
    this.bgContainer = container;
  },

  startSlideTimer: function () {
    this.clearSlideTimer();
    if (this.photos.length <= 1) {
      return;
    }
    this.slideTimer = setInterval(() => {
      this.showNextPhoto();
    }, this.config.slideInterval);
  },

  clearSlideTimer: function () {
    if (this.slideTimer) {
      clearInterval(this.slideTimer);
      this.slideTimer = null;
    }
  },

  showNextPhoto: function () {
    if (!this.bgContainer || this.photos.length === 0) {
      return;
    }

    const filename = this.photos[this.photoIndex];
    this.photoIndex = (this.photoIndex + 1) % this.photos.length;

    const nextLayerIndex = 1 - this.activeLayer;
    const nextImg = this.layers[nextLayerIndex];
    const currentImg = this.layers[this.activeLayer];
    const url = `/MMM-PhotoCalendarToggle/photos/${encodeURIComponent(filename)}`;

    const preloader = new Image();
    preloader.onload = () => {
      nextImg.src = url;
      nextImg.classList.add("pct-visible");
      currentImg.classList.remove("pct-visible");
      this.activeLayer = nextLayerIndex;
    };
    preloader.onerror = () => {
      Log.warn(`[${this.name}] Failed to load photo: ${url}`);
    };
    preloader.src = url;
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

    if (this.bgContainer) {
      this.bgContainer.classList.toggle("pct-bg-hidden", showCalendar && this.config.hideWallpaperInCalendarMode);
    }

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
