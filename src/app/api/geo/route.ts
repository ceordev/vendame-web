import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const raw = (
    request.headers.get("cf-ipcountry") ??
    request.headers.get("x-vercel-ip-country") ??
    ""
  )
    .trim()
    .toUpperCase();

  const country =
    /^[A-Z]{2}$/.test(raw) && raw !== "XX" && raw !== "T1" ? raw : null;

  return NextResponse.json(
    { country },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
