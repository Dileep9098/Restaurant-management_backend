
// import mongoose from "mongoose";

// const couponSchema = new mongoose.Schema(
//   {
//     restaurant: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "Restaurant",
//       required: true,
//       index: true,
//     },

//     code: {
//       type: String,
//       required: true,
//       trim: true,
//       uppercase: true,
//     },

//     title: {
//       type: String,
//       required: true,
//       trim: true,
//     },

//     description: {
//       type: String,
//       default: "",
//     },

//     discountType: {
//       type: String,
//       enum: ["percentage", "fixed"],
//       required: true,
//     },

//     discountValue: {
//       type: Number,
//       required: true,
//       min: 0,
//     },

//     maxDiscountAmount: {
//       type: Number,
//       default: null,
//       min: 0,
//     },

//     minOrderAmount: {
//       type: Number,
//       default: 0,
//       min: 0,
//     },

//     usageLimit: {
//       type: Number,
//       default: null,
//       min: 1,
//     },

//     usedCount: {
//       type: Number,
//       default: 0,
//       min: 0,
//     },

//     perUserLimit: {
//       type: Number,
//       default: 1,
//       min: 1,
//     },

//     firstOrderOnly: {
//       type: Boolean,
//       default: false,
//     },

//     startDate: {
//       type: Date,
//       required: true,
//     },

//     expiryDate: {
//       type: Date,
//       required: true,
//     },

//     applicableTo: {
//       type: String,
//       enum: ["all", "delivery", "dine_in"],
//       default: "all",
//     },

//     isActive: {
//       type: Boolean,
//       default: true,
//     },

//     createdBy: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "User",
//     },
//   },
//   { timestamps: true }
// );

// // One coupon code per restaurant
// couponSchema.index(
//   { restaurant: 1, code: 1 },
//   { unique: true }
// );

// const Coupon = mongoose.model("Coupon", couponSchema);

// export default Coupon;






import mongoose from "mongoose";

const couponSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },

    title: {
      type: String,
      required: true,
      trim: true,
    },

    description: {
      type: String,
      default: "",
    },

    // Discount type
    discountType: {
      type: String,
      enum: ["percentage", "fixed", "slab"],
      required: true,
    },

    // For percentage and fixed discount
    discountValue: {
      type: Number,
      default: 0,
      min: 0,
    },

    maxDiscountAmount: {
      type: Number,
      default: null,
      min: 0,
    },

    minOrderAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    // Slab based discount
    discountSlabs: [
      {
        minOrderAmount: {
          type: Number,
          required: true,
          min: 1,
        },

        discountAmount: {
          type: Number,
          required: true,
          min: 1,
        },
      },
    ],

    usageLimit: {
      type: Number,
      default: null,
      min: 1,
    },

    usedCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    perUserLimit: {
      type: Number,
      default: 1,
      min: 1,
    },

    firstOrderOnly: {
      type: Boolean,
      default: false,
    },

    startDate: {
      type: Date,
      required: true,
    },

    expiryDate: {
      type: Date,
      required: true,
    },

    applicableTo: {
      type: String,
      enum: ["all", "delivery", "dine_in"],
      default: "all",
    },

    isActive: {
      type: Boolean,
      default: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  },
  { timestamps: true }
);

couponSchema.index({ code: 1 });

// Validate slab configuration
couponSchema.pre("validate", function () {
  if (this.discountType === "slab") {
    if (!this.discountSlabs?.length) {
      this.invalidate(
        "discountSlabs",
        "At least one discount slab is required"
      );
      return;
    }

    const sortedSlabs = [...this.discountSlabs].sort(
      (a, b) => a.minOrderAmount - b.minOrderAmount
    );

    for (let i = 1; i < sortedSlabs.length; i++) {
      if (
        sortedSlabs[i].minOrderAmount ===
        sortedSlabs[i - 1].minOrderAmount
      ) {
        this.invalidate(
          "discountSlabs",
          "Duplicate minimum order amounts are not allowed"
        );
        return;
      }
    }
  } else if (this.discountSlabs?.length) {
    this.invalidate(
      "discountSlabs",
      "Discount slabs are only allowed for slab discount type"
    );
  }
});

const Coupon = mongoose.model("Coupon", couponSchema);

export default Coupon;
