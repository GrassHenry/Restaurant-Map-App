# Hong Kong Food Map

A local web app for discovering nearby restaurants in Hong Kong. Enter a Hong Kong location to view nearby restaurants on an interactive Leaflet/OpenStreetMap map, browse them sorted by rating, inspect details and opening hours, and adjust the search radius.

## Architecture

### Folder Layout

```text
Food-Map/
├── .env.example          # Environment variable template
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
                                          Google Geocoding     Google Places
                                          API (region=hk)      API (New)
                                                               searchNearby
```

`GOOGLE_PLACES_API_KEY` is read exclusively by the Express server and is never exposed to the browser bundle.

## Data Flow

1. User enters a Hong Kong location (e.g. `Causeway Bay`) and submits the search form.
2. Client calls `GET /api/geocode?q=<query>`. Express proxies Google Geocoding API (`region=hk`) and returns `{ lat, lng, formattedAddress }`.
3. Map centers on the geocoded coordinates and client calls `GET /api/restaurants/nearby?lat=<lat>&lng=<lng>&radius=<radius>`.
4. Express proxies Google Places API (New) `places:searchNearby` (`includedTypes: ["restaurant"]`, `maxResultCount: 20`, radius default `1500m`, max `3000m`), normalizes the response, and returns an array of `{ id, name, lat, lng, rating, priceLevel, cuisineTypes, openingHours, vicinity }`.
5. Client renders Leaflet markers and a side panel (desktop right side / mobile bottom drawer) sorted by rating descending. Clicking a marker or list item opens the detail view with an "Open in Google Maps" link.
6. Adjusting the radius slider (`500–3000m`, step `100`) re-fetches `/api/restaurants/nearby` on release.

## Environment Setup

Copy `.env.example` to `.env` in the **repository root** (`Food-Map/.env`):

```bash
cp .env.example .env
```

Set your key in `.env`:

```env
GOOGLE_PLACES_API_KEY=your_api_key_here
PORT=3001
```

`server/index.js` loads `.env` from the repository root (`path.resolve(__dirname, '../.env')`). Ensure both **Places API (New)** and **Geocoding API** are enabled for the key in Google Cloud Console.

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

- **Google Places pricing / free tier:** API calls are billed by Google Cloud beyond the free tier/monthly credit. This app requests up to 20 results per nearby search and does not cache responses.
- **No menu data:** Google Places API (New) `searchNearby` does not provide restaurant menus or dish-level pricing.
- **Hong Kong coverage caveats:** Geocoding and place attributes (ratings, price levels, cuisine types, opening hours) depend on Google's data completeness in Hong Kong; some local eateries may be missing or have incomplete hours/price tags.
- **No persistence:** Search history, favorites, and reviews are not saved; refreshing the page resets state.
