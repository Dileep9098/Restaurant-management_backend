// // models/Restaurant.js
// import mongoose from "mongoose";
// const restaurantSchema = new mongoose.Schema({
//   name: { type: String, required: true },
//   outletCode: { type: String, unique: true },
//   phone: String,
//   email: String,

//   address: { 
//     line1: String,
//     city: String,
//     state: String,
//     pincode: String
//   },

//   gstNumber: String,
//   isActive: { type: Boolean, default: true },
//   // logo:{ type: String,default:"resLogo.png" },
//   logo: { type: String, default: "resLogo.png" },
//   qrCodeForPayment: { type: String, default: "qrcodePayment.png" },

// serviceType: {
//     type: String,
//     enum: ["dine_in", "qsr", "hybrid"],
//     default: "dine_in"
//   },

//   createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
//   invoiceTemplate: {
//   type: mongoose.Schema.Types.ObjectId,
//   ref: "InvoiceTemplate",
// }

// }, { timestamps: true });

// const Restaurent= mongoose.model("Restaurant", restaurantSchema);
// export default Restaurent;





import mongoose from "mongoose";

const restaurantSchema = new mongoose.Schema(
  {
    // Basic Information
    name: {
      type: String,
      required: true,
      trim: true,
    },

    slug: {
      type: String,
      unique: true,
      lowercase: true,
      trim: true,
    },

    outletCode: {
      type: String,
      unique: true,
      trim: true,
    },

    description: String,

    phone: String,
    email: String,

    // Address
    address: {
      line1: String,
      line2: String,
      landmark: String,
      city: String,
      state: String,
      pincode: String,
      country: { type: String, default: "India" },
    },

    location: {
      type: {
        type: String,
        enum: ["Point"],
        default: "Point",
      },
      coordinates: {
        type: [Number], // [longitude, latitude]
        default: undefined,
      },
    },

    // Restaurant Images
    logo: {
      type: String,
      default: "resLogo.png",
    },

    coverImage: String,

    gallery: [String],

    qrCodeForPayment: {
      type: String,
      default: "qrcodePayment.png",
    },

    // Business Details
    gstNumber: String,

    fssaiLicenseNumber: String,

    cuisineTypes: [String],

    serviceType: {
      type: String,
      enum: ["dine_in", "qsr", "hybrid"],
      default: "dine_in",
    },

    // Customer Display Information
    averageRating: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },

    totalReviews: {
      type: Number,
      default: 0,
    },

    priceForTwo: {
      type: Number,
      default: 0,
    },

    // Restaurant Timings
    openingHours: [
      {
        day: {
          type: String,
          enum: [
            "Monday", "Tuesday", "Wednesday",
            "Thursday", "Friday", "Saturday", "Sunday"
          ],
        },
        isOpen: { type: Boolean, default: true },
        openTime: String,  // "09:00"
        closeTime: String, // "23:00"
      },
    ],

    // Ordering Settings
    isAcceptingOrders: {
      type: Boolean,
      default: true,
    },

    minimumOrderAmount: {
      type: Number,
      default: 0,
    },

    estimatedDeliveryTime: {
      type: Number,
      default: 40, // minutes
    },

    deliverySettings: {
      enabled: { type: Boolean, default: true },
      deliveryRadius: { type: Number, default: 5 }, // KM
      baseDeliveryCharge: { type: Number, default: 0 },
      freeDeliveryAbove: { type: Number, default: 0 },
    },

    // Platform Settings
    commissionSettings: {
      type: {
        type: String,
        enum: ["percentage", "fixed"],
        default: "percentage",
      },
      value: { type: Number, default: 0 },
    },

    // Social Links
    socialLinks: {
      website: String,
      instagram: String,
      facebook: String,
    },

    // Status
    isActive: {
      type: Boolean,
      default: true,
    },

    isVerified: {
      type: Boolean,
      default: false,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },

    invoiceTemplate: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "InvoiceTemplate",
    },
    restaurantType: {
      type: String,
      enum: [
        "restaurant",
        "cafe",
        "hotel",
        "fast_food",
        "bakery",
        "sweet_shop",
        "cloud_kitchen",
        "food_truck",
        "other"
      ],
      default: "restaurant"
    },
  },
  { timestamps: true }
);

// Geospatial index for nearby restaurant searches
restaurantSchema.index({ location: "2dsphere" });

const Restaurant = mongoose.model("Restaurant", restaurantSchema);

export default Restaurant;
