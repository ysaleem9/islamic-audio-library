"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  BarChart3,
  Bot,
  Download,
  ExternalLink,
  Globe,
  Headphones,
  Info,
  Loader2,
  Monitor,
  RefreshCw,
  Share2,
  Smartphone,
  TrendingUp,
  UserCheck,
  Users,
} from "lucide-react";
import type { AnalyticsSummary } from "@/lib/analytics";

export function AdminAnalyticsPanel() {
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/analytics/summary", { cache: "no-store" });
      if (!res.ok) {
        setError("تعذر تحميل الإحصائيات حالياً");
        return;
      }
      const data = (await res.json()) as AnalyticsSummary;
      setSummary(data);
    } catch {
      setError("تعذر الاتصال بالخادم لجلب الإحصائيات");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary(false);
  }, [loadSummary]);

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#EBC6DD] bg-white p-12 flex items-center justify-center gap-2.5 text-sm text-[#8E3A7A] font-semibold">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span>جارٍ تحميل إحصائيات الزوار والاستماع...</span>
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center space-y-3">
        <p className="text-sm text-red-700 font-semibold">{error || "تعذر تحميل الإحصائيات"}</p>
        <button
          type="button"
          onClick={() => loadSummary(true)}
          className="px-4 py-2 rounded-xl bg-[#8E3A7A] text-white text-xs font-semibold cursor-pointer"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  const maxDailyViews = Math.max(1, ...summary.dailyTrend.map((d) => d.views));

  return (
    <div className="space-y-6">
      {/* Header + Explanation Banner */}
      <div className="rounded-2xl border border-[#EBC6DD] bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif-arabic text-2xl font-bold text-[#2D1626] flex items-center gap-2">
              <BarChart3 className="w-6 h-6 text-[#8E3A7A]" />
              <span>إحصائيات الزوار والتفاعل الحقيقي</span>
            </h2>
            <p className="text-xs text-[#6E4E65] mt-1">
              لوحة متابعة مبسطة لمعرفة عدد الأشخاص الحقيقيين، مصادر وصولهم، والدروس الأكثر استماعاً
            </p>
          </div>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => loadSummary(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FAF3F6] hover:bg-[#F3E2EC] border border-[#EBC6DD] text-xs font-bold text-[#8E3A7A] cursor-pointer disabled:opacity-60 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>تحديث الإحصائيات الآن</span>
          </button>
        </div>

        <div className="rounded-xl bg-[#FAF3F6] border border-[#EBC6DD] px-4 py-3 text-xs text-[#5C3D55] leading-relaxed flex items-start gap-2.5">
          <Info className="w-4 h-4 text-[#8E3A7A] shrink-0 mt-0.5" />
          <div>
            <strong className="text-[#2D1626]">كيف تُحسب هذه الأرقام؟</strong> يتم احتساب{" "}
            <strong>الزوار البشر الحقيقيين فقط</strong> عبر المتصفح، مع استبعاد عناكب البحث
            (Bots) وزيارات لوحة التحكم تلقائياً. «الزائر الفريد» يعني شخصاً واحداً حتى لو تصفح عدة
            صفحات، بينما «مشاهدات الصفحات» تعني إجمالي الصفحات التي فُتحت.
          </div>
        </div>
      </div>

      {/* Top 6 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {/* Live Active Now */}
        <div className="rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50/80 to-white p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-800">المتصفحون الآن</span>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              مباشر
            </span>
          </div>
          <div className="text-3xl font-extrabold text-emerald-900">{summary.activeNow}</div>
          <p className="text-[11px] text-emerald-800/80">شخص نشط خلال آخر 5 دقائق</p>
        </div>

        {/* Today */}
        <div className="rounded-2xl border border-[#EBC6DD] bg-white p-4 space-y-1.5">
          <div className="flex items-center justify-between text-[#8E3A7A]">
            <span className="text-xs font-bold">زوار اليوم (بشر)</span>
            <Users className="w-4 h-4" />
          </div>
          <div className="text-3xl font-extrabold text-[#2D1626]">{summary.todayVisitors}</div>
          <p className="text-[11px] text-[#6E4E65]">
            مشاهدات اليوم: <strong>{summary.todayViews}</strong> صفحة
          </p>
        </div>

        {/* Last 7 Days */}
        <div className="rounded-2xl border border-[#EBC6DD] bg-white p-4 space-y-1.5">
          <div className="flex items-center justify-between text-[#8E3A7A]">
            <span className="text-xs font-bold">آخر 7 أيام</span>
            <TrendingUp className="w-4 h-4" />
          </div>
          <div className="text-3xl font-extrabold text-[#2D1626]">{summary.last7DaysVisitors}</div>
          <p className="text-[11px] text-[#6E4E65]">
            مشاهدات الأسبوع: <strong>{summary.last7DaysViews}</strong>
          </p>
        </div>

        {/* Last 30 Days */}
        <div className="rounded-2xl border border-[#EBC6DD] bg-white p-4 space-y-1.5">
          <div className="flex items-center justify-between text-[#8E3A7A]">
            <span className="text-xs font-bold">آخر 30 يوماً</span>
            <Activity className="w-4 h-4" />
          </div>
          <div className="text-3xl font-extrabold text-[#2D1626]">{summary.last30DaysVisitors}</div>
          <p className="text-[11px] text-[#6E4E65]">
            التراكمي: <strong>{summary.allTimeVisitors}</strong> زائر
          </p>
        </div>

        {/* Total Audio Plays */}
        <div className="rounded-2xl border border-[#D4E6DA] bg-gradient-to-br from-[#F1F8F3] to-white p-4 space-y-1.5">
          <div className="flex items-center justify-between text-[#2E5741]">
            <span className="text-xs font-bold">مرات الاستماع</span>
            <Headphones className="w-4 h-4" />
          </div>
          <div className="text-3xl font-extrabold text-[#234533]">{summary.totalPlays}</div>
          <p className="text-[11px] text-[#4C7A60]">
            عبر <strong>{summary.totalLessons}</strong> درساً
          </p>
        </div>

        {/* Total MP3 Downloads */}
        <div className="rounded-2xl border border-[#EBC6DD] bg-gradient-to-br from-[#FDF5FA] to-white p-4 space-y-1.5">
          <div className="flex items-center justify-between text-[#8E3A7A]">
            <span className="text-xs font-bold">تحميلات MP3</span>
            <Download className="w-4 h-4" />
          </div>
          <div className="text-3xl font-extrabold text-[#6F2B5F]">{summary.totalDownloads || 0}</div>
          <p className="text-[11px] text-[#6E4E65]">إجمالي تحميلات الملفات الصوتية</p>
        </div>
      </div>

      {/* Humans vs Bots Distinction Card */}
      <div className="rounded-2xl border border-[#EBC6DD] bg-white p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="font-serif-arabic text-lg font-bold text-[#2D1626]">
            التمييز بين الزوار البشر الحقيقيين وعناكب البحث (البوتات)
          </h3>
          <p className="text-xs text-[#6E4E65] mt-0.5">
            تُفصل زيارات البوتات وعناكب جوجل تلقائياً عن أرقام الزوار الحقيقيين حتى لا تُضخّم الإحصائيات
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Real Humans */}
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-sm font-bold text-emerald-900">
                <UserCheck className="w-4 h-4 text-emerald-700" />
                <span>الزوار البشر الحقيقيون (متصفحات فعلية)</span>
              </span>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                مُعتمد في الإحصائيات
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-white p-2.5 border border-emerald-100">
                <div className="text-lg font-extrabold text-emerald-900">{summary.todayViews}</div>
                <div className="text-[11px] text-emerald-700">اليوم ({summary.todayVisitors} زائر)</div>
              </div>
              <div className="rounded-xl bg-white p-2.5 border border-emerald-100">
                <div className="text-lg font-extrabold text-emerald-900">{summary.last7DaysViews}</div>
                <div className="text-[11px] text-emerald-700">7 أيام ({summary.last7DaysVisitors} زائر)</div>
              </div>
              <div className="rounded-xl bg-white p-2.5 border border-emerald-100">
                <div className="text-lg font-extrabold text-emerald-900">{summary.last30DaysViews}</div>
                <div className="text-[11px] text-emerald-700">30 يوماً ({summary.last30DaysVisitors} زائر)</div>
              </div>
            </div>
          </div>

          {/* Bots & Crawlers */}
          <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-sm font-bold text-amber-950">
                <Bot className="w-4 h-4 text-amber-700" />
                <span>عناكب البحث والبوتات (Googlebot وغيرها)</span>
              </span>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold">
                مستبعدة من البشر
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-white p-2.5 border border-amber-100">
                <div className="text-lg font-extrabold text-amber-950">{summary.botHitsToday || 0}</div>
                <div className="text-[11px] text-amber-800">زيارة اليوم</div>
              </div>
              <div className="rounded-xl bg-white p-2.5 border border-amber-100">
                <div className="text-lg font-extrabold text-amber-950">{summary.botHitsLast7Days || 0}</div>
                <div className="text-[11px] text-amber-800">آخر 7 أيام</div>
              </div>
              <div className="rounded-xl bg-white p-2.5 border border-amber-100">
                <div className="text-lg font-extrabold text-amber-950">{summary.botHitsLast30Days || 0}</div>
                <div className="text-[11px] text-amber-800">آخر 30 يوماً</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 14-Day Activity Bar Chart */}
      <div className="rounded-2xl border border-[#EBC6DD] bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-serif-arabic text-lg font-bold text-[#2D1626]">
              نمو الزيارات اليومي (آخر 14 يوماً)
            </h3>
            <p className="text-xs text-[#6E4E65]">
              مرّر المؤشر فوق أي يوم لمعرفة عدد الأشخاص الفريدين وإجمالي الصفحات المفتوحة في ذلك اليوم
            </p>
          </div>
        </div>

        <div className="grid grid-cols-7 sm:grid-cols-14 gap-2 items-end h-44 pt-6 border-b border-[#F0DCE8] pb-2">
          {summary.dailyTrend.map((day) => {
            const heightPct = day.views > 0 ? Math.max(8, Math.round((day.views / maxDailyViews) * 100)) : 3;
            const shortDate = day.date.slice(5); // MM-DD
            return (
              <div
                key={day.date}
                title={`${day.date}: ${day.visitors} زائر فريد • ${day.views} مشاهدة`}
                className="flex flex-col items-center justify-end h-full gap-1.5 group"
              >
                <span className="text-[10px] font-bold text-[#8E3A7A] opacity-80 group-hover:opacity-100">
                  {day.views > 0 ? day.visitors : ""}
                </span>
                <div className="w-full max-w-[26px] flex-1 flex items-end">
                  <div
                    style={{ height: `${heightPct}%` }}
                    className={`w-full rounded-t-lg transition-all ${
                      day.views > 0
                        ? "bg-gradient-to-t from-[#8E3A7A] to-[#C86DAE] group-hover:from-[#6F2B5F] group-hover:to-[#8E3A7A]"
                        : "bg-[#F3E2EC]"
                    }`}
                  />
                </div>
                <span dir="ltr" className="text-[10px] text-[#6E4E65] font-mono">
                  {shortDate}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3 Breakdown Cards: Sources, Countries, Devices */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Traffic Sources */}
        <div className="rounded-2xl border border-[#EBC6DD] bg-white p-5 space-y-4">
          <div>
            <h3 className="font-serif-arabic text-lg font-bold text-[#2D1626] flex items-center gap-2">
              <Share2 className="w-4 h-4 text-[#8E3A7A]" />
              <span>مصادر الزيارات (آخر 30 يوماً)</span>
            </h3>
            <p className="text-[11px] text-[#6E4E65] mt-0.5">
              كيف وصل الزوار إلى الموقع (بحث جوجل، تيليجرام، واتساب، أو دخول مباشر)
            </p>
          </div>

          {summary.sources.length === 0 ? (
            <p className="text-xs text-[#6E4E65] py-6 text-center bg-[#FAF3F6] rounded-xl">
              ستظهر مصادر الزيارات تلقائياً فور دخول أول الزوار.
            </p>
          ) : (
            <div className="space-y-3">
              {summary.sources.map((src) => (
                <div key={src.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#2D1626]">{src.name}</span>
                    <span className="text-[#6E4E65]">
                      <strong>{src.count}</strong> ({src.pct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#FAF3F6] overflow-hidden">
                    <div
                      style={{ width: `${Math.max(4, src.pct)}%` }}
                      className="h-full rounded-full bg-gradient-to-l from-[#8E3A7A] to-[#C86DAE]"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top Countries */}
        <div className="rounded-2xl border border-[#EBC6DD] bg-white p-5 space-y-4">
          <div>
            <h3 className="font-serif-arabic text-lg font-bold text-[#2D1626] flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#8E3A7A]" />
              <span>أكثر الدول تصفحاً</span>
            </h3>
            <p className="text-[11px] text-[#6E4E65] mt-0.5">
              التوزيع الجغرافي للزوار البشر الحقيقيين خلال آخر 30 يوماً
            </p>
          </div>

          {summary.countries.length === 0 ? (
            <p className="text-xs text-[#6E4E65] py-6 text-center bg-[#FAF3F6] rounded-xl">
              لا توجد بيانات جغرافية مسجلة بعد.
            </p>
          ) : (
            <div className="space-y-3">
              {summary.countries.map((c) => (
                <div key={c.code} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#2D1626]">{c.name}</span>
                    <span className="text-[#6E4E65]">
                      <strong>{c.count}</strong> ({c.pct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#FAF3F6] overflow-hidden">
                    <div
                      style={{ width: `${Math.max(4, c.pct)}%` }}
                      className="h-full rounded-full bg-gradient-to-l from-[#2E5741] to-[#639C7B]"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Devices */}
        <div className="rounded-2xl border border-[#EBC6DD] bg-white p-5 space-y-4">
          <div>
            <h3 className="font-serif-arabic text-lg font-bold text-[#2D1626] flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#8E3A7A]" />
              <span>الأجهزة المستخدمة</span>
            </h3>
            <p className="text-[11px] text-[#6E4E65] mt-0.5">
              نسبة تصفح الموقع من الهواتف الذكية مقارنة بأجهزة الحاسوب
            </p>
          </div>

          <div className="space-y-4 pt-2">
            <div className="rounded-xl bg-[#FAF3F6] border border-[#EBC6DD] p-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-[#8E3A7A]/10 text-[#8E3A7A] flex items-center justify-center">
                  <Smartphone className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-xs font-bold text-[#2D1626]">الهواتف والأجهزة اللوحية</div>
                  <div className="text-[11px] text-[#6E4E65]">{summary.devices.mobile} زيارة</div>
                </div>
              </div>
              <span className="text-lg font-extrabold text-[#8E3A7A]">
                {summary.devices.mobilePct}%
              </span>
            </div>

            <div className="rounded-xl bg-[#F4F8F5] border border-[#D4E6DA] p-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-[#2E5741]/10 text-[#2E5741] flex items-center justify-center">
                  <Monitor className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-xs font-bold text-[#2D1626]">أجهزة الحاسوب</div>
                  <div className="text-[11px] text-[#4C7A60]">{summary.devices.desktop} زيارة</div>
                </div>
              </div>
              <span className="text-lg font-extrabold text-[#2E5741]">
                {summary.devices.desktopPct}%
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 3 Top Tables: Top Played Lessons, Top Downloaded Lessons, Top Visited Pages */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Top Played Lessons */}
        <div className="rounded-2xl border border-[#EBC6DD] bg-white p-5 space-y-4">
          <div>
            <h3 className="font-serif-arabic text-lg font-bold text-[#2D1626] flex items-center gap-2">
              <Headphones className="w-4 h-4 text-[#8E3A7A]" />
              <span>أكثر الدروس استماعاً</span>
            </h3>
            <p className="text-[11px] text-[#6E4E65] mt-0.5">
              الدروس التي حققت أعلى عدد مرات تشغيل فعلية من الزوار
            </p>
          </div>

          {summary.topLessons.length === 0 ? (
            <p className="text-xs text-[#6E4E65] py-6 text-center bg-[#FAF3F6] rounded-xl">
              لم تُسجل مرات استماع بعد.
            </p>
          ) : (
            <div className="space-y-2">
              {summary.topLessons.map((les, idx) => (
                <div
                  key={les.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[#F0DCE8] hover:border-[#D68FBF] transition-colors"
                >
                  <div className="min-w-0 flex items-center gap-2.5">
                    <span className="w-6 h-6 rounded-full bg-[#FAF3F6] text-[#8E3A7A] text-xs font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <Link
                        href={`/lessons/${les.id}`}
                        target="_blank"
                        className="text-xs font-bold text-[#2D1626] hover:text-[#8E3A7A] truncate block"
                      >
                        {les.title}
                      </Link>
                      <span className="text-[10px] text-[#6E4E65]">{les.category}</span>
                    </div>
                  </div>
                  <span className="shrink-0 px-2.5 py-1 rounded-full bg-[#EBF4EE] text-[#2E5741] text-xs font-bold">
                    {les.playsCount} استماع
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top Downloaded Lessons */}
        <div className="rounded-2xl border border-[#EBC6DD] bg-white p-5 space-y-4">
          <div>
            <h3 className="font-serif-arabic text-lg font-bold text-[#2D1626] flex items-center gap-2">
              <Download className="w-4 h-4 text-[#8E3A7A]" />
              <span>أكثر الدروس تحميلاً (MP3)</span>
            </h3>
            <p className="text-[11px] text-[#6E4E65] mt-0.5">
              الدروس التي حمّلها الزوار على أجهزتهم بصيغة MP3
            </p>
          </div>

          {!summary.topDownloadedLessons || summary.topDownloadedLessons.length === 0 ? (
            <p className="text-xs text-[#6E4E65] py-6 text-center bg-[#FAF3F6] rounded-xl">
              لم تُسجل تحميلات بعد. ستظهر هنا فور تحميل أول درس.
            </p>
          ) : (
            <div className="space-y-2">
              {summary.topDownloadedLessons.map((les, idx) => (
                <div
                  key={les.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[#F0DCE8] hover:border-[#D68FBF] transition-colors"
                >
                  <div className="min-w-0 flex items-center gap-2.5">
                    <span className="w-6 h-6 rounded-full bg-[#FAF3F6] text-[#8E3A7A] text-xs font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <Link
                        href={`/lessons/${les.id}`}
                        target="_blank"
                        className="text-xs font-bold text-[#2D1626] hover:text-[#8E3A7A] truncate block"
                      >
                        {les.title}
                      </Link>
                      <span className="text-[10px] text-[#6E4E65]">{les.category}</span>
                    </div>
                  </div>
                  <span className="shrink-0 px-2.5 py-1 rounded-full bg-[#FAF3F6] text-[#8E3A7A] text-xs font-bold">
                    {les.downloadsCount} تحميل
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top Visited Pages */}
        <div className="rounded-2xl border border-[#EBC6DD] bg-white p-5 space-y-4">
          <div>
            <h3 className="font-serif-arabic text-lg font-bold text-[#2D1626] flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#8E3A7A]" />
              <span>أكثر الصفحات والسور تصفحاً</span>
            </h3>
            <p className="text-[11px] text-[#6E4E65] mt-0.5">
              الصفحات التي يفتحها الزوار بشكل متكرر خلال آخر 30 يوماً
            </p>
          </div>

          {summary.topPages.length === 0 ? (
            <p className="text-xs text-[#6E4E65] py-6 text-center bg-[#FAF3F6] rounded-xl">
              ستظهر الصفحات الأكثر تصفحاً فور بدء تسجيل الزيارات الجديدة.
            </p>
          ) : (
            <div className="space-y-2">
              {summary.topPages.map((pg) => (
                <div
                  key={pg.path}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[#F0DCE8] hover:border-[#D68FBF] transition-colors"
                >
                  <Link
                    href={pg.path}
                    target="_blank"
                    className="min-w-0 flex items-center gap-1.5 text-xs font-bold text-[#2D1626] hover:text-[#8E3A7A] truncate"
                  >
                    <span className="truncate">{pg.label}</span>
                    <ExternalLink className="w-3 h-3 shrink-0 opacity-60" />
                  </Link>
                  <div className="shrink-0 flex items-center gap-1.5 text-[11px]">
                    <span className="px-2 py-0.5 rounded-full bg-[#FAF3F6] text-[#8E3A7A] font-bold">
                      {pg.views} مشاهدة
                    </span>
                    <span className="text-[#6E4E65]">({pg.visitors} زائر)</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
