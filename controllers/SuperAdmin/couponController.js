
import mongoose from "mongoose";
import Coupon from "../../models/SuperAdmin/couponModel.js";
import { getCouponDiscount } from "../../utils/coupon.js";

const isValidId = (id) =>
  mongoose.Types.ObjectId.isValid(id);

export const getAvailableCustomerCoupons = async (req, res) => {
  try {
    const now = new Date();
    const [coupons, duplicateCodes] = await Promise.all([
      Coupon.find({
        isActive: true,
        firstOrderOnly: false,
        startDate: { $lte: now },
        expiryDate: { $gte: now },
      }).sort({ createdAt: -1 }).lean(),
      Coupon.aggregate([
        { $group: { _id: "$code", count: { $sum: 1 } } },
        { $match: { count: { $gt: 1 } } },
      ]),
    ]);
    const duplicateCodeSet = new Set(duplicateCodes.map(({ _id }) => _id));

    return res.status(200).json({
      success: true,
      data: coupons.filter((coupon) =>
        (coupon.usageLimit == null || coupon.usedCount < coupon.usageLimit) &&
        !duplicateCodeSet.has(coupon.code)
      ),
    });
  } catch (error) {
    console.error("Get Available Coupons Error:", error);
    return res.status(500).json({ success: false, message: "Unable to load available coupons" });
  }
};

export const validateCustomerCoupon = async (req, res) => {
  try {
    const { code, subTotal, orderType } = req.body;
    if (typeof code !== "string" || !code.trim()) {
      return res.status(400).json({ success: false, message: "Coupon code is required" });
    }

    const matchingCoupons = await Coupon.find({
      code: code.trim().toUpperCase(),
    }).limit(2).lean();

    if (matchingCoupons.length > 1) {
      return res.status(409).json({
        success: false,
        message: "This coupon code is duplicated. Please contact support",
      });
    }

    const coupon = matchingCoupons[0];
    if (!coupon) {
      return res.status(404).json({ success: false, message: "Coupon code was not found" });
    }

    const result = getCouponDiscount(coupon, { subTotal, orderType });
    if (result.error) {
      return res.status(400).json({ success: false, message: result.error });
    }

    return res.status(200).json({
      success: true,
      data: { coupon, discountAmount: result.discountAmount },
    });
  } catch (error) {
    console.error("Validate Customer Coupon Error:", error);
    return res.status(500).json({ success: false, message: "Unable to validate this coupon" });
  }
};

const allowedDiscountTypes = [
  "percentage",
  "fixed",
  "slab",
];

const allowedApplicableTypes = [
  "all",
  "delivery",
  "dine_in",
];

// COMMON VALIDATION
const validateCouponData = (data) => {
  const {
    discountType,
    discountValue,
    discountSlabs,
    maxDiscountAmount,
    minOrderAmount,
    usageLimit,
    perUserLimit,
    startDate,
    expiryDate,
    applicableTo,
  } = data;

  if (
    discountType &&
    !allowedDiscountTypes.includes(discountType)
  ) {
    return "Invalid discount type";
  }

  if (
    applicableTo !== undefined &&
    !allowedApplicableTypes.includes(applicableTo)
  ) {
    return "Invalid applicable type";
  }

  if (
    minOrderAmount !== undefined &&
    (!Number.isFinite(Number(minOrderAmount)) ||
      Number(minOrderAmount) < 0)
  ) {
    return "Invalid minimum order amount";
  }

  if (
    maxDiscountAmount !== undefined &&
    maxDiscountAmount !== null &&
    (!Number.isFinite(Number(maxDiscountAmount)) ||
      Number(maxDiscountAmount) < 0)
  ) {
    return "Invalid maximum discount amount";
  }

  if (
    usageLimit !== undefined &&
    usageLimit !== null &&
    (!Number.isInteger(Number(usageLimit)) ||
      Number(usageLimit) < 1)
  ) {
    return "Usage limit must be at least 1";
  }

  if (
    perUserLimit !== undefined &&
    (!Number.isInteger(Number(perUserLimit)) ||
      Number(perUserLimit) < 1)
  ) {
    return "Per user limit must be at least 1";
  }

  // PERCENTAGE / FIXED VALIDATION
  if (
    discountType === "percentage" ||
    discountType === "fixed"
  ) {
    const value = Number(discountValue);

    if (!Number.isFinite(value) || value <= 0) {
      return "Discount value must be greater than 0";
    }

    if (
      discountType === "percentage" &&
      value > 100
    ) {
      return "Percentage discount cannot exceed 100";
    }
  }

  // SLAB VALIDATION
  if (discountType === "slab") {
    if (
      !Array.isArray(discountSlabs) ||
      discountSlabs.length === 0
    ) {
      return "At least one discount slab is required";
    }

    const seenAmounts = new Set();

    for (const slab of discountSlabs) {
      const minAmount = Number(slab.minOrderAmount);
      const discount = Number(slab.discountAmount);

      if (
        !Number.isFinite(minAmount) ||
        minAmount <= 0
      ) {
        return "Invalid slab minimum order amount";
      }

      if (
        !Number.isFinite(discount) ||
        discount <= 0
      ) {
        return "Invalid slab discount amount";
      }

      if (discount >= minAmount) {
        return "Discount must be less than minimum order amount";
      }

      if (seenAmounts.has(minAmount)) {
        return "Duplicate slab minimum amounts are not allowed";
      }

      seenAmounts.add(minAmount);
    }

    // Sort slabs in ascending order
    data.discountSlabs = discountSlabs
      .map((slab) => ({
        minOrderAmount: Number(slab.minOrderAmount),
        discountAmount: Number(slab.discountAmount),
      }))
      .sort(
        (a, b) => a.minOrderAmount - b.minOrderAmount
      );
  }

  // DATE VALIDATION
  if (startDate !== undefined || expiryDate !== undefined) {
    const start = new Date(startDate);
    const expiry = new Date(expiryDate);

    if (
      Number.isNaN(start.getTime()) ||
      Number.isNaN(expiry.getTime()) ||
      expiry <= start
    ) {
      return "Invalid coupon dates";
    }
  }

  return null;
};

// CREATE COUPON
export const createCoupon = async (req, res) => {
  try {
    const data = { ...req.body };

    const {
      code,
      title,
      description,
      discountType,
      discountValue,
      discountSlabs,
      maxDiscountAmount,
      minOrderAmount,
      usageLimit,
      perUserLimit,
      firstOrderOnly,
      startDate,
      expiryDate,
      applicableTo,
    } = data;

    if (
      typeof code !== "string" ||
      !code.trim() ||
      typeof title !== "string" ||
      !title.trim() ||
      !discountType ||
      !startDate ||
      !expiryDate
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required fields",
      });
    }

    if (
      discountType === "slab" &&
      discountValue === undefined
    ) {
      data.discountValue = 0;
    }

    const validationError = validateCouponData(data);

    if (validationError) {
      return res.status(400).json({
        success: false,
        message: validationError,
      });
    }

    const normalizedCode = code.trim().toUpperCase();

    const existingCoupon = await Coupon.findOne({
      code: normalizedCode,
    });

    if (existingCoupon) {
      return res.status(409).json({
        success: false,
        message: "Coupon code already exists",
      });
    }

    const coupon = await Coupon.create({
      code: normalizedCode,
      title: title.trim(),
      description,
      discountType,
      discountValue:
        discountType === "slab"
          ? 0
          : Number(discountValue),
      discountSlabs:
        discountType === "slab"
          ? data.discountSlabs
          : [],
      maxDiscountAmount,
      minOrderAmount,
      usageLimit,
      perUserLimit,
      firstOrderOnly,
      startDate,
      expiryDate,
      applicableTo: applicableTo || "all",
      createdBy: req.user?._id,
    });

    return res.status(201).json({
      success: true,
      message: "Coupon created successfully",
      data: coupon,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Coupon code already exists",
      });
    }

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// GET ALL COUPONS
export const getCoupons = async (req, res) => {
  try {
    const page = Math.max(
      1,
      Number(req.query.page) || 1
    );

    const limit = Math.min(
      100,
      Math.max(1, Number(req.query.limit) || 10)
    );

    const search = req.query.search?.trim();

    const filter = {};

    if (search) {
      filter.$or = [
        { code: { $regex: search, $options: "i" } },
        { title: { $regex: search, $options: "i" } },
      ];
    }

    const [coupons, total] = await Promise.all([
      Coupon.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),

      Coupon.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: coupons,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// GET SINGLE COUPON
export const getCouponById = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid coupon ID",
      });
    }

    const coupon = await Coupon.findById(req.params.id);

    if (!coupon) {
      return res.status(404).json({
        success: false,
        message: "Coupon not found",
      });
    }

    return res.status(200).json({
      success: true,
      data: coupon,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// UPDATE COUPON
export const updateCoupon = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid coupon ID",
      });
    }

    const coupon = await Coupon.findById(req.params.id);

    if (!coupon) {
      return res.status(404).json({
        success: false,
        message: "Coupon not found",
      });
    }

    const allowedFields = [
      "code",
      "title",
      "description",
      "discountType",
      "discountValue",
      "discountSlabs",
      "maxDiscountAmount",
      "minOrderAmount",
      "usageLimit",
      "perUserLimit",
      "firstOrderOnly",
      "startDate",
      "expiryDate",
      "applicableTo",
      "isActive",
    ];

    const updates = {};

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    });

    const mergedData = {
      ...coupon.toObject(),
      ...updates,
    };

    if (updates.code !== undefined) {
      if (
        typeof updates.code !== "string" ||
        !updates.code.trim()
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid coupon code",
        });
      }

      updates.code = updates.code.trim().toUpperCase();
    }

    if (updates.title !== undefined) {
      if (
        typeof updates.title !== "string" ||
        !updates.title.trim()
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid coupon title",
        });
      }

      updates.title = updates.title.trim();
    }

    if (
      mergedData.discountType === "slab" &&
      mergedData.discountValue === undefined
    ) {
      mergedData.discountValue = 0;
    }

    if (
      mergedData.discountType !== "slab" &&
      updates.discountType !== undefined &&
      updates.discountSlabs === undefined
    ) {
      updates.discountSlabs = [];
      mergedData.discountSlabs = [];
    }

    const validationError = validateCouponData(mergedData);

    if (validationError) {
      return res.status(400).json({
        success: false,
        message: validationError,
      });
    }

    if (updates.code) {
      const duplicate = await Coupon.findOne({
        code: updates.code,
        _id: { $ne: coupon._id },
      });

      if (duplicate) {
        return res.status(409).json({
          success: false,
          message: "Coupon code already exists",
        });
      }
    }

    if (
      mergedData.discountType === "slab" &&
      updates.discountType === "slab"
    ) {
      updates.discountValue = 0;
    }

    Object.assign(coupon, updates);

    if (coupon.discountType === "slab") {
      coupon.discountValue = 0;
    }

    await coupon.save();

    return res.status(200).json({
      success: true,
      message: "Coupon updated successfully",
      data: coupon,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Coupon code already exists",
      });
    }

    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

// DELETE COUPON
export const deleteCoupon = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid coupon ID",
      });
    }

    const coupon = await Coupon.findById(req.params.id);

    if (!coupon) {
      return res.status(404).json({
        success: false,
        message: "Coupon not found",
      });
    }

    if (coupon.usedCount > 0) {
      coupon.isActive = false;
      await coupon.save();

      return res.status(200).json({
        success: true,
        message:
          "Coupon deactivated because it has usage history",
      });
    }

    await coupon.deleteOne();

    return res.status(200).json({
      success: true,
      message: "Coupon deleted successfully",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// CHANGE COUPON STATUS
export const toggleCouponStatus = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid coupon ID",
      });
    }

    const coupon = await Coupon.findById(req.params.id);

    if (!coupon) {
      return res.status(404).json({
        success: false,
        message: "Coupon not found",
      });
    }

    coupon.isActive = !coupon.isActive;

    await coupon.save();

    return res.status(200).json({
      success: true,
      message: "Coupon status updated successfully",
      data: coupon,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};
