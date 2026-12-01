from __future__ import annotations

import base64
import io
import math
import os
from typing import Optional

from reportlab.graphics.shapes import Circle, Drawing, Line, Polygon, Rect, String
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas as rl_canvas
from reportlab.platypus import Paragraph

from ..schemas import DesignRecipeResult, PdfExportRequest

PAGE_W, PAGE_H = A4  # 595.27 x 841.89 pt
MARGIN = 18 * mm

# SolaForm Mimarlık Monografi Paleti
C_INK = colors.HexColor("#141518")
C_INK2 = colors.HexColor("#4B4E56")
C_MUTED = colors.HexColor("#7C808B")
C_GOLD = colors.HexColor("#B88438")
C_GOLD_BG = colors.HexColor("#FBF5EA")
C_DARK_BG = colors.HexColor("#0E1014")
C_CARD = colors.HexColor("#F6F6F8")
C_LINE = colors.HexColor("#E2E3E8")
C_BLUE = colors.HexColor("#2E7CC4")
C_GREEN = colors.HexColor("#2E7D5A")

_FONTS_REGISTERED = False


def _ensure_fonts() -> tuple[str, str, str]:
    """Windows Segoe UI (tam Türkçe UTF-8: ğ ü ş ı İ ö ç) TrueType fontlarını kaydeder."""
    global _FONTS_REGISTERED
    if not _FONTS_REGISTERED:
        candidates = [
            ("SFReg", r"C:\Windows\Fonts\segoeui.ttf"),
            ("SFBold", r"C:\Windows\Fonts\segoeuib.ttf"),
            ("SFSemi", r"C:\Windows\Fonts\seguisb.ttf"),
            ("SFLight", r"C:\Windows\Fonts\segoeuil.ttf"),
        ]
        ok = True
        for name, path in candidates:
            if os.path.exists(path):
                try:
                    pdfmetrics.registerFont(TTFont(name, path))
                except Exception:
                    ok = False
            else:
                if name == "SFSemi" and os.path.exists(r"C:\Windows\Fonts\segoeuib.ttf"):
                    pdfmetrics.registerFont(TTFont(name, r"C:\Windows\Fonts\segoeuib.ttf"))
                else:
                    ok = False
        _FONTS_REGISTERED = ok
    if _FONTS_REGISTERED:
        return "SFReg", "SFBold", "SFSemi"
    return "Helvetica", "Helvetica-Bold", "Helvetica-Bold"


def _decode_data_url(data_url: Optional[str]) -> Optional[ImageReader]:
    if not data_url:
        return None
    try:
        raw = data_url.split(",", 1)[1] if "," in data_url else data_url
        img_bytes = base64.b64decode(raw)
        return ImageReader(io.BytesIO(img_bytes))
    except Exception:
        return None


def _draw_header_footer(
    c: rl_canvas.Canvas,
    design: DesignRecipeResult,
    page_num: int,
    total_pages: int,
    section_title: str,
    f_reg: str,
    f_bold: str,
):
    # Üst ince mimari antet
    c.setStrokeColor(C_LINE)
    c.setLineWidth(0.7)
    c.line(MARGIN, PAGE_H - 16 * mm, PAGE_W - MARGIN, PAGE_H - 16 * mm)

    c.setFillColor(C_GOLD)
    c.circle(MARGIN + 2.2 * mm, PAGE_H - 11.8 * mm, 1.8 * mm, fill=1, stroke=0)
    c.setFillColor(C_INK)
    c.setFont(f_bold, 9)
    c.drawString(MARGIN + 6 * mm, PAGE_H - 13 * mm, "SOLAFORM")
    c.setFillColor(C_MUTED)
    c.setFont(f_reg, 8)
    c.drawString(MARGIN + 27 * mm, PAGE_H - 13 * mm, f"·  {section_title}")
    c.drawRightString(
        PAGE_W - MARGIN,
        PAGE_H - 13 * mm,
        f"{design.project_code}  ·  {design.site.location_name}",
    )

    # Alt bilgi
    c.setStrokeColor(C_LINE)
    c.line(MARGIN, 14 * mm, PAGE_W - MARGIN, 14 * mm)
    c.setFillColor(C_MUTED)
    c.setFont(f_reg, 7.5)
    c.drawString(
        MARGIN,
        9.5 * mm,
        f"SolaForm Biyoklimatik Tasarım Motoru  ·  Ön Mimari & Enerji Raporu  ·  {design.generated_at}",
    )
    c.drawRightString(PAGE_W - MARGIN, 9.5 * mm, f"Sayfa {page_num} / {total_pages}")


def _draw_wrapped_text(
    c: rl_canvas.Canvas,
    text: str,
    x: float,
    y_top: float,
    width: float,
    font_name: str,
    font_size: float,
    color=C_INK2,
    leading: Optional[float] = None,
) -> float:
    """Türkçe paragrafı verilen kutu genişliğine sarar ve bitiş y koordinatını döner."""
    style = ParagraphStyle(
        "sf_p",
        fontName=font_name,
        fontSize=font_size,
        leading=leading or (font_size * 1.38),
        textColor=color,
    )
    p = Paragraph(text.replace("&", "&amp;"), style)
    _, h = p.wrap(width, 400)
    p.drawOn(c, x, y_top - h)
    return y_top - h


def _clip_words(text: str, limit: int) -> str:
    if len(text) <= limit:
        return text
    cut = text[: limit - 1].rsplit(" ", 1)[0]
    return (cut if len(cut) > limit * 0.55 else text[: limit - 1]).rstrip(" ·,-") + "…"


def _draw_solar_section_vector(
    c: rl_canvas.Canvas,
    design: DesignRecipeResult,
    x: float,
    y: float,
    w: float,
    h: float,
    f_reg: str,
    f_bold: str,
):
    """PDF Sayfa 2 için jilet gibi vektörel Yaz/Kış Güneş & Saçak Kesit diyagramı çizer."""
    c.saveState()
    c.setFillColor(C_CARD)
    c.setStrokeColor(C_LINE)
    c.setLineWidth(0.8)
    c.roundRect(x, y, w, h, 8, fill=1, stroke=1)

    c.setFillColor(C_INK)
    c.setFont(f_bold, 8.6)
    c.drawString(x + 12, y + h - 16, "GÜNEŞ GEOMETRİSİ & SAÇAK KESİTİ")
    c.setFillColor(C_MUTED)
    c.setFont(f_reg, 7.2)
    c.drawString(
        x + 12,
        y + h - 27,
        f"Yaz: {design.site.summer_sun_deg}°  ·  Kış: {design.site.winter_sun_deg}°  ·  Saçak: {design.eave_cm} cm",
    )

    floor_y = y + 20
    wall_x = x + w * 0.54
    house_w = 100
    house_h = 76
    eave_px = max(14, min(40, design.eave_cm * 0.18))

    # Zemin
    c.setStrokeColor(C_INK2)
    c.setLineWidth(1.0)
    c.line(x + 16, floor_y, x + w - 16, floor_y)

    # Ev gövdesi
    c.setFillColor(colors.HexColor("#EDEAE2"))
    c.setStrokeColor(C_INK)
    c.setLineWidth(0.9)
    c.rect(wall_x - house_w, floor_y, house_w, house_h, fill=1, stroke=1)
    # Ara kat döşemesi
    c.setFillColor(colors.HexColor("#C7C9D0"))
    c.rect(wall_x - house_w, floor_y + house_h * 0.48, house_w + 10, 5, fill=1, stroke=0)
    # Güney camları
    c.setFillColor(colors.HexColor("#7FC3F2"))
    c.rect(wall_x - 3, floor_y + 2, 4, house_h * 0.44, fill=1, stroke=0)
    c.rect(wall_x - 3, floor_y + house_h * 0.54, 4, house_h * 0.38, fill=1, stroke=0)

    # Çatı & Saçak
    c.setFillColor(colors.HexColor("#262A33"))
    p_roof = c.beginPath()
    if design.roof_type == "flat_parapet":
        c.rect(wall_x - house_w - 8, floor_y + house_h, house_w + 8 + eave_px, 9, fill=1, stroke=0)
    else:
        peak_h = 34 if design.roof_type == "steep_alpine" else 24
        p_roof.moveTo(wall_x - house_w - 14, floor_y + house_h)
        p_roof.lineTo(wall_x - house_w * 0.5, floor_y + house_h + peak_h)
        p_roof.lineTo(wall_x + eave_px, floor_y + house_h)
        p_roof.close()
        c.drawPath(p_roof, fill=1, stroke=0)

    # Yaz güneş ışını (Altın — saçak ucunda durur!)
    eave_tip_x = wall_x + eave_px
    eave_tip_y = floor_y + house_h
    sum_rad = math.radians(design.site.summer_sun_deg)
    c.setStrokeColor(C_GOLD)
    c.setLineWidth(1.6)
    c.line(
        eave_tip_x + math.cos(sum_rad) * 58,
        eave_tip_y + math.sin(sum_rad) * 58,
        eave_tip_x,
        eave_tip_y,
    )
    c.setFillColor(C_GOLD)
    c.circle(eave_tip_x, eave_tip_y, 3.2, fill=1, stroke=0)
    c.setFont(f_bold, 7.2)
    c.drawString(
        eave_tip_x + math.cos(sum_rad) * 34 + 6,
        eave_tip_y + math.sin(sum_rad) * 34,
        f"Yaz {design.site.summer_sun_deg}° (Kesilir)",
    )

    # Kış güneş ışını (Mavi — salonun derinliğine iner!)
    win_rad = math.radians(design.site.winter_sun_deg)
    c.setStrokeColor(C_BLUE)
    c.setLineWidth(1.5)
    ray_in_y = floor_y + house_h * 0.44
    floor_hit_x = max(wall_x - house_w + 8, wall_x - (ray_in_y - floor_y) / max(0.35, math.tan(win_rad)))
    c.line(
        wall_x + math.cos(win_rad) * 86,
        ray_in_y + math.sin(win_rad) * 86,
        floor_hit_x,
        floor_y,
    )
    c.setStrokeColor(C_BLUE)
    c.setLineWidth(3.0)
    c.line(floor_hit_x, floor_y + 1.5, wall_x - 2, floor_y + 1.5)
    c.setFillColor(C_BLUE)
    c.setFont(f_bold, 7.2)
    c.drawString(
        wall_x + math.cos(win_rad) * 44 + 4,
        ray_in_y + math.sin(win_rad) * 44 + 4,
        f"Kış {design.site.winter_sun_deg}° (İçeri Alınır)",
    )

    # Salon etiketi
    c.setFillColor(C_INK2)
    c.setFont(f_reg, 7)
    c.drawCentredString(wall_x - house_w * 0.5, floor_y + 18, "SALON · PASİF ISINMA")
    c.drawCentredString(wall_x - house_w * 0.5, floor_y + house_h * 0.68, "ÜST KAT")
    c.setFillColor(C_GOLD)
    c.setFont(f_bold, 7)
    c.drawString(wall_x + 4, floor_y + house_h - 11, f"{design.eave_cm} cm")

    c.restoreState()


def generate_architectural_pdf(req: PdfExportRequest) -> bytes:
    """
    4 sayfalık, Türkçe UTF-8 destekli, 3B görseller + vektörel diyagramlar +
    biyoklimatik kural gerekçeleri içeren profesyonel mimari PDF dosyası üretir.
    """
    design = req.design
    site = design.site
    f_reg, f_bold, f_semi = _ensure_fonts()

    buf = io.BytesIO()
    c = rl_canvas.Canvas(buf, pagesize=A4)
    c.setTitle(f"SolaForm Mimari Rapor - {design.project_code}")
    c.setAuthor("SolaForm Biyoklimatik Tasarım Motoru")

    content_w = PAGE_W - 2 * MARGIN

    # =========================================================================
    # SAYFA 1: KAPAK, VAZİYET KİMLİĞİ & ANA 3B PERSPEKTİF
    # =========================================================================
    # Üst koyu editoryal bant
    hero_h = 74 * mm
    c.setFillColor(C_DARK_BG)
    c.rect(0, PAGE_H - hero_h, PAGE_W, hero_h, fill=1, stroke=0)

    c.setFillColor(C_GOLD)
    c.circle(MARGIN + 2.5 * mm, PAGE_H - 16 * mm, 2 * mm, fill=1, stroke=0)
    c.setFont(f_bold, 9.5)
    c.drawString(MARGIN + 7 * mm, PAGE_H - 17.3 * mm, "SOLAFORM  ·  BİYOKLİMATİK MİMARİ RAPOR")
    c.setFillColor(colors.HexColor("#9EA3B0"))
    c.setFont(f_reg, 8.5)
    c.drawRightString(PAGE_W - MARGIN, PAGE_H - 17.3 * mm, f"Ref: {design.project_code}")

    c.setFillColor(colors.white)
    c.setFont(f_bold, 24)
    c.drawString(MARGIN, PAGE_H - 35 * mm, design.title)
    c.setFillColor(colors.HexColor("#D2D5DD"))
    c.setFont(f_reg, 11)
    c.drawString(MARGIN, PAGE_H - 43.5 * mm, design.subtitle)

    # Kapak meta şeridi
    meta_y = PAGE_H - 61 * mm
    metas = [
        ("KONUM & KOORDİNAT", f"{site.location_name} ({site.lat:.4f}°K, {site.lng:.4f}°D)"),
        ("İKLİM & TS 825", site.climate_label),
        ("PARSEL & TOPOGRAFİ", f"{site.parcel_area_m2} m² · {site.elevation_m} m Rakım · %{design.model3d.slope_pct:.1f} Eğim"),
        ("HAZIRLANAN", f"{design.owner_name} · {design.generated_at}"),
    ]
    col_w = content_w / 2.0
    for i, (k, v) in enumerate(metas):
        mx = MARGIN + (i % 2) * col_w
        my = meta_y + (6.5 * mm if i < 2 else -5.5 * mm)
        c.setFillColor(C_GOLD)
        c.setFont(f_bold, 6.8)
        c.drawString(mx, my + 4.2 * mm, k)
        c.setFillColor(colors.HexColor("#F2F3F7"))
        c.setFont(f_reg, 8.2)
        c.drawString(mx, my, v[:52])

    # Ana 3B Perspektif Render Kutusu
    y_cursor = PAGE_H - hero_h - 10 * mm
    img_h = 98 * mm
    c.setFillColor(C_DARK_BG)
    c.roundRect(MARGIN, y_cursor - img_h, content_w, img_h, 10, fill=1, stroke=0)
    persp_img = _decode_data_url(req.snapshot_perspective)
    if persp_img:
        c.drawImage(
            persp_img,
            MARGIN + 2,
            y_cursor - img_h + 2,
            width=content_w - 4,
            height=img_h - 4,
            preserveAspectRatio=True,
            anchor="c",
            mask="auto",
        )
    else:
        c.setFillColor(colors.HexColor("#8C919E"))
        c.setFont(f_reg, 10)
        c.drawCentredString(PAGE_W / 2, y_cursor - img_h / 2, "3B Parametrik Perspektif Görünümü")

    # 4 Yönetici Özeti KPI Kartı
    y_cursor -= img_h + 8 * mm
    kpi_h = 26 * mm
    kpi_gap = 4 * mm
    kpi_w = (content_w - 3 * kpi_gap) / 4.0
    kpis = [
        ("DUVAR U-DEĞERİ", f"{design.wall_u_value:.2f} W/m²K", f"TS 825 sınır ≤ {design.ts825_limit_u:.2f}"),
        ("YILLIK ENERJİ", f"{design.energy.solaform_kwh_m2} kWh/m²", f"Standart: {design.energy.baseline_kwh_m2} kWh/m²"),
        ("PASİF TASARRUF", f"%{design.energy.savings_pct}", f"{design.energy.annual_co2_saved_kg} kg CO₂/yıl"),
        ("GÜNEŞ SAÇAĞI", f"{design.eave_cm} cm", f"{design.roof_pitch_deg:.0f}° · {design.stories} Kat"),
    ]
    for i, (k, val, sub) in enumerate(kpis):
        kx = MARGIN + i * (kpi_w + kpi_gap)
        c.setFillColor(C_GOLD_BG if i == 2 else C_CARD)
        c.setStrokeColor(C_GOLD if i == 2 else C_LINE)
        c.setLineWidth(0.8)
        c.roundRect(kx, y_cursor - kpi_h, kpi_w, kpi_h, 7, fill=1, stroke=1)
        c.setFillColor(C_MUTED)
        c.setFont(f_bold, 6.8)
        c.drawString(kx + 8, y_cursor - 9 * mm, k)
        c.setFillColor(C_GOLD if i == 2 else C_INK)
        c.setFont(f_bold, 13.5)
        c.drawString(kx + 8, y_cursor - 17 * mm, val)
        c.setFillColor(C_INK2)
        c.setFont(f_reg, 7.2)
        c.drawString(kx + 8, y_cursor - 22.5 * mm, sub)

    # Arazi & Çevre Özet Kutusu
    y_cursor -= kpi_h + 9 * mm
    c.setFillColor(C_INK)
    c.setFont(f_bold, 10)
    c.drawString(MARGIN, y_cursor, "ARAZİ FİZİĞİ VE MİMARİ YÖNELİM ÖZETİ")
    y_cursor -= 5 * mm
    summary_text = (
        f"Bu ön mimari öneri; <b>{site.location_name}</b> koordinatında ({site.elevation_m} m rakım, "
        f"%{design.model3d.slope_pct:.1f} eğim, {site.aspect_label} bakı) yapılan gerçek coğrafi ve iklimsel analizlere göre "
        f"<b>SolaForm Biyoklimatik Kural Motoru</b> tarafından üretilmiştir. "
        f"{design.orientation_note} {site.sun_block_note} "
        f"Çevre analizi: {'orman/bitki örtüsü mevcut' if design.model3d.has_forest else 'açık/seyrek bitki dokusu'}, "
        f"{'yakın çevrede komşu yapılar saptandı' if design.model3d.has_nearby_buildings else 'açık çevre silüeti'}."
    )
    y_cursor = _draw_wrapped_text(c, summary_text, MARGIN, y_cursor, content_w, f_reg, 8.8, C_INK2, 13.2)

    # Veri Kaynakları dipnotu (taşmadan otomatik satır kırar)
    _draw_wrapped_text(
        c,
        "<b>Veri Kaynakları:</b> " + " · ".join(site.data_sources),
        MARGIN,
        28 * mm,
        content_w,
        f_reg,
        7.1,
        C_MUTED,
        10.0,
    )

    c.setStrokeColor(C_LINE)
    c.line(MARGIN, 14 * mm, PAGE_W - MARGIN, 14 * mm)
    c.drawString(MARGIN, 9.5 * mm, f"SolaForm Biyoklimatik Tasarım Motoru  ·  {design.project_code}")
    c.drawRightString(PAGE_W - MARGIN, 9.5 * mm, "Sayfa 1 / 4")
    c.showPage()

    # =========================================================================
    # SAYFA 2: BİYOKLİMATİK ANALİZ, GÜNEŞ KESİTİ, PENCERE ORANLARI & KARARLAR
    # =========================================================================
    _draw_header_footer(c, design, 2, 4, "Biyoklimatik Analiz ve Mühendislik Kararları", f_reg, f_bold)

    y_top = PAGE_H - 24 * mm
    # Sol: Vektörel Güneş & Saçak Kesiti | Sağ: Cephe WWR & Enerji Karşılaştırması
    diag_w = content_w * 0.56
    right_w = content_w - diag_w - 6 * mm
    diag_h = 66 * mm
    _draw_solar_section_vector(c, design, MARGIN, y_top - diag_h, diag_w, diag_h, f_reg, f_bold)

    # Sağ Üst Kutu: Cephe Bazlı Pencere-Duvar Oranları (WWR)
    rx = MARGIN + diag_w + 6 * mm
    wwr_h = 33 * mm
    c.setFillColor(C_CARD)
    c.setStrokeColor(C_LINE)
    c.roundRect(rx, y_top - wwr_h, right_w, wwr_h, 8, fill=1, stroke=1)
    c.setFillColor(C_INK)
    c.setFont(f_bold, 8.4)
    c.drawString(rx + 10, y_top - 15, "PENCERE / DUVAR ORANI (WWR)")
    bar_rows = [
        ("Güney", design.wwr.get("S", 40), C_GOLD),
        ("Doğu", design.wwr.get("E", 22), C_BLUE),
        ("Batı", design.wwr.get("W", 18), C_BLUE),
        ("Kuzey", design.wwr.get("N", 12), C_INK2),
    ]
    for idx, (lbl, pct, col) in enumerate(bar_rows):
        by = y_top - 29 - idx * 15.5
        c.setFillColor(C_INK2)
        c.setFont(f_reg, 7.6)
        c.drawString(rx + 10, by, lbl)
        bx = rx + 42
        bw = right_w - 78
        c.setFillColor(colors.HexColor("#E4E6EC"))
        c.roundRect(bx, by - 1, bw, 6.5, 3, fill=1, stroke=0)
        c.setFillColor(col)
        c.roundRect(bx, by - 1, bw * min(1.0, pct / 60.0), 6.5, 3, fill=1, stroke=0)
        c.setFillColor(C_INK)
        c.setFont(f_bold, 7.6)
        c.drawRightString(rx + right_w - 10, by, f"%{pct}")

    # Sağ Alt Kutu: Enerji İhtiyacı Karşılaştırması (kWh/m²·yıl)
    en_y = y_top - diag_h
    en_h = diag_h - wwr_h - 4 * mm
    c.setFillColor(C_CARD)
    c.setStrokeColor(C_LINE)
    c.roundRect(rx, en_y, right_w, en_h, 8, fill=1, stroke=1)
    c.setFillColor(C_INK)
    c.setFont(f_bold, 8.4)
    c.drawString(rx + 10, en_y + en_h - 15, "YILLIK ENERJİ (kWh/m²·yıl)")

    max_en = max(1, design.energy.baseline_kwh_m2)
    e_bars = [
        ("Standart Ev", design.energy.baseline_kwh_m2, colors.HexColor("#8E939E")),
        ("SolaForm", design.energy.solaform_kwh_m2, C_GREEN),
    ]
    for idx, (lbl, val, col) in enumerate(e_bars):
        ey = en_y + en_h - 32 - idx * 20
        c.setFillColor(C_INK2)
        c.setFont(f_reg, 7.5)
        c.drawString(rx + 10, ey, lbl)
        bx = rx + 58
        bw = right_w - 94
        c.setFillColor(colors.HexColor("#E4E6EC"))
        c.roundRect(bx, ey - 1, bw, 7.5, 3, fill=1, stroke=0)
        c.setFillColor(col)
        c.roundRect(bx, ey - 1, bw * (val / max_en), 7.5, 3, fill=1, stroke=0)
        c.setFillColor(C_INK)
        c.setFont(f_bold, 7.6)
        c.drawRightString(rx + right_w - 10, ey, f"{val}")

    c.setFillColor(C_GREEN)
    c.setFont(f_bold, 7.5)
    c.drawString(
        rx + 10,
        en_y + 8,
        f"Isıtma: {design.energy.heating_kwh_m2} · Soğutma: {design.energy.cooling_kwh_m2} kWh/m² ({design.energy.energy_class})",
    )

    # Kural Motoru Kararları Listesi
    y_cursor = y_top - diag_h - 10 * mm
    c.setFillColor(C_INK)
    c.setFont(f_bold, 10.5)
    c.drawString(MARGIN, y_cursor, "BİYOKLİMATİK KURAL MOTORU KARAR GEREKÇELERİ")
    y_cursor -= 6 * mm

    for dec in design.rule_decisions:
        box_h = 21.5 * mm
        c.setFillColor(colors.white)
        c.setStrokeColor(C_LINE)
        c.setLineWidth(0.7)
        c.roundRect(MARGIN, y_cursor - box_h, content_w, box_h, 6, fill=1, stroke=1)

        # Sol altın aksan çizgisi
        c.setFillColor(C_GOLD)
        c.rect(MARGIN, y_cursor - box_h + 3, 2.4, box_h - 6, fill=1, stroke=0)

        c.setFillColor(C_GOLD)
        c.setFont(f_bold, 6.8)
        c.drawString(MARGIN + 9, y_cursor - 5.5 * mm, dec.category.upper())
        c.setFillColor(C_INK)
        c.setFont(f_bold, 8.6)
        c.drawString(MARGIN + 40 * mm, y_cursor - 5.5 * mm, dec.title)
        c.setFillColor(C_INK)
        c.setFont(f_semi, 7.3)
        c.drawRightString(PAGE_W - MARGIN - 8, y_cursor - 5.5 * mm, _clip_words(dec.value, 44))

        _draw_wrapped_text(
            c,
            dec.reason,
            MARGIN + 9,
            y_cursor - 8.8 * mm,
            content_w - 18,
            f_reg,
            8.0,
            C_INK2,
            11.2,
        )
        y_cursor -= box_h + 3.2 * mm

    c.showPage()

    # =========================================================================
    # SAYFA 3: 5 KATMANLI DUVAR KESİTİ, MALZEME REÇETESİ & GÜNEŞ/RÜZGÂR 3B
    # =========================================================================
    _draw_header_footer(c, design, 3, 4, "5 Katmanlı Yapı Kabuğu, Malzeme & Havalandırma", f_reg, f_bold)

    y_cursor = PAGE_H - 24 * mm
    c.setFillColor(C_INK)
    c.setFont(f_bold, 10.5)
    c.drawString(MARGIN, y_cursor, f"5 KATMANLI NEFES ALAN DUVAR KESİTİ  ·  TOPLAM {design.total_wall_cm} CM  ·  U = {design.wall_u_value:.2f} W/m²K")
    y_cursor -= 6 * mm

    # Görsel renkli duvar katman şeridi
    strip_h = 14 * mm
    total_mm = max(1, sum(l.thickness_mm for l in design.wall_layers))
    sx = MARGIN
    for layer in design.wall_layers:
        lw = content_w * (layer.thickness_mm / total_mm)
        c.setFillColor(colors.HexColor(layer.color_hex))
        c.rect(sx, y_cursor - strip_h, lw, strip_h, fill=1, stroke=0)
        c.setStrokeColor(colors.white)
        c.setLineWidth(1.0)
        c.line(sx, y_cursor - strip_h, sx, y_cursor)
        c.setFillColor(colors.white if layer.material_key != "plaster" else C_INK)
        c.setFont(f_bold, 7.2)
        if lw >= 44:
            c.drawCentredString(sx + lw / 2, y_cursor - strip_h / 2 - 2.5, f"{layer.index} · {layer.thickness_mm}mm")
        elif lw >= 18:
            c.drawCentredString(sx + lw / 2, y_cursor - strip_h / 2 - 2.5, layer.index)
        sx += lw

    y_cursor -= strip_h + 7 * mm

    # Teknik Duvar Katmanı Tablosu
    col_xs = [MARGIN, MARGIN + 11 * mm, MARGIN + 78 * mm, MARGIN + 128 * mm, MARGIN + 148 * mm]
    c.setFillColor(C_CARD)
    c.rect(MARGIN, y_cursor - 7.5 * mm, content_w, 7.5 * mm, fill=1, stroke=0)
    c.setFillColor(C_INK)
    c.setFont(f_bold, 7.3)
    headers = ["NO", "KATMAN & MALZEME", "İŞLEV", "KALINLIK", "λ / R-DEĞERİ"]
    for hx, htext in zip(col_xs, headers):
        c.drawString(hx + 3, y_cursor - 5.2 * mm, htext)
    y_cursor -= 7.5 * mm

    for layer in design.wall_layers:
        row_h = 11.2 * mm
        c.setStrokeColor(C_LINE)
        c.setLineWidth(0.5)
        c.line(MARGIN, y_cursor - row_h, PAGE_W - MARGIN, y_cursor - row_h)

        c.setFillColor(colors.HexColor(layer.color_hex))
        c.roundRect(col_xs[0] + 2, y_cursor - 7.8 * mm, 6 * mm, 5 * mm, 1.5, fill=1, stroke=0)
        _draw_wrapped_text(c, layer.name, col_xs[1] + 2, y_cursor - 2.2 * mm, 64 * mm, f_bold, 7.5, C_INK, 9.4)
        _draw_wrapped_text(c, layer.role, col_xs[2] + 2, y_cursor - 2.2 * mm, 48 * mm, f_reg, 6.9, C_INK2, 8.8)
        c.setFillColor(C_INK)
        c.setFont(f_semi, 7.8)
        c.drawString(col_xs[3] + 3, y_cursor - 6.6 * mm, f"{layer.thickness_mm} mm")
        c.drawString(col_xs[4] + 3, y_cursor - 6.6 * mm, f"{layer.lambda_w_mk} · R={layer.r_value:.2f}")
        y_cursor -= row_h

    # İç/Dış Doku + Doğrama + Havalandırma Kutusu
    y_cursor -= 6 * mm
    spec_h = 52 * mm
    c.setFillColor(C_CARD)
    c.setStrokeColor(C_LINE)
    c.roundRect(MARGIN, y_cursor - spec_h, content_w, spec_h, 8, fill=1, stroke=1)
    specs_pairs = [
        ("DIŞ CEPHE DOKUSU", design.exterior_finish_label),
        ("İÇ DUVAR DOKUSU", design.interior_finish_label),
        ("DOĞRAMA & CAM", design.glazing_spec),
        ("GÖLGELEME SİSTEMİ", design.shading_strategy),
        ("DOĞAL HAVALANDIRMA", f"{design.ventilation.strategy}"),
        ("ISIL KÜTLE FAZ KAYMASI", f"{design.thermal_mass_hours} saat · Gece-gündüz sıcaklık farkı sönümlemesi"),
    ]
    sy = y_cursor - 4.5 * mm
    for k, v in specs_pairs:
        c.setFillColor(C_GOLD)
        c.setFont(f_bold, 6.8)
        c.drawString(MARGIN + 9, sy - 2.8 * mm, k)
        end_y = _draw_wrapped_text(c, v, MARGIN + 45 * mm, sy, content_w - 49 * mm, f_reg, 7.5, C_INK, 9.6)
        sy = min(sy - 7.4 * mm, end_y - 2.2 * mm)

    # 3B Güneş & Rüzgâr Analizi Görseli
    y_cursor -= spec_h + 7 * mm
    c.setFillColor(C_INK)
    c.setFont(f_bold, 9.5)
    c.drawString(MARGIN, y_cursor, "3B GÜNEŞ IŞINLARI, RÜZGÂR AKIŞI VE EĞİMLİ ARAZİ VAZİYETİ")
    y_cursor -= 4 * mm
    sw_h = 74 * mm
    c.setFillColor(C_DARK_BG)
    c.roundRect(MARGIN, y_cursor - sw_h, content_w, sw_h, 9, fill=1, stroke=0)
    sw_img = _decode_data_url(req.snapshot_solar_wind)
    if sw_img:
        c.drawImage(
            sw_img,
            MARGIN + 2,
            y_cursor - sw_h + 2,
            width=content_w - 4,
            height=sw_h - 4,
            preserveAspectRatio=True,
            anchor="c",
            mask="auto",
        )
    else:
        c.setFillColor(colors.HexColor("#8C919E"))
        c.setFont(f_reg, 9.5)
        c.drawCentredString(PAGE_W / 2, y_cursor - sw_h / 2, "3B Güneş & Hâkim Rüzgâr Vaziyet Görünümü")

    c.showPage()

    # =========================================================================
    # SAYFA 4: ÇATI AÇIK İÇ KESİT, ODA PROGRAMI & MİMARİ NOTLAR
    # =========================================================================
    _draw_header_footer(c, design, 4, 4, "İç Mekân Programı, Kesit Görünümü ve Mimarlık Notları", f_reg, f_bold)

    y_cursor = PAGE_H - 24 * mm
    c.setFillColor(C_INK)
    c.setFont(f_bold, 10)
    c.drawString(MARGIN, y_cursor, "3B ÇATI AÇIK İÇ MEKÂN & DOKU KESİTİ")
    y_cursor -= 4.5 * mm

    cut_h = 88 * mm
    c.setFillColor(C_DARK_BG)
    c.roundRect(MARGIN, y_cursor - cut_h, content_w, cut_h, 9, fill=1, stroke=0)
    cut_img = _decode_data_url(req.snapshot_cutaway)
    if cut_img:
        c.drawImage(
            cut_img,
            MARGIN + 2,
            y_cursor - cut_h + 2,
            width=content_w - 4,
            height=cut_h - 4,
            preserveAspectRatio=True,
            anchor="c",
            mask="auto",
        )
    else:
        c.setFillColor(colors.HexColor("#8C919E"))
        c.setFont(f_reg, 9.5)
        c.drawCentredString(PAGE_W / 2, y_cursor - cut_h / 2, "3B Çatı Açık İç Plan Görünümü")

    # Oda Alan & Gün Işığı Programı Tablosu
    y_cursor -= cut_h + 10 * mm
    c.setFillColor(C_INK)
    c.setFont(f_bold, 10)
    c.drawString(MARGIN, y_cursor, f"MİMARİ MAHAL LİSTESİ ({design.program} · TOPLAM {design.total_area_m2} m²)")
    y_cursor -= 5.5 * mm

    r_cols = [MARGIN, MARGIN + 46 * mm, MARGIN + 69 * mm, MARGIN + 85 * mm, MARGIN + 112 * mm]
    c.setFillColor(C_CARD)
    c.rect(MARGIN, y_cursor - 7.5 * mm, content_w, 7.5 * mm, fill=1, stroke=0)
    c.setFillColor(C_INK)
    c.setFont(f_bold, 7.2)
    for hx, htext in zip(r_cols, ["MAHAL", "KAT", "ALAN", "YÖNELİM", "BİYOKLİMATİK ROLÜ"]):
        c.drawString(hx + 3, y_cursor - 5.2 * mm, htext)
    y_cursor -= 7.5 * mm

    for room in design.rooms:
        rh = 11.2 * mm
        c.setStrokeColor(C_LINE)
        c.setLineWidth(0.5)
        c.line(MARGIN, y_cursor - rh, PAGE_W - MARGIN, y_cursor - rh)
        _draw_wrapped_text(c, room.name, r_cols[0] + 2, y_cursor - 2.3 * mm, 43 * mm, f_semi, 7.5, C_INK, 9.2)
        c.setFillColor(C_INK2)
        c.setFont(f_reg, 7.2)
        c.drawString(r_cols[1] + 2, y_cursor - 6.6 * mm, room.floor)
        c.setFillColor(C_INK)
        c.setFont(f_bold, 7.6)
        c.drawString(r_cols[2] + 2, y_cursor - 6.6 * mm, f"{room.area_m2} m²")
        c.setFillColor(C_GOLD)
        c.setFont(f_semi, 7.1)
        c.drawString(r_cols[3] + 2, y_cursor - 6.6 * mm, room.orientation[:16])
        _draw_wrapped_text(c, room.daylight_note, r_cols[4] + 2, y_cursor - 2.1 * mm, content_w - 114 * mm, f_reg, 6.9, C_INK2, 8.8)
        y_cursor -= rh

    # Son Mimari Not & Sorumluluk Bandı
    y_cursor -= 9 * mm
    note_box_h = 28 * mm
    c.setFillColor(C_GOLD_BG)
    c.setStrokeColor(C_GOLD)
    c.setLineWidth(0.8)
    c.roundRect(MARGIN, y_cursor - note_box_h, content_w, note_box_h, 8, fill=1, stroke=1)
    c.setFillColor(C_INK)
    c.setFont(f_bold, 8.5)
    c.drawString(MARGIN + 10, y_cursor - 7 * mm, "SONRAKİ ADIM & UYGULAMA NOTU")
    note_txt = (
        "Bu doküman; seçilen parselin uydu topografisi, meteorolojik arşivi ve TS 825 ısı fiziği ilkeleriyle oluşturulmuş "
        "<b>biyoklimatik ön mimari tasarım reçetesidir</b>. Ruhsat ve uygulama aşamasında parselin resmî imar çapı, zemin etüdü "
        "ve statik proje hesaplarıyla kesinleştirilir. Proje koduyla (<b>"
        + design.project_code
        + "</b>) SolaForm mimarlık ekibiyle doğrudan paylaşılabilir."
    )
    _draw_wrapped_text(c, note_txt, MARGIN + 10, y_cursor - 10.5 * mm, content_w - 20, f_reg, 7.9, C_INK2, 11.5)

    c.showPage()
    c.save()
    return buf.getvalue()
