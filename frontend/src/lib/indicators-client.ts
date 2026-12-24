import { indicatorListSchema, indicatorSchema, type Indicator, type IndicatorStyle, type MaParams } from "./indicators";

/** Talking to the app's own indicator routes from the chart page. */
export class IndicatorsError extends Error {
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
    throw new IndicatorsError(response.status, message ?? "Indicators are not available right now.");
  }
  return response;
}

export async function listIndicators(signal?: AbortSignal): Promise<Indicator[]> {
  const response = await call("/api/indicators", { signal });
  return indicatorListSchema.parse(await response.json()).indicators;
}

export async function createIndicator(indicator: Indicator): Promise<Indicator> {
  const response = await call("/api/indicators", { method: "POST", body: JSON.stringify(indicator) });
  return indicatorSchema.parse(await response.json());
}

export async function updateIndicator(id: string, changes: { params?: MaParams; style?: Partial<IndicatorStyle>; visible?: boolean }): Promise<Indicator> {
  const response = await call(`/api/indicators/${id}`, { method: "PATCH", body: JSON.stringify(changes) });
  return indicatorSchema.parse(await response.json());
}

export async function deleteIndicator(id: string): Promise<void> {
  try {
    await call(`/api/indicators/${id}`, { method: "DELETE" });
  } catch (error) {
    if (error instanceof IndicatorsError && error.status === 404) return; // already gone: the aim is met
    throw error;
  }
}
