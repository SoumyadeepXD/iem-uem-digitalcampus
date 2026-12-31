import type { BuildingOut, LevelOut, PlaceOut } from './client'
import type { components } from './schema'

export type LinkOut = components['schemas']['LinkOut']
export type PathAdminOut = components['schemas']['PathAdminOut']
export type JobOut = components['schemas']['JobOut']
export type ValidationReport = components['schemas']['ValidationReport']

let _adminToken = ''

export function getAdminToken(): string {
  return _adminToken
}

export function setAdminToken(token: string): void {
  _adminToken = token.trim()
}

async function adminFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (_adminToken) {
    headers.set('Authorization', `Bearer ${_adminToken}`)
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const res = await fetch(path, { ...init, headers })
  if (!res.ok) {
    let detail = res.statusText
    try {
      const body = await res.json()
      if (body && typeof body.detail === 'string') detail = body.detail
    } catch {
      // ignore
    }
    throw new Error(`${res.status}: ${detail}`)
  }
  return res.json() as Promise<T>
}

export const adminApi = {
  listLevels: () => adminFetch<LevelOut[]>('/api/admin/levels'),
  createLevel: (body: components['schemas']['LevelCreate']) =>
    adminFetch<LevelOut>('/api/admin/levels', { method: 'POST', body: JSON.stringify(body) }),
  updateLevel: (id: string, body: components['schemas']['LevelUpdate']) =>
    adminFetch<LevelOut>(`/api/admin/levels/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteLevel: (id: string) =>
    adminFetch<{ ok: boolean }>(`/api/admin/levels/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  uploadPlan: (levelId: string, file: File) => {
    const fd = new FormData()
    fd.append('file', file)
    return adminFetch<{ level: LevelOut; job_id: string | null }>(
      `/api/admin/levels/${encodeURIComponent(levelId)}/plan`,
      { method: 'POST', body: fd },
    )
  },
  calibrateLevel: (levelId: string, p1: [number, number], p2: [number, number], meters: number) =>
    adminFetch<LevelOut>(`/api/admin/levels/${encodeURIComponent(levelId)}/calibrate`, {
      method: 'POST',
      body: JSON.stringify({ p1, p2, meters }),
    }),

  scanRaw: () =>
    adminFetch<{
      scanned: Array<{
        path_id: string
        video_file: string
        level_id: string
        status: string
        warnings: string[]
      }>
      warnings: string[]
    }>('/api/admin/paths/scan', { method: 'POST' }),
  listPaths: (includeDraft = 1) =>
    adminFetch<PathAdminOut[]>(`/api/admin/paths?include_draft=${includeDraft}`),
  updatePath: (id: string, body: components['schemas']['PathUpdate']) =>
    adminFetch<PathAdminOut>(`/api/admin/paths/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  processPath: (id: string, reprocess = true) =>
    adminFetch<JobOut>(
      `/api/admin/paths/${encodeURIComponent(id)}/process?reprocess=${reprocess}`,
      { method: 'POST' },
    ),
  getJob: (id: string) => adminFetch<JobOut>(`/api/admin/jobs/${encodeURIComponent(id)}`),
  listJobs: (kind?: string) =>
    adminFetch<JobOut[]>(`/api/admin/jobs${kind ? `?kind=${encodeURIComponent(kind)}` : ''}`),
  publishReadyOnLevel: (levelId: string) =>
    adminFetch<{ published: string[]; count: number }>(
      `/api/admin/levels/${encodeURIComponent(levelId)}/publish-ready`,
      { method: 'POST' },
    ),
  publishAllReady: () =>
    adminFetch<{ published: string[]; count: number }>('/api/admin/publish-all-ready', {
      method: 'POST',
    }),
  autoConfirmLinks: () =>
    adminFetch<{ ok: boolean }>('/api/admin/links/auto-confirm', { method: 'POST' }),
  linkByVideo: (body: Record<string, unknown>) =>
    adminFetch<{ ok: boolean; link_id: string }>('/api/admin/links/by-video', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  listLinks: () => adminFetch<LinkOut[]>('/api/admin/links'),
  proposeLinks: (levelId: string) =>
    adminFetch<{ created: LinkOut[]; warnings: string[] }>(
      `/api/admin/links/propose?level=${encodeURIComponent(levelId)}`,
      { method: 'POST' },
    ),
  proposeLiftLinks: () =>
    adminFetch<{ created: LinkOut[]; warnings: string[] }>('/api/admin/links/propose-lifts', {
      method: 'POST',
    }),
  createLink: (body: components['schemas']['LinkCreate']) =>
    adminFetch<LinkOut>('/api/admin/links', { method: 'POST', body: JSON.stringify(body) }),
  updateLink: (id: string, body: components['schemas']['LinkUpdate']) =>
    adminFetch<LinkOut>(`/api/admin/links/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteLink: (id: string) =>
    adminFetch<{ ok: boolean }>(`/api/admin/links/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  listPlaces: () => adminFetch<PlaceOut[]>('/api/admin/places'),
  createPlace: (body: components['schemas']['PlaceCreate']) =>
    adminFetch<PlaceOut>('/api/admin/places', { method: 'POST', body: JSON.stringify(body) }),
  updatePlace: (id: string, body: components['schemas']['PlaceUpdate']) =>
    adminFetch<PlaceOut>(`/api/admin/places/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deletePlace: (id: string) =>
    adminFetch<{ ok: boolean }>(`/api/admin/places/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  listBuildings: () => adminFetch<BuildingOut[]>('/api/admin/buildings'),
  createBuilding: (body: components['schemas']['BuildingCreate']) =>
    adminFetch<BuildingOut>('/api/admin/buildings', { method: 'POST', body: JSON.stringify(body) }),
  updateBuilding: (id: string, body: components['schemas']['BuildingUpdate']) =>
    adminFetch<BuildingOut>(`/api/admin/buildings/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteBuilding: (id: string) =>
    adminFetch<{ ok: boolean }>(`/api/admin/buildings/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  validate: () => adminFetch<ValidationReport>('/api/admin/validate'),
  exportSeed: () => adminFetch<{ ok: boolean; path: string }>('/api/admin/export-seed', { method: 'POST' }),
  backupNow: () =>
    adminFetch<{ ok: boolean; db_backup: string; seed_path: string }>('/api/admin/backup', {
      method: 'POST',
    }),
  rebuild: () => adminFetch<{ ok: boolean }>('/api/admin/rebuild', { method: 'POST' }),
  setExterior: (body: components['schemas']['ExteriorVideoConfig']) =>
    adminFetch<components['schemas']['ExteriorVideoConfig']>('/api/admin/exterior', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
}
