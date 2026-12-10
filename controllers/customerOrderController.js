import Order from "../models/orderModel.js";
import MenuItem from "../models/menuItemModel.js";
import Table from "../models/tableModel.js";
import Variant from "../models/varianModel.js";
import Coupon from "../models/SuperAdmin/couponModel.js";
import { getCouponDiscount } from "../utils/coupon.js";
import { getIO } from "../socket/socket.js";
import { randomBytes } from "node:crypto";
import { decryptDeliveryOtp, secureStringEquals } from "../utils/deliveryOtp.js";

const customerOrderRoom = (orderId) => `customerOrder_${orderId}`;

const serializeOrderForSharing = (order, includeAccessToken = false) => {
  const serialized = order.toObject ? order.toObject() : { ...order };
  delete serialized.deliveryOtpHash;
  delete serialized.deliveryOtpEncrypted;
  if (!includeAccessToken) delete serialized.orderAccessToken;
  return serialized;
};

export const createCustomerOrder = async (req, res) => {
  let reservedCouponId = null;
  let couponUsageCommitted = false;

  try {
    const {
      restaurant,
      table,
      items,
      orderType,
      subTotal,
      taxAmount,
      grandTotal,
      couponCode,
      customerName,
      customerPhone,
      deliveryAddress,
      paymentMethod,
      waiterName
    } = req.body;

    if (!restaurant || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Restaurant and at least one cart item are required"
      });
    }

    const resolvedOrderType = orderType || (table ? "DINE_IN" : "ONLINE");
    if (!["DINE_IN", "TAKEAWAY", "ONLINE"].includes(resolvedOrderType)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order type"
      });
    }

    const resolvedPaymentMethod = String(paymentMethod || "CASH").trim().toUpperCase();
    if (!["CASH", "UPI", "CARD"].includes(resolvedPaymentMethod)) {
      return res.status(400).json({
        success: false,
        message: "Choose a valid payment method"
      });
    }

    let normalizedDeliveryAddress = null;
    if (resolvedOrderType === "ONLINE") {
      const address = deliveryAddress && typeof deliveryAddress === "object"
        ? deliveryAddress
        : {};
      const recipientName = String(address.recipientName || "").trim();
      const phone = String(address.phone || "").replace(/\D/g, "");
      const street = String(address.street || "").trim();
      const landmark = String(address.landmark || "").trim();
      const city = String(address.city || "").trim();
      const state = String(address.state || "").trim();
      const pincode = String(address.pincode || "").replace(/\D/g, "");
      const hasLatitude = address.latitude !== undefined && address.latitude !== null && address.latitude !== "";
      const hasLongitude = address.longitude !== undefined && address.longitude !== null && address.longitude !== "";
      const hasLocationAccuracy = address.locationAccuracy !== undefined &&
        address.locationAccuracy !== null &&
        address.locationAccuracy !== "";
      const latitude = Number(address.latitude);
      const longitude = Number(address.longitude);
      const locationAccuracy = Number(address.locationAccuracy);

      if (
        !recipientName ||
        !/^\d{10}$/.test(phone) ||
        !street ||
        !city ||
        !state ||
        !/^\d{6}$/.test(pincode) ||
        !hasLatitude ||
        !Number.isFinite(latitude) ||
        latitude < -90 ||
        latitude > 90 ||
        !hasLongitude ||
        !Number.isFinite(longitude) ||
        longitude < -180 ||
        longitude > 180 ||
        !hasLocationAccuracy ||
        !Number.isFinite(locationAccuracy) ||
        locationAccuracy <= 0 ||
        locationAccuracy > 100
      ) {
        return res.status(400).json({
          success: false,
          message: "A valid delivery address, contact number, PIN code, and accurate delivery location pin are required"
        });
      }

      normalizedDeliveryAddress = {
        label: String(address.label || "Other").trim(),
        recipientName,
        phone,
        street,
        landmark,
        city,
        state,
        pincode,
        latitude,
        longitude,
        locationAccuracy,
        fullAddress: [street, landmark, city, state, pincode].filter(Boolean).join(", ")
      };
    }

    const totals = [subTotal, taxAmount ?? 0, grandTotal].map(Number);
    if (!totals.every(Number.isFinite) || totals[0] < 0 || totals[1] < 0 || totals[2] < 0) {
      return res.status(400).json({
        success: false,
        message: "Valid order totals are required"
      });
    }

    const formattedItems = [];
    for (const cartItem of items) {
      const dbItem = await MenuItem.findById(cartItem.itemId);
      if (!dbItem) {
        return res.status(400).json({
          success: false,
          message: "One or more cart items are no longer available. Refresh the menu and try again."
        });
      }

      const quantity = Number(cartItem.quantity || 1);
      const totalPrice = Number(cartItem.totalPrice);
      if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(totalPrice) || totalPrice < 0) {
        return res.status(400).json({
          success: false,
          message: `Invalid quantity or price for ${dbItem.name}`
        });
      }

      const formattedVariants = [];
      for (const variant of cartItem.variants || []) {
        const dbVariant = await Variant.findById(variant.variantId);
        if (!dbVariant) {
          return res.status(400).json({
            success: false,
            message: `A selected option for ${dbItem.name} is no longer available`
          });
        }

        const variantQuantity = Number(variant.quantity || 1);
        if (!Number.isFinite(variantQuantity) || variantQuantity <= 0) {
          return res.status(400).json({
            success: false,
            message: `Invalid option quantity for ${dbItem.name}`
          });
        }

        formattedVariants.push({
          variantId: dbVariant._id,
          name: dbVariant.name,
          price: dbVariant.price,
          quantity: variantQuantity
        });
      }

      formattedItems.push({
        itemId: dbItem._id,
        name: dbItem.name,
        image: dbItem.image || [],
        basePrice: dbItem.basePrice,
        quantity,
        variants: formattedVariants,
        totalPrice
      });
    }

    const latestOrder = await Order.findOne({ restaurant }).sort({ createdAt: -1 });
    const latestNumber = Number.parseInt(
      latestOrder?.orderNumber?.replace("#ORDER", "") || "0",
      10
    );
    const orderNumber = `#ORDER${String(latestNumber + 1).padStart(4, "0")}`;

    let discountAmount = 0;
    let normalizedCouponCode = "";
    if (couponCode) {
      normalizedCouponCode = String(couponCode).trim().toUpperCase();
      const matchingCoupons = await Coupon.find({ code: normalizedCouponCode }).limit(2);
      if (matchingCoupons.length > 1) {
        return res.status(409).json({
          success: false,
          message: "This coupon code is duplicated. Please contact support",
        });
      }

      const coupon = matchingCoupons[0];
      if (!coupon) {
        return res.status(400).json({ success: false, message: "Coupon code was not found" });
      }

      const discount = getCouponDiscount(coupon, {
        subTotal: totals[0],
        orderType: resolvedOrderType,
      });
      if (discount.error) {
        return res.status(400).json({ success: false, message: discount.error });
      }

      const reservationFilter = {
        _id: coupon._id,
        isActive: true,
        startDate: { $lte: new Date() },
        expiryDate: { $gte: new Date() },
      };
      if (coupon.usageLimit !== null && coupon.usageLimit !== undefined) {
        reservationFilter.$expr = { $lt: ["$usedCount", "$usageLimit"] };
      }

      const reservedCoupon = await Coupon.findOneAndUpdate(
        reservationFilter,
        { $inc: { usedCount: 1 } },
        { new: true }
      );
      if (!reservedCoupon) {
        return res.status(409).json({
          success: false,
          message: "This coupon has reached its usage limit or is no longer active",
        });
      }

      reservedCouponId = reservedCoupon._id;
      discountAmount = discount.discountAmount;
    }

    const finalGrandTotal = normalizedCouponCode
      ? Math.max(0, Math.round((totals[0] + totals[1] - discountAmount) * 100) / 100)
      : totals[2];

    const order = await Order.create({
      orderNumber,
      restaurant,
      table: table || null,
      orderType: resolvedOrderType,
      items: formattedItems,
      subTotal: totals[0],
      taxAmount: totals[1],
      discountAmount,
      couponCode: normalizedCouponCode,
      grandTotal: finalGrandTotal,
      customerName: customerName || "Guest",
      customerPhone: customerPhone || normalizedDeliveryAddress?.phone || "",
      deliveryAddress: normalizedDeliveryAddress,
      orderAccessToken: randomBytes(32).toString("hex"),
      paymentMethod: resolvedPaymentMethod,
      waiterName: waiterName || "Waiter",
      orderStatus: "NEW",
      deliveryStatus: resolvedOrderType === "ONLINE" ? "PENDING" : "NOT_APPLICABLE"
    });
    couponUsageCommitted = true;

    if (table) {
      await Table.findByIdAndUpdate(table, { status: "occupied" });
    }

    const restaurantOrder = serializeOrderForSharing(order);
    getIO().to(`restaurant_${restaurant}`).emit("newOrder", restaurantOrder);

    return res.status(201).json({
      success: true,
      message: "Order placed successfully",
      order: serializeOrderForSharing(order, true)
    });
  } catch (error) {
    console.error("Create Customer Order Error:", error);
    if (reservedCouponId && !couponUsageCommitted) {
      try {
        await Coupon.updateOne(
          { _id: reservedCouponId, usedCount: { $gt: 0 } },
          { $inc: { usedCount: -1 } }
        );
      } catch (releaseError) {
        console.error("Unable to release coupon usage reservation:", releaseError);
      }
    }
    return res.status(500).json({
      success: false,
      message: error.message || "Unable to place order"
    });
  }
};

export const getCustomerOrderDetails = async (req, res) => {
  try {
    if (!/^[\da-f]{24}$/i.test(req.params.id)) {
      return res.status(404).json({
        success: false,
        message: "Order not found"
      });
    }

    const order = await Order.findById(req.params.id)
      .select("+deliveryOtpHash +deliveryOtpEncrypted")
      .populate("restaurant", "name logo location")
      .populate("table", "tableNumber");

    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found"
      });
    }

    const orderData = serializeOrderForSharing(order);
    const accessToken = req.get("x-order-access-token") || "";
    if (
      secureStringEquals(accessToken, order.orderAccessToken) &&
      order.deliveryStatus === "PICKED_UP" &&
      order.deliveryOtpExpiresAt &&
      order.deliveryOtpExpiresAt.getTime() > Date.now() &&
      order.deliveryOtpEncrypted
    ) {
      orderData.deliveryOtp = decryptDeliveryOtp(order.deliveryOtpEncrypted);
    }

    return res.json({ success: true, order: orderData });
  } catch (error) {
    console.error("Get Customer Order Details Error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load order details"
    });
  }
};

export const updateDeliveryLocation = async (req, res) => {
  try {
    const { deliveryPartnerName, phone, latitude, longitude } = req.body;
    const lat = Number(latitude);
    const lng = Number(longitude);

    if (
      latitude === undefined ||
      latitude === null ||
      latitude === "" ||
      longitude === undefined ||
      longitude === null ||
      longitude === "" ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid latitude and longitude are required"
      });
    }

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found"
      });
    }

    const restaurantId = req.user?.restaurant?._id || req.user?.restaurant;
    if (!restaurantId || String(order.restaurant) !== String(restaurantId)) {
      return res.status(403).json({
        success: false,
        message: "You can only update delivery tracking for your restaurant's orders"
      });
    }

    if (["COMPLETED", "CANCELLED"].includes(order.orderStatus)) {
      return res.status(409).json({
        success: false,
        message: "Delivery tracking is closed for this order"
      });
    }

    const name = String(deliveryPartnerName || order.deliveryPartner?.name || "").trim();
    if (!name) {
      return res.status(400).json({
        success: false,
        message: "Delivery partner name is required"
      });
    }

    order.deliveryPartner = {
      name,
      phone: phone || order.deliveryPartner?.phone,
      location: {
        latitude: lat,
        longitude: lng,
        updatedAt: new Date()
      }
    };
    await order.save();

    const deliveryPartner = {
      name: order.deliveryPartner.name,
      phone: order.deliveryPartner.phone,
      location: order.deliveryPartner.location
    };
    getIO().to(customerOrderRoom(order._id)).emit("deliveryLocationUpdated", {
      orderId: String(order._id),
      deliveryPartner
    });

    return res.json({ success: true, deliveryPartner });
  } catch (error) {
    console.error("Update Delivery Location Error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to update delivery location"
    });
  }
};
