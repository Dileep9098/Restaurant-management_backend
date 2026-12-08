
import express from "express";

import {
  createCoupon,
  getCoupons,
  getCouponById,
  updateCoupon,
  deleteCoupon,
  toggleCouponStatus,
  getAvailableCustomerCoupons,
  validateCustomerCoupon,
} from "../../controllers/SuperAdmin/couponController.js";
import auth from "../../middleware/auth.js";


const router = express.Router();

router.get("/customer/coupons", getAvailableCustomerCoupons);
router.post("/customer/coupons/validate", validateCustomerCoupon);

router.use(auth);

// Create coupon
router.post("/create-coupons", createCoupon);

// Get all coupons
router.get("/list-coupons", getCoupons);

// Get single coupon
router.get("/coupons/:id", getCouponById);

// Update coupon
router.put("/coupons/update/:id", updateCoupon);

// Delete coupon
router.delete("/coupons/delete/:id", deleteCoupon);

// Enable / Disable coupon
router.patch("/coupons/toggle-status/:id", toggleCouponStatus);

export default router;
