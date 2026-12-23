const GOOGLE_PLACES_BASE_URL = "https://places.googleapis.com/v1/places";
const GOOGLE_GEOCODE_URL = "https://maps.googleapis.com/maps/api/geocode/json";
const PHOTON_SEARCH_URL = "https://photon.komoot.io/api/";
const NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse";
const GOOGLE_REQUEST_TIMEOUT_MS = 8000;

const AUTOCOMPLETE_TTL_MS = 5 * 60 * 1000;
const DETAILS_TTL_MS = 30 * 60 * 1000;
const REVERSE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 250;

const autocompleteCache = new Map();
const placeDetailsCache = new Map();
const reverseGeocodeCache = new Map();
const autocompleteInFlight = new Map();
const placeDetailsInFlight = new Map();
const reverseGeocodeInFlight = new Map();

const getGoogleApiKey = () => String(process.env.GOOGLE_MAPS_API_KEY || "").trim();

const getOrCreateRequest = (inFlight, key, requestFactory) => {
  const existingRequest = inFlight.get(key);
  if (existingRequest) return existingRequest;

  const request = Promise.resolve()
    .then(requestFactory)
    .finally(() => inFlight.delete(key));
  inFlight.set(key, request);
  return request;
};

const getCached = (cache, key) => {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
};

const setCached = (cache, key, value, ttlMs) => {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
};

const extractAddressPart = (components = [], types = []) => {
  const match = components.find(
    (component) =>
      Array.isArray(component.types) && types.some((type) => component.types.includes(type))
  );
  return match?.longText || match?.long_name || "";
};

const parseGoogleComponents = (components = []) => {
  const streetNumber = extractAddressPart(components, ["street_number"]);
  const subpremise = extractAddressPart(components, ["subpremise"]);
  const premise = extractAddressPart(components, ["premise"]);
  const route = extractAddressPart(components, ["route"]);
  const neighborhood = extractAddressPart(components, [
    "neighborhood",
    "sublocality_level_2",
    "sublocality_level_1"
  ]);
  const city =
    extractAddressPart(components, [
      "locality",
      "administrative_area_level_3",
      "administrative_area_level_2"
    ]) || "";
  const state = extractAddressPart(components, ["administrative_area_level_1"]) || "";
  const pincode = extractAddressPart(components, ["postal_code"])
    .replace(/\D/g, "")
    .slice(0, 6);

  return {
    street: [subpremise, premise, streetNumber, route, neighborhood]
      .filter(Boolean)
      .join(" ")
      .trim(),
    city,
    state,
    pincode
  };
};

const parseGoogleReverseResult = (result, latitude, longitude) => {
  const parsed = parseGoogleComponents(result?.address_components || []);
  const formattedAddress = result?.formatted_address || "";
  const locality =
    extractAddressPart(result?.address_components || [], [
      "sublocality_level_1",
      "neighborhood",
      "locality",
      "administrative_area_level_3"
    ]) || parsed.city;

  return {
    label: formattedAddress || [locality, parsed.state].filter(Boolean).join(", "),
    formattedAddress,
    addressText: formattedAddress,
    latitude,
    longitude,
    ...parsed,
    city: parsed.city || locality
  };
};

const parsePhotonFeature = (feature) => {
  const properties = feature?.properties || {};
  const coordinates = feature?.geometry?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2) return null;

  const longitude = Number(coordinates[0]);
  const latitude = Number(coordinates[1]);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

  const mainText =
    properties.name ||
    properties.street ||
    properties.city ||
    properties.state ||
    "";
  const secondaryText = [
    properties.street,
    properties.city,
    properties.state,
    properties.postcode
  ].filter(Boolean).join(", ");

  return {
    placeId:
      properties.osm_id
        ? `photon:${properties.osm_type || "location"}:${properties.osm_id}`
        : `photon:${latitude.toFixed(6)},${longitude.toFixed(6)}`,
    mainText,
    secondaryText,
    description: [mainText, secondaryText].filter(Boolean).join(", "),
    latitude,
    longitude,
    provider: "photon"
  };
};

const parseNominatimAddress = (data, latitude, longitude) => {
  const address = data?.address || {};
  const street = [
    address.house_number,
    address.road || address.pedestrian || address.residential
  ].filter(Boolean).join(" ").trim();
  const city =
    address.city ||
    address.town ||
    address.village ||
    address.state_district ||
    address.county ||
    "";
  const state = address.state || "";
  const pincode = String(address.postcode || "").replace(/\D/g, "").slice(0, 6);
  const locality =
    address.neighbourhood ||
    address.suburb ||
    address.village ||
    address.town ||
    address.city ||
    address.county ||
    "";
  const formattedAddress = data?.display_name || "";

  return {
    label:
      [locality, state].filter(Boolean).join(", ") ||
      formattedAddress ||
      "Selected Location",
    formattedAddress,
    addressText: formattedAddress,
    latitude,
    longitude,
    street,
    city,
    state,
    pincode
  };
};

export const autocompleteLocations = async (req, res) => {
  const input = String(req.query.q ?? req.query.input ?? "").trim();
  const latitude = Number(req.query.lat);
  const longitude = Number(req.query.lng);

  if (input.length < 2) {
    return res.json({ success: true, suggestions: [] });
  }

  const hasCoords =
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180;

  const cacheKey = `${input.toLowerCase()}|${
    hasCoords ? `${latitude.toFixed(2)},${longitude.toFixed(2)}` : "none"
  }`;
  const cached = getCached(autocompleteCache, cacheKey);
  if (cached) {
    return res.json({ success: true, cached: true, suggestions: cached });
  }

  try {
    const params = new URLSearchParams({
      q: input,
      limit: "5",
      lang: "en"
    });
    if (hasCoords) {
      params.set("lat", String(latitude));
      params.set("lon", String(longitude));
    }

    const suggestions = await getOrCreateRequest(
      autocompleteInFlight,
      cacheKey,
      async () => {
        const response = await fetch(`${PHOTON_SEARCH_URL}?${params.toString()}`, {
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(GOOGLE_REQUEST_TIMEOUT_MS)
        });

        if (!response.ok) {
          throw new Error(`Photon location search failed with ${response.status}`);
        }

        const data = await response.json();
        const results = Array.isArray(data?.features)
          ? data.features.map(parsePhotonFeature).filter(Boolean)
          : [];
        setCached(autocompleteCache, cacheKey, results, AUTOCOMPLETE_TTL_MS);
        return results;
      }
    );

    return res.json({ success: true, suggestions });
  } catch (error) {
    console.error("Location Search Error:", error.message);
    return res.status(502).json({
      success: false,
      message: "Unable to search locations right now."
    });
  }
};

export const getPlaceDetails = async (req, res) => {
  const placeId = String(req.params.placeId || "").trim();
  const sessionToken = String(req.query.sessionToken || "").trim();

  if (!placeId) {
    return res.status(400).json({ success: false, message: "Place ID is required." });
  }

  const cached = getCached(placeDetailsCache, placeId);
  if (cached) {
    return res.json({ success: true, cached: true, data: cached });
  }

  const apiKey = getGoogleApiKey();
  if (!apiKey) {
    return res.status(503).json({
      success: false,
      message: "Google Places API key is not configured on the server."
    });
  }

  try {
    const result = await getOrCreateRequest(
      placeDetailsInFlight,
      placeId,
      async () => {
        const query = sessionToken
          ? `?sessionToken=${encodeURIComponent(sessionToken)}`
          : "";
        const response = await fetch(
          `${GOOGLE_PLACES_BASE_URL}/${encodeURIComponent(placeId)}${query}`,
          {
            headers: {
              "X-Goog-Api-Key": apiKey,
              "X-Goog-FieldMask":
                "id,displayName,formattedAddress,location,addressComponents"
            },
            signal: AbortSignal.timeout(GOOGLE_REQUEST_TIMEOUT_MS)
          }
        );

        if (response.status === 429) {
          const error = new Error("Location service quota exceeded.");
          error.statusCode = 429;
          throw error;
        }

        if (!response.ok) {
          throw new Error(`Google Place Details failed with ${response.status}`);
        }

        const place = await response.json();
        const latitude = Number(place.location?.latitude);
        const longitude = Number(place.location?.longitude);
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
          throw new Error("Place coordinates are unavailable.");
        }

        const parsed = parseGoogleComponents(place.addressComponents || []);
        const name = place.displayName?.text || "";
        const formattedAddress = place.formattedAddress || name;
        const details = {
          placeId: place.id || placeId,
          name,
          label: name
            ? `${name}${parsed.city ? `, ${parsed.city}` : ""}`
            : formattedAddress,
          formattedAddress,
          latitude,
          longitude,
          ...parsed
        };

        setCached(placeDetailsCache, placeId, details, DETAILS_TTL_MS);
        return details;
      }
    );

    return res.json({ success: true, data: result });
  } catch (error) {
    console.error("Google Place Details Error:", error.message);
    if (error.statusCode === 429) {
      return res.status(429).json({
        success: false,
        message: "Location service quota exceeded. Please try again shortly."
      });
    }
    return res.status(502).json({
      success: false,
      message: "Unable to load place details."
    });
  }
};

export const reverseGeocodeCoordinates = async (req, res) => {
  const latitude = Number(req.query.lat);
  const longitude = Number(req.query.lng);
  const provider = req.query.provider === "google" ? "google" : "nominatim";

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return res.status(400).json({
      success: false,
      message: "Valid latitude and longitude are required."
    });
  }

  const cacheKey = `${provider}|${latitude.toFixed(5)},${longitude.toFixed(5)}`;
  const cached = getCached(reverseGeocodeCache, cacheKey);
  if (cached) {
    return res.json({ success: true, cached: true, data: cached });
  }

  try {
    const result = await getOrCreateRequest(
      reverseGeocodeInFlight,
      cacheKey,
      async () => {
        let parsed;

        if (provider === "google") {
          const apiKey = getGoogleApiKey();
          if (!apiKey) {
            const error = new Error("Google Geocoding API key is not configured.");
            error.statusCode = 503;
            throw error;
          }

          const params = new URLSearchParams({
            latlng: `${latitude},${longitude}`,
            key: apiKey,
            language: "en",
            region: "in"
          });
          const response = await fetch(`${GOOGLE_GEOCODE_URL}?${params.toString()}`, {
            signal: AbortSignal.timeout(GOOGLE_REQUEST_TIMEOUT_MS)
          });
          if (!response.ok) {
            throw new Error(`Google reverse geocoding failed with ${response.status}`);
          }

          const data = await response.json();
          const firstResult = Array.isArray(data?.results) ? data.results[0] : null;
          if (data?.status !== "OK" || !firstResult) {
            const error = new Error("No address found for these coordinates.");
            error.statusCode = 404;
            throw error;
          }
          parsed = parseGoogleReverseResult(firstResult, latitude, longitude);
        } else {
          const params = new URLSearchParams({
            format: "jsonv2",
            lat: String(latitude),
            lon: String(longitude),
            addressdetails: "1"
          });
          const response = await fetch(
            `${NOMINATIM_REVERSE_URL}?${params.toString()}`,
            {
              headers: { Accept: "application/json" },
              signal: AbortSignal.timeout(GOOGLE_REQUEST_TIMEOUT_MS)
            }
          );

          if (!response.ok) {
            throw new Error(`Nominatim reverse geocoding failed with ${response.status}`);
          }

          const data = await response.json();
          if (!data || data.error) {
            const error = new Error("No address found for these coordinates.");
            error.statusCode = 404;
            throw error;
          }
          parsed = parseNominatimAddress(data, latitude, longitude);
        }

        setCached(reverseGeocodeCache, cacheKey, parsed, REVERSE_TTL_MS);
        return parsed;
      }
    );

    return res.json({ success: true, data: result });
  } catch (error) {
    console.error("Reverse Geocode Error:", error.message);
    if (error.statusCode === 404) {
      return res.status(404).json({
        success: false,
        message: "No address found for these coordinates."
      });
    }
    if (error.statusCode === 503) {
      return res.status(503).json({
        success: false,
        message: "Google Geocoding API key is not configured."
      });
    }
    return res.status(502).json({
      success: false,
      message: "Unable to resolve address for this location."
    });
  }
};
