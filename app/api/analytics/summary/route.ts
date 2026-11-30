import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { buildAnalyticsSummary, readLocalVisits } from "@/lib/analytics";
import { getAllData } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  }

  const [visits, data] = await Promise.all([readLocalVisits(), getAllData()]);
  const summary = buildAnalyticsSummary(visits, data.lessons, data.series);
  return NextResponse.json(summary);
}
