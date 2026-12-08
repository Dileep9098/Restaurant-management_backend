
import mongoose from "mongoose";
import DeliveryBoy from "../../models/SuperAdmin/deliveryBoyModel.js";
import crypto from "crypto";

// Generate unique FoodOrbit rider code
const generateDeliveryBoyCode = () => {
  return `FO-DB-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
};

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

// CREATE DELIVERY BOY
export const createDeliveryBoy = async (req, res) => {
  try {
    const {
      fullName,
      phone,
      email,
      vehicleType,
      vehicleNumber,
      drivingLicenseNumber,
      address,
      emergencyContact,
      profileImage,
      password,
    } = req.body;

    if (!fullName?.trim() || !phone?.trim() || typeof password !== "string" || password.length < 8) {
      return res.status(400).json({
        success: false,
        message: "Name, phone number, and a password of at least 8 characters are required.",
      });
    }

    const normalizedPhone = phone.trim();

    const existingBoy = await DeliveryBoy.findOne({
      phone: normalizedPhone,
    });

    if (existingBoy) {
      return res.status(409).json({
        success: false,
        message: "This phone number is already registered.",
      });
    }

    const deliveryBoy = await DeliveryBoy.create({
      deliveryBoyCode: generateDeliveryBoyCode(),
      fullName: fullName.trim(),
      phone: normalizedPhone,
      email,
      vehicleType,
      vehicleNumber,
      drivingLicenseNumber,
      address,
      emergencyContact,
      profileImage,
      password,
      createdBy: req.user?._id || req.user?.id,
    });

    return res.status(201).json({
      success: true,
      message: "Delivery boy added successfully.",
      data: deliveryBoy,
    });
  } catch (error) {
    console.error("Create Delivery Boy Error:", error);

    return res.status(error.code === 11000 ? 409 : 500).json({
      success: false,
      message:
        error.code === 11000
          ? "Delivery boy code or phone number already exists."
          : "Something went wrong while adding delivery boy.",
    });
  }
};

export const setDeliveryBoyPassword = async (req, res) => {
  try {
    const { id } = req.params;
    const { password } = req.body;

    if (!isValidId(id)) {
      return res.status(400).json({ success: false, message: "Invalid delivery boy ID." });
    }
    if (typeof password !== "string" || password.length < 8) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 8 characters long."
      });
    }

    const deliveryBoy = await DeliveryBoy.findById(id);
    if (!deliveryBoy) {
      return res.status(404).json({ success: false, message: "Delivery boy not found." });
    }

    deliveryBoy.password = password;
    await deliveryBoy.save();

    return res.status(200).json({
      success: true,
      message: "Delivery partner login password updated."
    });
  } catch (error) {
    console.error("Set Delivery Boy Password Error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to update delivery partner password."
    });
  }
};

// GET ALL DELIVERY BOYS
export const getDeliveryBoys = async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const skip = (page - 1) * limit;

    const filter = {};

    if (req.query.status === "active") {
      filter.isActive = true;
    } else if (req.query.status === "inactive") {
      filter.isActive = false;
    }

    if (req.query.availabilityStatus) {
      filter.availabilityStatus = req.query.availabilityStatus;
    }

    const search = req.query.search?.trim();

    if (search) {
      filter.$or = [
        { fullName: { $regex: search, $options: "i" } },
        { phone: { $regex: search, $options: "i" } },
        { deliveryBoyCode: { $regex: search, $options: "i" } },
        { vehicleNumber: { $regex: search, $options: "i" } },
      ];
    }

    const [deliveryBoys, total] = await Promise.all([
      DeliveryBoy.find(filter)
        .populate("createdBy", "name email")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),

      DeliveryBoy.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      message: "Delivery boys fetched successfully.",
      data: deliveryBoys,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Get Delivery Boys Error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while fetching delivery boys.",
    });
  }
};

// GET SINGLE DELIVERY BOY
export const getDeliveryBoyById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid delivery boy ID.",
      });
    }

    const deliveryBoy = await DeliveryBoy.findById(id).populate(
      "createdBy",
      "name email"
    );

    if (!deliveryBoy) {
      return res.status(404).json({
        success: false,
        message: "Delivery boy not found.",
      });
    }

    return res.status(200).json({
      success: true,
      data: deliveryBoy,
    });
  } catch (error) {
    console.error("Get Delivery Boy Error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong.",
    });
  }
};

// UPDATE DELIVERY BOY
export const updateDeliveryBoy = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid delivery boy ID.",
      });
    }

    const allowedFields = [
      "fullName",
      "phone",
      "email",
      "vehicleType",
      "vehicleNumber",
      "drivingLicenseNumber",
      "address",
      "emergencyContact",
      "profileImage",
      "availabilityStatus",
      "isActive",
    ];

    const updates = {};

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    });

    if (updates.fullName !== undefined) {
      if (typeof updates.fullName !== "string" || !updates.fullName.trim()) {
        return res.status(400).json({
          success: false,
          message: "Please enter a valid name.",
        });
      }
      updates.fullName = updates.fullName.trim();
    }

    if (updates.phone !== undefined) {
      if (typeof updates.phone !== "string" || !updates.phone.trim()) {
        return res.status(400).json({
          success: false,
          message: "Please enter a valid phone number.",
        });
      }
      updates.phone = updates.phone.trim();
    }

    const existingDeliveryBoy = await DeliveryBoy.findById(id);
    if (!existingDeliveryBoy) {
      return res.status(404).json({
        success: false,
        message: "Delivery boy not found.",
      });
    }
    if (
      existingDeliveryBoy.assignedOrder &&
      (updates.isActive === false || updates.availabilityStatus === "offline")
    ) {
      return res.status(409).json({
        success: false,
        message: "Complete the assigned delivery before deactivating or taking this account offline.",
      });
    }

    const deliveryBoy = await DeliveryBoy.findByIdAndUpdate(
      id,
      { $set: updates },
      { new: true, runValidators: true }
    );

    if (!deliveryBoy) {
      return res.status(404).json({
        success: false,
        message: "Delivery boy not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Delivery boy updated successfully.",
      data: deliveryBoy,
    });
  } catch (error) {
    console.error("Update Delivery Boy Error:", error);

    return res.status(error.code === 11000 ? 409 : 500).json({
      success: false,
      message:
        error.code === 11000
          ? "This phone number is already registered."
          : "Something went wrong while updating delivery boy.",
    });
  }
};

// DELETE DELIVERY BOY (SOFT DELETE)
export const deleteDeliveryBoy = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid delivery boy ID.",
      });
    }

    const currentDeliveryBoy = await DeliveryBoy.findById(id);
    if (!currentDeliveryBoy) {
      return res.status(404).json({
        success: false,
        message: "Delivery boy not found.",
      });
    }
    if (currentDeliveryBoy.assignedOrder) {
      return res.status(409).json({
        success: false,
        message: "Complete the assigned delivery before deactivating this account.",
      });
    }

    const deliveryBoy = await DeliveryBoy.findByIdAndUpdate(
      id,
      {
        $set: {
          isActive: false,
          availabilityStatus: "offline",
        },
      },
      { new: true }
    );

    if (!deliveryBoy) {
      return res.status(404).json({
        success: false,
        message: "Delivery boy not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Delivery boy deactivated successfully.",
      data: deliveryBoy,
    });
  } catch (error) {
    console.error("Delete Delivery Boy Error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while deleting delivery boy.",
    });
  }
};

// TOGGLE ACTIVE / INACTIVE
export const toggleDeliveryBoyStatus = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid delivery boy ID.",
      });
    }

    const deliveryBoy = await DeliveryBoy.findById(id);

    if (!deliveryBoy) {
      return res.status(404).json({
        success: false,
        message: "Delivery boy not found.",
      });
    }

    if (deliveryBoy.isActive && deliveryBoy.assignedOrder) {
      return res.status(409).json({
        success: false,
        message: "Complete the assigned delivery before deactivating this account.",
      });
    }

    deliveryBoy.isActive = !deliveryBoy.isActive;

    if (!deliveryBoy.isActive) {
      deliveryBoy.availabilityStatus = "offline";
    }

    await deliveryBoy.save();

    return res.status(200).json({
      success: true,
      message: `Delivery boy ${
        deliveryBoy.isActive ? "activated" : "deactivated"
      } successfully.`,
      data: deliveryBoy,
    });
  } catch (error) {
    console.error("Toggle Delivery Boy Status Error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong.",
    });
  }
};
