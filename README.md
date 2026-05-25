# weather

Current conditions + a 4-day forecast for your saved places. Optional (install
from the store), not a default app.

Unlike the rest of the suite (your-data-on-your-pod), weather is an
**external-data** app — the forecast comes from [Open-Meteo](https://open-meteo.com)
(free, **no API key**, CORS-enabled, so it works straight from the browser with
no secret to leak). The pod just holds **which places you care about**.

- **Add a city** (geocoded search) or **use your location** (Geolocation).
- Current temp + condition + humidity + wind, and a 4-day forecast per place.
- **°C / °F** toggle.
- Places are cached in `localStorage` and synced to
  `<pod>/private/weather/places.jsonld` when you're signed in.

## License

AGPL-3.0-only.
