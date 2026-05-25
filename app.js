// weather — current conditions + a 4-day forecast for your saved places, via
// Open-Meteo (free, no API key, CORS-enabled — so it works straight from the
// browser, no secret to leak). The pod holds *which places you care about*;
// the forecast is fetched live. Places are cached in localStorage and synced to
// /private/weather/places.jsonld when you're signed in.

const appEl = document.getElementById('app')
const CONFIG = new URL('../../../private/weather/places.jsonld', location.href)
const authFetch = (url, opts) => ((window.xlogin && window.xlogin.authFetch) || fetch)(url, opts)
const loggedIn = () => !!(window.xlogin && window.xlogin.id)
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

let CFG = { places: [], unit: 'celsius' }
const LS = 'weather.cfg.v1'
// Inbound geo intent (e.g. a pin shared from maps) → add it as a place, once.
let PENDING_GEO = (() => { const i = window.intent && window.intent.receive && window.intent.receive(); if (i && i.type === 'geo') { const g = i.value.split(',').map(Number); if (g.length === 2 && !isNaN(g[0])) return { name: 'Shared location', lat: g[0], lon: g[1] } } return null })()

function loadLocal() { try { const d = JSON.parse(localStorage.getItem(LS) || 'null'); if (d && Array.isArray(d.places)) CFG = { places: d.places, unit: d.unit || 'celsius' } } catch { /* none */ } }
async function loadPod() { try { const r = await authFetch(CONFIG, { headers: { Accept: 'application/ld+json' } }); if (r.ok) { const d = await r.json(); if (Array.isArray(d.places)) CFG = { places: d.places, unit: d.unit || CFG.unit } } } catch { /* none */ } }
async function save() {
  try { localStorage.setItem(LS, JSON.stringify(CFG)) } catch { /* private mode */ }
  if (!loggedIn()) return
  const body = JSON.stringify({ '@context': { schema: 'https://schema.org/' }, '@id': '#this', places: CFG.places, unit: CFG.unit }, null, 2)
  const put = () => authFetch(CONFIG, { method: 'PUT', headers: { 'Content-Type': 'application/ld+json' }, body })
  let r = await put()
  if (!r.ok && (r.status === 404 || r.status === 409)) { await authFetch(new URL('../../../private/weather/', location.href), { method: 'PUT', headers: { 'Content-Type': 'text/turtle' }, body: '' }).catch(() => {}); await put() }
}

// --- Open-Meteo ---
async function geocode(q) {
  try {
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6`)
    if (!r.ok) return []
    return ((await r.json()).results || []).map((x) => ({ name: [x.name, x.admin1, x.country_code].filter(Boolean).join(', '), lat: x.latitude, lon: x.longitude }))
  } catch { return [] }
}
async function fetchWeather(p) {
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m&daily=weather_code,temperature_2m_max,temperature_2m_min&forecast_days=4&timezone=auto&temperature_unit=${CFG.unit}`
  const r = await fetch(u); if (!r.ok) throw new Error('weather ' + r.status); return r.json()
}
function wmo(c) {
  if (c === 0) return { e: '☀️', t: 'Clear' }
  if (c <= 2) return { e: '🌤️', t: 'Partly cloudy' }
  if (c === 3) return { e: '☁️', t: 'Overcast' }
  if (c <= 48) return { e: '🌫️', t: 'Fog' }
  if (c <= 57) return { e: '🌦️', t: 'Drizzle' }
  if (c <= 67) return { e: '🌧️', t: 'Rain' }
  if (c <= 77) return { e: '🌨️', t: 'Snow' }
  if (c <= 82) return { e: '🌦️', t: 'Showers' }
  if (c <= 86) return { e: '🌨️', t: 'Snow showers' }
  return { e: '⛈️', t: 'Thunderstorm' }
}
const deg = (n) => Math.round(n) + '°'
const dayName = (iso) => new Date(iso + 'T00:00').toLocaleDateString(undefined, { weekday: 'short' })

function toast(msg) { let t = document.querySelector('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t) } t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2000) }

async function render() {
  loadLocal()
  if (loggedIn()) await loadPod()
  if (PENDING_GEO) { CFG.places.push(PENDING_GEO); PENDING_GEO = null; await save() }
  document.getElementById('unit').textContent = CFG.unit === 'celsius' ? '°C' : '°F'
  appEl.innerHTML = `
    <div class="add card">
      <input class="q" placeholder="Add a city…">
      <button class="loc ghost" title="Use my location">📍</button>
    </div>
    <div class="results" hidden></div>
    <div class="places"></div>
    ${loggedIn() ? '' : '<p class="hint muted">Saved on this device. Sign in to sync your places across devices.</p>'}`

  const q = appEl.querySelector('.q'); const results = appEl.querySelector('.results')
  let tmr = null
  q.oninput = () => {
    clearTimeout(tmr); const v = q.value.trim()
    if (v.length < 2) { results.hidden = true; return }
    tmr = setTimeout(async () => {
      const hits = await geocode(v)
      results.hidden = false
      results.innerHTML = hits.length ? hits.map((h, i) => `<button class="res" data-i="${i}">${esc(h.name)}</button>`).join('') : '<div class="muted" style="padding:8px 12px">No matches</div>'
      results.querySelectorAll('.res').forEach((b) => { b.onclick = async () => { const h = hits[+b.dataset.i]; CFG.places.push(h); q.value = ''; results.hidden = true; await save(); render() } })
    }, 350)
  }
  appEl.querySelector('.loc').onclick = () => {
    if (!navigator.geolocation) { toast('No geolocation'); return }
    navigator.geolocation.getCurrentPosition(async (pos) => {
      CFG.places.push({ name: 'Current location', lat: +pos.coords.latitude.toFixed(3), lon: +pos.coords.longitude.toFixed(3) }); await save(); render()
    }, () => toast('Location denied'))
  }

  const places = appEl.querySelector('.places')
  if (!CFG.places.length) { places.innerHTML = '<p class="muted">Add a city or use your location.</p>'; return }
  CFG.places.forEach((p, idx) => {
    const card = document.createElement('div'); card.className = 'card place'
    card.innerHTML = `<div class="p-head"><span class="p-name">${esc(p.name)}</span><button class="p-x ghost" title="Remove">×</button></div><div class="p-body"><span class="muted">Loading…</span></div>`
    card.querySelector('.p-x').onclick = async () => { CFG.places.splice(idx, 1); await save(); render() }
    places.appendChild(card)
    fetchWeather(p).then((w) => {
      const cur = w.current, d = w.daily, cw = wmo(cur.weather_code)
      card.querySelector('.p-body').innerHTML = `
        <div class="now"><span class="big">${cw.e} ${deg(cur.temperature_2m)}</span><span class="cond">${cw.t} · 💧${cur.relative_humidity_2m}% · 🌬️${Math.round(cur.wind_speed_10m)}</span></div>
        <div class="days">${d.time.map((t, i) => `<div class="day"><span>${dayName(t)}</span><span class="de">${wmo(d.weather_code[i]).e}</span><span class="dt">${deg(d.temperature_2m_max[i])}<small>${deg(d.temperature_2m_min[i])}</small></span></div>`).join('')}</div>`
    }).catch(() => { card.querySelector('.p-body').innerHTML = '<span class="muted">Couldn\'t load weather.</span>' })
  })
}

document.getElementById('unit').onclick = async () => { CFG.unit = CFG.unit === 'celsius' ? 'fahrenheit' : 'celsius'; await save(); render() }
render()
document.addEventListener('xlogin', render)
document.addEventListener('xlogout', render)
