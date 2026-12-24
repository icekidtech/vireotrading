import { drawingListSchema, drawingSchema, type Drawing, type DrawingStyle } from "./drawings";

/** Talking to the app's own drawing routes from the chart page. */
export class DrawingsError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call(path: string, init: RequestInit = {}) {
  const response = await fetch(path, {
    ...init,
    cache: "no-store",
    headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
  });
  if (response.status === 401) {
    // The session ended while the page was open. A real page load on purpose: /session/expired clears the cookies.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/session/expired");
  }
  if (!response.ok) {
    const message = ((await response.json().catch(() => null)) as { message?: string } | null)?.message;
    throw new DrawingsError(response.status, message ?? "Drawings are not available right now.");
  }
  return response;
}

export async function listDrawings(symbol: string, signal?: AbortSignal): Promise<Drawing[]> {
  const response = await call(`/api/drawings?symbol=${encodeURIComponent(symbol)}`, { signal });
  return drawingListSchema.parse(await response.json()).drawings;
}

export async function createDrawing(drawing: Drawing): Promise<Drawing> {
  const response = await call("/api/drawings", { method: "POST", body: JSON.stringify(drawing) });
  return drawingSchema.parse(await response.json());
}

export async function updateDrawing(id: string, changes: { data?: Drawing["data"]; style?: Partial<DrawingStyle> }): Promise<Drawing> {
  const response = await call(`/api/drawings/${id}`, { method: "PATCH", body: JSON.stringify(changes) });
  return drawingSchema.parse(await response.json());
}

export async function deleteDrawing(id: string): Promise<void> {
  try {
    await call(`/api/drawings/${id}`, { method: "DELETE" });
  } catch (error) {
    if (error instanceof DrawingsError && error.status === 404) return; // already gone: the aim is met
    throw error;
  }
}

/** Deletes several drawings with one request. */
export async function deleteDrawings(ids: string[]): Promise<void> {
  await call("/api/drawings/delete", { method: "POST", body: JSON.stringify({ ids }) });
}

/** Puts deleted drawings back (undo), with their old ids, in one request. */
export async function restoreDrawings(drawings: Drawing[]): Promise<void> {
  await call("/api/drawings/restore", { method: "POST", body: JSON.stringify({ drawings }) });
}
