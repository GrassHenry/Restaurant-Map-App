# Hong Kong Food Map

A local web app for discovering nearby restaurants in Hong Kong using free OpenStreetMap data (**Overpass API** + **Nominatim**). No API key is required.

## Architecture

### Folder Layout

```text
Food-Map/
├── .env.example          # Optional environment variable template (PORT)
├── .gitignore            # Ignores node_modules, .env, dist, .DS_Store
├── package.json          # Root scripts (concurrently runs client + server)
├── client/               # React + Vite frontend
│   ├── vite.config.js    # Proxies /api/* requests to http://localhost:3001
│   └── src/
│       ├── main.jsx      # Entry point (imports Leaflet CSS + App.css)
│       ├── App.jsx       # Map, search bar, radius slider, list & detail panel
│       └── App.css       # Full-viewport layout & responsive mobile drawer
└── server/               # Node.js + Express API proxy
    └── index.js          # /api/health, /api/geocode, /api/restaurants/nearby
```

### Component Diagram

```text
+-----------------------+        /api/*         +-------------------------+
|  React + Vite Client  | --------------------> |  Express Backend Proxy  |
|  (Leaflet + OSM)      |  (Vite dev proxy)     |  (localhost:3001)       |
+-----------------------+                       +-------------------------+
                                                     |               |
                                                     v               v
                                                Nominatim       Overpass API
                                                (Geocoding)     (Restaurants)
```

## Data Flow

1. User enters a Hong Kong location (e.g. `Causeway Bay`) and submits the search form.
2. Client calls `GET /api/geocode?q=<query>`. Express checks its in-memory cache (10-minute TTL), then queries **Nominatim** (`format=json&limit=1&addressdetails=1`) with a `User-Agent` header and returns `{ lat, lng, formattedAddress }`.
3. Map centers on the geocoded coordinates and client calls `GET /api/restaurants/nearby?lat=<lat>&lng=<lng>&radius=<radius>`.
4. Express checks its in-memory cache (10-minute TTL, keyed by lat/lng rounded to 4 decimals + radius), then queries **Overpass API** using sequential mirror fallback (`overpass.kumi.systems`, `overpass-api.de`, `maps.mail.ru`, 12s timeout each) for `nwr` elements tagged `amenity` in `restaurant|fast_food|cafe|food_court` within `radius` (default `1500m`, max `3000m`). Unnamed POIs are filtered out, fields are enriched (`nameLocal`, `address`, `phone`, `website`, `amenityType`, `distanceMeters`), and the array is returned.
5. Client renders Leaflet markers and a side panel (desktop right side / mobile bottom drawer) sorted by distance ascending. Clicking a marker or list item opens the detail view with **OpenRice search** and **Google Maps** links.
6. Adjusting the radius slider (`500–3000m`, step `100`) re-fetches `/api/restaurants/nearby` on release.

## Environment Setup

No API key is required. Optionally copy `.env.example` to `.env` in the repository root if you want to customize `PORT`:

```bash
cp .env.example .env
```

```env
PORT=3001
```

## Local Run Instructions

1. Install dependencies in root, client, and server:
   ```bash
   npm install
   npm --prefix client install
   npm --prefix server install
   ```
2. Start both the backend and frontend:
   ```bash
   npm run dev
   ```
3. Open the local Vite URL printed in the terminal (default `http://localhost:5173`).

## Available Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Starts both Express server and Vite dev server concurrently |
| `npm run dev:client` | Starts only the Vite React frontend |
| `npm run dev:server` | Starts only the Express backend with `node --watch` |
| `npm --prefix client run build` | Builds the frontend for production into `client/dist` |

## Known Limitations

- **No ratings, price levels, or menus:** OpenStreetMap does not standardize user ratings, price tiers, or menu data, so `rating` and `priceLevel` are `null`. Each detail view provides **OpenRice search** and **Google Maps** links for enrichment.
- **Sparse coverage in HK malls:** Community-mapped OSM POIs can be sparse inside multi-level Hong Kong shopping malls and office towers compared to street-level venues.
- **Public API rate limits & latency:**
  - Overpass API: ~10,000 requests/day fair-use guideline; public mirrors may take 5–15 seconds. The backend tries three mirrors sequentially with a 12s timeout each (`overpass.kumi.systems`, `overpass-api.de`, `maps.mail.ru`).
  - Nominatim: max 1 request/second policy.
  - Both services require a valid `User-Agent` header (`restaurant-map-app/1.0 (local-dev)` is sent by the Express proxy).
- **In-memory cache only:** Responses are cached in memory for 10 minutes (`TTL = 10 min`) and cleared on server restart.
- **No persistence:** Search history and favorites are not saved; refreshing the page resets state.

## Attribution

Data &copy; OpenStreetMap contributors, ODbL.
