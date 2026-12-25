import { getApiBaseUrl } from "./apiBaseUrl";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly fieldErrors: Record<string, string> = {},
    readonly payload: unknown = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  csrfToken?: string;
  signal?: AbortSignal;
};

function getMessages(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(getMessages);
  if (typeof value === "object" && value !== null) {
    return Object.values(value).flatMap(getMessages);
  }
  return [];
}

function getErrorDetails(
  payload: unknown,
  status: number,
): { message: string; fieldErrors: Record<string, string> } {
  const fieldErrors: Record<string, string> = {};
  const generalMessages: string[] = [];

  if (typeof payload === "object" && payload !== null) {
    for (const [field, value] of Object.entries(payload)) {
      const messages = getMessages(value);
      if (field === "detail" || field === "non_field_errors") {
        generalMessages.push(...messages);
      } else if (messages.length > 0) {
        fieldErrors[field] = messages.join(" ");
      }
    }
  }

  if (generalMessages.length > 0) {
    return { message: generalMessages.join(" "), fieldErrors };
  }

  const fieldMessages = Object.entries(fieldErrors).map(([field, message]) => {
    const label = field.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());
    return `${label}: ${message}`;
  });
  if (fieldMessages.length > 0) {
    return { message: fieldMessages.join(" "), fieldErrors };
  }

  if (status === 403) {
    return {
      message: "We couldn't verify your request. Refresh the page and try again.",
      fieldErrors,
    };
  }
  if (status >= 500) {
    return {
      message: "Something went wrong on our end. Please try again later.",
      fieldErrors,
    };
  }
  if (status === 409) {
    return {
      message: "Some of this information is already in use. Check your details and try again.",
      fieldErrors,
    };
  }
  return {
    message: "We couldn't complete your request. Check your details and try again.",
    fieldErrors,
  };
}

export async function apiRequest<Response>(
  path: string,
  options: RequestOptions = {},
): Promise<Response> {
  const headers = new Headers({ Accept: "application/json" });
  if (options.body !== undefined) headers.set("Content-Type", "application/json");
  if (options.csrfToken) headers.set("X-CSRFToken", options.csrfToken);

  let response: globalThis.Response;
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, {
      method: options.method ?? "GET",
      credentials: "include",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(
      "We couldn't connect to the service. Check your connection and try again.",
      0,
    );
  }

  if (response.status === 204) return undefined as Response;

  const responseText = await response.text();
  let payload: unknown = null;
  if (responseText) {
    try {
      payload = JSON.parse(responseText) as unknown;
    } catch {
      if (response.ok) {
        throw new ApiError(
          "The service returned an unexpected response. Please try again.",
          response.status,
        );
      }
    }
  }

  if (!response.ok) {
    let { message, fieldErrors } = getErrorDetails(payload, response.status);
    const isSessionEndedPayload =
      typeof payload === "object" &&
      payload !== null &&
      (payload as { code?: string }).code === "session_ended";
    if (message === "Authentication credentials were not provided.") {
      message = "Your session has expired or was signed out from another device. Please sign in again.";
    }
    if (isSessionEndedPayload || (response.status === 403 && message.includes("signed out"))) {
      window.dispatchEvent(
        new CustomEvent("dhansetu:session-ended", { detail: { message } }),
      );
    }
    throw new ApiError(message, response.status, fieldErrors, payload);
  }
  if (payload === null) {
    throw new ApiError(
      "The service returned an empty response. Please try again.",
      response.status,
    );
  }
  return payload as Response;
}

export type PaginatedResponse<Result> = {
  count: number;
  next: string | null;
  previous: string | null;
  results: Result[];
};

function toRelativeApiPath(nextUrl: string, baseUrl: string): string {
  const resolvedBase = new URL(baseUrl, window.location.origin);
  const resolvedNext = new URL(nextUrl, resolvedBase);
  const basePath = resolvedBase.pathname.replace(/\/+$/, "");
  if (resolvedNext.pathname.startsWith(basePath)) {
    return `${resolvedNext.pathname.slice(basePath.length)}${resolvedNext.search}`;
  }
  return `${resolvedNext.pathname}${resolvedNext.search}`;
}

export async function fetchAllPages<Result>(
  path: string,
  signal?: AbortSignal,
): Promise<Result[]> {
  const baseUrl = getApiBaseUrl();
  const results: Result[] = [];
  let nextPath: string | null = path;
  const visited = new Set<string>();

  while (nextPath && !visited.has(nextPath)) {
    visited.add(nextPath);
    const page: PaginatedResponse<Result> = await apiRequest<PaginatedResponse<Result>>(
      nextPath,
      { signal },
    );
    results.push(...page.results);
    nextPath = page.next ? toRelativeApiPath(page.next, baseUrl) : null;
  }

  return results;
}
