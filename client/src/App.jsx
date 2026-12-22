import { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

const HK_CENTER = [22.3193, 114.1694];
const DEFAULT_ZOOM = 11;
const SEARCH_ZOOM = 15;
const DEFAULT_RADIUS = 1500;

function MapViewUpdater({ center, zoom }) {
  const map = useMap();
  useEffect(() => {
    if (center) {
      map.setView(center, zoom);
    }
  }, [map, center, zoom]);
  return null;
}

function formatDistance(meters) {
  if (typeof meters !== 'number' || !Number.isFinite(meters)) return null;
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
  return `${meters} m`;
}

export default function App() {
  const [inputValue, setInputValue] = useState('');
  const [searchCenter, setSearchCenter] = useState(null);
  const [radius, setRadius] = useState(DEFAULT_RADIUS);
  const [restaurants, setRestaurants] = useState([]);
  const [selectedRestaurant, setSelectedRestaurant] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [hasSearched, setHasSearched] = useState(false);

  const sortedRestaurants = useMemo(() => {
    return [...restaurants].sort(
      (a, b) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity)
    );
  }, [restaurants]);

  const fetchNearby = async (lat, lng, targetRadius) => {
    setLoading(true);
    setError('');
    setHasSearched(false);

    try {
      const nearbyRes = await fetch(
        `/api/restaurants/nearby?lat=${lat}&lng=${lng}&radius=${targetRadius}`
      );
      const nearbyData = await nearbyRes.json();
      if (!nearbyRes.ok) {
        throw new Error(nearbyData.error || 'Failed to fetch nearby restaurants');
      }

      const list = Array.isArray(nearbyData) ? nearbyData : [];
      setRestaurants(list);
      setSelectedRestaurant((prev) =>
        prev ? list.find((r) => r.id === prev.id) ?? null : null
      );
      setHasSearched(true);
    } catch (err) {
      setRestaurants([]);
      setSelectedRestaurant(null);
      setError(err.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = inputValue.trim();
    if (!trimmed) return;

    setLoading(true);
    setError('');
    setHasSearched(false);
    setSelectedRestaurant(null);

    try {
      const geoRes = await fetch(`/api/geocode?q=${encodeURIComponent(trimmed)}`);
      const geoData = await geoRes.json();
      if (!geoRes.ok) {
        throw new Error(geoData.error || 'Failed to geocode location');
      }

      const nextCenter = [geoData.lat, geoData.lng];
      setSearchCenter(nextCenter);
      await fetchNearby(geoData.lat, geoData.lng, radius);
    } catch (err) {
      setRestaurants([]);
      setError(err.message || 'Something went wrong');
      setLoading(false);
    }
  };

  const handleRadiusCommit = () => {
    if (searchCenter) {
      fetchNearby(searchCenter[0], searchCenter[1], radius);
    }
  };

  const showPanel = hasSearched || loading || Boolean(selectedRestaurant);

  return (
    <div className="app">
      <div className="search-wrapper">
        <form className="search-bar" onSubmit={handleSubmit} aria-label="Search Hong Kong location">
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder="Search Hong Kong location (e.g. Causeway Bay)"
            aria-label="Location"
            disabled={loading}
          />
          <button type="submit" disabled={loading}>
            {loading ? 'Searching…' : 'Search'}
          </button>
        </form>

        <div className="radius-control">
          <label htmlFor="radius-slider">
            Radius: <strong>{radius} m</strong>
          </label>
          <input
            id="radius-slider"
            type="range"
            min={500}
            max={3000}
            step={100}
            value={radius}
            onChange={(e) => setRadius(Number(e.target.value))}
            onMouseUp={handleRadiusCommit}
            onTouchEnd={handleRadiusCommit}
            onKeyUp={handleRadiusCommit}
            disabled={loading}
          />
        </div>

        {loading && (
          <div className="status-banner status-empty" role="status">
            Searching (may take 5–15s on public OSM servers)…
          </div>
        )}

        {error && (
          <div className="status-banner status-error" role="alert">
            {error}
          </div>
        )}

        {!loading && !error && hasSearched && restaurants.length === 0 && (
          <div className="status-banner status-empty" role="status">
            No restaurants found nearby
          </div>
        )}
      </div>

      <MapContainer center={HK_CENTER} zoom={DEFAULT_ZOOM} className="map-container">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, ODbL'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapViewUpdater center={searchCenter} zoom={SEARCH_ZOOM} />

        {sortedRestaurants
          .filter((r) => typeof r.lat === 'number' && typeof r.lng === 'number')
          .map((restaurant) => (
            <Marker
              key={restaurant.id}
              position={[restaurant.lat, restaurant.lng]}
              eventHandlers={{
                click: () => setSelectedRestaurant(restaurant),
              }}
            >
              <Popup>
                <div className="popup-content">
                  <strong>{restaurant.name}</strong>
                  {restaurant.nameLocal && (
                    <div className="name-local">{restaurant.nameLocal}</div>
                  )}
                  {formatDistance(restaurant.distanceMeters) && (
                    <div>Distance: {formatDistance(restaurant.distanceMeters)}</div>
                  )}
                  {restaurant.cuisineTypes?.length > 0 && (
                    <div>Cuisine: {restaurant.cuisineTypes.join(', ')}</div>
                  )}
                  {restaurant.address && <div>{restaurant.address}</div>}
                </div>
              </Popup>
            </Marker>
          ))}
      </MapContainer>

      {showPanel && (
        <aside className="side-panel" aria-label="Nearby restaurants">
          {selectedRestaurant ? (
            <div className="detail-view">
              <button
                type="button"
                className="back-button"
                onClick={() => setSelectedRestaurant(null)}
              >
                ← Back to list
              </button>
              <div>
                <h2>{selectedRestaurant.name}</h2>
                {selectedRestaurant.nameLocal && (
                  <p className="name-local">{selectedRestaurant.nameLocal}</p>
                )}
              </div>
              {selectedRestaurant.address && (
                <p className="detail-vicinity">{selectedRestaurant.address}</p>
              )}
              {formatDistance(selectedRestaurant.distanceMeters) && (
                <p className="detail-meta">
                  <span>Distance: {formatDistance(selectedRestaurant.distanceMeters)}</span>
                </p>
              )}
              {selectedRestaurant.cuisineTypes?.length > 0 && (
                <p className="detail-cuisine">
                  <strong>Cuisine:</strong> {selectedRestaurant.cuisineTypes.join(', ')}
                </p>
              )}
              {selectedRestaurant.openingHours && (
                <div className="detail-hours">
                  <p>
                    <strong>Hours:</strong> {selectedRestaurant.openingHours}
                  </p>
                </div>
              )}
              {selectedRestaurant.phone && (
                <p className="detail-contact">
                  <strong>Phone:</strong>{' '}
                  <a href={`tel:${selectedRestaurant.phone}`}>{selectedRestaurant.phone}</a>
                </p>
              )}
              {selectedRestaurant.website && (
                <p className="detail-contact">
                  <strong>Website:</strong>{' '}
                  <a
                    href={selectedRestaurant.website}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {selectedRestaurant.website}
                  </a>
                </p>
              )}
              <div className="external-links">
                <a
                  className="maps-link"
                  href={`https://www.openrice.com/zh/hongkong/r-search?what=${encodeURIComponent(selectedRestaurant.name)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  OpenRice search
                </a>
                <a
                  className="maps-link secondary-link"
                  href={`https://www.google.com/maps/search/?api=1&query=${selectedRestaurant.lat},${selectedRestaurant.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Google Maps
                </a>
              </div>
            </div>
          ) : (
            <div className="list-view">
              <h2>Nearby Places ({sortedRestaurants.length})</h2>
              {loading ? (
                <p className="panel-message">Searching (may take 5–15s on public OSM servers)…</p>
              ) : sortedRestaurants.length === 0 ? (
                <p className="panel-message">No restaurants found nearby</p>
              ) : (
                <ul className="restaurant-list">
                  {sortedRestaurants.map((restaurant) => (
                    <li key={restaurant.id}>
                      <button
                        type="button"
                        className="restaurant-item"
                        onClick={() => setSelectedRestaurant(restaurant)}
                      >
                        <div className="item-header">
                          <strong>{restaurant.name}</strong>
                          {formatDistance(restaurant.distanceMeters) && (
                            <span className="item-distance">
                              {formatDistance(restaurant.distanceMeters)}
                            </span>
                          )}
                        </div>
                        {restaurant.cuisineTypes?.length > 0 && (
                          <div className="item-meta">
                            <span>{restaurant.cuisineTypes.join(', ')}</span>
                          </div>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
