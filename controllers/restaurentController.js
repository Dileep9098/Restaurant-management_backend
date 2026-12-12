import Restaurent from "../models/restaurentModel.js";
import User from "../models/userModel.js";
import Category from "../models/categoryModel.js";
// import Role from "../models/roleModel.js";
import bcrypt from "bcrypt";
import fs from "fs";

import path from "path";
import { fileURLToPath } from "url";
import { v2 as cloudinary } from "cloudinary";
import {
  getDeliveryEligibleRestaurants,
  parseCoordinates
} from "../utils/nearbyRestaurants.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * CREATE RESTAURANT
 */

// export const createRestaurant = async (req, res) => {
//   try {
//     const {
//       name,
//       outletCode,
//       phone,
//       email,
//       address,
//       gstNumber,
//       isActive,
//       serviceType,
//     } = req.body;

//     console.log("Request Body:", req.body);
//     console.log("Uploaded Files:", req.files);
//     console.log("User:", req.user);

//     if (!name) {
//       return res.status(400).json({
//         success: false,
//         message: "Restaurant name is required"
//       });
//     }

//     if (outletCode) {
//       const exist = await Restaurent.findOne({ outletCode });
//       if (exist) {
//         return res.status(400).json({
//           success: false,
//           message: "Outlet code already exists"
//         });
//       }
//     }

//     // Handle file uploads to Cloudinary
//     let logoUrl = "resLogo.png";
//     let qrCodeUrl = "qrcodePayment.png";

//     if (req.files) {
//       if (req.files.file && req.files.file[0]) {
//         // Upload from memory buffer to Cloudinary
//         const logoResult = await cloudinary.uploader.upload(
//           `data:image/jpeg;base64,${req.files.file[0].buffer.toString('base64')}`, {
//           folder: "restaurant-logos",
//           resource_type: "image"
//         });
//         logoUrl = logoResult.secure_url;
//         console.log("Logo uploaded to Cloudinary:", logoUrl);
//       }

//       if (req.files.qrCode && req.files.qrCode[0]) {
//         // Upload from memory buffer to Cloudinary
//         const qrResult = await cloudinary.uploader.upload(
//           `data:image/jpeg;base64,${req.files.qrCode[0].buffer.toString('base64')}`, {
//           folder: "restaurant-qrcodes",
//           resource_type: "image"
//         });
//         qrCodeUrl = qrResult.secure_url;
//         console.log("QR Code uploaded to Cloudinary:", qrCodeUrl);
//       }
//     }

//     const restaurant = new Restaurent({
//       name,
//       outletCode,
//       phone,
//       email,
//       address: typeof address === 'string' ? JSON.parse(address) : address,
//       gstNumber,
//       isActive,
//       serviceType,
//       logo: logoUrl,
//       qrCodeForPayment: qrCodeUrl,
//       createdBy: req.user?._id || req.user?.id
//     });

//     await restaurant.save();

//     res.status(201).json({
//       success: true,
//       message: "Restaurant created successfully",
//       data: restaurant
//     });

//   } catch (error) {
//     console.error("Create Restaurant Error:", error);
//     res.status(500).json({
//       success: false,
//       message: "Server error"
//     });
//   }
// };





// Parse JSON values sent through FormData
const parseField = (value, fallback = undefined) => {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return fallback;
    }
  }

  return value;
};

// Convert FormData boolean strings correctly
const toBoolean = (value, fallback = true) => {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  return value === true || value === "true";
};

const toNumber = (value, fallback = 0) => {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
};

const uploadToCloudinary = async (file, folder) => {
  const base64 = file.buffer.toString("base64");
  const dataUri = `data:${file.mimetype};base64,${base64}`;

  console.log("Uploading to Cloudinary...",folder,file .originalname);

  const result = await cloudinary.uploader.upload(dataUri, {
    folder,
    resource_type: "image",
  });

  return result.secure_url;
};

export const createRestaurant = async (req, res) => {
  try {
    const {
      name, outletCode, phone, email, address, gstNumber, fssaiLicenseNumber, isActive, serviceType, description, cuisineTypes, location, openingHours, priceForTwo, minimumOrderAmount, estimatedDeliveryTime, deliverySettings, commissionSettings, socialLinks,restaurantType
    } = req.body;


    const expectedImageFields = parseField(
      req.body.expectedImageFields,
      []
    );
    const supportedImageFields = new Set(["file", "coverImage", "qrCode"]);

    if (
      !Array.isArray(expectedImageFields) ||
      expectedImageFields.some((field) => !supportedImageFields.has(field))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid image upload fields",
      });
    }

    const missingImageFields = expectedImageFields.filter(
      (field) => !req.files?.[field]?.[0]
    );

    if (missingImageFields.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Selected image(s) did not reach the server: ${missingImageFields.join(", ")}`,
      });
    }

    if (!name?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Restaurant name is required",
      });
    }

    // Check duplicate outlet code
    if (outletCode) {
      const existing = await Restaurent.findOne({ outletCode });

      if (existing) {
        return res.status(409).json({
          success: false,
          message: "Outlet code already exists",
        });
      }
    }

    // Parse multipart/form-data fields
    const parsedAddress = parseField(address, {});
    const parsedLocation = parseField(location);
    const parsedCuisineTypes = parseField(cuisineTypes, []);
    const parsedOpeningHours = parseField(openingHours, []);
    const parsedDeliverySettings = parseField(deliverySettings, {});
    const parsedCommissionSettings = parseField(
      commissionSettings,
      {}
    );
    const parsedSocialLinks = parseField(socialLinks, {});

    // Validate location coordinates if provided
    let restaurantLocation;

    if (parsedLocation) {
      const coordinates =
        parsedLocation.coordinates ||
        [parsedLocation.longitude, parsedLocation.latitude];

      if (
        !Array.isArray(coordinates) ||
        coordinates.length !== 2 ||
        !coordinates.every(Number.isFinite) ||
        coordinates[0] < -180 ||
        coordinates[0] > 180 ||
        coordinates[1] < -90 ||
        coordinates[1] > 90
      ) {
        return res.status(400).json({
          success: false,
          message: "Valid longitude and latitude are required",
        });
      }

      restaurantLocation = {
        type: "Point",
        coordinates,
      };
    }

    // Upload images
    let logoUrl = "resLogo.png";
    let qrCodeUrl = "qrcodePayment.png";
    let coverImageUrl;

    if (req.files?.file?.[0]) {
      logoUrl = await uploadToCloudinary(
        req.files.file[0],
        "restaurant-logos"
      );
    }

    if (req.files?.qrCode?.[0]) {
      qrCodeUrl = await uploadToCloudinary(
        req.files.qrCode[0],
        "restaurant-qrcodes"
      );
    }

    if (req.files?.coverImage?.[0]) {
      coverImageUrl = await uploadToCloudinary(
        req.files.coverImage[0],
        "restaurant-covers"
      );
    }

    // Create restaurant
    const restaurant = await Restaurent.create({
      name: name.trim(),
      outletCode,
      phone,
      email,
restaurantType,
      address: parsedAddress,
      gstNumber,
      fssaiLicenseNumber,

      description,
      cuisineTypes: Array.isArray(parsedCuisineTypes)
        ? parsedCuisineTypes
        : [],

      location: restaurantLocation,

      openingHours: Array.isArray(parsedOpeningHours)
        ? parsedOpeningHours
        : [],

      priceForTwo: toNumber(priceForTwo),
      minimumOrderAmount: toNumber(minimumOrderAmount),
      estimatedDeliveryTime: toNumber(
        estimatedDeliveryTime,
        40
      ),

      deliverySettings: {
        enabled: toBoolean(
          parsedDeliverySettings.enabled,
          true
        ),
        deliveryRadius: toNumber(
          parsedDeliverySettings.deliveryRadius,
          5
        ),
        baseDeliveryCharge: toNumber(
          parsedDeliverySettings.baseDeliveryCharge
        ),
        freeDeliveryAbove: toNumber(
          parsedDeliverySettings.freeDeliveryAbove
        ),
      },

      commissionSettings: {
        type: parsedCommissionSettings.type || "percentage",
        value: toNumber(parsedCommissionSettings.value),
      },

      socialLinks: parsedSocialLinks,

      isActive: toBoolean(isActive, true),
      isAcceptingOrders: true,

      serviceType: serviceType || "dine_in",

      logo: logoUrl,
      qrCodeForPayment: qrCodeUrl,
      ...(coverImageUrl && { coverImage: coverImageUrl }),

      createdBy: req.user?._id || req.user?.id,
    });

    return res.status(201).json({
      success: true,
      message: "Restaurant created successfully",
      data: restaurant,
    });

  } catch (error) {
    console.error("Create Restaurant Error:", error);

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Restaurant outlet code already exists",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message,
    });
  }
};


export const getAllRestaurants = async (req, res) => {
  try {
    const restaurants = await Restaurent.find()
      .populate("createdBy", "name email")
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: restaurants.length,
      data: restaurants
    });

  } catch (error) {
    console.error("Get Restaurants Error:", error);
    res.status(500).json({
      success: false,
      message: "Server error"
    });
  }
};

export const getNearbyRestaurants = async (req, res) => {
  const coordinates = parseCoordinates(req.query);
  if (!coordinates) {
    return res.status(400).json({
      success: false,
      message: "Valid latitude and longitude are required"
    });
  }

  try {
    const restaurants = await getDeliveryEligibleRestaurants(coordinates);

    return res.status(200).json({
      success: true,
      count: restaurants.length,
      data: restaurants
    });
  } catch (error) {
    console.error("Get Nearby Restaurants Error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load nearby restaurants"
    });
  }
};




export const getNearbyRestaurantsCategory = async (req, res) => {
    const coordinates = parseCoordinates(req.query);

    if (!coordinates) {
        return res.status(400).json({
            success: false,
            message: "Valid latitude and longitude are required"
        });
    }

    try {
        // Step 1: Find nearby delivery eligible restaurants
        const restaurants = await getDeliveryEligibleRestaurants(coordinates);

        if (!restaurants.length) {
            return res.status(200).json({
                success: true,
                count: 0,
                data: []
            });
        }

        // Step 2: Extract restaurant IDs
        const restaurantIds = restaurants.map(
            (restaurant) => restaurant._id
        );

        // Step 3: Find categories belonging to nearby restaurants
        const categories = await Category.find({
            restaurant: { $in: restaurantIds },
            isActive: { $ne: false }
        })
            .select("_id name image restaurant isActive")
            .populate("restaurant", "name outletCode")
            .sort({ name: 1 })
            .lean();

        return res.status(200).json({
            success: true,
            count: categories.length,
            restaurantCount: restaurants.length,
            data: categories
        });

    } catch (error) {
        console.error("Get Nearby Restaurants Category Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to load nearby food categories"
        });
    }
};


/**
* GET SINGLE RESTAURANT
*/
export const getRestaurantById = async (req, res) => {
  try {
    const restaurant = await Restaurent.findById(req.params.id)
      .populate("createdBy", "name email");

    if (!restaurant) {
      return res.status(404).json({
        success: false,
        message: "Restaurant not found"
      });
    }

    res.status(200).json({
      success: true,
      data: restaurant
    });

  } catch (error) {
    console.error("Get Restaurant Error:", error);
    res.status(500).json({
      success: false,
      message: "Server error"
    });
  }
};
/**
 * UPDATE RESTAURANT
 */


export const updateRestaurant = async (req, res) => {
  try {
    const restaurant = await Restaurent.findById(req.params.id);

    if (!restaurant) {
      return res.status(404).json({
        success: false,
        message: "Restaurant not found",
      });
    }

    const {
      name,
      outletCode,
      phone,
      email,
      description,
      gstNumber,
      fssaiLicenseNumber,
      isActive,
      serviceType,
      priceForTwo,
      minimumOrderAmount,
      estimatedDeliveryTime,restaurantType
    } = req.body;

    const parsedAddress = parseField(req.body.address);
    const parsedLocation = parseField(req.body.location);
    const parsedCuisineTypes = parseField(req.body.cuisineTypes);
    const parsedDeliverySettings = parseField(req.body.deliverySettings);

    // Support both the structured payload and legacy bracketed address fields.
    restaurant.address = {
      line1: parsedAddress?.line1 ?? req.body["address[line1]"] ?? restaurant.address?.line1,
      line2: parsedAddress?.line2 ?? restaurant.address?.line2,
      landmark: parsedAddress?.landmark ?? restaurant.address?.landmark,
      city: parsedAddress?.city ?? req.body["address[city]"] ?? restaurant.address?.city,
      state: parsedAddress?.state ?? req.body["address[state]"] ?? restaurant.address?.state,
      pincode: parsedAddress?.pincode ?? req.body["address[pincode]"] ?? restaurant.address?.pincode,
      country: parsedAddress?.country ?? restaurant.address?.country ?? "India",
    };

    // LOGO UPDATE
    if (req.files && req.files.file && req.files.file[0]) {
      console.log("=== LOGO UPDATE DEBUG ===");
      console.log("Current restaurant logo:", restaurant.logo);
      console.log("Logo type:", typeof restaurant.logo);
      console.log("Logo !== default:", restaurant.logo !== "resLogo.png");
      console.log("Logo includes cloudinary:", restaurant.logo.includes("cloudinary"));

      // Delete old logo from Cloudinary if it's not default
      if (restaurant.logo && restaurant.logo !== "resLogo.png" && typeof restaurant.logo === 'string') {
        if (restaurant.logo.includes("cloudinary")) {
          const publicId = restaurant.logo.split('/').pop().split('.')[0];
          console.log("Extracted publicId:", publicId);
          try {
            await cloudinary.uploader.destroy(`restaurant-logos/${publicId}`);
            console.log("Old logo deleted from Cloudinary:", publicId);
          } catch (err) {
            console.warn("Failed to delete old logo from Cloudinary:", err);
          }
        }
      }

      // Upload new logo to Cloudinary
      const logoResult = await cloudinary.uploader.upload(
        `data:image/jpeg;base64,${req.files.file[0].buffer.toString('base64')}`, {
        folder: "restaurant-logos",
        resource_type: "image"
      });
      restaurant.logo = logoResult.secure_url;
      console.log("New logo uploaded to Cloudinary:", logoResult.secure_url);
      console.log("========================");
    }

    if (req.files?.coverImage?.[0]) {
      restaurant.coverImage = await uploadToCloudinary(
        req.files.coverImage[0],
        "restaurant-covers"
      );
    }

    // QR CODE UPDATE
    if (req.files && req.files.qrCode && req.files.qrCode[0]) {
      console.log("=== QR CODE UPDATE DEBUG ===");
      console.log("Current restaurant QR code:", restaurant.qrCodeForPayment);
      console.log("QR code type:", typeof restaurant.qrCodeForPayment);
      console.log("QR code !== default:", restaurant.qrCodeForPayment !== "qrcodePayment.png");
      console.log("QR code includes cloudinary:", restaurant.qrCodeForPayment.includes("cloudinary"));

      // Delete old QR code from Cloudinary if it's not default
      if (restaurant.qrCodeForPayment && restaurant.qrCodeForPayment !== "qrcodePayment.png" && typeof restaurant.qrCodeForPayment === 'string') {
        if (restaurant.qrCodeForPayment.includes("cloudinary")) {
          const publicId = restaurant.qrCodeForPayment.split('/').pop().split('.')[0];
          try {
            await cloudinary.uploader.destroy(`restaurant-qrcodes/${publicId}`);
            console.log("Old QR code deleted from Cloudinary:", publicId);
          } catch (err) {
            console.warn("Failed to delete old QR code from Cloudinary:", err);
          }
        }
      }

      // Upload new QR code to Cloudinary
      const qrResult = await cloudinary.uploader.upload(
        `data:image/jpeg;base64,${req.files.qrCode[0].buffer.toString('base64')}`, {
        folder: "restaurant-qrcodes",
        resource_type: "image"
      });
      restaurant.qrCodeForPayment = qrResult.secure_url;
      console.log("New QR code uploaded to Cloudinary:", qrResult.secure_url);
    }

    restaurant.name = name ?? restaurant.name;
    restaurant.restaurantType = restaurantType ?? restaurant.restaurantType;
    restaurant.outletCode =
      outletCode === ""
        ? undefined
        : outletCode ?? restaurant.outletCode;
    restaurant.phone = phone ?? restaurant.phone;
    restaurant.email = email ?? restaurant.email;
    restaurant.description = description ?? restaurant.description;
    restaurant.gstNumber = gstNumber ?? restaurant.gstNumber;
    restaurant.fssaiLicenseNumber =
      fssaiLicenseNumber ?? restaurant.fssaiLicenseNumber;
    restaurant.serviceType = serviceType || restaurant.serviceType;
    restaurant.isActive = toBoolean(isActive, restaurant.isActive);

    if (Array.isArray(parsedCuisineTypes)) {
      restaurant.cuisineTypes = parsedCuisineTypes;
    }

    if (priceForTwo !== undefined) {
      restaurant.priceForTwo = toNumber(priceForTwo);
    }

    if (minimumOrderAmount !== undefined) {
      restaurant.minimumOrderAmount = toNumber(minimumOrderAmount);
    }

    if (estimatedDeliveryTime !== undefined) {
      restaurant.estimatedDeliveryTime = toNumber(
        estimatedDeliveryTime,
        40
      );
    }

    if (parsedDeliverySettings && typeof parsedDeliverySettings === "object") {
      restaurant.deliverySettings = {
        enabled: toBoolean(
          parsedDeliverySettings.enabled,
          restaurant.deliverySettings?.enabled
        ),
        deliveryRadius: toNumber(
          parsedDeliverySettings.deliveryRadius,
          restaurant.deliverySettings?.deliveryRadius ?? 5
        ),
        baseDeliveryCharge: toNumber(
          parsedDeliverySettings.baseDeliveryCharge,
          restaurant.deliverySettings?.baseDeliveryCharge ?? 0
        ),
        freeDeliveryAbove: toNumber(
          parsedDeliverySettings.freeDeliveryAbove,
          restaurant.deliverySettings?.freeDeliveryAbove ?? 0
        ),
      };
    }

    if (req.body.location !== undefined) {
      if (parsedLocation === null) {
        restaurant.location = undefined;
      } else if (parsedLocation) {
        const coordinates =
          parsedLocation.coordinates ||
          [parsedLocation.longitude, parsedLocation.latitude];

        if (
          !Array.isArray(coordinates) ||
          coordinates.length !== 2 ||
          !coordinates.every(Number.isFinite) ||
          coordinates[0] < -180 ||
          coordinates[0] > 180 ||
          coordinates[1] < -90 ||
          coordinates[1] > 90
        ) {
          return res.status(400).json({
            success: false,
            message: "Valid longitude and latitude are required",
          });
        }

        restaurant.location = {
          type: "Point",
          coordinates,
        };
      } else {
        return res.status(400).json({
          success: false,
          message: "Invalid restaurant location",
        });
      }
    }

    await restaurant.save();

    res.status(200).json({
      success: true,
      message: "Restaurant updated successfully",
      data: restaurant,
    });

  } catch (error) {
    console.error("Update Restaurant Error:", error);
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};



/**
 * TOGGLE RESTAURANT STATUS
 */
export const toggleRestaurantStatus = async (req, res) => {
  try {
    const restaurant = await Restaurent.findById(req.params.id);

    if (!restaurant) {
      return res.status(404).json({
        success: false,
        message: "Restaurant not found"
      });
    }

    restaurant.isActive = !restaurant.isActive;
    await restaurant.save();

    res.status(200).json({
      success: true,
      message: `Restaurant ${restaurant.isActive ? "Activated" : "Deactivated"}`,
      data: restaurant
    });

  } catch (error) {
    console.error("Toggle Status Error:", error);
    res.status(500).json({
      success: false,
      message: "Server error"
    });
  }
};



export const deleteRestaurant = async (req, res) => {
  try {
    const restaurant = await Restaurent.findById(req.params.id);

    if (!restaurant) {
      return res.status(404).json({
        success: false,
        message: "Restaurant not found",
      });
    }

    // Delete logo from Cloudinary if it's not default
    if (restaurant.logo && restaurant.logo !== "resLogo.png" && typeof restaurant.logo === 'string') {
      if (restaurant.logo.includes("cloudinary")) {
        const publicId = restaurant.logo.split('/').pop().split('.')[0];
        try {
          await cloudinary.uploader.destroy(`restaurant-logos/${publicId}`);
          console.log("Restaurant logo deleted from Cloudinary:", publicId);
        } catch (err) {
          console.warn("Failed to delete logo from Cloudinary:", err);
        }
      }
    }

    // Delete QR code from Cloudinary if it's not default
    if (restaurant.qrCodeForPayment && restaurant.qrCodeForPayment !== "qrcodePayment.png" && typeof restaurant.qrCodeForPayment === 'string') {
      if (restaurant.qrCodeForPayment.includes("cloudinary")) {
        const publicId = restaurant.qrCodeForPayment.split('/').pop().split('.')[0];
        try {
          await cloudinary.uploader.destroy(`restaurant-qrcodes/${publicId}`);
          console.log("Restaurant QR code deleted from Cloudinary:", publicId);
        } catch (err) {
          console.warn("Failed to delete QR code from Cloudinary:", err);
        }
      }
    }

    await restaurant.deleteOne();

    res.status(200).json({
      success: true,
      message: "Restaurant deleted successfully",
    });

  } catch (error) {
    console.error("Delete Restaurant Error:", error);
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};



// export const createRestaurantUser = async (req, res) => {
//   try {
//     const { name, email, phone, password, role, restaurant, status } = req.body;

//     if (!name || !email || !password || !role || !restaurant) {
//       return res.status(400).json({ success: false, message: "All fields required" });
//     }

//     const exists = await User.findOne({ email });
//     if (exists) {
//       return res.status(400).json({ success: fa
// lse, message: "User already exists" });
//     }

//     // ✅ Restaurant valid?
//     const rest = await Restaurent.findById(restaurant);
//     if (!rest) {
//       return res.status(404).json({ success: false, message: "Restaurant not found" });
//     }

//     // ✅ Role valid + same restaurant?
//     const roleDoc = await Role.findById(role);
//     if (!roleDoc) {
//       return res.status(404).json({ success: false, message: "Role not found" });
//     }

//     if (roleDoc.restaurant.toString() !== restaurant.toString()) {
//       return res.status(400).json({
//         success: false,
//         message: "Selected role does not belong to this restaurant"
//       });
//     }

//     const hashedPassword = await bcrypt.hash(password, 10);

//     const user = await User.create({
//       name,
//       email,
//       phone,
//       password: hashedPassword,
//       role,
//       restaurant,
//       status: status || "active",
//       createdBy: req.user._id
//     });

//     res.status(201).json({
//       success: true,
//       message: "Restaurant user created successfully",
//       data: user
//     });

//   } catch (error) {
//     res.status(500).json({ success: false, message: error.message });
//   }
// };



import Permissions from "../models/permissionModel.js";
import RolePermission from "../models/RolePermissionModel.js";
import Role from "../models/roleModel.js";

import mongoose from "mongoose";

// import bcrypt from "bcrypt";
// import User from "../models/User.js";
// import Role from "../models/Role.js";
// import Restaurent from "../models/Restaurant.js";
// import RolePermission from "../models/RolePermission.js";
// import Permissions from "../models/Permissions.js";

export const createRestaurantUser = async (req, res) => {
  try {
    const { moduleData, permissions } = req.body || {};
    const {
      name, email, phone, password,
      restaurantId, role: roleName, status, isVerified
    } = moduleData || {};

    if (!name || !email || !password || !restaurantId || !roleName) {
      return res.status(400).json({
        success: false,
        message: "name, email, password, restaurantId, role required"
      });
    }

    const exists = await User.findOne({ email });
    if (exists) return res.status(400).json({ success: false, message: "User already exists" });

    const rest = await Restaurent.findById(restaurantId);
    if (!rest) return res.status(404).json({ success: false, message: "Restaurant not found" });

    const normalizedRoleName = String(roleName).trim().toLowerCase();

    // find or create role
    let roleDoc = await Role.findOne({ name: normalizedRoleName, restaurant: restaurantId });
    if (!roleDoc) {
      roleDoc = await Role.create({ name: normalizedRoleName, restaurant: restaurantId, isActive: true });
    }

    let finalPermissions = Array.isArray(permissions) ? permissions : [];

    // admin default all
    if (normalizedRoleName === "admin" && finalPermissions.length === 0) {
      const modules = await Permissions.find({ isActive: true });
      const allKeys = [];
      modules.forEach(m => m.submenus?.forEach(s => s.actions?.forEach(a => allKeys.push(a.key))));
      finalPermissions = allKeys;
    }

    finalPermissions = [...new Set(finalPermissions)];

    await RolePermission.findOneAndUpdate(
      { restaurant: restaurantId, role: roleDoc._id },
      { permissions: finalPermissions, isActive: true },
      { upsert: true, new: true }
    );

    // const hashedPassword = await bcrypt.hash(password, 10);

    const user = await User.create({
      name,
      email,
      phone,
      password,
      role: roleDoc._id,
      restaurant: restaurantId,
      status: status || "active",
      isVerified: !!isVerified,
      createdBy: req.user._id
    });

    const populatedUser = await User.findById(user._id)
      .populate("restaurant", "name outletCode")
      .populate("role", "name")
      .populate("createdBy", "name email");

    return res.status(201).json({
      success: true,
      message: "Restaurant user created successfully (role + permissions applied)",
      data: populatedUser
    });

  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};



export const getRestaurantUsers = async (req, res) => {
  try {
    // Find users that belong to restaurants
    const users = await User.find({ restaurant: { $exists: true, $ne: null } })
      .populate("restaurant", "name outletCode")
      .populate("role", "name")
      .populate("createdBy", "name email")
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: users.length,
      data: users
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

// export const getRestaurantUsers = async (req, res) => {
//   try {
//     const restaurantId = req.user.restaurant;

//     const users = await User.find({ restaurant: restaurantId })
//       .populate("restaurant", "name outletCode")
//       .populate("role", "name")
//       .populate("createdBy", "name email")
//       .sort({ createdAt: -1 });

//     res.json({ success: true, count: users.length, data: users });
//   } catch (error) {
//     res.status(500).json({ success: false, message: error.message });
//   }
// };



export const updateRestaurantUser = async (req, res) => {
  try {
    const { moduleData, permissions } = req.body || {};
    const {
      name, email, phone, password,
      restaurantId, role: roleName, status, isVerified
    } = moduleData || {};

    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }

    // If email is changing, check uniqueness
    if (email && email !== user.email) {
      const exists = await User.findOne({ email });
      if (exists) return res.status(400).json({ success: false, message: "Email already exists" });
    }

    // If restaurantId is provided, validate it
    if (restaurantId) {
      const rest = await Restaurent.findById(restaurantId);
      if (!rest) return res.status(404).json({ success: false, message: "Restaurant not found" });
    }

    let finalRoleId = user.role;

    // If roleName is provided, find or create role
    if (roleName) {
      const normalizedRoleName = String(roleName).trim().toLowerCase();
      const targetRestaurantId = restaurantId || user.restaurant;

      let roleDoc = await Role.findOne({ name: normalizedRoleName, restaurant: targetRestaurantId });
      if (!roleDoc) {
        roleDoc = await Role.create({ name: normalizedRoleName, restaurant: targetRestaurantId, isActive: true });
      }
      finalRoleId = roleDoc._id;

      // Update permissions if provided
      if (permissions && Array.isArray(permissions)) {
        let finalPermissions = [...new Set(permissions)];

        // If admin and no permissions, assign all
        if (normalizedRoleName === "admin" && finalPermissions.length === 0) {
          const modules = await Permissions.find({ isActive: true });
          const allKeys = [];
          modules.forEach(m => m.submenus?.forEach(s => s.actions?.forEach(a => allKeys.push(a.key))));
          finalPermissions = allKeys;
        }

        await RolePermission.findOneAndUpdate(
          { restaurant: targetRestaurantId, role: roleDoc._id },
          { permissions: finalPermissions, isActive: true },
          { upsert: true, new: true }
        );
      }
    }

    // Prepare update data
    const updateData = {};
    if (name) updateData.name = name;
    if (email) updateData.email = email;
    if (phone !== undefined) updateData.phone = phone;
    if (restaurantId) updateData.restaurant = restaurantId;
    if (finalRoleId) updateData.role = finalRoleId;
    if (status) updateData.status = status;
    if (isVerified !== undefined) updateData.isVerified = !!isVerified;

    const updatedUser = await User.findByIdAndUpdate(req.params.id, updateData, { new: true })
      .populate("restaurant", "name outletCode")
      .populate("role", "name")
      .populate("createdBy", "name email");

    return res.status(200).json({
      success: true,
      message: "Restaurant user updated successfully",
      data: updatedUser
    });

  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};


export const deleteRestaurantUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found"
      });
    }
    await user.deleteOne();

    res.status(200).json({
      success: true,
      message: "Restaurant user deleted successfully"
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

export const updateRestaurantUserProfile = async (req, res) => {
  try {
    const { moduleData, permissions } = req.body || {};
    const {
      name, email, phone, password, oldPassword,
      restaurantId, role: roleName, status, isVerified
    } = moduleData || {};


    console.log("Module data", moduleData)


    const updatedUser = await User.findByIdAndUpdate(req.params.id, updateData, { new: true })
      .populate("restaurant", "name outletCode")
      .populate("role", "name")
      .populate("createdBy", "name email");

    return res.status(200).json({
      success: true,
      message: "Restaurant user updated successfully",
      data: updatedUser
    });

  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
