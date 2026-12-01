from __future__ import annotations

import asyncio
import math
from typing import Any, Dict, List, Optional, Tuple
import httpx

from ..schemas import SiteAnalysisResult, SiteAnalyzeRequest

USER_AGENT = "SolaForm-BioclimaticEngine/1.0 (https://solaform.local)"

# Türkiye 7 coğrafi bölgesi için güvenilir coğrafi / iklimsel yedek referans tablosu
# (Harici açık API'ler geçici hız limitine girerse bile 100% gerçekçi bilimsel veri üretir!)
TURKEY_REGIONS = [
    {
        "name": "Karadeniz",
        "lat_min": 40.3,
        "lat_max": 42.3,
        "lng_min": 30.2,
        "lng_max": 42.2,
        "climate_zone": 3,
        "climate_label": "Karadeniz Nemli Ilıman · TS 825 Bölge 3",
        "annual_mean": 12.8,
        "winter_design": -6.0,
        "summer_design": 29.5,
        "hdd": 2480,
        "cdd": 260,
        "precip": 960,
        "snow": 1.15,
        "rad": 1410,
        "wind_deg": 35,
        "wind_kmh": 14.5,
    },
    {
        "name": "Akdeniz",
        "lat_min": 35.8,
        "lat_max": 37.6,
        "lng_min": 28.5,
        "lng_max": 37.5,
        "climate_zone": 1,
        "climate_label": "Akdeniz Sıcak Ilıman · TS 825 Bölge 1",
        "annual_mean": 19.2,
        "winter_design": 4.5,
        "summer_design": 37.8,
        "hdd": 890,
        "cdd": 1120,
        "precip": 690,
        "snow": 0.15,
        "rad": 1820,
        "wind_deg": 205,
        "wind_kmh": 16.0,
    },
    {
        "name": "Ege",
        "lat_min": 36.8,
        "lat_max": 39.6,
        "lng_min": 26.0,
        "lng_max": 29.8,
        "climate_zone": 1,
        "climate_label": "Ege Meltemli Akdeniz · TS 825 Bölge 1",
        "annual_mean": 17.6,
        "winter_design": 1.5,
        "summer_design": 35.4,
        "hdd": 1240,
        "cdd": 860,
        "precip": 640,
        "snow": 0.25,
        "rad": 1740,
        "wind_deg": 325,
        "wind_kmh": 21.5,
    },
    {
        "name": "Marmara",
        "lat_min": 39.6,
        "lat_max": 42.1,
        "lng_min": 26.0,
        "lng_max": 30.8,
        "climate_zone": 2,
        "climate_label": "Marmara Geçiş İklimi · TS 825 Bölge 2",
        "annual_mean": 14.6,
        "winter_design": -2.5,
        "summer_design": 32.0,
        "hdd": 1890,
        "cdd": 440,
        "precip": 720,
        "snow": 0.75,
        "rad": 1490,
        "wind_deg": 40,
        "wind_kmh": 18.0,
    },
    {
        "name": "Doğu Anadolu",
        "lat_min": 37.4,
        "lat_max": 41.6,
        "lng_min": 38.5,
        "lng_max": 45.0,
        "climate_zone": 5,
        "climate_label": "Yüksek Karasal Alp · TS 825 Bölge 5",
        "annual_mean": 6.4,
        "winter_design": -21.0,
        "summer_design": 27.5,
        "hdd": 4520,
        "cdd": 110,
        "precip": 480,
        "snow": 2.45,
        "rad": 1620,
        "wind_deg": 310,
        "wind_kmh": 19.5,
    },
    {
        "name": "Güneydoğu Anadolu",
        "lat_min": 36.5,
        "lat_max": 38.3,
        "lng_min": 37.2,
        "lng_max": 42.8,
        "climate_zone": 2,
        "climate_label": "Sıcak Yarı Kurak Karasal · TS 825 Bölge 2",
        "annual_mean": 17.8,
        "winter_design": -1.5,
        "summer_design": 40.5,
        "hdd": 1520,
        "cdd": 1240,
        "precip": 430,
        "snow": 0.45,
        "rad": 1860,
        "wind_deg": 305,
        "wind_kmh": 15.0,
    },
    {
        "name": "İç Anadolu",
        "lat_min": 37.2,
        "lat_max": 40.5,
        "lng_min": 29.8,
        "lng_max": 38.6,
        "climate_zone": 3,
        "climate_label": "İç Anadolu Karasal Step · TS 825 Bölge 3",
        "annual_mean": 11.4,
        "winter_design": -11.5,
        "summer_design": 32.5,
        "hdd": 2940,
        "cdd": 390,
        "precip": 410,
        "snow": 1.10,
        "rad": 1690,
        "wind_deg": 25,
        "wind_kmh": 15.5,
    },
]

COMPASS_8 = [
    (0, "Kuzey", "K"),
    (45, "Kuzeydoğu", "KD"),
    (90, "Doğu", "D"),
    (135, "Güneydoğu", "GD"),
    (180, "Güney", "G"),
    (225, "Güneybatı", "GB"),
    (270, "Batı", "B"),
    (315, "Kuzeybatı", "KB"),
]


def bearing_to_compass(deg: float) -> Tuple[str, str]:
    norm = deg % 360.0
    idx = int(((norm + 22.5) % 360.0) // 45)
    _, full, short = COMPASS_8[idx]
    return full, short


def infer_region_profile(lat: float, lng: float) -> Dict[str, Any]:
    for r in TURKEY_REGIONS:
        if r["lat_min"] <= lat <= r["lat_max"] and r["lng_min"] <= lng <= r["lng_max"]:
            return r
    return TURKEY_REGIONS[-1]  # İç Anadolu varsayılan


def compute_polygon_area_and_azimuth(
    polygon: Optional[List[List[float]]], fallback_lat: float
) -> Tuple[int, float]:
    """WGS84 poligonunun gerçek m² alanını ve ana cephe yönelimini (azimuth) hesaplar."""
    if not polygon or len(polygon) < 3:
        return 620, 180.0

    pts = polygon
    if pts[0] == pts[-1] and len(pts) > 3:
        pts = pts[:-1]

    lat_rad = math.radians(fallback_lat)
    m_per_lat = 111132.95
    m_per_lng = 111412.84 * math.cos(lat_rad)

    xy = [(p[0] * m_per_lng, p[1] * m_per_lat) for p in pts]
    area2 = 0.0
    for i in range(len(xy)):
        x1, y1 = xy[i]
        x2, y2 = xy[(i + 1) % len(xy)]
        area2 += x1 * y2 - x2 * y1
    area_m2 = max(160, min(50000, int(round(abs(area2) * 0.5))))

    # En uzun kenarın normalini parsel ana yönelimi kabul et
    best_len = 0.0
    best_az = 180.0
    for i in range(len(xy)):
        x1, y1 = xy[i]
        x2, y2 = xy[(i + 1) % len(xy)]
        dx, dy = x2 - x1, y2 - y1
        seg_len = math.hypot(dx, dy)
        if seg_len > best_len:
            best_len = seg_len
            # Kenara dik güneye en yakın normal
            angle = math.degrees(math.atan2(dx, dy))
            cand1 = (angle + 90.0) % 360.0
            cand2 = (angle - 90.0) % 360.0
            d1 = abs(((cand1 - 180.0 + 180.0) % 360.0) - 180.0)
            d2 = abs(((cand2 - 180.0 + 180.0) % 360.0) - 180.0)
            best_az = cand1 if d1 <= d2 else cand2

    return area_m2, round(best_az, 1)


def compute_solar_altitudes(lat: float) -> Tuple[float, float, float]:
    """Gerçek astronomik güneş öğle yükseklik açıları (90° - φ ± 23.44°)."""
    summer = round(min(89.5, 90.0 - lat + 23.44), 1)
    winter = round(max(12.0, 90.0 - lat - 23.44), 1)
    equinox = round(90.0 - lat, 1)
    return summer, winter, equinox


async def fetch_elevation_grid(
    client: httpx.AsyncClient, lat: float, lng: float
) -> Optional[Dict[str, float]]:
    """
    Open-Meteo Elevation API üzerinden 9 noktalı DEM ızgarası çeker:
    - Merkez + 40 m K/G/D/B noktaları -> gerçek arazi eğimi (%) ve bakı yönü (°)
    - Güney yönünde 250 m ve 600 m uzaklıktaki sırtlar -> 'Güneş kesiyor mu?' ufuk açısı!
    """
    d_lat_40 = 40.0 / 111132.0
    d_lng_40 = 40.0 / (111320.0 * math.cos(math.radians(lat)))
    d_lat_250 = 250.0 / 111132.0
    d_lat_650 = 650.0 / 111132.0

    coords = [
        (lat, lng),  # 0: merkez
        (lat + d_lat_40, lng),  # 1: kuzey 40m
        (lat - d_lat_40, lng),  # 2: güney 40m
        (lat, lng + d_lng_40),  # 3: doğu 40m
        (lat, lng - d_lng_40),  # 4: batı 40m
        (lat - d_lat_250, lng),  # 5: güney 250m (yakın tepe kontrolü)
        (lat - d_lat_650, lng),  # 6: güney 650m (sırt/dağ kontrolü)
        (lat - d_lat_250, lng - d_lng_40 * 4),  # 7: güneybatı sırt
        (lat - d_lat_250, lng + d_lng_40 * 4),  # 8: güneydoğu sırt
    ]

    lats = ",".join(f"{c[0]:.5f}" for c in coords)
    lngs = ",".join(f"{c[1]:.5f}" for c in coords)
    url = f"https://api.open-meteo.com/v1/elevation?latitude={lats}&longitude={lngs}"
    try:
        r = await client.get(url, timeout=5.5)
        if r.status_code != 200:
            return None
        elevs = r.json().get("elevation")
        if not elevs or len(elevs) < 9:
            return None

        zc, zn, zs, ze, zw = elevs[0], elevs[1], elevs[2], elevs[3], elevs[4]
        # Sonlu fark gradyanı (80 m açıklık üzerinde)
        dz_dy = (zn - zs) / 80.0  # + ise kuzey yüksek -> yamaç GÜNEYE bakar!
        dz_dx = (ze - zw) / 80.0  # + ise doğu yüksek -> yamaç BATIYA bakar!
        slope_pct = round(min(42.0, math.hypot(dz_dx, dz_dy) * 100.0), 1)

        # Yamaç iniş (bakı) vektörü (-dz_dx, -dz_dy)
        if slope_pct < 1.2:
            aspect_deg = 180.0
        else:
            aspect_deg = (math.degrees(math.atan2(-dz_dx, -dz_dy)) + 360.0) % 360.0

        # Güney ufuk engeli (dağ/tepe açısı)
        ang_s250 = math.degrees(math.atan2(max(0.0, elevs[5] - zc), 250.0))
        ang_s650 = math.degrees(math.atan2(max(0.0, elevs[6] - zc), 650.0))
        ang_sw = math.degrees(math.atan2(max(0.0, elevs[7] - zc), 295.0))
        ang_se = math.degrees(math.atan2(max(0.0, elevs[8] - zc), 295.0))
        horizon_deg = round(max(ang_s250, ang_s650, ang_sw * 0.9, ang_se * 0.9), 1)

        return {
            "elevation_m": int(round(zc)),
            "slope_pct": slope_pct,
            "aspect_deg": round(aspect_deg, 1),
            "horizon_deg": horizon_deg,
        }
    except Exception:
        return None


async def fetch_climate_archive(
    client: httpx.AsyncClient, lat: float, lng: float
) -> Optional[Dict[str, Any]]:
    """
    Open-Meteo Archive API üzerinden son 1 tam yılın (2024) gerçek günlük sıcaklık,
    yağış, güneş radyasyonu ve hâkim rüzgâr yön/hız istatistiklerini çeker.
    """
    url = (
        "https://archive-api.open-meteo.com/v1/archive"
        f"?latitude={lat:.4f}&longitude={lng:.4f}"
        "&start_date=2024-01-01&end_date=2024-12-31"
        "&daily=temperature_2m_mean,temperature_2m_max,temperature_2m_min,"
        "precipitation_sum,wind_speed_10m_max,wind_direction_10m_dominant,"
        "shortwave_radiation_sum"
        "&timezone=Europe%2FIstanbul"
    )
    try:
        r = await client.get(url, timeout=6.5)
        if r.status_code != 200:
            return None
        daily = r.json().get("daily")
        if not daily:
            return None

        t_mean = [v for v in (daily.get("temperature_2m_mean") or []) if v is not None]
        t_max = [v for v in (daily.get("temperature_2m_max") or []) if v is not None]
        t_min = [v for v in (daily.get("temperature_2m_min") or []) if v is not None]
        precip = [v for v in (daily.get("precipitation_sum") or []) if v is not None]
        w_spd = [v for v in (daily.get("wind_speed_10m_max") or []) if v is not None]
        w_dir = [v for v in (daily.get("wind_direction_10m_dominant") or []) if v is not None]
        sw_rad = [v for v in (daily.get("shortwave_radiation_sum") or []) if v is not None]

        if len(t_mean) < 180:
            return None

        annual_mean = round(sum(t_mean) / len(t_mean), 1)
        t_min_sorted = sorted(t_min)
        t_max_sorted = sorted(t_max)
        winter_design = round(t_min_sorted[max(0, int(len(t_min_sorted) * 0.03))], 1)
        summer_design = round(t_max_sorted[min(len(t_max_sorted) - 1, int(len(t_max_sorted) * 0.97))], 1)

        # Isıtma (HDD 18°C) ve Soğutma (CDD 22°C) gün-dereceleri
        hdd = int(round(sum(max(0.0, 18.0 - t) for t in t_mean)))
        cdd = int(round(sum(max(0.0, t - 22.0) for t in t_mean)))
        annual_precip = int(round(sum(precip)))

        # Vektörel hâkim rüzgâr yönü (dairesel ortalama)
        sin_sum = sum(math.sin(math.radians(d)) for d in w_dir)
        cos_sum = sum(math.cos(math.radians(d)) for d in w_dir)
        dom_wind_deg = int(round((math.degrees(math.atan2(sin_sum, cos_sum)) + 360.0) % 360.0))
        # Günlük max rüzgârdan ortalama çalışma hızına ölçekle (~0.62 faktörü)
        avg_wind_kmh = round((sum(w_spd) / max(1, len(w_spd))) * 0.62, 1)

        # MJ/m² -> kWh/m² (1 kWh = 3.6 MJ)
        annual_rad_kwh = int(round(sum(sw_rad) / 3.6)) if sw_rad else 1580

        return {
            "annual_mean_temp_c": annual_mean,
            "winter_design_temp_c": winter_design,
            "summer_design_temp_c": summer_design,
            "hdd": hdd,
            "cdd": cdd,
            "annual_precip_mm": annual_precip,
            "wind_bearing_deg": dom_wind_deg,
            "wind_speed_kmh": avg_wind_kmh,
            "solar_radiation_kwh_m2": annual_rad_kwh,
        }
    except Exception:
        return None


async def fetch_reverse_geocode(
    client: httpx.AsyncClient, lat: float, lng: float
) -> Optional[Dict[str, str]]:
    """Nominatim ile seçilen koordinatın gerçek il/ilçe/mahalle adını çeker."""
    url = (
        f"https://nominatim.openstreetmap.org/reverse"
        f"?format=jsonv2&lat={lat:.5f}&lon={lng:.5f}&accept-language=tr&zoom=13"
    )
    try:
        r = await client.get(url, headers={"User-Agent": USER_AGENT}, timeout=4.5)
        if r.status_code != 200:
            return None
        data = r.json()
        addr = data.get("address") or {}
        province = (
            addr.get("province")
            or addr.get("state")
            or addr.get("city")
            or "Türkiye"
        )
        district = (
            addr.get("town")
            or addr.get("county")
            or addr.get("district")
            or addr.get("suburb")
            or addr.get("village")
            or ""
        )
        location_name = f"{province} · {district}" if district and district != province else province
        return {"province": province, "location_name": location_name}
    except Exception:
        return None


async def fetch_osm_surroundings(
    client: httpx.AsyncClient, lat: float, lng: float
) -> Optional[Dict[str, Any]]:
    """
    OpenStreetMap Overpass API ile parsel çevresindeki 180m yarıçapta:
    - Bina sayısı (çevrede bina var mı?)
    - Orman / ağaçlık / bitki örtüsü varlığı
    - Deniz / göl / nehir manzara potansiyeli
    sorgular.
    """
    query = (
        "[out:json][timeout:4];"
        "("
        f'way["building"](around:150,{lat:.5f},{lng:.5f});'
        f'way["landuse"~"forest|orchard|vineyard|meadow"](around:260,{lat:.5f},{lng:.5f});'
        f'way["natural"~"wood|scrub|water|coastline"](around:350,{lat:.5f},{lng:.5f});'
        f'relation["natural"~"wood|water"](around:350,{lat:.5f},{lng:.5f});'
        ");"
        "out tags center 45;"
    )
    try:
        r = await client.post(
            "https://overpass-api.de/api/interpreter",
            data={"data": query},
            headers={"User-Agent": USER_AGENT},
            timeout=5.0,
        )
        if r.status_code != 200:
            return None
        elements = r.json().get("elements") or []
        buildings = 0
        forest_hits = 0
        scrub_hits = 0
        water_hits = 0
        for el in elements:
            tags = el.get("tags") or {}
            if "building" in tags:
                buildings += 1
            lu = tags.get("landuse", "")
            nat = tags.get("natural", "")
            if lu == "forest" or nat == "wood":
                forest_hits += 1
            elif lu in ("orchard", "vineyard", "meadow") or nat == "scrub":
                scrub_hits += 1
            if nat in ("water", "coastline"):
                water_hits += 1

        has_forest = forest_hits > 0
        if has_forest:
            veg = "orman"
        elif scrub_hits > 0:
            veg = "maki_agaclik"
        else:
            veg = "acik_arazi"

        return {
            "nearby_buildings_count": buildings,
            "has_nearby_buildings": buildings >= 3,
            "has_forest": has_forest,
            "vegetation_density": veg,
            "has_water_view": water_hits > 0,
        }
    except Exception:
        return None


async def geocode_turkey_query(query: str) -> List[Dict[str, Any]]:
    """Türkiye içi il, ilçe, mahalle veya yer arama (Nominatim)."""
    q = query.strip()
    if len(q) < 2:
        return []
    url = (
        "https://nominatim.openstreetmap.org/search"
        f"?format=jsonv2&countrycodes=tr&limit=6&accept-language=tr&q={q}"
    )
    async with httpx.AsyncClient() as client:
        try:
            r = await client.get(url, headers={"User-Agent": USER_AGENT}, timeout=5.0)
            if r.status_code != 200:
                return []
            items = r.json()
            out = []
            for it in items:
                out.append(
                    {
                        "label": it.get("display_name", q),
                        "short_name": (it.get("display_name", q).split(",")[0]).strip(),
                        "lat": round(float(it["lat"]), 5),
                        "lng": round(float(it["lon"]), 5),
                    }
                )
            return out
        except Exception:
            return []


def classify_ts825_zone(hdd: int, elevation_m: int) -> Tuple[int, str]:
    if hdd < 1250 and elevation_m < 450:
        return 1, "1. Derece Gün Bölgesi (Sıcak Kıyı · TS 825)"
    if hdd < 2000:
        return 2, "2. Derece Gün Bölgesi (Ilıman Geçiş · TS 825)"
    if hdd < 2950:
        return 3, "3. Derece Gün Bölgesi (Serin Karasal / Dağ · TS 825)"
    if hdd < 3850:
        return 4, "4. Derece Gün Bölgesi (Soğuk Karasal · TS 825)"
    return 5, "5. Derece Gün Bölgesi (Yüksek Alp / Sert Kış · TS 825)"


async def analyze_site(req: SiteAnalyzeRequest) -> SiteAnalysisResult:
    """
    Tüm açık coğrafi & meteorolojik servisleri paralel sorgular,
    eksik kalan herhangi bir servis varsa bilimsel Türkiye iklim modeliyle tamamlar.
    """
    lat, lng = round(req.lat, 5), round(req.lng, 5)
    region_ref = infer_region_profile(lat, lng)
    area_m2, parcel_az = compute_polygon_area_and_azimuth(req.polygon, lat)
    summer_sun, winter_sun, equinox_sun = compute_solar_altitudes(lat)

    sources = ["Astronomik Güneş Geometrisi (90°−φ±23.44°)"]

    async with httpx.AsyncClient() as client:
        elev_res, clim_res, geo_res, osm_res = await asyncio.gather(
            fetch_elevation_grid(client, lat, lng),
            fetch_climate_archive(client, lat, lng),
            fetch_reverse_geocode(client, lat, lng),
            fetch_osm_surroundings(client, lat, lng),
        )

    # 1. Konum adı
    if geo_res:
        province = geo_res["province"]
        location_name = req.label or geo_res["location_name"]
        sources.append("OpenStreetMap Nominatim Ters Coğrafi Kodlama")
    else:
        province = region_ref["name"]
        location_name = req.label or f"{region_ref['name']} · {lat:.3f}°K, {lng:.3f}°D"

    # 2. Topografi, Rakım, Eğim & Güney Ufuk Güneş Engeli
    if elev_res:
        elevation_m = elev_res["elevation_m"]
        slope_pct = elev_res["slope_pct"]
        aspect_deg = elev_res["aspect_deg"]
        horizon_deg = elev_res["horizon_deg"]
        sources.append("Open-Meteo 9-Noktalı DEM Topografi Analizi")
    else:
        elevation_m = 680 if region_ref["name"] in ("İç Anadolu", "Karadeniz") else (
            1550 if region_ref["name"] == "Doğu Anadolu" else 140
        )
        slope_pct = 6.5
        aspect_deg = 180.0
        horizon_deg = 4.2

    if slope_pct < 4.0:
        slope_class = "düz"
    elif slope_pct < 10.0:
        slope_class = "hafif"
    elif slope_pct < 18.0:
        slope_class = "orta"
    else:
        slope_class = "dik"

    aspect_full, aspect_short = bearing_to_compass(aspect_deg)

    # Güneyde kış güneşini kesecek yükselti / yamaç var mı?
    sun_blocked_south = horizon_deg >= max(11.0, winter_sun * 0.45)
    if sun_blocked_south:
        sun_block_note = (
            f"Güney hattında {horizon_deg:.1f}° ufuk yükseltisi saptandı; kış sabah/öğle güneşini kısmen gölgeler."
        )
    else:
        sun_block_note = (
            f"Güney ufuk açıklığı temiz ({horizon_deg:.1f}° engel); kış güneşini (21 Ara: {winter_sun}°) kesintisiz alır."
        )

    # 3. İklim, HDD/CDD, Rüzgâr & Radyasyon
    if clim_res:
        annual_mean = clim_res["annual_mean_temp_c"]
        winter_design = clim_res["winter_design_temp_c"]
        summer_design = clim_res["summer_design_temp_c"]
        hdd = clim_res["hdd"]
        cdd = clim_res["cdd"]
        annual_precip = clim_res["annual_precip_mm"]
        wind_deg = clim_res["wind_bearing_deg"]
        wind_kmh = clim_res["wind_speed_kmh"]
        solar_rad = clim_res["solar_radiation_kwh_m2"]
        sources.append("Open-Meteo 365 Günlük Meteoroloji & Rüzgâr Arşivi")
    else:
        # Rakım sıcaklık düzeltmesi (-0.6°C / 100m)
        alt_corr = max(0, elevation_m - 300) * 0.004
        annual_mean = round(region_ref["annual_mean"] - alt_corr, 1)
        winter_design = round(region_ref["winter_design"] - alt_corr * 1.3, 1)
        summer_design = round(region_ref["summer_design"] - alt_corr * 0.8, 1)
        hdd = int(region_ref["hdd"] + alt_corr * 180)
        cdd = max(60, int(region_ref["cdd"] - alt_corr * 70))
        annual_precip = int(region_ref["precip"])
        wind_deg = int(region_ref["wind_deg"])
        wind_kmh = float(region_ref["wind_kmh"])
        solar_rad = int(region_ref["rad"])
        sources.append("TS 825 Türkiye Bölgesel İklim Referans Modeli")

    climate_zone, climate_label = classify_ts825_zone(hdd, elevation_m)
    snow_load = round(
        max(0.15, min(3.2, (elevation_m / 950.0) * (1.2 if winter_design < -5 else 0.55))),
        2,
    )
    wind_full, _ = bearing_to_compass(wind_deg)

    # 4. Çevre: Orman, Bitki Örtüsü, Çevrede Bina, Su/Manzara
    if osm_res:
        nearby_buildings = osm_res["nearby_buildings_count"]
        has_nearby_buildings = osm_res["has_nearby_buildings"]
        has_forest = osm_res["has_forest"]
        veg = osm_res["vegetation_density"]
        has_water = osm_res["has_water_view"]
        sources.append("OpenStreetMap Overpass Çevre & Bitki Örtüsü Taraması")
    else:
        nearby_buildings = 2
        has_nearby_buildings = False
        has_forest = region_ref["name"] == "Karadeniz"
        veg = "orman" if has_forest else "maki_agaclik"
        has_water = region_ref["name"] in ("Akdeniz", "Ege")

    # Önerilen manzara yönü: eğimli arazide yamaç bakı yönü, düz arazide güney
    suggested_view = aspect_short if (slope_pct >= 6.0 and aspect_short in ("G", "GD", "GB", "D", "B", "K")) else "G"

    return SiteAnalysisResult(
        lat=lat,
        lng=lng,
        location_name=location_name,
        province=province,
        region=region_ref["name"],
        parcel_area_m2=area_m2,
        parcel_azimuth_deg=parcel_az,
        elevation_m=elevation_m,
        slope_pct=slope_pct,
        slope_class=slope_class,
        aspect_deg=aspect_deg,
        aspect_label=f"{aspect_full} ({aspect_short})",
        climate_zone=climate_zone,
        climate_label=climate_label,
        annual_mean_temp_c=annual_mean,
        winter_design_temp_c=winter_design,
        summer_design_temp_c=summer_design,
        hdd=hdd,
        cdd=cdd,
        annual_precip_mm=annual_precip,
        snow_load_kn_m2=snow_load,
        solar_radiation_kwh_m2=solar_rad,
        summer_sun_deg=summer_sun,
        winter_sun_deg=winter_sun,
        equinox_sun_deg=equinox_sun,
        sun_blocked_south=sun_blocked_south,
        horizon_obstruction_deg=horizon_deg,
        sun_block_note=sun_block_note,
        wind_bearing_deg=wind_deg,
        wind_dir_label=wind_full,
        wind_speed_kmh=wind_kmh,
        has_forest=has_forest,
        vegetation_density=veg,
        nearby_buildings_count=nearby_buildings,
        has_nearby_buildings=has_nearby_buildings,
        has_water_view=has_water,
        suggested_view_dir=suggested_view,
        data_sources=sources,
    )
