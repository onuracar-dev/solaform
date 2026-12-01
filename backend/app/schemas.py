from __future__ import annotations

from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class SiteAnalyzeRequest(BaseModel):
    lat: float = Field(..., ge=35.0, le=43.0, description="Enlem (Türkiye aralığı)")
    lng: float = Field(..., ge=25.0, le=46.0, description="Boylam (Türkiye aralığı)")
    polygon: Optional[List[List[float]]] = Field(
        default=None,
        description="Haritada çizilen parsel köşeleri [[lng, lat], ...]",
    )
    label: Optional[str] = None


class SiteAnalysisResult(BaseModel):
    lat: float
    lng: float
    location_name: str
    province: str
    region: str
    parcel_area_m2: int
    parcel_azimuth_deg: float

    # Topografi & Eğim
    elevation_m: int
    slope_pct: float
    slope_class: Literal["düz", "hafif", "orta", "dik"]
    aspect_deg: float
    aspect_label: str

    # İklim & TS 825
    climate_zone: int = Field(..., ge=1, le=5)
    climate_label: str
    annual_mean_temp_c: float
    winter_design_temp_c: float
    summer_design_temp_c: float
    hdd: int
    cdd: int
    annual_precip_mm: int
    snow_load_kn_m2: float
    solar_radiation_kwh_m2: int

    # Güneş & Ufuk Engeli ("Güneş kesiyor mu?")
    summer_sun_deg: float
    winter_sun_deg: float
    equinox_sun_deg: float
    sun_blocked_south: bool
    horizon_obstruction_deg: float
    sun_block_note: str

    # Hâkim Rüzgâr
    wind_bearing_deg: int
    wind_dir_label: str
    wind_speed_kmh: float

    # Çevre, Orman, Bitki Örtüsü, Bina, Manzara
    has_forest: bool
    vegetation_density: Literal["orman", "maki_agaclik", "acik_arazi"]
    nearby_buildings_count: int
    has_nearby_buildings: bool
    has_water_view: bool
    suggested_view_dir: Literal["G", "GD", "GB", "D", "B", "K", "panoramik"]

    data_sources: List[str]


class DesignGenerateRequest(BaseModel):
    site: SiteAnalysisResult
    concept: Literal["geleneksel", "modern", "surdurulebilir"] = "surdurulebilir"
    program: Literal["2+1", "3+1", "4+1"] = "4+1"
    stories: Literal["otomatik", "1", "2"] = "otomatik"
    exterior_material: Literal["cedar", "travertine", "brick", "cedar_stone"] = "cedar_stone"
    interior_texture_mode: Literal[
        "plaster", "same_as_exterior", "warm_wood", "accent_masonry"
    ] = "plaster"
    view_direction: Literal["G", "GD", "GB", "D", "B", "K", "panoramik"] = "G"
    has_view: bool = True
    has_forest: bool = False
    vegetation_type: Literal["orman", "maki_agaclik", "acik_arazi"] = "maki_agaclik"
    has_nearby_buildings: bool = False
    sun_blocked: bool = False
    wwr_preference: Literal["otomatik", "yuksek_manzara", "yuksek_yalitim"] = "otomatik"
    ventilation_priority: Literal[
        "dengeli", "maksimum_serinletme", "isi_geri_kazanim"
    ] = "dengeli"
    passive_heating_priority: bool = True
    slope_override_pct: Optional[float] = None
    wind_override_dir: Optional[str] = None
    owner_name: Optional[str] = None


class WallLayerSpec(BaseModel):
    index: str
    name: str
    role: str
    thickness_mm: int
    lambda_w_mk: float
    r_value: float
    material_key: str
    color_hex: str


class VentilationSpec(BaseModel):
    strategy: str
    cross_vent_axis: str
    stack_effect_enabled: bool
    night_flush_recommended: bool
    windbreak_note: str
    natural_ach: float


class EnergyPerformance(BaseModel):
    baseline_kwh_m2: int
    solaform_kwh_m2: int
    heating_kwh_m2: int
    cooling_kwh_m2: int
    savings_pct: int
    annual_co2_saved_kg: int
    energy_class: str


class RoomPlanItem(BaseModel):
    name: str
    floor: str
    area_m2: int
    orientation: str
    daylight_note: str


class RuleDecision(BaseModel):
    category: str
    title: str
    value: str
    reason: str


class Model3DParams(BaseModel):
    massing_type: Literal["compact_cube", "courtyard_l", "hillside_terrace"]
    concept: Literal["geleneksel", "modern", "surdurulebilir"]
    stories: int
    width_m: float
    depth_m: float
    floor_height_m: float
    roof_type: Literal[
        "hipped_standing_seam", "steep_alpine", "flat_parapet", "modern_monopitch"
    ]
    roof_pitch_deg: float
    eave_m: float
    foundation_type: Literal["flat_plinth", "stepped_basalt_basement", "elevated_deck"]
    slope_pct: float
    aspect_deg: float
    orientation_deg: float
    exterior_material: Literal["cedar", "travertine", "brick", "cedar_stone"]
    interior_material: Literal["plaster", "cedar", "travertine", "brick"]
    wwr_south: float
    wwr_north: float
    wwr_east: float
    wwr_west: float
    has_louvers: bool
    has_pool: bool
    has_pergola: bool
    has_chimney: bool
    has_clerestory: bool
    has_forest: bool
    has_nearby_buildings: bool
    sun_blocked: bool
    summer_sun_deg: float
    winter_sun_deg: float
    equinox_sun_deg: float
    wind_bearing_deg: int
    wind_speed_kmh: float


class DesignRecipeResult(BaseModel):
    project_code: str
    generated_at: str
    title: str
    subtitle: str
    owner_name: str
    site: SiteAnalysisResult
    concept: str
    concept_label: str
    program: str
    stories: int
    total_area_m2: int
    footprint_m2: int
    massing_type: Literal["compact_cube", "courtyard_l", "hillside_terrace"]
    massing_label: str
    orientation_deg: float
    orientation_note: str
    roof_type: Literal[
        "hipped_standing_seam", "steep_alpine", "flat_parapet", "modern_monopitch"
    ]
    roof_label: str
    roof_pitch_deg: float
    eave_cm: int
    foundation_type: Literal["flat_plinth", "stepped_basalt_basement", "elevated_deck"]
    foundation_label: str
    wwr: Dict[str, int]
    glazing_spec: str
    glazing_ug: float
    shading_strategy: str
    has_louver_shading: bool
    wall_layers: List[WallLayerSpec]
    total_wall_cm: float
    wall_u_value: float
    ts825_limit_u: float
    thermal_mass_hours: float
    exterior_finish_label: str
    interior_finish_label: str
    ventilation: VentilationSpec
    energy: EnergyPerformance
    rooms: List[RoomPlanItem]
    rule_decisions: List[RuleDecision]
    model3d: Model3DParams


class PdfExportRequest(BaseModel):
    design: DesignRecipeResult
    snapshot_perspective: Optional[str] = None
    snapshot_solar_wind: Optional[str] = None
    snapshot_cutaway: Optional[str] = None
    map_snapshot: Optional[str] = None
