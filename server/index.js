import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import express from 'express';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const app = express();
const PORT = process.env.PORT || 3001;
const USER_AGENT = 'restaurant-map-app/1.0 (local-dev)';
const CACHE_TTL_MS = 10 * 60 * 1000;
const OVERPASS_TIMEOUT_MS = 12_000;
const OVERPASS_HOSTS = [
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

const CUISINE_LABELS = {
  regional: 'Local',
  coffee_shop: 'Café',
  fast_food: 'Fast Food',
  food_court: 'Food Court',
};

const geocodeCache = new Map();
const nearbyCache = new Map();

function getCached(cache, key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached(cache, key, value) {
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function humanizeCuisine(raw) {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return '';
  if (CUISINE_LABELS[cleaned]) return CUISINE_LABELS[cleaned];
  return cleaned
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round((R * c) / 10) * 10;
}

function normalizeOverpassElement(element, originLat, originLng) {
  const tags = element.tags || {};
  const name = tags['name:en'] || tags.name || tags.brand || tags.operator;
  if (!name) return null;

  const lat = element.type === 'node' ? element.lat : element.center?.lat ?? null;
  const lng = element.type === 'node' ? element.lon : element.center?.lon ?? null;
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;

  const rawLocal = tags['name:zh'] || tags.name || null;
  const nameLocal = rawLocal && rawLocal !== name ? rawLocal : null;

  const cuisineTypes = tags.cuisine
    ? tags.cuisine.split(';').map(humanizeCuisine).filter(Boolean)
    : [];

  let address = tags['addr:full'] || null;
  if (!address) {
    const parts = [
      tags['addr:housenumber'],
      tags['addr:street'],
      tags['addr:district'],
      tags['addr:city'],
    ].filter(Boolean);
    address = parts.length > 0 ? parts.join(' ') : null;
  }
  if (tags.level) {
    address = address ? `${address} (Level ${tags.level})` : `Level ${tags.level}`;
  }

  return {
    id: `${element.type}_${element.id}`,
    name,
    nameLocal,
    lat,
    lng,
    rating: null,
    priceLevel: null,
    cuisineTypes,
    address,
    openingHours: tags.opening_hours || null,
    phone: tags.phone || tags['contact:phone'] || null,
    website: tags.website || tags['contact:website'] || null,
    amenityType: tags.amenity || null,
    distanceMeters: haversineMeters(originLat, originLng, lat, lng),
  };
}

async function fetchOverpassWithFallback(query) {
  let lastError = 'Overpass API request failed';
  let lastStatus = 502;

  for (const host of OVERPASS_HOSTS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), OVERPASS_TIMEOUT_MS);

    try {
      console.log(`[Overpass] Trying ${host}`);
      const response = await fetch(host, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'User-Agent': USER_AGENT,
        },
        body: new URLSearchParams({ data: query }),
        signal: controller.signal,
      });

      if (response.status === 429 || response.status >= 500) {
        console.warn(`[Overpass] ${host} returned ${response.status}, trying next mirror`);
        lastStatus = response.status;
        lastError = `Overpass mirror returned ${response.status}`;
        continue;
      }

      if (!response.ok) {
        return { ok: false, status: response.status, error: 'Overpass API request failed' };
      }

      const data = await response.json();
      console.log(`[Overpass] Success from ${host}`);
      return { ok: true, data };
    } catch (err) {
      const reason = err?.name === 'AbortError' ? 'timeout' : err?.message || 'network error';
      console.warn(`[Overpass] ${host} failed (${reason}), trying next mirror`);
      lastStatus = 502;
      lastError = `Overpass request failed (${reason})`;
    } finally {
      clearTimeout(timer);
    }
  }

  return { ok: false, status: lastStatus, error: lastError };
}

app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/geocode', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q) {
    return res.status(400).json({ error: 'Query parameter q is required' });
  }

  const cacheKey = q.toLowerCase();
  const cached = getCached(geocodeCache, cacheKey);
  if (cached) {
    return res.json(cached);
  }

  try {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('q', q);
    url.searchParams.set('format', 'json');
    url.searchParams.set('limit', '1');
    url.searchParams.set('addressdetails', '1');

    const response = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
      },
    });

    if (!response.ok) {
      return res.status(response.status).json({ error: 'Nominatim geocoding request failed' });
    }

    const data = await response.json();
    if (!Array.isArray(data) || data.length === 0) {
      return res.status(404).json({ error: 'Location not found' });
    }

    const first = data[0];
    const lat = Number(first.lat);
    const lng = Number(first.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(502).json({ error: 'Invalid coordinates returned by Nominatim' });
    }

    const result = {
      lat,
      lng,
      formattedAddress: first.display_name || q,
    };
    setCached(geocodeCache, cacheKey, result);
    return res.json(result);
  } catch {
    return res.status(502).json({ error: 'Failed to reach Nominatim geocoding service' });
  }
});

app.get('/api/restaurants/nearby', async (req, res) => {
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
  const radius =
    Number.isFinite(parsedRadius) && parsedRadius > 0 ? Math.min(parsedRadius, 3000) : 1500;

  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)},${radius}`;
  const cached = getCached(nearbyCache, cacheKey);
  if (cached) {
    return res.json(cached);
  }

  const query = `[out:json][timeout:12];nwr["amenity"~"^(restaurant|fast_food|cafe|food_court)$"](around:${radius},${lat},${lng});out center tags;`;
  const result = await fetchOverpassWithFallback(query);

  if (!result.ok) {
    return res.status(result.status).json({ error: result.error });
  }

  const restaurants = Array.isArray(result.data.elements)
    ? result.data.elements.map((el) => normalizeOverpassElement(el, lat, lng)).filter(Boolean)
    : [];

  setCached(nearbyCache, cacheKey, restaurants);
  return res.json(restaurants);
});

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
