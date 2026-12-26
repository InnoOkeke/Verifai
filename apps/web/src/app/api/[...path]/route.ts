import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const FORWARDED_REQUEST_HEADERS = [
  "content-type",
  "accept",
  "authorization",
  "cookie",
  "x-payment",
  "user-agent",
] as const;

const proxyToUpstream = async (
  request: NextRequest,
  targetPath: string
): Promise<NextResponse> => {
  const upstreamBase = process.env.VERIFAI_API_UPSTREAM?.replace(/\/+$/, "");
  if (!upstreamBase) {
    return NextResponse.json(
      { error: "API upstream is not configured" },
      { status: 503 }
    );
  }

  const upstreamUrl = `${upstreamBase}${targetPath}${request.nextUrl.search}`;
  const headers = new Headers();

  for (const key of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(key);
    if (value) {
      headers.set(key, value);
    }
  }

  const proxySecret = process.env.VERIFAI_PROXY_SECRET;
  if (proxySecret) {
    headers.set("x-verifai-proxy-secret", proxySecret);
  }

  const method = request.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD";
  const body = hasBody ? await request.arrayBuffer() : undefined;
  const nonEmptyBody = body && body.byteLength > 0 ? body : undefined;
  if (!nonEmptyBody) {
    headers.delete("content-type");
  }

  let upstreamRes: Response;
  try {
    upstreamRes = await fetch(upstreamUrl, {
      method,
      headers,
      body: nonEmptyBody,
      cache: "no-store",
      redirect: "manual",
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to reach Verifai API service" },
      { status: 502 }
    );
  }

  const responseHeaders = new Headers();
  const contentType = upstreamRes.headers.get("content-type");
  if (contentType) {
    responseHeaders.set("content-type", contentType);
  }
  const contentDisposition = upstreamRes.headers.get("content-disposition");
  if (contentDisposition) {
    responseHeaders.set("content-disposition", contentDisposition);
  }

  const cacheControl = upstreamRes.headers.get("cache-control");
  responseHeaders.set("cache-control", cacheControl ?? "no-store");

  const setCookies =
    typeof upstreamRes.headers.getSetCookie === "function"
      ? upstreamRes.headers.getSetCookie()
      : [];
  for (const cookieHeader of setCookies) {
    responseHeaders.append("set-cookie", cookieHeader);
  }

  const payload = await upstreamRes.arrayBuffer();
  return new NextResponse(payload, {
    status: upstreamRes.status,
    headers: responseHeaders,
  });
};

type RouteContext = {
  params: Promise<{ path: string[] }>;
};

const handleRequest = async (
  request: NextRequest,
  context: RouteContext
): Promise<NextResponse> => {
  const { path } = await context.params;
  const targetPath = `/${path.join("/")}`;
  return proxyToUpstream(request, targetPath);
};

export const GET = handleRequest;
export const POST = handleRequest;
export const PUT = handleRequest;
export const PATCH = handleRequest;
export const DELETE = handleRequest;
export const OPTIONS = handleRequest;
export const HEAD = handleRequest;
