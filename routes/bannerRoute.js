

import express from "express";
import multer from "multer";
import path from "path";
import { fileURLToPath } from "url";
import fs from 'fs';
import auth from "../middleware/auth.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

import {
  createBanner,
  createMainBanner,
  deleteBanner,
  getAllBanners,
  getAllMainBanners,
  getBannerById,
  updateBanner,
  getMainBannerById,
  updateMainBanner,
  deleteMainBanner
} from "../controllers/bannerController.js";
import checkPermission from "../middleware/checkPermission.js";

// import { isAuthenticateUser } from "../utils/auth.js";

const router = express.Router();

// Memory storage for direct Cloudinary upload
const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  if (file.mimetype.startsWith("image/")) {
    cb(null, true);
  } else {
    cb(new Error("Only image files allowed"), false);
  }
};

const upload = multer({
  storage,
  fileFilter
});

// Routes
router.post("/add-banner",auth, upload.single("file"), createBanner);
router.get("/get-all-banners", getAllBanners);
router.get("/single-banner/:id", auth, getBannerById);
router.put("/update-banner/:id", auth, upload.single("file"), updateBanner);
router.delete("/delete-banner/:id", auth, deleteBanner);



router.post("/add-main-banner", upload.single("file"), createMainBanner);
router.get("/get-all-main-banners", getAllMainBanners);
router.get("/single-main-banner/:id", getMainBannerById);
router.put("/update-main-banner/:id", upload.single("file"), updateMainBanner);
router.delete("/delete-main-banner/:id", deleteMainBanner);

export default router;
