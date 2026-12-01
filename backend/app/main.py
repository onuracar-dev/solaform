from __future__ import annotations

from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

from .schemas import (
    DesignGenerateRequest,
    DesignRecipeResult,
    PdfExportRequest,
    SiteAnalysisResult,
    SiteAnalyzeRequest,
)
from .services.bioclimatic_rules import generate_bioclimatic_design
from .services.pdf_report import generate_architectural_pdf
from .services.site_analyzer import analyze_site, geocode_turkey_query

app = FastAPI(
    title="SolaForm Biyoklimatik Mimari Kural Motoru API",
    version="1.0.0",
    description="Türkiye geneli parsel topografi/iklim analizi, 20 değişkenli TS 825 biyoklimatik tasarım kural motoru ve 4 sayfalık PDF rapor servisi.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
async def health():
    return {"status": "ok", "service": "solaform-bioclimatic-engine", "version": "1.0.0"}


@app.get("/api/geocode")
async def geocode(q: str = Query(..., min_length=2, max_length=120)):
    results = await geocode_turkey_query(q)
    return {"query": q, "results": results}


@app.post("/api/analyze-site", response_model=SiteAnalysisResult)
async def api_analyze_site(req: SiteAnalyzeRequest):
    return await analyze_site(req)


@app.post("/api/generate-design", response_model=DesignRecipeResult)
async def api_generate_design(req: DesignGenerateRequest):
    return generate_bioclimatic_design(req)


@app.post("/api/export-pdf")
async def api_export_pdf(req: PdfExportRequest):
    pdf_bytes = generate_architectural_pdf(req)
    filename = f"SolaForm-{req.design.project_code}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )
