const NodeHelper = require("node_helper");
const fs = require("fs");
const path = require("path");

const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif"]);

module.exports = NodeHelper.create({
  socketNotificationReceived: function (notification, payload) {
    if (notification === "CHECK_PHOTOS_DIR" && payload && payload.photosPath) {
      this.checkPhotosDir(payload.photosPath);
    }
  },

  checkPhotosDir: function (photosPath) {
    try {
      if (!fs.existsSync(photosPath)) {
        this.sendSocketNotification("PHOTOS_DIR_STATUS", { path: photosPath, count: 0 });
        return;
      }
      const files = fs.readdirSync(photosPath).filter((file) => {
        const ext = path.extname(file).toLowerCase();
        return IMAGE_EXTENSIONS.has(ext);
      });
      this.sendSocketNotification("PHOTOS_DIR_STATUS", { path: photosPath, count: files.length });
    } catch (err) {
      console.error(`[${this.name}] Error reading photos directory:`, err);
      this.sendSocketNotification("PHOTOS_DIR_STATUS", { path: photosPath, count: 0 });
    }
  }
});
