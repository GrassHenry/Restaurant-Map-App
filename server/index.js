import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import express from 'express';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const app = express();
const PORT = process.env.PORT || 3001;
const USER_AGENT = 'restaurant-map-app/1.0 (local-dev)';

function normalizeOverpassElement(element) {
  const tags = element.tags || {};
  const lat = element.type === 'node' ? element.lat : element.center?.lat ?? null;
  const lng = element.type === 'node' ? element.lon : element.center?.lon ?? null;

  const cuisineTypes = tags.cuisine
    ? tags.cuisine
        .split(';')
        .map((c) => c.trim())
        .filter(Boolean)
        .map((c) =>
          c
            .split('_')
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(' ')
        )
    : [];

  const vicinityParts = [tags['addr:housenumber'], tags['addr:street'], tags['addr:city']].filter(
    Boolean
  );

  return {
    id: `${element.type}_${element.id}`,
    name: tags.name || 'Unnamed Restaurant',
    lat: typeof lat === 'number' ? lat : null,
    lng: typeof lng === 'number' ? lng : null,
    rating: null,
    priceLevel: null,
    cuisineTypes,
    openingHours: tags.opening_hours || null,
    vicinity: vicinityParts.length > 0 ? vicinityParts.join(' ') : null,
  };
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

    return res.json({
      lat,
      lng,
      formattedAddress: first.display_name || q,
    });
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

  const query = `[out:json][timeout:25];(node["amenity"="restaurant"](around:${radius},${lat},${lng});way["amenity"="restaurant"](around:${radius},${lat},${lng}););out center tags;`;

  try {
    const response = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        'User-Agent': USER_AGENT,
      },
      body: new URLSearchParams({ data: query }),
    });

    if (!response.ok) {
      return res.status(response.status).json({ error: 'Overpass API request failed' });
    }

    const data = await response.json();
    const restaurants = Array.isArray(data.elements)
      ? data.elements.map(normalizeOverpassElement)
      : [];
    return res.json(restaurants);
  } catch {
    return res.status(502).json({ error: 'Failed to reach Overpass API' });
  }
});

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
