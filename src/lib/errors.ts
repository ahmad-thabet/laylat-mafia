import { NextResponse } from "next/server";
import { ZodError } from "zod";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message?: string,
  ) {
    super(message ?? code);
  }
}

export function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export function handleError(e: unknown) {
  if (e instanceof ApiError) return errorResponse(e.status, e.code, e.message);
  if (e instanceof ZodError) {
    // v0.14: invalid emoji is its own stable code.
    if (e.issues.some((i) => i.message.startsWith("invalid_emoji:"))) return errorResponse(400, "INVALID_EMOJI", e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    return errorResponse(400, "INVALID_INPUT", e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }
  // Never log request headers or tokens: only the error itself.
  console.error("Unhandled API error:", e instanceof Error ? e.message : "unknown");
  return errorResponse(500, "INTERNAL", "Something went wrong");
}

/** Wrap a route handler so thrown errors become `{ error: { code, message } }`. */
export function route<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      return handleError(e);
    }
  };
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ApiError(400, "INVALID_JSON", "Body must be valid JSON");
  }
}
