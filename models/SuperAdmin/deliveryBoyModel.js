
import mongoose from "mongoose";
import bcrypt from "bcrypt";

const deliveryBoyLocationSchema = new mongoose.Schema({
  latitude: { type: Number, min: -90, max: 90 },
  longitude: { type: Number, min: -180, max: 180 },
  accuracy: { type: Number, min: 0 },
  updatedAt: { type: Date }
}, { _id: false });

const deliveryBoySchema = new mongoose.Schema({
  deliveryBoyCode: {
    type: String,
    required: true,
    unique: true,
    trim: true,
  },
  fullName: {
    type: String,
    required: true,
    trim: true,
  },
  phone: {
    type: String,
    required: true,
    unique: true,
    trim: true,
  },
  password: {
    type: String,
    select: false
  },
  email: { type: String, trim: true, lowercase: true },
  vehicleType: { type: String, trim: true },
  vehicleNumber: { type: String, trim: true },
  drivingLicenseNumber: { type: String, trim: true },
  address: { type: String, trim: true },
  emergencyContact: { type: String, trim: true },
  profileImage: { type: String, default: "" },
  availabilityStatus: {
    type: String,
    enum: ["available", "busy", "offline"],
    default: "offline",
  },
  location: deliveryBoyLocationSchema,
  assignedOrder: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Order",
    default: null
  },
  isActive: { type: Boolean, default: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
}, { timestamps: true });

deliveryBoySchema.pre("save", async function () {
  if (!this.isModified("password") || !this.password) return;
  this.password = await bcrypt.hash(this.password, 10);
});

deliveryBoySchema.set("toJSON", {
  transform: (document, result) => {
    delete result.password;
    return result;
  }
});

deliveryBoySchema.index({ isActive: 1, availabilityStatus: 1, "location.updatedAt": 1 });

export default mongoose.model("DeliveryBoy", deliveryBoySchema);
