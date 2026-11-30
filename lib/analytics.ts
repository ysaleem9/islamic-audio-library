import fs from "fs/promises";
import path from "path";
import type { Lesson, Series } from "./types";

export interface SiteVisitRecord {
  visitorId: string;
  path: string;
  country: string;
  source: string;
  device: "mobile" | "desktop";
  isBot?: boolean;
  visitedAt: string;
}

export interface AnalyticsSummary {
  activeNow: number;
  todayVisitors: number;
  todayViews: number;
  last7DaysVisitors: number;
  last7DaysViews: number;
  last30DaysVisitors: number;
  last30DaysViews: number;
  allTimeVisitors: number;
  allTimeViews: number;
  botHitsToday: number;
  botHitsLast7Days: number;
  botHitsLast30Days: number;
  botHitsAllTime: number;
  totalLessons: number;
  totalSeries: number;
  totalPlays: number;
  totalDownloads: number;
  dailyTrend: Array<{ date: string; visitors: number; views: number }>;
  sources: Array<{ name: string; count: number; pct: number }>;
  countries: Array<{ code: string; name: string; count: number; pct: number }>;
  devices: { mobile: number; desktop: number; mobilePct: number; desktopPct: number };
  topPages: Array<{ path: string; label: string; views: number; visitors: number }>;
  topLessons: Array<{ id: string; title: string; category: string; playsCount: number }>;
  topDownloadedLessons: Array<{ id: string; title: string; category: string; downloadsCount: number }>;
  generatedAt: string;
}

export const ARABIC_COUNTRY_NAMES: Record<string, string> = {
  QA: "قطر",
  JO: "الأردن",
  SA: "السعودية",
  PS: "فلسطين",
  EG: "مصر",
  AE: "الإمارات",
  KW: "الكويت",
  BH: "البحرين",
  OM: "عُمان",
  SY: "سوريا",
  LB: "لبنان",
  IQ: "العراق",
  YE: "اليمن",
  MA: "المغرب",
  DZ: "الجزائر",
  TN: "تونس",
  LY: "ليبيا",
  SD: "السودان",
  TR: "تركيا",
  US: "الولايات المتحدة",
  GB: "بريطانيا",
  DE: "ألمانيا",
  FR: "فرنسا",
  CA: "كندا",
  AU: "أستراليا",
  NL: "هولندا",
  SE: "السويد",
  MY: "ماليزيا",
  ID: "إندونيسيا",
  LOCAL: "معاينة محلية",
  UNKNOWN: "غير محددة",
};

export function isBotUserAgent(ua: string): boolean {
  return /bot|crawler|spider|slurp|mediapartners|facebookexternalhit|whatsapp|telegrambot|curl|wget|python|headless|lighthouse/i.test(
    ua || ""
  );
}

export function classifyReferrerSource(referrer: string): string {
  const raw = String(referrer || "").trim();
  if (!raw) return "دخول مباشر";
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase();
    if (host.includes("fatimahijazi.com") || host === "localhost" || host === "127.0.0.1") {
      return "دخول مباشر";
    }
    if (host.includes("google.")) return "بحث جوجل";
    if (host.includes("t.me") || host.includes("telegram.")) return "تيليجرام";
    if (host.includes("whatsapp.") || host.includes("wa.me")) return "واتساب";
    if (host.includes("youtube.") || host.includes("youtu.be")) return "يوتيوب";
    if (host.includes("facebook.") || host.includes("fb.com") || host.includes("m.facebook")) {
      return "فيسبوك";
    }
    if (host.includes("instagram.")) return "إنستغرام";
    if (host.includes("twitter.") || host.includes("x.com") || host === "t.co") return "منصة X";
    if (host.includes("bing.")) return "بحث Bing";
    return host.replace(/^www\./, "");
  } catch {
    return "دخول مباشر";
  }
}

const LOCAL_VISITS_FILE = path.join(process.cwd(), "data", "analytics_visits.json");

export async function recordLocalVisit(visit: SiteVisitRecord): Promise<void> {
  let list: SiteVisitRecord[] = [];
  try {
    const raw = await fs.readFile(LOCAL_VISITS_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) list = parsed;
  } catch {
    list = [];
  }
  list.push(visit);
  if (list.length > 20000) list = list.slice(-20000);
  await fs.mkdir(path.dirname(LOCAL_VISITS_FILE), { recursive: true });
  await fs.writeFile(LOCAL_VISITS_FILE, JSON.stringify(list), "utf8");
}

export async function readLocalVisits(): Promise<SiteVisitRecord[]> {
  try {
    const raw = await fs.readFile(LOCAL_VISITS_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function buildAnalyticsSummary(
  visits: SiteVisitRecord[],
  lessons: Lesson[],
  series: Series[]
): AnalyticsSummary {
  const now = Date.now();
  const fiveMinAgo = now - 5 * 60 * 1000;
  const todayStr = new Date().toISOString().slice(0, 10);
  const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
  const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;

  const activeSet = new Set<string>();
  const todaySet = new Set<string>();
  const last7Set = new Set<string>();
  const last30Set = new Set<string>();
  const allSet = new Set<string>();

  let todayViews = 0;
  let last7DaysViews = 0;
  let last30DaysViews = 0;
  let botHitsToday = 0;
  let botHitsLast7Days = 0;
  let botHitsLast30Days = 0;
  let botHitsAllTime = 0;
  let allTimeHumanViews = 0;

  const dailyMap = new Map<string, { visitors: Set<string>; views: number }>();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now - i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    dailyMap.set(d, { visitors: new Set(), views: 0 });
  }

  const sourceCounts = new Map<string, number>();
  const countryCounts = new Map<string, number>();
  const pageMap = new Map<string, { views: number; visitors: Set<string> }>();
  let mobileCount = 0;
  let desktopCount = 0;

  for (const v of visits) {
    const ts = new Date(v.visitedAt).getTime();
    if (Number.isNaN(ts)) continue;
    const dayStr = v.visitedAt.slice(0, 10);

    if (v.isBot) {
      botHitsAllTime += 1;
      if (dayStr === todayStr) botHitsToday += 1;
      if (ts >= sevenDaysAgo) botHitsLast7Days += 1;
      if (ts >= thirtyDaysAgo) botHitsLast30Days += 1;
      continue;
    }

    allTimeHumanViews += 1;
    allSet.add(v.visitorId);

    if (ts >= fiveMinAgo) activeSet.add(v.visitorId);
    if (dayStr === todayStr) {
      todayViews += 1;
      todaySet.add(v.visitorId);
    }
    if (ts >= sevenDaysAgo) {
      last7DaysViews += 1;
      last7Set.add(v.visitorId);
    }
    if (ts >= thirtyDaysAgo) {
      last30DaysViews += 1;
      last30Set.add(v.visitorId);

      const src = v.source || "دخول مباشر";
      sourceCounts.set(src, (sourceCounts.get(src) || 0) + 1);

      const country = (v.country || "UNKNOWN").toUpperCase();
      countryCounts.set(country, (countryCounts.get(country) || 0) + 1);

      if (v.device === "mobile") mobileCount += 1;
      else desktopCount += 1;

      const p = v.path || "/";
      const existingPage = pageMap.get(p) || { views: 0, visitors: new Set<string>() };
      existingPage.views += 1;
      existingPage.visitors.add(v.visitorId);
      pageMap.set(p, existingPage);
    }

    const dailyBucket = dailyMap.get(dayStr);
    if (dailyBucket) {
      dailyBucket.views += 1;
      dailyBucket.visitors.add(v.visitorId);
    }
  }

  const total30 = Math.max(1, last30DaysViews);
  const sources = Array.from(sourceCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, count]) => ({
      name,
      count,
      pct: Math.round((count / total30) * 100),
    }));

  const countries = Array.from(countryCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([code, count]) => ({
      code,
      name: ARABIC_COUNTRY_NAMES[code] || code,
      count,
      pct: Math.round((count / total30) * 100),
    }));

  const seriesById = new Map(series.map((s) => [s.id, s.title]));
  const lessonById = new Map(lessons.map((l) => [l.id, l.title]));

  const labelForPath = (p: string): string => {
    if (p === "/") return "الصفحة الرئيسية";
    if (p.startsWith("/series/")) {
      const id = decodeURIComponent(p.slice("/series/".length));
      return seriesById.get(id) ? `سلسلة: ${seriesById.get(id)}` : p;
    }
    if (p.startsWith("/lessons/")) {
      const id = decodeURIComponent(p.slice("/lessons/".length));
      return lessonById.get(id) ? `درس: ${lessonById.get(id)}` : p;
    }
    return p;
  };

  const topPages = Array.from(pageMap.entries())
    .sort((a, b) => b[1].views - a[1].views)
    .slice(0, 8)
    .map(([p, info]) => ({
      path: p,
      label: labelForPath(p),
      views: info.views,
      visitors: info.visitors.size,
    }));

  const totalPlays = lessons.reduce((sum, l) => sum + (l.playsCount || 0), 0);
  const totalDownloads = lessons.reduce((sum, l) => sum + (l.downloadsCount || 0), 0);
  const topLessons = [...lessons]
    .filter((l) => (l.playsCount || 0) > 0)
    .sort((a, b) => (b.playsCount || 0) - (a.playsCount || 0))
    .slice(0, 8)
    .map((l) => ({
      id: l.id,
      title: l.title,
      category: l.category,
      playsCount: l.playsCount || 0,
    }));
  const topDownloadedLessons = [...lessons]
    .filter((l) => (l.downloadsCount || 0) > 0)
    .sort((a, b) => (b.downloadsCount || 0) - (a.downloadsCount || 0))
    .slice(0, 8)
    .map((l) => ({
      id: l.id,
      title: l.title,
      category: l.category,
      downloadsCount: l.downloadsCount || 0,
    }));

  const deviceTotal = Math.max(1, mobileCount + desktopCount);

  return {
    activeNow: activeSet.size,
    todayVisitors: todaySet.size,
    todayViews,
    last7DaysVisitors: last7Set.size,
    last7DaysViews,
    last30DaysVisitors: last30Set.size,
    last30DaysViews,
    allTimeVisitors: allSet.size,
    allTimeViews: allTimeHumanViews,
    botHitsToday,
    botHitsLast7Days,
    botHitsLast30Days,
    botHitsAllTime,
    totalLessons: lessons.length,
    totalSeries: series.length,
    totalPlays,
    totalDownloads,
    dailyTrend: Array.from(dailyMap.entries()).map(([date, info]) => ({
      date,
      visitors: info.visitors.size,
      views: info.views,
    })),
    sources,
    countries,
    devices: {
      mobile: mobileCount,
      desktop: desktopCount,
      mobilePct: mobileCount + desktopCount > 0 ? Math.round((mobileCount / deviceTotal) * 100) : 0,
      desktopPct: mobileCount + desktopCount > 0 ? Math.round((desktopCount / deviceTotal) * 100) : 0,
    },
    topPages,
    topLessons,
    topDownloadedLessons,
    generatedAt: new Date().toISOString(),
  };
}
