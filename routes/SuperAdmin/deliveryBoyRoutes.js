
import express from "express";

import {
  createDeliveryBoy,
  getDeliveryBoys,
  getDeliveryBoyById,
  updateDeliveryBoy,
  deleteDeliveryBoy,
  toggleDeliveryBoyStatus,
  setDeliveryBoyPassword,
} from "../../controllers/SuperAdmin/deliveryBoyController.js";
import {
  acceptOnlineOrder,
  assignDeliveryBoyToOrder,
  getAvailableDeliveryBoysForOrder,
  getDeliveryBoyProfile,
  loginDeliveryBoy,
  updateDeliveryBoyAvailability,
  updateDeliveryBoyLocation,
  updateAssignedDeliveryStatus,
} from "../../controllers/deliveryTrackingController.js";
import deliveryBoyAuth from "../../middleware/deliveryBoyAuth.js";
import auth from "../../middleware/auth.js";


const router = express.Router();

router.post("/delivery-boys/login", loginDeliveryBoy);
router.get("/delivery-boys/me", deliveryBoyAuth, getDeliveryBoyProfile);
router.put("/delivery-boys/availability", deliveryBoyAuth, updateDeliveryBoyAvailability);
router.patch("/delivery-boys/location", deliveryBoyAuth, updateDeliveryBoyLocation);
router.patch("/delivery-boys/orders/:orderId/status", deliveryBoyAuth, updateAssignedDeliveryStatus);

// router.use(auth);

// Create
router.post("/add-delivery-boys", createDeliveryBoy);

// List
router.get("/list-delivery-boys", getDeliveryBoys);

// Toggle active/inactive
router.patch("/delivery-boys/toggle-status/:id", toggleDeliveryBoyStatus);
router.put("/delivery-boys/set-password/:id", setDeliveryBoyPassword);

router.get("/orders/:orderId/available-delivery-boys", auth, getAvailableDeliveryBoysForOrder);
router.put("/orders/:orderId/accept-online", auth, acceptOnlineOrder);
router.post("/orders/:orderId/assign-delivery-boy", auth, assignDeliveryBoyToOrder);

// Update
router.put("/delivery-boys/update/:id", updateDeliveryBoy);

// Soft delete
router.delete("/delivery-boys/delete/:id", deleteDeliveryBoy);

// Single details
router.get("/delivery-boys/:id", getDeliveryBoyById);

export default router;
