// Optional live smoke check. Calls only public Open-Meteo endpoints, never project credentials.
import assert from 'node:assert/strict';
import {parseForecast} from '../supabase/functions/_shared/weather.ts';
const geo=await fetch('https://geocoding-api.open-meteo.com/v1/search?name=Tokyo&count=1&language=zh&format=json',{signal:AbortSignal.timeout(12000)});
assert.ok(geo.ok,`Geocoding HTTP ${geo.status}`);
const {results}=await geo.json();assert.ok(results?.[0]?.timezone);
const place=results[0];
const url=new URL('https://api.open-meteo.com/v1/forecast');url.search=new URLSearchParams({latitude:String(place.latitude),longitude:String(place.longitude),timezone:place.timezone,forecast_days:'16',daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'}).toString();
const response=await fetch(url,{signal:AbortSignal.timeout(12000)});assert.ok(response.ok,`Forecast HTTP ${response.status}`);const days=parseForecast(await response.json());assert.ok(days.size>0);process.stdout.write(`Geocoding OK; forecast parsed: ${days.size} days.\n`);
