import jwt from "jsonwebtoken";
import DeliveryBoy from "../models/SuperAdmin/deliveryBoyModel.js";

const deliveryBoyAuth = async (req, res, next) => {
  let decoded;
  try {
    const token = req.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) {
      return res.status(401).json({ success: false, message: "Delivery partner login is required." });
    }

    decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.tokenType !== "deliveryBoy" || !decoded.deliveryBoyId) {
      return res.status(401).json({ success: false, message: "Invalid delivery partner token." });
    }
  } catch {
    return res.status(401).json({ success: false, message: "Delivery partner session has expired." });
  }

  try {
    const deliveryBoy = await DeliveryBoy.findOne({
      _id: decoded.deliveryBoyId,
      isActive: true
    });
    if (!deliveryBoy) {
      return res.status(401).json({ success: false, message: "Delivery partner account is inactive." });
    }

    req.deliveryBoy = deliveryBoy;
    return next();
  } catch (error) {
    console.error("Delivery Partner Authentication Error:", error);
    return res.status(500).json({ success: false, message: "Unable to verify delivery partner account." });
  }
};

export default deliveryBoyAuth;
