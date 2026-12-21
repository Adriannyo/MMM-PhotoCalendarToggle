const NodeHelper = require("node_helper");
const express = require("express");
const fs = require("fs");
const path = require("path");

const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif"]);

function shuffleArray(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

module.exports = NodeHelper.create({
  start: function () {
    this.mountedPath = null;
  },

  socketNotificationReceived: function (notification, payload) {
    if (notification === "INIT_PHOTOS") {
      const targetPath = (payload && payload.photosPath) || path.join(__dirname, "photos");
      const shouldShuffle = payload && payload.shuffle !== false;
      this.serveAndListPhotos(targetPath, shouldShuffle);
    }
  },

  serveAndListPhotos: function (photosPath, shouldShuffle) {
    try {
      if (!fs.existsSync(photosPath)) {
        console.error(`[${this.name}] Photos directory not found: ${photosPath}`);
        this.sendSocketNotification("PHOTOS_LIST", { path: photosPath, files: [] });
        return;
      }

      if (this.mountedPath !== photosPath) {
        this.expressApp.use("/MMM-PhotoCalendarToggle/photos", express.static(photosPath));
        this.mountedPath = photosPath;
        console.log(`[${this.name}] Serving local photos from ${photosPath}`);
      }

      let files = fs.readdirSync(photosPath).filter((file) => {
        const ext = path.extname(file).toLowerCase();
        return IMAGE_EXTENSIONS.has(ext);
      });

      if (shouldShuffle) {
        files = shuffleArray(files);
      }

      console.log(`[${this.name}] Found ${files.length} photo(s)`);
      this.sendSocketNotification("PHOTOS_LIST", { path: photosPath, files });
    } catch (err) {
      console.error(`[${this.name}] Error reading photos directory:`, err);
      this.sendSocketNotification("PHOTOS_LIST", { path: photosPath, files: [] });
    }
  }
});
