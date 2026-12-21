import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import express from 'express';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const app = express();
const PORT = process.env.PORT || 3001;

const PRICE_LEVEL_MAP = {
  PRICE_LEVEL_FREE: '$',
  PRICE_LEVEL_INEXPENSIVE: '$',
  PRICE_LEVEL_MODERATE: '$$',
  PRICE_LEVEL_EXPENSIVE: '$$$',
  PRICE_LEVEL_VERY_EXPENSIVE: '$$$$',
};

const GENERIC_TYPES = new Set([
  'restaurant',
  'food',
  'point_of_interest',
  'establishment',
  'store',
  'meal_takeaway',
  'meal_delivery',
]);

function formatCuisineLabel(type) {
  return type
    .replace(/_restaurant$/, '')
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function normalizePlace(place) {
  const cuisineTypes = (place.types || [])
    .filter((t) => !GENERIC_TYPES.has(t))
    .map(formatCuisineLabel)
    .filter(Boolean);

  return {
    id: place.id ?? null,
    name: place.displayName?.text ?? 'Unknown Restaurant',
    lat: place.location?.latitude ?? null,
    lng: place.location?.longitude ?? null,
    rating: typeof place.rating === 'number' ? place.rating : null,
    priceLevel: PRICE_LEVEL_MAP[place.priceLevel] ?? null,
    cuisineTypes,
    openingHours: place.regularOpeningHours
      ? {
          openNow: Boolean(place.regularOpeningHours.openNow),
          weekdayDescriptions: place.regularOpeningHours.weekdayDescriptions ?? [],
        }
      : null,
    vicinity: place.shortFormattedAddress ?? null,
  };
}

app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/geocode', async (req, res) => {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'GOOGLE_PLACES_API_KEY not configured' });
  }

  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q) {
    return res.status(400).json({ error: 'Query parameter q is required' });
  }

  try {
    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.searchParams.set('address', q);
    url.searchParams.set('region', 'hk');
    url.searchParams.set('key', apiKey);

    const response = await fetch(url);
    if (!response.ok) {
      return res.status(response.status).json({ error: 'Google Geocoding API request failed' });
    }

    const data = await response.json();
    if (data.status === 'ZERO_RESULTS' || !Array.isArray(data.results) || data.results.length === 0) {
      return res.status(404).json({ error: 'Location not found' });
    }

    if (data.status !== 'OK') {
      const msg = data.error_message
        ? String(data.error_message).replaceAll(apiKey, '[REDACTED]')
        : 'Google Geocoding API request failed';
      return res.status(502).json({ error: msg });
    }

    const first = data.results[0];
    return res.json({
      lat: first.geometry.location.lat,
      lng: first.geometry.location.lng,
      formattedAddress: first.formatted_address,
    });
  } catch {
    return res.status(502).json({ error: 'Failed to reach Google Geocoding API' });
  }
});

app.get('/api/restaurants/nearby', async (req, res) => {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'GOOGLE_PLACES_API_KEY not configured' });
  }

  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (
    req.query.lat === undefined ||
    req.query.lng === undefined ||
    req.query.lat === '' ||
    req.query.lng === '' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng)
  ) {
    return res.status(400).json({ error: 'Valid numeric lat and lng query parameters are required' });
  }

  const parsedRadius = Number(req.query.radius);
  const radius = Number.isFinite(parsedRadius) && parsedRadius > 0
    ? Math.min(parsedRadius, 3000)
    : 1500;

  try {
    const response = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask':
          'places.id,places.displayName,places.location,places.rating,places.priceLevel,places.types,places.regularOpeningHours,places.shortFormattedAddress',
      },
      body: JSON.stringify({
        includedTypes: ['restaurant'],
        maxResultCount: 20,
        locationRestriction: {
          circle: {
            center: { latitude: lat, longitude: lng },
            radius,
          },
        },
      }),
    });

    if (!response.ok) {
      let message = 'Google Places API request failed';
      try {
        const errBody = await response.json();
        if (errBody?.error?.message) {
          message = String(errBody.error.message).replaceAll(apiKey, '[REDACTED]');
        }
      } catch {
        // ignore JSON parse failure
      }
      return res.status(response.status).json({ error: message });
    }

    const data = await response.json();
    const restaurants = Array.isArray(data.places) ? data.places.map(normalizePlace) : [];
    return res.json(restaurants);
  } catch {
    return res.status(502).json({ error: 'Failed to reach Google Places API' });
  }
});

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
