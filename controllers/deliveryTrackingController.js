import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import DeliveryBoy from "../models/SuperAdmin/deliveryBoyModel.js";
import Order from "../models/orderModel.js";
import Restaurant from "../models/restaurentModel.js";
import { getIO } from "../socket/socket.js";
import { validateDeliveryArrival, validatePickupArrival } from "../utils/deliveryArrival.js";
import { generateDeliveryOtp, verifyDeliveryOtp } from "../utils/deliveryOtp.js";

const LOCATION_MAX_AGE_MS = 60 * 1000;
const EARTH_RADIUS_KM = 6371;
const DELIVERY_OTP_EXPIRY_MS = 24 * 60 * 60 * 1000;
const DELIVERY_OTP_MAX_ATTEMPTS = 5;

const getRestaurantId = (user) => user?.restaurant?._id || user?.restaurant;

const isValidCoordinate = (latitude, longitude) => (
  latitude !== undefined &&
  latitude !== null &&
  latitude !== "" &&
  longitude !== undefined &&
  longitude !== null &&
  longitude !== "" &&
  Number.isFinite(Number(latitude)) &&
  Number.isFinite(Number(longitude)) &&
  Number(latitude) >= -90 &&
  Number(latitude) <= 90 &&
  Number(longitude) >= -180 &&
  Number(longitude) <= 180
);

const distanceInKm = (first, second) => {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const latitudeDifference = radians(second.latitude - first.latitude);
  const longitudeDifference = radians(second.longitude - first.longitude);
  const haversineValue =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(radians(first.latitude)) *
      Math.cos(radians(second.latitude)) *
      Math.sin(longitudeDifference / 2) ** 2;
  const haversine = Math.min(1, Math.max(0, haversineValue));
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
};

const formatDeliveryBoy = (boy, restaurantPoint) => {
  if (!boy?.location) return null;
  const latitude = Number(boy.location.latitude);
  const longitude = Number(boy.location.longitude);
  if (!isValidCoordinate(latitude, longitude)) return null;

  return {
    _id: boy._id,
    fullName: boy.fullName,
    phone: boy.phone,
    vehicleType: boy.vehicleType,
    vehicleNumber: boy.vehicleNumber,
    availabilityStatus: boy.availabilityStatus,
    location: {
      latitude,
      longitude,
      accuracy: boy.location.accuracy,
      updatedAt: boy.location.updatedAt
    },
    distanceKm: Math.round(distanceInKm(restaurantPoint, { latitude, longitude }) * 100) / 100
  };
};

export const loginDeliveryBoy = async (req, res) => {
  try {
    const phone = String(req.body.phone || "").trim();
    console.log("Delivery Partner Login Attempt:", phone);
    const password = req.body.password;
    if (!phone || typeof password !== "string" || !password) {
      return res.status(400).json({
        success: false,
        message: "Phone number and password are required."
      });
    }

    const deliveryBoy = await DeliveryBoy.findOne({ phone, isActive: true }).select("+password");
    if (!deliveryBoy?.password || !(await bcrypt.compare(password, deliveryBoy.password))) {
      return res.status(401).json({ success: false, message: "Invalid phone number or password." });
    }

    const token = jwt.sign(
      { deliveryBoyId: String(deliveryBoy._id), tokenType: "deliveryBoy" },
      process.env.JWT_SECRET,
      { expiresIn: "12h" }
    );

    return res.status(200).json({
      success: true,
      token,
      deliveryBoy: {
        _id: deliveryBoy._id,
        fullName: deliveryBoy.fullName,
        phone: deliveryBoy.phone,
        availabilityStatus: deliveryBoy.availabilityStatus,
        assignedOrder: deliveryBoy.assignedOrder
      }
    });
  } catch (error) {
    console.error("Delivery Partner Login Error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to sign in to the delivery partner portal."
    });
  }
};

export const getDeliveryBoyProfile = async (req, res) => {
  try {
    const deliveryBoy = req.deliveryBoy;
    const activeOrder = deliveryBoy.assignedOrder
      ? await Order.findOne({
          _id: deliveryBoy.assignedOrder,
          "deliveryPartner.deliveryBoyId": deliveryBoy._id
        })
          .select("orderNumber orderType orderStatus deliveryStatus items grandTotal paymentMethod paymentStatus customerName customerPhone deliveryAddress restaurant createdAt")
          .populate("restaurant", "name phone address location")
          .lean()
      : null;

    return res.status(200).json({
      success: true,
      deliveryBoy: {
        _id: deliveryBoy._id,
        fullName: deliveryBoy.fullName,
        phone: deliveryBoy.phone,
        availabilityStatus: deliveryBoy.availabilityStatus,
        assignedOrder: deliveryBoy.assignedOrder,
        location: deliveryBoy.location
      },
      activeOrder
    });
  } catch (error) {
    console.error("Get Delivery Partner Profile Error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load delivery partner profile."
    });
  }
};

export const updateDeliveryBoyAvailability = async (req, res) => {
  try {
    const { availabilityStatus, latitude, longitude, accuracy } = req.body;
    const deliveryBoy = req.deliveryBoy;

    if (!["available", "offline"].includes(availabilityStatus)) {
      return res.status(400).json({
        success: false,
        message: "Choose available or offline status."
      });
    }
    if (
      availabilityStatus === "available" &&
      (
        !isValidCoordinate(latitude, longitude) ||
        !Number.isFinite(Number(accuracy)) ||
        Number(accuracy) <= 0
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "A current GPS location with accuracy data is required to go online."
      });
    }
    if (availabilityStatus === "offline" && deliveryBoy.assignedOrder) {
      return res.status(409).json({
        success: false,
        message: "Finish your assigned delivery before going offline."
      });
    }

    deliveryBoy.availabilityStatus = availabilityStatus;
    if (availabilityStatus === "available") {
      deliveryBoy.location = {
        latitude: Number(latitude),
        longitude: Number(longitude),
        accuracy: Number(accuracy),
        updatedAt: new Date()
      };
    }
    await deliveryBoy.save();

    return res.status(200).json({
      success: true,
      deliveryBoy: {
        _id: deliveryBoy._id,
        fullName: deliveryBoy.fullName,
        availabilityStatus: deliveryBoy.availabilityStatus,
        assignedOrder: deliveryBoy.assignedOrder,
        location: deliveryBoy.location
      }
    });
  } catch (error) {
    console.error("Update Delivery Partner Availability Error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to update delivery partner availability."
    });
  }
};

export const updateDeliveryBoyLocation = async (req, res) => {
  try {
    const { latitude, longitude, accuracy } = req.body;
    if (
      !isValidCoordinate(latitude, longitude) ||
      !Number.isFinite(Number(accuracy)) ||
      Number(accuracy) <= 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid GPS coordinates and accuracy are required."
      });
    }
    if (req.deliveryBoy.availabilityStatus === "offline") {
      return res.status(409).json({
        success: false,
        message: "Go online before sharing your location."
      });
    }

    const location = {
      latitude: Number(latitude),
      longitude: Number(longitude),
      accuracy: Number(accuracy),
      updatedAt: new Date()
    };
    const deliveryBoy = await DeliveryBoy.findByIdAndUpdate(
      req.deliveryBoy._id,
      { $set: { location } },
      { new: true }
    );

    if (!deliveryBoy) {
      return res.status(404).json({ success: false, message: "Delivery partner not found." });
    }

    if (deliveryBoy.assignedOrder) {
      const order = await Order.findOneAndUpdate(
        {
          _id: deliveryBoy.assignedOrder,
          "deliveryPartner.deliveryBoyId": deliveryBoy._id,
          orderStatus: { $nin: ["COMPLETED", "CANCELLED"] }
        },
        { $set: { "deliveryPartner.location": location } },
        { new: true }
      );
      if (order) {
        const io = getIO();
        const deliveryPartner = {
          deliveryBoyId: deliveryBoy._id,
          name: deliveryBoy.fullName,
          phone: deliveryBoy.phone,
          location
        };
        const update = { orderId: String(order._id), deliveryPartner };
        io.to(`customerOrder_${order._id}`).emit("deliveryLocationUpdated", update);
        io.to(`restaurant_${order.restaurant}`).emit("deliveryLocationUpdated", update);
      }
    }

    return res.status(200).json({ success: true, location });
  } catch (error) {
    console.error("Update Delivery Partner Location Error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to save delivery partner location."
    });
  }
};

export const updateAssignedDeliveryStatus = async (req, res) => {
  try {
    const { orderId } = req.params;
    const { deliveryStatus, latitude, longitude, accuracy } = req.body;
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({ success: false, message: "Invalid order." });
    }
    if (!["PICKED_UP", "DELIVERED"].includes(deliveryStatus)) {
      return res.status(400).json({
        success: false,
        message: "Choose pickup confirmation or delivery completion."
      });
    }
    if (String(req.deliveryBoy.assignedOrder || "") !== String(orderId)) {
      return res.status(404).json({
        success: false,
        message: "This order is not assigned to your account."
      });
    }

    const expectedStatus = deliveryStatus === "PICKED_UP" ? "ASSIGNED" : "PICKED_UP";
    const orderFilter = {
      _id: orderId,
      orderType: "ONLINE",
      orderStatus: { $in: ["PREPARING", "READY"] },
      deliveryStatus: expectedStatus,
      "deliveryPartner.deliveryBoyId": req.deliveryBoy._id
    };
    const orderQuery = Order.findOne(orderFilter);
    if (deliveryStatus === "DELIVERED") orderQuery.select("+deliveryOtpHash");
    const order = await orderQuery;

    if (!order) {
      const assignedOrder = await Order.findOne({
        _id: orderId,
        "deliveryPartner.deliveryBoyId": req.deliveryBoy._id
      }).select("deliveryStatus orderStatus").lean();
      if (!assignedOrder) {
        return res.status(404).json({
          success: false,
          message: "This order is not assigned to your account."
        });
      }
      return res.status(409).json({
        success: false,
        message: `This order cannot move to ${deliveryStatus} from its current status.`,
        orderStatus: assignedOrder.orderStatus,
        deliveryStatus: assignedOrder.deliveryStatus
      });
    }

    let updatedOrder;
    let generatedDeliveryOtpCode = null;
    if (deliveryStatus === "PICKED_UP") {
      let riderLocation = req.deliveryBoy.location;
      if (
        latitude !== undefined &&
        longitude !== undefined &&
        accuracy !== undefined &&
        isValidCoordinate(latitude, longitude) &&
        Number.isFinite(Number(accuracy)) &&
        Number(accuracy) > 0
      ) {
        riderLocation = {
          latitude: Number(latitude),
          longitude: Number(longitude),
          accuracy: Number(accuracy),
          updatedAt: new Date()
        };
        await DeliveryBoy.updateOne(
          { _id: req.deliveryBoy._id, assignedOrder: orderId },
          { $set: { location: riderLocation } }
        );
        await Order.updateOne(
          {
            _id: orderId,
            "deliveryPartner.deliveryBoyId": req.deliveryBoy._id
          },
          { $set: { "deliveryPartner.location": riderLocation } }
        );
        req.deliveryBoy.location = riderLocation;
      }

      const restaurant = await Restaurant.findById(order.restaurant).select("location name").lean();
      const pickupArrival = validatePickupArrival({ riderLocation, restaurant });
      if (!pickupArrival.valid) {
        return res.status(409).json({
          success: false,
          message: pickupArrival.message,
          ...(pickupArrival.distanceMeters === undefined ? {} : { distanceMeters: pickupArrival.distanceMeters })
        });
      }

      const destination = order.deliveryAddress;
      if (
        !isValidCoordinate(destination?.latitude, destination?.longitude) ||
        !Number.isFinite(Number(destination.locationAccuracy)) ||
        Number(destination.locationAccuracy) <= 0 ||
        Number(destination.locationAccuracy) > 100
      ) {
        return res.status(409).json({
          success: false,
          message: "This order has no accurate customer delivery pin. Ask the restaurant to contact the customer."
        });
      }

      const otp = generateDeliveryOtp(order._id);
      generatedDeliveryOtpCode = otp.code;
      updatedOrder = await Order.findOneAndUpdate(
        orderFilter,
        {
          $set: {
            deliveryStatus: "PICKED_UP",
            deliveryOtpHash: otp.hash,
            deliveryOtpEncrypted: otp.encrypted,
            deliveryOtpExpiresAt: new Date(Date.now() + DELIVERY_OTP_EXPIRY_MS),
            deliveryOtpAttempts: 0
          }
        },
        { new: true, runValidators: true }
      );
    } else {
      let riderLocation = req.deliveryBoy.location;
      if (
        latitude !== undefined &&
        longitude !== undefined &&
        accuracy !== undefined &&
        isValidCoordinate(latitude, longitude) &&
        Number.isFinite(Number(accuracy)) &&
        Number(accuracy) > 0
      ) {
        riderLocation = {
          latitude: Number(latitude),
          longitude: Number(longitude),
          accuracy: Number(accuracy),
          updatedAt: new Date()
        };
        await DeliveryBoy.updateOne(
          { _id: req.deliveryBoy._id, assignedOrder: orderId },
          { $set: { location: riderLocation } }
        );
        await Order.updateOne(
          {
            _id: orderId,
            "deliveryPartner.deliveryBoyId": req.deliveryBoy._id
          },
          { $set: { "deliveryPartner.location": riderLocation } }
        );
        req.deliveryBoy.location = riderLocation;
      }

      const arrival = validateDeliveryArrival({
        riderLocation,
        destination: order.deliveryAddress
      });
      if (!arrival.valid) {
        return res.status(409).json({
          success: false,
          message: arrival.message,
          ...(arrival.distanceMeters === undefined ? {} : { distanceMeters: arrival.distanceMeters })
        });
      }

      const otp = String(req.body.otp || "").trim();
      if (!/^\d{6}$/.test(otp)) {
        return res.status(400).json({
          success: false,
          message: "Enter the 6-digit delivery OTP provided by the customer."
        });
      }
      if (!order.deliveryOtpHash || !order.deliveryOtpExpiresAt) {
        return res.status(409).json({
          success: false,
          message: "A delivery OTP has not been generated. Refresh the order and try again."
        });
      }
      if (order.deliveryOtpExpiresAt.getTime() <= Date.now()) {
        return res.status(410).json({
          success: false,
          message: "The delivery OTP has expired. Contact the restaurant for assistance."
        });
      }
      if (Number(order.deliveryOtpAttempts || 0) >= DELIVERY_OTP_MAX_ATTEMPTS) {
        return res.status(429).json({
          success: false,
          message: "OTP verification is locked after too many attempts. Contact the restaurant."
        });
      }

      if (!verifyDeliveryOtp(order._id, otp, order.deliveryOtpHash)) {
        const attemptUpdate = await Order.updateOne(
          {
            _id: order._id,
            deliveryStatus: "PICKED_UP",
            deliveryOtpHash: order.deliveryOtpHash,
            deliveryOtpAttempts: { $lt: DELIVERY_OTP_MAX_ATTEMPTS }
          },
          { $inc: { deliveryOtpAttempts: 1 } }
        );
        if (!attemptUpdate.matchedCount) {
          return res.status(429).json({
            success: false,
            message: "OTP verification is locked after too many attempts. Contact the restaurant."
          });
        }
        return res.status(400).json({
          success: false,
          message: "That delivery OTP is incorrect.",
          attemptsRemaining: Math.max(
            0,
            DELIVERY_OTP_MAX_ATTEMPTS - Number(order.deliveryOtpAttempts || 0) - 1
          )
        });
      }

      updatedOrder = await Order.findOneAndUpdate(
        {
          ...orderFilter,
          deliveryOtpHash: order.deliveryOtpHash,
          deliveryOtpExpiresAt: { $gt: new Date() },
          deliveryOtpAttempts: { $lt: DELIVERY_OTP_MAX_ATTEMPTS }
        },
        {
          $set: {
            deliveryStatus: "DELIVERED",
            orderStatus: "COMPLETED"
          },
          $unset: {
            deliveryOtpHash: "",
            deliveryOtpEncrypted: "",
            deliveryOtpExpiresAt: "",
            deliveryOtpAttempts: ""
          }
        },
        { new: true, runValidators: true }
      );
    }

    if (!updatedOrder) {
      return res.status(409).json({
        success: false,
        message: "The order status changed while you were updating it. Refresh and try again."
      });
    }

    let deliveryBoy = req.deliveryBoy;
    if (deliveryStatus === "DELIVERED") {
      deliveryBoy = await DeliveryBoy.findOneAndUpdate(
        { _id: req.deliveryBoy._id, assignedOrder: updatedOrder._id },
        { $set: { availabilityStatus: "available", assignedOrder: null } },
        { new: true }
      );
      if (!deliveryBoy) {
        console.error("Order delivered but delivery partner could not be released:", String(updatedOrder._id));
        return res.status(500).json({
          success: false,
          message: "Delivery was recorded, but your availability could not be updated. Refresh your profile."
        });
      }
    }

    const io = getIO();
    const orderUpdate = updatedOrder.toObject ? updatedOrder.toObject() : updatedOrder;
    const orderAccessToken = orderUpdate.orderAccessToken;
    delete orderUpdate.orderAccessToken;
    delete orderUpdate.deliveryOtpHash;
    delete orderUpdate.deliveryOtpEncrypted;
    const restaurantId = String(updatedOrder.restaurant?._id || updatedOrder.restaurant);
    io.to(`restaurant_${restaurantId}`).emit("orderUpdated", orderUpdate);
    const customerOrderUpdate = { ...orderUpdate };
    if (deliveryStatus === "PICKED_UP" && generatedDeliveryOtpCode) {
      customerOrderUpdate.deliveryOtp = generatedDeliveryOtpCode;
    }
    io.to(`customerOrder_${updatedOrder._id}`).emit("orderUpdated", customerOrderUpdate);
    if (orderAccessToken) {
      io.to(`order_${orderAccessToken}`).emit("orderUpdated", orderUpdate);
    }

    return res.status(200).json({
      success: true,
      message: deliveryStatus === "PICKED_UP"
        ? "Pickup confirmed. Head to the pinned customer location and ask for the delivery OTP."
        : "Delivery completed after location and OTP verification. You are available for the next order.",
      order: orderUpdate,
      deliveryBoy: {
        _id: deliveryBoy._id,
        availabilityStatus: deliveryBoy.availabilityStatus,
        assignedOrder: deliveryBoy.assignedOrder
      }
    });
  } catch (error) {
    console.error("Update Assigned Delivery Status Error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to update delivery status."
    });
  }
};

export const getAvailableDeliveryBoysForOrder = async (req, res) => {
  try {
    const { orderId } = req.params;
    const restaurantId = getRestaurantId(req.user);
    if (
      !mongoose.Types.ObjectId.isValid(orderId) ||
      !mongoose.Types.ObjectId.isValid(restaurantId)
    ) {
      return res.status(400).json({ success: false, message: "Invalid order." });
    }

    const order = await Order.findOne({ _id: orderId, restaurant: restaurantId });
    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found." });
    }
    if (
      order.orderType !== "ONLINE" ||
      !["PREPARING", "READY"].includes(order.orderStatus)
    ) {
      return res.status(409).json({
        success: false,
        message: "Accept the online order before viewing nearby delivery partners."
      });
    }

    const restaurant = await Restaurant.findById(restaurantId).select("location").lean();
    const coordinates = restaurant?.location?.coordinates;
    if (
      !Array.isArray(coordinates) ||
      coordinates.length < 2 ||
      !isValidCoordinate(coordinates[1], coordinates[0])
    ) {
      return res.status(503).json({
        success: false,
        message: "Restaurant map location is not configured."
      });
    }

    const restaurantLocation = {
      latitude: Number(coordinates[1]),
      longitude: Number(coordinates[0])
    };
    const cutoff = new Date(Date.now() - LOCATION_MAX_AGE_MS);
    const availableBoys = await DeliveryBoy.find({
      isActive: true,
      availabilityStatus: "available",
      assignedOrder: null,
      "location.updatedAt": { $gte: cutoff }
    })
      .select("fullName phone vehicleType vehicleNumber availabilityStatus location")
      .lean();

    const deliveryBoys = availableBoys
      .map((boy) => formatDeliveryBoy(boy, restaurantLocation))
      .filter(Boolean)
      .sort((first, second) => first.distanceKm - second.distanceKm);

    let assignedDeliveryBoy = null;
    if (order.deliveryPartner?.deliveryBoyId) {
      const assigned = await DeliveryBoy.findById(order.deliveryPartner.deliveryBoyId)
        .select("fullName phone vehicleType vehicleNumber availabilityStatus location")
        .lean();
      assignedDeliveryBoy = formatDeliveryBoy(assigned, restaurantLocation);
    }

    return res.status(200).json({
      success: true,
      restaurantLocation,
      assignedDeliveryBoy,
      deliveryBoys
    });
  } catch (error) {
    console.error("Get Nearby Delivery Partners Error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load nearby delivery partners."
    });
  }
};

export const acceptOnlineOrder = async (req, res) => {
  try {
    const { orderId } = req.params;
    const restaurantId = getRestaurantId(req.user);
    if (
      !mongoose.Types.ObjectId.isValid(orderId) ||
      !mongoose.Types.ObjectId.isValid(restaurantId)
    ) {
      return res.status(400).json({ success: false, message: "Invalid order." });
    }

    const order = await Order.findOneAndUpdate(
      {
        _id: orderId,
        restaurant: restaurantId,
        orderType: "ONLINE",
        orderStatus: "NEW"
      },
      { $set: { orderStatus: "PREPARING" } },
      { new: true, runValidators: true }
    );

    if (!order) {
      const existingOrder = await Order.findOne({ _id: orderId, restaurant: restaurantId });
      if (!existingOrder) {
        return res.status(404).json({ success: false, message: "Online order not found." });
      }
      return res.status(409).json({
        success: false,
        message: "This order has already been accepted or is no longer available.",
        order: existingOrder
      });
    }

    const io = getIO();
    io.to(`restaurant_${restaurantId}`).emit("orderUpdated", order);
    io.to(`customerOrder_${order._id}`).emit("orderUpdated", order);
    return res.status(200).json({
      success: true,
      message: "Online order accepted.",
      order
    });
  } catch (error) {
    console.error("Accept Online Order Error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to accept online order."
    });
  }
};

export const assignDeliveryBoyToOrder = async (req, res) => {
  let reservedDeliveryBoyId = null;
  let assignmentCommitted = false;
  let orderId = null;

  try {
    const { orderId: requestedOrderId } = req.params;
    const { deliveryBoyId } = req.body;
    const restaurantId = getRestaurantId(req.user);
    orderId = requestedOrderId;

    if (
      !mongoose.Types.ObjectId.isValid(requestedOrderId) ||
      !mongoose.Types.ObjectId.isValid(deliveryBoyId) ||
      !mongoose.Types.ObjectId.isValid(restaurantId)
    ) {
      return res.status(400).json({ success: false, message: "Invalid order or delivery partner." });
    }

    const order = await Order.findOne({ _id: requestedOrderId, restaurant: restaurantId });
    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found." });
    }
    if (
      order.orderType !== "ONLINE" ||
      !["PREPARING", "READY"].includes(order.orderStatus) ||
      order.deliveryPartner?.deliveryBoyId
    ) {
      return res.status(409).json({
        success: false,
        message: "This order is not ready for delivery partner assignment."
      });
    }

    const cutoff = new Date(Date.now() - LOCATION_MAX_AGE_MS);
    const deliveryBoy = await DeliveryBoy.findOneAndUpdate(
      {
        _id: deliveryBoyId,
        isActive: true,
        availabilityStatus: "available",
        "location.updatedAt": { $gte: cutoff },
        $or: [{ assignedOrder: null }, { assignedOrder: { $exists: false } }]
      },
      { $set: { availabilityStatus: "busy", assignedOrder: order._id } },
      { new: true }
    );

    if (!deliveryBoy) {
      return res.status(409).json({
        success: false,
        message: "This delivery partner is no longer available or their GPS is stale."
      });
    }
    reservedDeliveryBoyId = deliveryBoy._id;

    const updatedOrder = await Order.findOneAndUpdate(
      {
        _id: order._id,
        restaurant: restaurantId,
        orderType: "ONLINE",
        orderStatus: { $in: ["PREPARING", "READY"] },
        $or: [
          { "deliveryPartner.deliveryBoyId": null },
          { "deliveryPartner.deliveryBoyId": { $exists: false } }
        ]
      },
      {
        $set: {
          deliveryPartner: {
            deliveryBoyId: deliveryBoy._id,
            name: deliveryBoy.fullName,
            phone: deliveryBoy.phone,
            location: deliveryBoy.location
          },
          deliveryStatus: "ASSIGNED"
        }
      },
      { new: true, runValidators: true }
    );

    if (!updatedOrder) {
      await DeliveryBoy.updateOne(
        { _id: deliveryBoy._id, assignedOrder: order._id },
        { $set: { availabilityStatus: "available", assignedOrder: null } }
      );
      reservedDeliveryBoyId = null;
      return res.status(409).json({
        success: false,
        message: "Another user assigned a delivery partner to this order."
      });
    }
    assignmentCommitted = true;

    const io = getIO();
    io.to(`restaurant_${restaurantId}`).emit("orderUpdated", updatedOrder);
    io.to(`customerOrder_${updatedOrder._id}`).emit("orderUpdated", updatedOrder);

    return res.status(200).json({
      success: true,
      message: "Delivery partner assigned.",
      order: updatedOrder,
      deliveryBoy: {
        _id: deliveryBoy._id,
        fullName: deliveryBoy.fullName,
        phone: deliveryBoy.phone,
        location: deliveryBoy.location
      }
    });
  } catch (error) {
    console.error("Assign Delivery Partner Error:", error);
    if (reservedDeliveryBoyId && !assignmentCommitted) {
      try {
        await DeliveryBoy.updateOne(
          { _id: reservedDeliveryBoyId, assignedOrder: orderId },
          { $set: { availabilityStatus: "available", assignedOrder: null } }
        );
      } catch (releaseError) {
        console.error("Unable to release delivery partner reservation:", releaseError);
      }
    }
    return res.status(500).json({
      success: false,
      message: "Unable to assign delivery partner."
    });
  }
};
