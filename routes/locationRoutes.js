import express from "express";
import rateLimit from "express-rate-limit";
import {
  autocompleteLocations,
  getPlaceDetails,
  reverseGeocodeCoordinates
} from "../controllers/locationController.js";

const router = express.Router();

const locationLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many location requests. Please wait a moment and try again."
  }
});

router.use("/location", locationLimiter);
router.get("/location/search", autocompleteLocations);
router.get("/location/autocomplete", autocompleteLocations);
router.get("/location/place/:placeId", getPlaceDetails);
router.get("/location/place-details/:placeId", getPlaceDetails);
router.get("/location/reverse", reverseGeocodeCoordinates);
router.get("/location/reverse-geocode", reverseGeocodeCoordinates);

export default router;
