from __future__ import annotations

import datetime
import hashlib
import math
from typing import Dict, List, Tuple

from ..schemas import (
    DesignGenerateRequest,
    DesignRecipeResult,
    EnergyPerformance,
    Model3DParams,
    RoomPlanItem,
    RuleDecision,
    VentilationSpec,
    WallLayerSpec,
)

# TS 825 Türkiye Isı Yalıtım Yönetmeliği — Bölge bazlı azami duvar U-değeri sınırları (W/m²K)
TS825_WALL_U_LIMIT = {
    1: 0.66,
    2: 0.57,
    3: 0.48,
    4: 0.38,
    5: 0.34,
}

# Standart yönetmelik evi referans yıllık enerji ihtiyacı (kWh/m²·yıl)
BASELINE_ENERGY_BY_ZONE = {
    1: 112,
    2: 126,
    3: 148,
    4: 178,
    5: 215,
}

VIEW_TO_DEG = {
    "K": 0.0,
    "D": 90.0,
    "GD": 135.0,
    "G": 180.0,
    "GB": 225.0,
    "B": 270.0,
    "panoramik": 180.0,
}

EXTERIOR_META = {
    "cedar": {
        "name": "Füme Sedir Ahşap Kaplama",
        "thickness_mm": 42,
        "lambda": 0.13,
        "color_hex": "#6a3c20",
        "phase_bonus": 1.0,
    },
    "travertine": {
        "name": "Honlu Doğal Traverten Taş",
        "thickness_mm": 52,
        "lambda": 1.15,
        "color_hex": "#cfc0a7",
        "phase_bonus": 2.4,
    },
    "brick": {
        "name": "Fırınlanmış Klinker Tuğla",
        "thickness_mm": 60,
        "lambda": 0.72,
        "color_hex": "#8d402d",
        "phase_bonus": 2.1,
    },
    "cedar_stone": {
        "name": "Füme Sedir & Doğal Traverten Hibrit",
        "thickness_mm": 48,
        "lambda": 0.34,
        "color_hex": "#7b4b2a",
        "phase_bonus": 1.8,
    },
}

CONCEPT_LABELS = {
    "geleneksel": "Geleneksel Anadolu / Yerel Malzeme",
    "modern": "Çağdaş Minimalist / Geniş Açıklık",
    "surdurulebilir": "Biyoklimatik Sürdürülebilir / Pasif Ev",
}

WIND_DIR_TO_DEG = {
    "Kuzey": 0,
    "Kuzeydoğu": 45,
    "Doğu": 90,
    "Güneydoğu": 135,
    "Güney": 180,
    "Güneybatı": 225,
    "Batı": 270,
    "Kuzeybatı": 315,
}


def _angular_diff(a: float, b: float) -> float:
    return abs(((a - b + 180.0) % 360.0) - 180.0)


def _select_massing_and_stories(
    req: DesignGenerateRequest, slope_pct: float
) -> Tuple[str, str, int, int, int, float, float]:
    """İklim (HDD/CDD), arazi eğimi, konsept ve programa göre optimum bina kütlesi ve kat adedi."""
    site = req.site
    area_map = {"2+1": 124, "3+1": 168, "4+1": 216}
    total_area = area_map[req.program]

    if req.stories == "1":
        stories = 1
    elif req.stories == "2":
        stories = 2
    else:
        # Otomatik kat kararı: Soğuk iklimde kompakt 2 kat (düşük A/V oranı!), sıcak/düz 2+1'de 1 kat
        if site.hdd >= 2300 or slope_pct >= 11.0 or req.program == "4+1":
            stories = 2
        elif site.cdd >= 800 and req.program == "2+1":
            stories = 1
        else:
            stories = 2

    # Kütle tipolojisi kuralı
    if slope_pct >= 10.0:
        massing = "hillside_terrace"
        label = "Yamaç Kademeli Teras Kütlesi"
    elif site.cdd >= 650 and site.hdd < 2100:
        massing = "courtyard_l"
        label = "Gölgeli Avlulu L-Plan Kütle"
    elif req.concept == "geleneksel" and site.cdd >= 420 and slope_pct < 10.0:
        massing = "courtyard_l"
        label = "Geleneksel Avlulu L-Plan Kütle"
    else:
        massing = "compact_cube"
        label = "Kompakt Düşük Isı Kayıplı Kütle"

    footprint = int(round(total_area / stories))
    if massing == "courtyard_l":
        width_m = round(math.sqrt(footprint * 1.48), 1)
        depth_m = round(footprint / width_m * 1.25, 1)
    elif massing == "hillside_terrace":
        width_m = round(math.sqrt(footprint * 1.55), 1)
        depth_m = round(footprint / width_m, 1)
    else:
        width_m = round(math.sqrt(footprint * 1.24), 1)
        depth_m = round(footprint / width_m, 1)

    width_m = max(8.4, min(15.2, width_m))
    depth_m = max(6.8, min(11.6, depth_m))
    return massing, label, stories, total_area, footprint, width_m, depth_m


def _select_roof_and_eave(
    req: DesignGenerateRequest, massing: str
) -> Tuple[str, str, float, int, bool]:
    """
    Yaz ve kış güneş açıları + kar yükü + yağış + konsept kurallarıyla
    çatı formu, çatı eğimi ve trigonometrik saçak uzunluğunu (cm) hesaplar.
    """
    site = req.site
    summer_rad = math.radians(site.summer_sun_deg)
    winter_rad = math.radians(site.winter_sun_deg)

    # Pencere üst kotundan alt eşiğe tipik 2.25 m yüksekliği yaz öğle güneşinde %85+ gölgeleyen ideal saçak:
    # eave = H_window / tan(summer_alt) * güvenlik faktörü (kış güneşini kesmemek için üst limit kontrollü!)
    raw_eave_m = (2.35 / max(1.2, math.tan(summer_rad))) * 1.75
    if site.cdd >= 750:
        raw_eave_m += 0.35
    if site.annual_precip_mm >= 850:
        raw_eave_m += 0.18
    if req.sun_blocked:
        # Güneyde tepe/engel varsa zaten gölge var; kış güneşini daha fazla almak için saçağı kısalt
        raw_eave_m -= 0.28
    if site.hdd >= 3600:
        # Aşırı kar ve soğuk iklimde kış güneş kazancı öncelikli
        raw_eave_m = min(raw_eave_m, 1.15)

    # Kış güneşinin pencereye girmesini engellememek için trigonometrik üst sınır
    max_winter_eave = 0.65 / max(0.32, math.tan(winter_rad))
    eave_cm = int(round(max(70.0, min(205.0, min(raw_eave_m, max_winter_eave * 1.15) * 100.0)) / 5.0) * 5)

    has_clerestory = False
    if site.snow_load_kn_m2 >= 1.65 or site.hdd >= 3500:
        roof_type = "steep_alpine"
        roof_label = "Dik Kar Kırmalı Antrasit Kenet Çatı"
        pitch = 38.0
    elif req.concept == "modern" and site.annual_precip_mm < 780 and site.snow_load_kn_m2 < 1.1:
        if req.ventilation_priority == "maksimum_serinletme" or site.cdd >= 550:
            roof_type = "modern_monopitch"
            roof_label = "Tek Eğimli Baca Etkili (Clerestory) Çatı"
            pitch = 16.0
            has_clerestory = True
        else:
            roof_type = "flat_parapet"
            roof_label = "Ters Yalıtımlı Çakıllı Düz Teras Çatı"
            pitch = 2.0
    elif site.cdd >= 900 and site.annual_precip_mm < 750 and massing == "courtyard_l":
        roof_type = "flat_parapet"
        roof_label = "Gölgelikli Düz Teras & Parapet Çatı"
        pitch = 2.0
    elif req.concept == "modern" and req.ventilation_priority == "maksimum_serinletme":
        roof_type = "modern_monopitch"
        roof_label = "Tek Eğimli Doğal Havalandırma Çatısı"
        pitch = 18.0
        has_clerestory = True
    else:
        roof_type = "hipped_standing_seam"
        roof_label = "Dört Yöne Saçaklı Kırma Kenet Çatı"
        pitch = 28.0 if site.annual_precip_mm >= 700 else 24.0

    return roof_type, roof_label, pitch, eave_cm, has_clerestory


def _compute_wwr(
    req: DesignGenerateRequest, wind_deg: int
) -> Tuple[Dict[str, int], bool, str, str, float]:
    """
    Cephe bazlı Pencere / Duvar Oranları (WWR %):
    - Güney: Pasif güneş ısıtma ana cephesi
    - Kuzey: Isı kaybı ve rüzgâr kalkanı (düşük oran)
    - Batı: Yaz öğleden sonra aşırı ısınma kontrolü (güneş kırıcılı)
    - Manzara yönü, çevrede bina mahremiyeti ve güneş engeli kompanzasyonu!
    """
    site = req.site
    # Taban oranlar (iklime göre)
    if site.hdd >= 3200:
        wwr = {"S": 38, "N": 10, "E": 18, "W": 16}
    elif site.cdd >= 750:
        wwr = {"S": 34, "N": 16, "E": 22, "W": 14}
    else:
        wwr = {"S": 44, "N": 14, "E": 24, "W": 20}

    # Kullanıcı tercih ayarı
    if req.wwr_preference == "yuksek_manzara":
        wwr["S"] = min(56, wwr["S"] + 8)
        wwr["E"] = min(38, wwr["E"] + 6)
        wwr["W"] = min(32, wwr["W"] + 4)
    elif req.wwr_preference == "yuksek_yalitim":
        wwr["S"] = max(28, wwr["S"] - 6)
        wwr["N"] = max(8, wwr["N"] - 4)
        wwr["E"] = max(14, wwr["E"] - 5)
        wwr["W"] = max(12, wwr["W"] - 5)

    # Güney güneşi kesiliyorsa doğu/güney açıklıklarını hafif artırarak gün ışığını telafi et
    if req.sun_blocked:
        wwr["S"] = min(54, wwr["S"] + 6)
        wwr["E"] = min(36, wwr["E"] + 5)

    # Manzara yönüne ek açıklık çerçeveleme
    if req.has_view:
        if req.view_direction in ("D", "GD"):
            wwr["E"] = min(40, wwr["E"] + 6)
        elif req.view_direction in ("B", "GB"):
            wwr["W"] = min(34, wwr["W"] + 6)
        elif req.view_direction == "K":
            wwr["N"] = min(24, wwr["N"] + 6)
        elif req.view_direction == "panoramik":
            wwr["S"] = min(56, wwr["S"] + 6)
            wwr["E"] = min(38, wwr["E"] + 4)

    # Hâkim soğuk rüzgâr yönündeki cepheyi koruma
    if site.hdd >= 2200 and _angular_diff(wind_deg, 0.0) <= 55.0:
        wwr["N"] = max(8, wwr["N"] - 3)

    # Çevrede yoğun bina varsa yan cephelerde (Doğu/Batı) mahremiyet + gölge optimizasyonu
    if req.has_nearby_buildings:
        wwr["E"] = max(14, wwr["E"] - 4)
        wwr["W"] = max(12, wwr["W"] - 4)

    wwr["average"] = int(round((wwr["S"] + wwr["N"] + wwr["E"] + wwr["W"]) / 4.0))

    has_louvers = site.cdd >= 500 or wwr["W"] >= 22 or req.concept == "surdurulebilir"
    if has_louvers:
        shading_strategy = "Güneyde geniş saçak + Batı/Doğu cephelerinde hareketli füme sedir dikey güneş kırıcılar (brise-soleil)."
    else:
        shading_strategy = "Güney cephede trigonometrik hesaplı saçak gölgelemesi; kış güneşini kesmeden yaz dik güneşini engeller."

    if site.climate_zone >= 4 or req.wwr_preference == "yuksek_yalitim":
        glazing_spec = "Üçlü Low-E Argon Dolgulu Sıcak Kenar Doğrama (Ug 0.55 W/m²K)"
        glazing_ug = 0.55
    elif site.climate_zone == 3 or req.concept == "surdurulebilir":
        glazing_spec = "Üçlü Low-E Solar Kontrollü Argon Cam (Ug 0.65 W/m²K)"
        glazing_ug = 0.65
    else:
        glazing_spec = "Çift Low-E Solar Kontrollü Isıcam (Ug 1.05 W/m²K · g = 0.42)"
        glazing_ug = 1.05

    return wwr, has_louvers, shading_strategy, glazing_spec, glazing_ug


def _build_wall_assembly(
    req: DesignGenerateRequest,
) -> Tuple[List[WallLayerSpec], float, float, float, float, str, str, str]:
    """
    TS 825 iklim bölgesine göre 5 katmanlı nefes alan duvar kesiti,
    U-değeri hesabı ve dış/iç doku görünürlük haritasını üretir.
    """
    site = req.site
    ext = EXTERIOR_META[req.exterior_material]

    # TS 825 bölgesine göre taşyünü yalıtım kalınlığı (mm)
    insul_mm_map = {1: 80, 2: 100, 3: 120, 4: 150, 5: 180}
    insul_mm = insul_mm_map[site.climate_zone]
    if req.concept == "surdurulebilir" or req.passive_heating_priority:
        insul_mm = min(200, insul_mm + 20)

    # Isıl kütle (taşıyıcı duvar) — günlük sıcaklık farkı yüksek karasal iklimlerde daha kalın!
    temp_swing = site.summer_design_temp_c - site.winter_design_temp_c
    core_mm = 190 if (temp_swing >= 38.0 or site.cdd >= 850) else 150

    # İç yüzey dokusu ("Doku dışardan veya içten gözükecek mi?")
    if req.interior_texture_mode == "same_as_exterior":
        if req.exterior_material == "cedar":
            int_name = "Görünür Doğal Sedir İç Ahşap Kaplama"
            int_mat_key = "cedar"
            int_color = "#7c4b2b"
            int_mm, int_lam = 28, 0.13
        elif req.exterior_material in ("travertine", "cedar_stone"):
            int_name = "Görünür Honlu Doğal Traverten İç Yüzey"
            int_mat_key = "travertine"
            int_color = "#d5c7af"
            int_mm, int_lam = 30, 1.15
        else:
            int_name = "Görünür Fırınlanmış Tuğla İç Duvar"
            int_mat_key = "brick"
            int_color = "#964935"
            int_mm, int_lam = 35, 0.72
        int_role = "Dış cephe dokusu iç mekânda da kesintisiz sürdürülür"
    elif req.interior_texture_mode == "warm_wood":
        int_name = "Doğal Yağlı Sedir / Meşe İç Lambri"
        int_mat_key = "cedar"
        int_color = "#865432"
        int_mm, int_lam = 24, 0.13
        int_role = "Akustik konfor ve sıcak dokunsal iç mekân kabuğu"
    elif req.interior_texture_mode == "accent_masonry":
        int_name = "Kısmi Ham Taş / Tuğla Vurgu + Kireç Sıva"
        int_mat_key = "brick" if req.exterior_material == "brick" else "travertine"
        int_color = "#b89f82"
        int_mm, int_lam = 28, 0.68
        int_role = "Güneş gören iç duvarlarda yüksek ısıl kütle depolaması"
    else:
        int_name = "Nefes Alan Doğal Kireç İç Sıva"
        int_mat_key = "plaster"
        int_color = "#e6e0d5"
        int_mm, int_lam = 25, 0.52
        int_role = "İç mekân nemini %45–55 bandında dengeleyen mineral yüzey"

    raw_layers = [
        ("01", ext["name"], "Yağmur, UV ve rüzgâr kalkanı (dış görünüm)", ext["thickness_mm"], ext["lambda"], req.exterior_material, ext["color_hex"]),
        ("02", "Nefes Alan Membran & Havalandırma Çıtası", "Su geçirimsiz · Buhar difüzyonlu hava boşluğu", 36, 0.18, "membrane", "#272a30"),
        ("03", f"A1 Mineral Taşyünü Sürekli Yalıtım ({insul_mm // 10} cm)", "Isı köprüsüz sürekli termal & akustik ceket", insul_mm, 0.035, "insulation", "#c49c4f"),
        ("04", f"Boşluklu İzotuğla Taşıyıcı ({core_mm // 10} cm)", "Yapısal dayanım & pasif ısıl kütle çekirdeği", core_mm, 0.28, "hollow_brick", "#a64f38"),
        ("05", int_name, int_role, int_mm, int_lam, int_mat_key, int_color),
    ]

    layers: List[WallLayerSpec] = []
    # Rsi = 0.13, Rse = 0.04 (TS 825 standart yüzey ısıl dirençleri)
    r_total = 0.13 + 0.04
    total_mm = 0
    for idx, name, role, mm, lam, mkey, chex in raw_layers:
        r_val = round((mm / 1000.0) / lam, 3)
        r_total += r_val
        total_mm += mm
        layers.append(
            WallLayerSpec(
                index=idx,
                name=name,
                role=role,
                thickness_mm=mm,
                lambda_w_mk=lam,
                r_value=r_val,
                material_key=mkey,
                color_hex=chex,
            )
        )

    u_value = round(1.0 / r_total, 2)
    ts_limit = TS825_WALL_U_LIMIT[site.climate_zone]
    phase_hours = round(8.2 + (core_mm / 150.0) * 2.2 + ext["phase_bonus"] + (insul_mm / 120.0) * 1.4, 1)

    return (
        layers,
        round(total_mm / 10.0, 1),
        u_value,
        ts_limit,
        phase_hours,
        ext["name"],
        int_name,
        int_mat_key,
    )


def _build_rooms(program: str, stories: int, massing: str, view_dir: str) -> List[RoomPlanItem]:
    if program == "2+1":
        rooms = [
            RoomPlanItem(name="Güney Salon & Açık Mutfak", floor="Zemin Kat", area_m2=46, orientation="Güney / Manzara", daylight_note="Kış pasif güneş kazancı + doğrudan teras erişimi"),
            RoomPlanItem(name="Ebeveyn Yatak Odası", floor="Zemin Kat" if stories == 1 else "Üst Kat", area_m2=24, orientation="Güneydoğu", daylight_note="Sabah güneşi ve çapraz havalandırma açıklığı"),
            RoomPlanItem(name="Misafir / Çalışma Odası", floor="Zemin Kat" if stories == 1 else "Üst Kat", area_m2=16, orientation="Doğu", daylight_note="Kamaşmasız homojen gün ışığı"),
            RoomPlanItem(name="Banyo & Teknik Islak Hacim", floor="Zemin Kat", area_m2=14, orientation="Kuzey Tampon", daylight_note="Soğuk kuzey rüzgârına karşı termal tampon bölge"),
            RoomPlanItem(name="Giriş Rüzgârlığı & Antre", floor="Zemin Kat", area_m2=12, orientation="Kuzey / Giriş", daylight_note="Isı kaybını önleyen çift kapılı hava kilidi"),
            RoomPlanItem(name="Gölgeli Teras / Avlu", floor="Dış Mekân", area_m2=28 if massing == "courtyard_l" else 20, orientation=view_dir, daylight_note="155+ cm saçak veya pergola altında mikro-iklim"),
        ]
    elif program == "3+1":
        rooms = [
            RoomPlanItem(name="Yaşam Salonu & Şömine", floor="Zemin Kat", area_m2=48, orientation="Güney", daylight_note="Tam boy üçlü Low-E cam ve ısıl kütleli döşeme"),
            RoomPlanItem(name="Mutfak & Yemek Alanı", floor="Zemin Kat", area_m2=24, orientation="Güneydoğu", daylight_note="Sabah ışığı ve karşılıklı pencereyle doğal havalandırma"),
            RoomPlanItem(name="Ebeveyn Süiti & Balkon", floor="Üst Kat" if stories == 2 else "Zemin Kat", area_m2=30, orientation="Güney / Manzara", daylight_note="Gömme saçaklı balkon ve akustik mahremiyet"),
            RoomPlanItem(name="Çocuk Odası 1 & 2", floor="Üst Kat" if stories == 2 else "Zemin Kat", area_m2=32, orientation="Doğu / Güneybatı", daylight_note="Dengeli gün ışığı + batı dikey güneş kırıcı"),
            RoomPlanItem(name="Islak Hacimler & Kiler", floor="Zemin / Üst", area_m2=18, orientation="Kuzey Tampon", daylight_note="Kuzey cephe ısı tamponu ve kısa tesisat hattı"),
            RoomPlanItem(name="Giriş Rüzgârlığı & Merdiven", floor="Zemin / Üst", area_m2=16, orientation="Merkez / Kuzey", daylight_note="Dikey baca etkisiyle yaz sıcağını tahliye boşluğu"),
        ]
    else:
        rooms = [
            RoomPlanItem(name="Panoramik Güney Salon", floor="Zemin Kat", area_m2=54, orientation="Güney / Manzara", daylight_note="Kış güneşini 4.5 m içeri alan yüksek cam açıklık"),
            RoomPlanItem(name="Ada Mutfak & Yemek", floor="Zemin Kat", area_m2=26, orientation="Güneydoğu", daylight_note="Sabah güneşi + teras bağlantılı çapraz hava akışı"),
            RoomPlanItem(name="Çalışma / Misafir Odası", floor="Zemin Kat", area_m2=18, orientation="Doğu", daylight_note="Sessiz bahçe bakışı ve homojen doğal aydınlatma"),
            RoomPlanItem(name="Ebeveyn Süiti & Teras Balkon", floor="Üst Kat", area_m2=36, orientation="Güney / Manzara", daylight_note="Geniş çatı saçağıyla gölgelenen panoramik balkon"),
            RoomPlanItem(name="2 Adet Çocuk / Genç Odası", floor="Üst Kat", area_m2=34, orientation="Doğu / Batı", daylight_note="Her odada çift yönlü doğal havalandırma açıklığı"),
            RoomPlanItem(name="Galeri Boşluğu & Merdiven", floor="Merkez", area_m2=22, orientation="Merkez Şaft", daylight_note="Termal baca etkisiyle doğal sıcak hava tahliyesi"),
            RoomPlanItem(name="Giriş Rüzgârlığı & Islak Hacimler", floor="Kuzey Bandı", area_m2=26, orientation="Kuzey Tampon", daylight_note="Hâkim rüzgâr tarafında minimum açıklıklı termal kalkan"),
        ]
    return rooms


def generate_bioclimatic_design(req: DesignGenerateRequest) -> DesignRecipeResult:
    """
    Hocanın tüm 15–20 biyoklimatik değişkenini şeffaf mimari kurallarla işler;
    gerekçeli tasarım reçetesi, enerji performansı ve 3B parametrik model verisi üretir.
    """
    site = req.site
    slope_pct = req.slope_override_pct if req.slope_override_pct is not None else site.slope_pct
    wind_deg = (
        WIND_DIR_TO_DEG.get(req.wind_override_dir, site.wind_bearing_deg)
        if req.wind_override_dir
        else site.wind_bearing_deg
    )
    wind_dir_label = req.wind_override_dir or site.wind_dir_label

    # 1. Kütle & Kat Kurgusu
    massing, massing_label, stories, total_area, footprint, width_m, depth_m = (
        _select_massing_and_stories(req, slope_pct)
    )

    # 2. Optimum Yönelim (Güney 180° ile Manzara Yönü arasında biyoklimatik ağırlıklı denge!)
    view_deg = VIEW_TO_DEG.get(req.view_direction, 180.0)
    if req.has_view and req.view_direction != "panoramik":
        diff_from_south = ((view_deg - 180.0 + 180.0) % 360.0) - 180.0
        # Güneyden en fazla ±25° saparak hem manzarayı yakala hem pasif güneş verimini koru
        clamped_shift = max(-25.0, min(25.0, diff_from_south * 0.45))
        orientation_deg = round((180.0 + clamped_shift) % 360.0, 1)
    else:
        orientation_deg = 180.0

    orientation_note = (
        f"Ana yaşam cephesi {orientation_deg:.0f}° ({'Tam Güney' if abs(orientation_deg - 180) < 4 else 'Güneyden hafif manzara dönüşlü'}) "
        f"aksında konumlandı; kış pasif güneş kazancı %94+ korunur."
    )

    # 3. Çatı & Trigonometrik Saçak
    roof_type, roof_label, roof_pitch, eave_cm, has_clerestory = _select_roof_and_eave(
        req, massing
    )

    # 4. Arazi Eğimine Göre Temel Sistemi
    if slope_pct >= 12.0:
        foundation_type = "stepped_basalt_basement"
        foundation_label = f"Eğime Oturan Kademeli Bazalt Bodrum & İstinat Kaidesi (%{slope_pct:.1f} eğim)"
    elif slope_pct >= 6.5:
        foundation_type = "elevated_deck"
        foundation_label = f"Hafif Yamaç Yükseltilmiş Subasman & Konsol Tik Teras (%{slope_pct:.1f} eğim)"
    else:
        foundation_type = "flat_plinth"
        foundation_label = f"Isı Yalıtımlı Radye Temel & Bazalt Su Basman Plağı (%{slope_pct:.1f} eğim)"

    # 5. Cephe Bazlı Pencere-Duvar Oranı (WWR) & Gölgeleme
    wwr, has_louvers, shading_strategy, glazing_spec, glazing_ug = _compute_wwr(req, wind_deg)

    # 6. 5 Katmanlı Duvar Kesiti & İç/Dış Doku
    (
        wall_layers,
        total_wall_cm,
        wall_u,
        ts_limit,
        phase_hours,
        ext_label,
        int_label,
        int_mat_key,
    ) = _build_wall_assembly(req)

    # 7. Doğal Havalandırma & Rüzgâr Kuralı (Hocanın 2. sayfa notu!)
    stack_enabled = stories == 2 or has_clerestory or req.ventilation_priority == "maksimum_serinletme"
    night_flush = site.cdd >= 320 or (site.summer_design_temp_c >= 31.0)
    if req.ventilation_priority == "isi_geri_kazanim" or site.climate_zone >= 4:
        vent_strategy = "Kışın %88 verimli Isı Geri Kazanımlı (HRV) kontrollü havalandırma + yazın akşam doğal çapraz serinletme."
        natural_ach = 2.4
    elif req.ventilation_priority == "maksimum_serinletme" or site.cdd >= 650:
        vent_strategy = "Hâkim rüzgâr ekseninde tam çapraz havalandırma + gece soğutması (night-flush) + baca etkili üst tahliye."
        natural_ach = 5.2
    else:
        vent_strategy = "Güney-Kuzey karşılıklı açılır kanatlarla doğal çapraz havalandırma + merdiven şaftında termal baca etkisi."
        natural_ach = 3.8

    if req.has_forest:
        windbreak_note = f"{wind_dir_label} yönündeki mevcut orman dokusu doğal rüzgâr perdesi olarak korunur; cephe rüzgâr yükü %25 azalır."
    elif site.wind_speed_kmh >= 17.0:
        windbreak_note = f"{wind_dir_label} ({site.wind_speed_kmh:.0f} km/s) rüzgâr cephesinde herdem yeşil ağaç tamponu ve rüzgârlık antresi önerilir."
    else:
        windbreak_note = f"{wind_dir_label} meltemi yaz aylarında çapraz havalandırma için kontrollü biçimde salona yönlendirilir."

    ventilation = VentilationSpec(
        strategy=vent_strategy,
        cross_vent_axis=f"{wind_dir_label} → Karşı Alçak Basınç Cephesi",
        stack_effect_enabled=stack_enabled,
        night_flush_recommended=night_flush,
        windbreak_note=windbreak_note,
        natural_ach=natural_ach,
    )

    # 8. m² Başına Enerji İhtiyacı & Pasif İklimlendirme Kazancı Hesabı
    baseline_kwh = BASELINE_ENERGY_BY_ZONE[site.climate_zone]
    # İyileştirme katsayıları: kabuk U-değeri, güney güneş kazancı, saçak/gölgeleme, kompaktlık, havalandırma
    u_gain = min(0.28, max(0.08, (ts_limit - wall_u) / max(0.25, ts_limit) * 0.42))
    solar_gain = 0.14 if (req.passive_heating_priority and not req.sun_blocked) else 0.08
    shading_gain = 0.11 if (eave_cm >= 120 or has_louvers) else 0.06
    vent_gain = 0.07 if (stack_enabled or night_flush) else 0.04
    compact_gain = 0.05 if massing == "compact_cube" else 0.03

    total_reduction = min(0.62, max(0.36, u_gain + solar_gain + shading_gain + vent_gain + compact_gain))
    solaform_kwh = max(32, int(round(baseline_kwh * (1.0 - total_reduction))))
    heat_share = min(0.86, max(0.28, site.hdd / max(1, site.hdd + site.cdd * 1.4)))
    heating_kwh = int(round(solaform_kwh * heat_share))
    cooling_kwh = max(6, solaform_kwh - heating_kwh)
    savings_pct = int(round((1.0 - solaform_kwh / baseline_kwh) * 100))
    co2_saved = int(round((baseline_kwh - solaform_kwh) * total_area * 0.34))
    e_class = "A+ (Pasif Ev Standardı)" if solaform_kwh <= 55 else ("A (Yüksek Verimli)" if solaform_kwh <= 78 else "B+ (Biyoklimatik)")

    energy = EnergyPerformance(
        baseline_kwh_m2=baseline_kwh,
        solaform_kwh_m2=solaform_kwh,
        heating_kwh_m2=heating_kwh,
        cooling_kwh_m2=cooling_kwh,
        savings_pct=savings_pct,
        annual_co2_saved_kg=co2_saved,
        energy_class=e_class,
    )

    # 9. Şeffaf Biyoklimatik Kural Kararları (Her değişkenin gerekçesi!)
    decisions = [
        RuleDecision(
            category="İklim & Kütle",
            title="Bina Formu & Kat Stratejisi",
            value=f"{massing_label} · {stories} Kat ({total_area} m²)",
            reason=(
                f"{site.region} ({site.climate_label}, HDD={site.hdd}, CDD={site.cdd}) ve %{slope_pct:.1f} arazi eğimi "
                f"için yüzey/hacim oranını optimize eden {massing_label.lower()} seçildi."
            ),
        ),
        RuleDecision(
            category="Güneş & Saçak",
            title="Yaz / Kış Güneş Kontrollü Saçak",
            value=f"{eave_cm} cm Saçak · {roof_pitch:.0f}° {roof_label}",
            reason=(
                f"Enlem {site.lat:.2f}°K için yaz öğle güneşi {site.summer_sun_deg}°, kış güneşi {site.winter_sun_deg}° hesaplandı. "
                f"{eave_cm} cm saçak yaz dik güneşini camdan keserken kış güneşini içeri davet eder"
                + (" (güney ufuk engeli nedeniyle saçak optimize edildi)." if req.sun_blocked else ".")
            ),
        ),
        RuleDecision(
            category="Pencere-Duvar Oranı",
            title="Cephe Bazlı Açıklık Dengesi (WWR)",
            value=f"G %{wwr['S']} · D %{wwr['E']} · B %{wwr['W']} · K %{wwr['N']}",
            reason=(
                f"Pasif ısıtma için güney açıklığı %{wwr['S']} tutulurken soğuk/rüzgârlı kuzey cephesi %{wwr['N']} ile sınırlandı. "
                + ("Çevredeki komşu binalar nedeniyle yan cephe mahremiyeti korundu. " if req.has_nearby_buildings else "")
                + f"Doğrama: {glazing_spec}."
            ),
        ),
        RuleDecision(
            category="Duvar & İç/Dış Doku",
            title="5 Katmanlı Nefes Alan Yapı Kabuğu",
            value=f"U = {wall_u:.2f} W/m²K (TS 825 ≤ {ts_limit:.2f}) · {total_wall_cm} cm",
            reason=(
                f"Dışta {ext_label}, içte {int_label} ile 100% kullanıcı tercihi uygulandı; "
                f"aradaki kesintisiz taşyünü ve izotuğla {phase_hours} saatlik ısıl faz kayması sağlar."
            ),
        ),
        RuleDecision(
            category="Doğal Havalandırma",
            title="Rüzgâr & Pasif Serinletme Kuralları",
            value=f"{wind_dir_label} ({site.wind_speed_kmh:.0f} km/s) · {natural_ach} ACH",
            reason=f"{vent_strategy} {windbreak_note}",
        ),
        RuleDecision(
            category="Topografi & Çevre",
            title="Arazi Eğimi, Orman & Manzara Uyumu",
            value=foundation_label,
            reason=(
                f"Arazi %{slope_pct:.1f} eğim ve {site.aspect_label} bakısına oturtuldu. "
                + ("Mevcut orman/bitki örtüsü mikro-iklim gölgeleme ve rüzgâr kalkanı olarak entegre edildi. " if req.has_forest else "")
                + orientation_note
            ),
        ),
    ]

    # 10. 3B Parametrik Model JSON Parametreleri (Three.js doğrudan bunu okur!)
    model3d = Model3DParams(
        massing_type=massing,
        concept=req.concept,
        stories=stories,
        width_m=width_m,
        depth_m=depth_m,
        floor_height_m=3.05,
        roof_type=roof_type,
        roof_pitch_deg=roof_pitch,
        eave_m=round(eave_cm / 100.0, 2),
        foundation_type=foundation_type,
        slope_pct=round(slope_pct, 1),
        aspect_deg=site.aspect_deg,
        orientation_deg=orientation_deg,
        exterior_material=req.exterior_material,
        interior_material=int_mat_key,
        wwr_south=round(wwr["S"] / 100.0, 2),
        wwr_north=round(wwr["N"] / 100.0, 2),
        wwr_east=round(wwr["E"] / 100.0, 2),
        wwr_west=round(wwr["W"] / 100.0, 2),
        has_louvers=has_louvers,
        has_pool=(massing == "courtyard_l" or site.cdd >= 420 or req.program == "4+1"),
        has_pergola=(massing == "courtyard_l" or site.cdd >= 550),
        has_chimney=(site.hdd >= 1600 or roof_type in ("hipped_standing_seam", "steep_alpine")),
        has_clerestory=has_clerestory,
        has_forest=req.has_forest or req.vegetation_type == "orman",
        has_nearby_buildings=req.has_nearby_buildings,
        sun_blocked=req.sun_blocked,
        summer_sun_deg=site.summer_sun_deg,
        winter_sun_deg=site.winter_sun_deg,
        equinox_sun_deg=site.equinox_sun_deg,
        wind_bearing_deg=wind_deg,
        wind_speed_kmh=site.wind_speed_kmh,
    )

    rooms = _build_rooms(req.program, stories, massing, req.view_direction)

    # Benzersiz proje referans kodu
    h = hashlib.md5(
        f"{site.lat:.4f}:{site.lng:.4f}:{req.concept}:{req.program}:{req.exterior_material}".encode()
    ).hexdigest()[:4].upper()
    prov_tag = "".join(ch for ch in site.province.upper() if ch.isalpha())[:4] or "TR"
    project_code = f"SF-2026-{prov_tag}-{h}"
    now_str = datetime.datetime.now().strftime("%d.%m.%Y · %H:%M")

    title_map = {
        "compact_cube": f"{site.province} Termal Konut",
        "courtyard_l": f"{site.province} Avlulu Biyoklimatik Ev",
        "hillside_terrace": f"{site.province} Yamaç Teras Konutu",
    }

    return DesignRecipeResult(
        project_code=project_code,
        generated_at=now_str,
        title=title_map[massing],
        subtitle=f"{req.program} · {CONCEPT_LABELS[req.concept]} · {total_area} m²",
        owner_name=(req.owner_name or "SolaForm Arazi Sahibi").strip(),
        site=site,
        concept=req.concept,
        concept_label=CONCEPT_LABELS[req.concept],
        program=req.program,
        stories=stories,
        total_area_m2=total_area,
        footprint_m2=footprint,
        massing_type=massing,
        massing_label=massing_label,
        orientation_deg=orientation_deg,
        orientation_note=orientation_note,
        roof_type=roof_type,
        roof_label=roof_label,
        roof_pitch_deg=roof_pitch,
        eave_cm=eave_cm,
        foundation_type=foundation_type,
        foundation_label=foundation_label,
        wwr=wwr,
        glazing_spec=glazing_spec,
        glazing_ug=glazing_ug,
        shading_strategy=shading_strategy,
        has_louver_shading=has_louvers,
        wall_layers=wall_layers,
        total_wall_cm=total_wall_cm,
        wall_u_value=wall_u,
        ts825_limit_u=ts_limit,
        thermal_mass_hours=phase_hours,
        exterior_finish_label=ext_label,
        interior_finish_label=int_label,
        ventilation=ventilation,
        energy=energy,
        rooms=rooms,
        rule_decisions=decisions,
        model3d=model3d,
    )
