// ==========================================================
// Konstanten
// ==========================================================
const LAT = 47.3769;       // Zürich
const LON = 8.5417;
const WINT_LAT = 47.4988;  // Winterthur
const WINT_LON = 8.7237;

const API = {
  cat: "https://api.thecatapi.com/v1/images/search",
  bitcoin: "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd,chf",
  weather: `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}` +
           `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&forecast_days=1&timezone=Europe/Zurich`,
  charging: "https://data.geo.admin.ch/ch.bfe.ladestellen-elektromobilitaet/data/oicp/ch.bfe.ladestellen-elektromobilitaet.json",
};

// ==========================================================
// Hilfsfunktionen
// ==========================================================
function showLoading($box) {
  $box.html('<div class="spinner-border text-primary" role="status"><span class="visually-hidden">Lädt…</span></div>');
}

function showError($box, message) {
  $box.empty().append($('<div class="text-danger">').text(message));
}

// ==========================================================
// a) Katzenbild
// ==========================================================
$("#cat-btn").on("click", function () {
  const $out = $("#cat-output");
  showLoading($out);

  $.getJSON(API.cat)
    .done(function (data) {
      $out.empty().append($("<img>").attr({ src: data[0].url, alt: "Zufällige Katze" }));
    })
    .fail(function () {
      showError($out, "Das Katzenbild konnte nicht geladen werden.");
    });
});

// ==========================================================
// b) Bitcoin-Preis
// ==========================================================
function formatMoney(value, currency) {
  return value.toLocaleString("de-CH", { style: "currency", currency: currency });
}

$("#bitcoin-btn").on("click", function () {
  const $out = $("#bitcoin-output");
  showLoading($out);

  $.getJSON(API.bitcoin)
    .done(function (data) {
      const price = data.bitcoin; // { usd: ..., chf: ... }
      $out.html(
        `<div>
           <div class="fs-2 fw-semibold">${formatMoney(price.usd, "USD")}</div>
           <div class="fs-2 fw-semibold">${formatMoney(price.chf, "CHF")}</div>
           <div class="small text-body-secondary mt-2">Preis für 1 BTC</div>
         </div>`
      );
    })
    .fail(function () {
      showError($out, "Der Bitcoin-Preis konnte nicht geladen werden (evtl. zu viele Anfragen, bitte kurz warten).");
    });
});

// ==========================================================
// c) Wetter
// ==========================================================
$("#weather-btn").on("click", function () {
  const $out = $("#weather-output");
  showLoading($out);

  $.getJSON(API.weather)
    .done(function (data) {
      const d = data.daily;
      const u = data.daily_units;
      $out.html(
        `<div>
           <div class="fs-5">Höchstwert: <strong>${d.temperature_2m_max[0]} ${u.temperature_2m_max}</strong></div>
           <div class="fs-5">Tiefstwert: <strong>${d.temperature_2m_min[0]} ${u.temperature_2m_min}</strong></div>
           <div class="fs-5">Niederschlag: <strong>${d.precipitation_sum[0]} ${u.precipitation_sum}</strong></div>
         </div>`
      );
    })
    .fail(function () {
      showError($out, "Die Wetterdaten konnten nicht geladen werden.");
    });
});

// ==========================================================
// d) Ladestationen
// ==========================================================
let stations = null; // Cache: die Datei ist gross, wir laden sie nur einmal

function loadStations() {
  if (stations) return $.Deferred().resolve(stations).promise();

  return $.getJSON(API.charging).then(function (data) {
    const unique = new Map(); // pro Station nur ein Eintrag

    data.EVSEData.forEach(function (operator) {
      (operator.EVSEDataRecord || []).forEach(function (rec) {
        const id = rec.ChargingStationId || rec.EvseID;
        const coords = rec.GeoCoordinates && rec.GeoCoordinates.Google;
        if (!coords || unique.has(id)) return;

        let [lat, lon] = coords.split(/[\s,]+/).map(Number);
        if (lat < 20) [lat, lon] = [lon, lat]; // Schweiz: lat ≈ 46-48, lon ≈ 6-10
        if (isNaN(lat) || isNaN(lon)) return;

        const a = rec.Address || {};
        const names = rec.ChargingStationNames;
        unique.set(id, {
          name: (names && names[0] && names[0].value) || "Ladestation",
          address: [
            [a.Street, a.HouseNum].filter(Boolean).join(" "),
            [a.PostalCode, a.City].filter(Boolean).join(" "),
          ].filter(Boolean).join(", "),
          lat: lat,
          lon: lon,
        });
      });
    });

    stations = Array.from(unique.values());
    return stations;
  });
}

// Luftlinie in km (Haversine-Formel)
function distanceKm(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const h = Math.sin(dLat / 2) ** 2 +
            Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

$("#charging-btn").on("click", function () {
  const $out = $("#charging-output");
  showLoading($out);

  loadStations()
    .done(function (list) {
      const nearest = list
        .map(function (s) { return { ...s, dist: distanceKm(WINT_LAT, WINT_LON, s.lat, s.lon) }; })
        .sort(function (a, b) { return a.dist - b.dist; })
        .slice(0, 5);

      const $list = $('<ul class="list-group w-100 text-start">');
      nearest.forEach(function (s) {
        $('<li class="list-group-item">')
          .append($('<div class="fw-semibold">').text(s.name))
          .append($('<div class="small text-body-secondary">').text(`${s.address} · ${s.dist.toFixed(1)} km`))
          .appendTo($list);
      });
      $out.empty().append($list);
    })
    .fail(function () {
      showError($out, "Die Ladestationen konnten nicht geladen werden.");
    });
});

// ==========================================================
// e) Karte (Leaflet)
// ==========================================================
let map = null;

$("#map-btn").on("click", function () {
  if (!map) {
    // Platzhalter ersetzen und Karte einmalig erstellen
    $("#map-output").empty().append('<div id="leaflet-map"></div>');
    map = L.map("leaflet-map");
    L.tileLayer(
      "https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg",
      { maxZoom: 18, attribution: "&copy; swisstopo" }
    ).addTo(map);
    L.marker([LAT, LON]).addTo(map).bindPopup("Zürich");
  }
  map.setView([LAT, LON], 14); // Ausschnitt auf Zürich zentrieren
});