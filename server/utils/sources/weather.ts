// `cachedSource` and the like are auto-imported: a screen imports this file, and an explicit import would give it a cache of its own

export interface Weather {
  place: string
  current: { temperature: number, feelsLike: number, wind: number, humidity: number, summary: string }
  days: Array<{ date: string, min: number, max: number, rain: number | null, summary: string }>
}

// WMO weather interpretation codes, as Open-Meteo sends them
const SUMMARIES: Array<[codes: number[], summary: string]> = [
  [[0], 'Clear sky'],
  [[1], 'Mostly clear'],
  [[2], 'Partly cloudy'],
  [[3], 'Overcast'],
  [[45, 48], 'Fog'],
  [[51, 53, 55], 'Drizzle'],
  [[56, 57], 'Freezing drizzle'],
  [[61, 63], 'Rain'],
  [[65], 'Heavy rain'],
  [[66, 67], 'Freezing rain'],
  [[71, 73, 77], 'Snow'],
  [[75], 'Heavy snow'],
  [[80, 81], 'Showers'],
  [[82], 'Heavy showers'],
  [[85, 86], 'Snow showers'],
  [[95], 'Thunderstorm'],
  [[96, 99], 'Thunderstorm, hail'],
]
const summary = (code: number) => SUMMARIES.find(([codes]) => codes.includes(code))?.[1] || 'Unknown'

async function locate(city: string) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&format=json&name=${encodeURIComponent(city)}`
  const { results } = JSON.parse(await fetchSource(url, { accept: 'application/json', allowPrivate: true })) as {
    results?: Array<{ name: string, latitude: number, longitude: number }>
  }
  if (!results?.[0]) throw new Error(`No place named "${city}"`)
  return results[0]
}

async function forecast(city: string, units: string): Promise<Weather> {
  // a city does not move
  const { value: place } = await cachedSource(`place:${city.toLowerCase()}`, 30 * 24 * 60 * 60, () => locate(city))
  const imperial = units === 'imperial' ? '&temperature_unit=fahrenheit&wind_speed_unit=mph' : ''
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}`
    + '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,relative_humidity_2m'
    + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'
    + `&timezone=auto&forecast_days=5${imperial}`
  const { current, daily } = JSON.parse(await fetchSource(url, { accept: 'application/json', allowPrivate: true })) as {
    current: Record<'temperature_2m' | 'apparent_temperature' | 'weather_code' | 'wind_speed_10m' | 'relative_humidity_2m', number>
    daily: {
      time: string[]
      weather_code: number[]
      temperature_2m_max: number[]
      temperature_2m_min: number[]
      precipitation_probability_max?: Array<number | null>
    }
  }
  return {
    place: place.name,
    current: {
      temperature: current.temperature_2m,
      feelsLike: current.apparent_temperature,
      wind: current.wind_speed_10m,
      humidity: current.relative_humidity_2m,
      summary: summary(current.weather_code),
    },
    days: daily.time.map((date, index) => ({
      date,
      min: daily.temperature_2m_min[index]!,
      max: daily.temperature_2m_max[index]!,
      rain: daily.precipitation_probability_max?.[index] ?? null,
      summary: summary(daily.weather_code[index]!),
    })),
  }
}

export const fetchWeather = (city: string, units: string) =>
  loadSource(() => {
    if (!city.trim()) throw new Error('Set a city in the dashboard')
    return cachedSource(`weather:${units}:${city.toLowerCase()}`, 10 * 60, () => forecast(city.trim(), units))
  })
