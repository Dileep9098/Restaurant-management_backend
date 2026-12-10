import assert from "node:assert/strict";
import test from "node:test";
import {
  decryptDeliveryOtp,
  generateDeliveryOtp,
  verifyDeliveryOtp
} from "../utils/deliveryOtp.js";
import {
  DELIVERY_ARRIVAL_RADIUS_METERS,
  DELIVERY_LOCATION_MAX_ACCURACY_METERS,
  validateDeliveryArrival
} from "../utils/deliveryArrival.js";

process.env.JWT_SECRET = process.env.JWT_SECRET || "delivery-verification-test-secret";

const now = Date.now();
const destination = {
  latitude: 28.6139,
  longitude: 77.209,
  locationAccuracy: 20
};
const riderLocation = {
  latitude: destination.latitude,
  longitude: destination.longitude,
  accuracy: 10,
  updatedAt: new Date(now)
};

test("delivery arrival accepts a fresh accurate fix at the pinned location", () => {
  const result = validateDeliveryArrival({ riderLocation, destination, now });
  assert.equal(result.valid, true);
  assert.equal(result.distanceMeters, 0);
});

test("delivery arrival rejects locations outside the configured radius", () => {
  const result = validateDeliveryArrival({
    riderLocation: { ...riderLocation, latitude: destination.latitude + 0.002 },
    destination,
    now
  });
  assert.equal(result.valid, false);
  assert.match(result.message, new RegExp(`${DELIVERY_ARRIVAL_RADIUS_METERS} m`));
});

test("delivery arrival rejects stale and inaccurate GPS fixes", () => {
  const stale = validateDeliveryArrival({
    riderLocation: { ...riderLocation, updatedAt: new Date(now - 61000) },
    destination,
    now
  });
  const inaccurate = validateDeliveryArrival({
    riderLocation: { ...riderLocation, accuracy: DELIVERY_LOCATION_MAX_ACCURACY_METERS + 1 },
    destination,
    now
  });

  assert.match(stale.message, /stale/i);
  assert.match(inaccurate.message, /accuracy/i);
});

test("delivery arrival rejects missing or inaccurate customer pins", () => {
  const missing = validateDeliveryArrival({
    riderLocation,
    destination: { latitude: null, longitude: null, locationAccuracy: 10 },
    now
  });
  const inaccurate = validateDeliveryArrival({
    riderLocation,
    destination: { ...destination, locationAccuracy: 101 },
    now
  });

  assert.match(missing.message, /pin/i);
  assert.match(inaccurate.message, /pin/i);
});

test("delivery OTP is encrypted for customer display and verified by hash", () => {
  const orderId = "order-123";
  const otp = generateDeliveryOtp(orderId);

  assert.match(otp.code, /^\d{6}$/);
  assert.equal(decryptDeliveryOtp(otp.encrypted), otp.code);
  assert.equal(verifyDeliveryOtp(orderId, otp.code, otp.hash), true);
  const wrongCode = otp.code === "000000" ? "000001" : "000000";
  assert.equal(verifyDeliveryOtp(orderId, wrongCode, otp.hash), false);
  assert.equal(verifyDeliveryOtp("different-order", otp.code, otp.hash), false);
});
