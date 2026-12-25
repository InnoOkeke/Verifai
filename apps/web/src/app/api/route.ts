import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = async (request: NextRequest): Promise<NextResponse> => {
  const upstreamBase = process.env.VERIFAI_API_UPSTREAM?.replace(/\/+$/, "");
  if (!upstreamBase) {
    return NextResponse.json(
      { error: "API upstream is not configured" },
      { status: 503 }
    );
  }

  const headers = new Headers({ accept: "application/json" });
  const proxySecret = process.env.VERIFAI_PROXY_SECRET;
  if (proxySecret) {
    headers.set("x-verifai-proxy-secret", proxySecret);
  }

  try {
    const res = await fetch(`${upstreamBase}/${request.nextUrl.search}`, {
      method: "GET",
      headers,
      cache: "no-store",
    });
    const body = await res.arrayBuffer();
    return new NextResponse(body, {
      status: res.status,
      headers: {
        "content-type": res.headers.get("content-type") ?? "application/json",
        "cache-control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to reach Verifai API service" },
      { status: 502 }
    );
  }
};
