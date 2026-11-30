import { NextResponse } from "next/server";
import {
  classifyReferrerSource,
  isBotUserAgent,
  recordLocalVisit,
} from "@/lib/analytics";

export async function POST(request: Request) {
  try {
    const ua = request.headers.get("user-agent") || "";
    if (isBotUserAgent(ua)) {
      return NextResponse.json({ ok: true, skipped: "bot" });
    }

    const body = (await request.json()) as {
      visitorId?: string;
      path?: string;
      referrer?: string;
      device?: string;
    };
    const visitorId = String(body.visitorId || "").trim().slice(0, 64);
    const visitPath = String(body.path || "/").trim().slice(0, 200);
    if (!visitorId || visitPath.startsWith("/admin")) {
      return NextResponse.json({ ok: true, skipped: true });
    }

    const device = body.device === "mobile" ? "mobile" : "desktop";
    const source = classifyReferrerSource(String(body.referrer || ""));
    const country = request.headers.get("cf-ipcountry") || "LOCAL";

    await recordLocalVisit({
      visitorId,
      path: visitPath,
      country,
      source,
      device,
      visitedAt: new Date().toISOString(),
    });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
