import { useState } from 'react';
import L from 'leaflet';
import { MapContainer, TileLayer } from 'react-leaflet';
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

export default function App() {
  const [inputValue, setInputValue] = useState('');
  const [query, setQuery] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    setQuery(inputValue.trim());
  };

  return (
    <div className="app">
      <form className="search-bar" onSubmit={handleSubmit} aria-label="Search Hong Kong location">
        <input
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          placeholder="Search Hong Kong location (e.g. Causeway Bay)"
          aria-label="Location"
        />
        <button type="submit">Search</button>
      </form>

      <MapContainer
        center={HK_CENTER}
        zoom={DEFAULT_ZOOM}
        className="map-container"
        data-query={query}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
      </MapContainer>
    </div>
  );
}
