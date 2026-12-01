/**
 * SolaForm Biyoklimatik Backend API İstemcisi
 * Vite dev proxy üzerinden `/api/*` isteklerini FastAPI (127.0.0.1:8000) servisine yönlendirir.
 */

const API_BASE = '/api';

async function jsonRequest(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`API ${res.status}: ${text || res.statusText}`);
  }
  return res.json();
}

export async function checkBackendHealth() {
  try {
    const data = await jsonRequest('/health');
    return data?.status === 'ok';
  } catch {
    return false;
  }
}

export async function searchTurkeyLocations(query) {
  const q = (query || '').trim();
  if (q.length < 2) return [];
  try {
    const data = await jsonRequest(`/geocode?q=${encodeURIComponent(q)}`);
    return data?.results || [];
  } catch {
    return [];
  }
}

export async function analyzeSiteOnBackend({ lat, lng, polygon = null, label = null }) {
  return jsonRequest('/analyze-site', {
    method: 'POST',
    body: JSON.stringify({ lat, lng, polygon, label }),
  });
}

export async function generateDesignOnBackend(payload) {
  return jsonRequest('/generate-design', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function exportArchitecturalPdf({
  design,
  snapshotPerspective = null,
  snapshotSolarWind = null,
  snapshotCutaway = null,
}) {
  const res = await fetch(`${API_BASE}/export-pdf`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      design,
      snapshot_perspective: snapshotPerspective,
      snapshot_solar_wind: snapshotSolarWind,
      snapshot_cutaway: snapshotCutaway,
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`PDF hatası (${res.status}): ${text || res.statusText}`);
  }
  const blob = await res.blob();
  const filename = `SolaForm-${design.project_code || 'Rapor'}.pdf`;
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(url), 4000);
  return filename;
}
