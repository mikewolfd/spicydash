/**
 * Translates raw network, HTTP, and parsing errors into plain, citizen-safe
 * messages (CL-UX-1 UX-22, UX-24, UX-43). No raw error bodies, stack traces,
 * exception names, or HTTP status codes may reach the rendered interface.
 */

export type FetchErrorKind =
  | 'not-found'
  | 'network'
  | 'timeout'
  | 'server'
  | 'bad-response'
  | 'unknown';

export interface SafeErrorInfo {
  kind: FetchErrorKind;
  retryable: boolean;
  userMessage: string;
  status?: number;
}

export class ApiError extends Error {
  readonly kind: FetchErrorKind;
  readonly retryable: boolean;
  readonly status?: number;

  constructor(
    userMessage: string,
    options: { kind: FetchErrorKind; retryable: boolean; status?: number }
  ) {
    super(userMessage);
    this.name = 'ApiError';
    this.kind = options.kind;
    this.retryable = options.retryable;
    this.status = options.status;
  }
}

const RAW_TECH_LEAK_PATTERN =
  /<!doctype|<html\b|<body\b|<head\b|<title\b|<script\b|\b(?:failed to fetch|unexpected token|networkerror|load failed|abort(?:ed|error)|syntaxerror|typeerror|referenceerror|econnrefused|etimedout|enotfound|json\.parse|internal server error)\b|\bhttp\s*[45]\d{2}\b|\b[45]\d{2}\s+(?:internal|bad|not found|service)/i;

export function buildDefaultLoadError(subject = 'this information'): string {
  return `Couldn’t load ${subject}. Check your connection and try again.`;
}

export function classifyFetchError(
  err: unknown,
  subject = 'this information'
): SafeErrorInfo {
  if (err instanceof ApiError) {
    return {
      kind: err.kind,
      retryable: err.retryable,
      userMessage: err.message,
      status: err.status,
    };
  }
  if (err && typeof err === 'object') {
    const rec = err as { name?: unknown; message?: unknown };
    const name = typeof rec.name === 'string' ? rec.name : '';
    const msg = typeof rec.message === 'string' ? rec.message : '';
    if (name === 'AbortError' || /timeout|timed out/i.test(msg)) {
      return {
        kind: 'timeout',
        retryable: true,
        userMessage: `This request took too long while loading ${subject}. Please try again.`,
      };
    }
    if (/failed to fetch|networkerror|load failed|fetch/i.test(msg)) {
      return {
        kind: 'network',
        retryable: true,
        userMessage: buildDefaultLoadError(subject),
      };
    }
    if (name === 'SyntaxError' || /unexpected token|json/i.test(msg)) {
      return {
        kind: 'bad-response',
        retryable: true,
        userMessage: buildDefaultLoadError(subject),
      };
    }
  }
  return {
    kind: 'unknown',
    retryable: true,
    userMessage: buildDefaultLoadError(subject),
  };
}

/**
 * Guarantees a safe citizen-facing string even when a caller receives an
 * arbitrary error string from upstream state or props.
 */
export function sanitizeUserErrorText(
  raw: string | null | undefined,
  subject = 'this information'
): string {
  const cleaned = (raw ?? '').trim();
  if (!cleaned || RAW_TECH_LEAK_PATTERN.test(cleaned)) {
    return buildDefaultLoadError(subject);
  }
  return cleaned;
}

export function toUserSafeErrorMessage(
  err: unknown,
  subject = 'this information'
): string {
  return classifyFetchError(err, subject).userMessage;
}
