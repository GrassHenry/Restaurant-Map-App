import { useEffect, useState } from 'react';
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

export default function App() {
  const [inputValue, setInputValue] = useState('');
  const [mapCenter, setMapCenter] = useState(null);
  const [restaurants, setRestaurants] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [hasSearched, setHasSearched] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = inputValue.trim();
    if (!trimmed) return;

    setLoading(true);
    setError('');
    setHasSearched(false);

    try {
      const geoRes = await fetch(`/api/geocode?q=${encodeURIComponent(trimmed)}`);
      const geoData = await geoRes.json();
      if (!geoRes.ok) {
        throw new Error(geoData.error || 'Failed to geocode location');
      }

      setMapCenter([geoData.lat, geoData.lng]);

      const nearbyRes = await fetch(
        `/api/restaurants/nearby?lat=${geoData.lat}&lng=${geoData.lng}&radius=${DEFAULT_RADIUS}`
      );
      const nearbyData = await nearbyRes.json();
      if (!nearbyRes.ok) {
        throw new Error(nearbyData.error || 'Failed to fetch nearby restaurants');
      }

      setRestaurants(Array.isArray(nearbyData) ? nearbyData : []);
      setHasSearched(true);
    } catch (err) {
      setRestaurants([]);
      setError(err.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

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
            {loading ? 'Searching...' : 'Search'}
          </button>
        </form>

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
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapViewUpdater center={mapCenter} zoom={SEARCH_ZOOM} />

        {restaurants
          .filter((r) => typeof r.lat === 'number' && typeof r.lng === 'number')
          .map((restaurant) => (
            <Marker key={restaurant.id} position={[restaurant.lat, restaurant.lng]}>
              <Popup>
                <div className="popup-content">
                  <strong>{restaurant.name}</strong>
                  {restaurant.rating !== null && <div>Rating: {restaurant.rating} ★</div>}
                  {restaurant.priceLevel && <div>Price: {restaurant.priceLevel}</div>}
                  {restaurant.cuisineTypes?.length > 0 && (
                    <div>Cuisine: {restaurant.cuisineTypes.join(', ')}</div>
                  )}
                </div>
              </Popup>
            </Marker>
          ))}
      </MapContainer>
    </div>
  );
}
