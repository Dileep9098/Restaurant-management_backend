import Restaurent from "../models/restaurentModel.js";

export const parseCoordinates = ({ latitude, longitude }) => {
    if (
        latitude === undefined
        || longitude === undefined
        || String(latitude).trim() === ""
        || String(longitude).trim() === ""
    ) return null;

    const parsedLatitude = Number(latitude);
    const parsedLongitude = Number(longitude);

    if (
        !Number.isFinite(parsedLatitude)
        || !Number.isFinite(parsedLongitude)
        || Math.abs(parsedLatitude) > 90
        || Math.abs(parsedLongitude) > 180
    ) return null;

    return {
        latitude: parsedLatitude,
        longitude: parsedLongitude
    };
};

export const getDeliveryEligibleRestaurants = async ({ latitude, longitude }) => {
    const restaurants = await Restaurent.aggregate([
        {
            $geoNear: {
                near: {
                    type: "Point",
                    coordinates: [longitude, latitude]
                },
                key: "location",
                distanceField: "distanceMeters",
                spherical: true,
                query: {
                    isActive: { $ne: false },
                    "deliverySettings.enabled": { $ne: false }
                }
            }
        }
    ]);

    return restaurants.flatMap((restaurant) => {
        const distanceKm = restaurant.distanceMeters / 1000;
        const deliveryRadiusKm = Number(restaurant.deliverySettings?.deliveryRadius ?? 5);

        if (
            !Number.isFinite(distanceKm)
            || !Number.isFinite(deliveryRadiusKm)
            || deliveryRadiusKm <= 0
            || distanceKm > deliveryRadiusKm
        ) return [];

        const { distanceMeters, ...restaurantData } = restaurant;
        return [{ ...restaurantData, distanceKm, deliveryRadiusKm }];
    });
};
