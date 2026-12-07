import express from "express";
import {
  downloadInvoice,
  getMyOrder,
  getOrders,
  placeOrder,
  updateOrderStatus,
  updatePreparationTime,
  getOrderStatusCounts,
  updateOrderDetails
} from "../controllers/orderController.js";
import {
  createCustomerOrder,
  getCustomerOrderDetails,
  updateDeliveryLocation
} from "../controllers/customerOrderController.js";
import auth from "../middleware/auth.js";

const router = express.Router();

router.post("/place-order", placeOrder);
router.post("/customer/orders", createCustomerOrder);
router.get("/customer/orders/:id", getCustomerOrderDetails);
router.patch("/customer/orders/:id/delivery-location", auth, updateDeliveryLocation);
router.get("/get-all-order", auth, getOrders);
router.get("/get-my-orders", getMyOrder);
router.get("/get-status-counts", auth, getOrderStatusCounts);
router.put("/update-order-stauts/:id", auth, updateOrderStatus);
router.put("/update-order-details/:id", auth, updateOrderDetails);
router.put("/update-preparation-time/:id", auth, updatePreparationTime);
router.get("/download-invoice/:id", downloadInvoice);


router.get("/get-all-mainPage-order", getOrders);


export default router;
