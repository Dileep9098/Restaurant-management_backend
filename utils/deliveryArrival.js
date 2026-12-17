const EARTH_RADIUS_METERS = 6371000;

export const DELIVERY_ARRIVAL_RADIUS_METERS = 100;
export const DELIVERY_LOCATION_MAX_AGE_MS = 60 * 1000;
export const DELIVERY_LOCATION_MAX_ACCURACY_METERS = 200;
export const DELIVERY_DESTINATION_MAX_ACCURACY_METERS = 100;

const isValidCoordinate = (point) => (
  point &&
  point.latitude !== undefined &&
  point.latitude !== null &&
  point.latitude !== "" &&
  point.longitude !== undefined &&
  point.longitude !== null &&
  point.longitude !== "" &&
  Number.isFinite(Number(point.latitude)) &&
  Number.isFinite(Number(point.longitude)) &&
  Number(point.latitude) >= -90 &&
  Number(point.latitude) <= 90 &&
  Number(point.longitude) >= -180 &&
  Number(point.longitude) <= 180
);

const distanceInMeters = (first, second) => {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const latitudeDifference = radians(Number(second.latitude) - Number(first.latitude));
  const longitudeDifference = radians(Number(second.longitude) - Number(first.longitude));
  const haversineValue =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(radians(Number(first.latitude))) *
      Math.cos(radians(Number(second.latitude))) *
      Math.sin(longitudeDifference / 2) ** 2;
  const haversine = Math.min(1, Math.max(0, haversineValue));
  return EARTH_RADIUS_METERS *
    2 *
    Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
};

export const validateDeliveryArrival = ({ riderLocation, destination, now = Date.now() }) => {
  if (!isValidCoordinate(destination)) {
    return { valid: false, message: "This order has no confirmed delivery location pin." };
  }

  const destinationAccuracy = Number(destination.locationAccuracy);
  if (
    !Number.isFinite(destinationAccuracy) ||
    destinationAccuracy <= 0 ||
    destinationAccuracy > DELIVERY_DESTINATION_MAX_ACCURACY_METERS
  ) {
    return { valid: false, message: "The customer's delivery pin is not accurate enough." };
  }

  if (!isValidCoordinate(riderLocation)) {
    return { valid: false, message: "A current GPS location is required to complete delivery." };
  }

  const updatedAt = new Date(riderLocation.updatedAt).getTime();
  if (!Number.isFinite(updatedAt) || now - updatedAt > DELIVERY_LOCATION_MAX_AGE_MS) {
    return { valid: false, message: "Your GPS location is stale. Wait for a fresh location update." };
  }

  const accuracy = Number(riderLocation.accuracy);
  if (
    !Number.isFinite(accuracy) ||
    accuracy <= 0 ||
    accuracy > DELIVERY_LOCATION_MAX_ACCURACY_METERS
  ) {
    return {
      valid: false,
      message: `GPS accuracy must be ${DELIVERY_LOCATION_MAX_ACCURACY_METERS} m or better.`
    };
  }

  const distanceMeters = distanceInMeters(riderLocation, destination);
  if (distanceMeters > DELIVERY_ARRIVAL_RADIUS_METERS) {
    return {
      valid: false,
      message: `Move within ${DELIVERY_ARRIVAL_RADIUS_METERS} m of the customer's pinned location before completing delivery.`,
      distanceMeters: Math.round(distanceMeters)
    };
  }

  return { valid: true, distanceMeters: Math.round(distanceMeters) };
};

export const validatePickupArrival = ({ riderLocation, restaurant, now = Date.now() }) => {
  const coordinates = restaurant?.location?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2) {
    return { valid: false, message: "Restaurant pickup location is not configured." };
  }

  const restaurantPoint = {
    latitude: coordinates[1],
    longitude: coordinates[0]
  };
  if (!isValidCoordinate(restaurantPoint)) {
    return { valid: false, message: "Restaurant pickup location is invalid." };
  }

  if (!isValidCoordinate(riderLocation)) {
    return { valid: false, message: "A current GPS location is required to confirm pickup." };
  }

  const updatedAt = new Date(riderLocation.updatedAt).getTime();
  if (!Number.isFinite(updatedAt) || now - updatedAt > DELIVERY_LOCATION_MAX_AGE_MS) {
    return { valid: false, message: "Your GPS location is stale. Wait for a fresh location update." };
  }

  const accuracy = Number(riderLocation.accuracy);
  if (
    !Number.isFinite(accuracy) ||
    accuracy <= 0 ||
    accuracy > DELIVERY_LOCATION_MAX_ACCURACY_METERS
  ) {
    return {
      valid: false,
      message: `GPS accuracy must be ${DELIVERY_LOCATION_MAX_ACCURACY_METERS} m or better.`
    };
  }

  const distanceMeters = distanceInMeters(riderLocation, restaurantPoint);
  if (distanceMeters > DELIVERY_ARRIVAL_RADIUS_METERS) {
    return {
      valid: false,
      message: `Move within ${DELIVERY_ARRIVAL_RADIUS_METERS} m of the restaurant before confirming pickup.`,
      distanceMeters: Math.round(distanceMeters)
    };
  }

  return { valid: true, distanceMeters: Math.round(distanceMeters) };
};
