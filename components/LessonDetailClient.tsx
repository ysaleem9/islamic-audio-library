"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Headphones,
  Image as ImageIcon,
  ListChecks,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Sparkles,
  X,
  ZoomIn,
  ChevronRight,
  ChevronLeft,
} from "lucide-react";
import { normalizeMindMapImages, type Lesson, type Series } from "@/lib/types";
import { useAudioPlayer } from "./AudioPlayerContext";
import { LessonRow } from "./LessonRow";
import { formatDuration } from "@/lib/format";
import { ShareMenu } from "./ShareMenu";
import { SeriesProgressOrb } from "./SeriesProgressOrb";

export function LessonDetailClient({
  lesson,
  series,
  relatedLessons,
  sheikhName,
}: {
  lesson: Lesson;
  series: Series | null;
  relatedLessons: Lesson[];
  sheikhName: string;
}) {
  const {
    currentLesson,
    isPlaying,
    playLesson,
    togglePlay,
    seek,
    skipBy,
    currentTime,
    duration,
    progressMap,
    toggleLessonCompleted,
  } = useAudioPlayer();
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [summaryLang, setSummaryLang] = useState<"ar" | "en">("ar");
  const hasRichSummary = Boolean(
    lesson.summaryAr ||
      (lesson.themesAr && lesson.themesAr.length > 0) ||
      (lesson.takeawaysAr && lesson.takeawaysAr.length > 0) ||
      lesson.pdfArUrl ||
      lesson.pdfEnUrl
  );
  const hasEnglishSummary = Boolean(
    lesson.summaryEn ||
      (lesson.themesEn && lesson.themesEn.length > 0) ||
      (lesson.takeawaysEn && lesson.takeawaysEn.length > 0)
  );
  const mindMaps = useMemo(
    () => normalizeMindMapImages(lesson.mindMapImages),
    [lesson.mindMapImages]
  );

  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxIndex(null);
      if (e.key === "ArrowLeft" && mindMaps.length > 1) {
        setLightboxIndex((prev) => (prev === null ? null : (prev + 1) % mindMaps.length));
      }
      if (e.key === "ArrowRight" && mindMaps.length > 1) {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev - 1 + mindMaps.length) % mindMaps.length
        );
      }
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [lightboxIndex, mindMaps.length]);

  const isCurrent = currentLesson?.id === lesson.id;
  const isThisPlaying = isCurrent && isPlaying;

  // Determine Previous & Next Lessons
  const queueToUse = relatedLessons.length > 0 ? relatedLessons : [lesson];
  const otherRelatedLessons = relatedLessons.filter((l) => l.id !== lesson.id);
  const currentIndex = queueToUse.findIndex((l) => l.id === lesson.id);
  const prevLesson = currentIndex > 0 ? queueToUse[currentIndex - 1] : null;
  const nextLesson =
    currentIndex >= 0 && currentIndex < queueToUse.length - 1
      ? queueToUse[currentIndex + 1]
      : null;

  const handlePrimaryPlay = () => {
    if (isCurrent) {
      togglePlay();
    } else {
      playLesson(lesson, queueToUse);
    }
  };

  const activeDuration = isCurrent && duration > 0 ? duration : lesson.durationSeconds || 0;
  const activeCurrentTime = isCurrent ? currentTime : 0;
  const progressPct =
    activeDuration > 0 ? Math.min(100, (activeCurrentTime / activeDuration) * 100) : 0;

  const isQuranCategory = lesson.category.includes("تفسير") || lesson.category.includes("قرآن");

  return (
    <main className="flex-1 max-w-4xl mx-auto w-full px-4 pt-8 sm:pt-12 pb-6">
      {/* Breadcrumb Navigation */}
      <nav className="mb-6 flex flex-wrap items-center gap-2 text-xs sm:text-sm text-[#5C3D55]">
        <Link
          href="/"
          className="hover:text-[#8E3A7A] inline-flex items-center gap-1 font-semibold"
        >
          <ArrowRight className="w-4 h-4" />
          <span>المنصة الرئيسية</span>
        </Link>
        {series && (
          <>
            <span className="text-[#EAD5E1]">/</span>
            <Link
              href={`/series/${series.id}`}
              className="hover:text-[#8E3A7A] font-semibold text-[#8E3A7A]"
            >
              سلسلة: {series.title}
            </Link>
          </>
        )}
      </nav>

      {/* Main Lesson Card (Card-Based Design) */}
      <article className="rounded-3xl border border-[#EAD5E1] bg-white overflow-hidden shadow-[0_8px_30px_rgba(142,58,122,0.06)]">
        {/* Top Header Card with Natural Gradients */}
        <div className="bg-gradient-to-b from-[#FAF3F6] via-white to-[#FAF3F6] border-b border-[#EAD5E1] p-6 sm:p-9 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-80 h-80 bg-[#EBC6DD]/30 rounded-full blur-3xl -z-10 pointer-events-none" />
          <div className="absolute inset-0 organic-lines-pattern pointer-events-none opacity-30" />

          {/* Badges: Category & Episode */}
          <div className="flex flex-wrap items-center gap-2 mb-3.5">
            {lesson.episodeNumber != null && (
              <span className="px-3 py-1 rounded-xl bg-[#8E3A7A] text-white text-xs font-bold shadow-2xs">
                الدرس رقم {lesson.episodeNumber}
              </span>
            )}
            <span
              className={`px-3 py-1 rounded-full text-xs font-semibold border ${
                isQuranCategory
                  ? "bg-[#EBF4EE] text-[#3D6B52] border-[#3D6B52]/20"
                  : "bg-white border-[#EBC6DD] text-[#8E3A7A]"
              }`}
            >
              {lesson.category}
            </span>
            {series && (
              <Link
                href={`/series/${series.id}`}
                className="text-xs text-[#5C3D55] hover:text-[#8E3A7A] font-medium"
              >
                تابع لسلسلة «{series.title}»
              </Link>
            )}
          </div>

          {/* Title + Series Personal Progress Orb */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="min-w-0 flex-1">
              <h1 className="font-serif-arabic text-2xl sm:text-4xl font-bold leading-snug text-[#2B1626]">
                {lesson.title}
              </h1>

              <p className="mt-2 text-xs sm:text-sm text-[#5C3D55] font-medium">
                {sheikhName.startsWith("الأستاذة") ? sheikhName : `الأستاذة ${sheikhName}`}
              </p>

              {/* Meta Info Row */}
              <div className="mt-5 flex flex-wrap items-center gap-4 text-xs text-[#6E4E65] pt-4 border-t border-[#EAD5E1]/60">
                {lesson.durationSeconds > 0 && (
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Clock className="w-4 h-4 text-[#B8559B]" />
                    {formatDuration(lesson.durationSeconds)}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <Headphones className="w-4 h-4 text-[#D68FBF]" />
                  عدد مرات الاستماع: {lesson.playsCount.toLocaleString("ar-EG")}
                </span>
              </div>
            </div>

            {series && queueToUse.length > 0 && (
              <div className="shrink-0">
                <SeriesProgressOrb
                  completedCount={
                    queueToUse.filter((l) => progressMap[l.id]?.completed).length
                  }
                  totalCount={queueToUse.length}
                  variant="hero"
                />
              </div>
            )}
          </div>

          {/* 3. In-Page Audio Player Box */}
          <div className="mt-6 p-4 sm:p-5 rounded-2xl bg-white border border-[#EAD5E1] shadow-2xs">
            {/* Scrubber Range */}
            <div className="flex items-center gap-3 mb-3" dir="ltr">
              <span className="text-[11px] font-mono text-[#6E4E65] w-12 text-right">
                {formatDuration(activeCurrentTime)}
              </span>
              <div className="relative flex-1 flex items-center">
                <input
                  type="range"
                  min={0}
                  max={activeDuration || 100}
                  step={1}
                  value={Math.min(activeCurrentTime, activeDuration || 100)}
                  onChange={(e) => {
                    if (!isCurrent) playLesson(lesson, queueToUse);
                    seek(Number(e.target.value));
                  }}
                  aria-label="شريط تقديم وتأخير الدرس"
                  className="audio-range w-full"
                  style={{
                    background: `linear-gradient(to right, #8E3A7A ${progressPct}%, #EAD5E1 ${progressPct}%)`,
                    height: "6px",
                    borderRadius: "999px",
                  }}
                />
              </div>
              <span className="text-[11px] font-mono text-[#6E4E65] w-12 text-left">
                {formatDuration(activeDuration)}
              </span>
            </div>

            {/* In-page Controls Row */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div dir="ltr" className="flex items-center gap-2">
                {/* 15s backward (Left) */}
                <button
                  type="button"
                  onClick={() => {
                    if (!isCurrent) playLesson(lesson, queueToUse);
                    skipBy(-15);
                  }}
                  title="تراجع 15 ثانية"
                  className="p-2 rounded-xl text-[#5C3D55] hover:bg-[#FAF3F6] border border-[#EAD5E1] transition-colors cursor-pointer flex items-center gap-1 text-xs"
                >
                  <RotateCcw className="w-4 h-4 text-[#8E3A7A]" />
                  <span>-15</span>
                </button>

                {/* Primary Play Button */}
                <button
                  type="button"
                  dir="rtl"
                  onClick={handlePrimaryPlay}
                  className="inline-flex items-center gap-2.5 px-6 py-3 rounded-2xl bg-gradient-to-r from-[#8E3A7A] to-[#B8559B] hover:opacity-95 text-white font-bold shadow-[0_4px_16px_rgba(184,85,155,0.35)] transition-all cursor-pointer transform hover:-translate-y-0.5"
                >
                  {isThisPlaying ? (
                    <>
                      <Pause className="w-4 h-4 fill-current" />
                      <span>إيقاف مؤقت</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current mr-[-2px]" />
                      <span>{isCurrent ? "استئناف الاستماع" : "استمع للدرس الآن"}</span>
                    </>
                  )}
                </button>

                {/* 15s forward (Right) */}
                <button
                  type="button"
                  onClick={() => {
                    if (!isCurrent) playLesson(lesson, queueToUse);
                    skipBy(15);
                  }}
                  title="تقديم 15 ثانية"
                  className="p-2 rounded-xl text-[#5C3D55] hover:bg-[#FAF3F6] border border-[#EAD5E1] transition-colors cursor-pointer flex items-center gap-1 text-xs"
                >
                  <span>+15</span>
                  <RotateCw className="w-4 h-4 text-[#8E3A7A]" />
                </button>
              </div>

              {/* Mark Completed, Download & Share */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleLessonCompleted(lesson.id)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-xs font-semibold transition-colors shadow-2xs cursor-pointer ${
                    progressMap[lesson.id]?.completed
                      ? "border-[#C8DFCF] bg-[#EBF4EE] text-[#2E5741] hover:bg-[#D9EBDF]"
                      : "border-[#EAD5E1] bg-white text-[#5C3D55] hover:border-[#3D6B52] hover:text-[#2E5741]"
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{progressMap[lesson.id]?.completed ? "تم الاستماع ✓" : "تحديد كمكتمل"}</span>
                </button>

                {lesson.audioUrl && (
                  <a
                    href={lesson.audioUrl}
                    download
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => {
                      void fetch(`/api/lessons/${encodeURIComponent(lesson.id)}/download`, {
                        method: "POST",
                        keepalive: true,
                      }).catch(() => undefined);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#EAD5E1] bg-[#FAF3F6] hover:bg-white text-xs font-semibold text-[#8E3A7A] transition-colors shadow-2xs"
                  >
                    <Download className="w-3.5 h-3.5 text-[#B8559B]" />
                    <span>تحميل MP3</span>
                  </a>
                )}

                <ShareMenu
                  title={lesson.title}
                  path={`/lessons/${lesson.id}`}
                  label="مشاركة"
                  variant="button"
                  align="left"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Lesson Description, Rich Summary/PDFs, Notes & Mind Maps */}
        {(lesson.description || hasRichSummary || lesson.notes || mindMaps.length > 0) && (
          <div className="p-6 sm:p-9 space-y-7">
            {lesson.description && (
              <div>
                <h2 className="font-serif-arabic text-xl font-bold text-[#8E3A7A] mb-2">
                  نبذة عن الدرس
                </h2>
                <p className="text-[#2B1626] leading-relaxed whitespace-pre-line text-sm sm:text-base">
                  {lesson.description}
                </p>
              </div>
            )}

            {/* Rich Bilingual Summary, Themes, Takeaways & PDF Downloads */}
            {hasRichSummary && (
              <section className="rounded-3xl bg-gradient-to-br from-[#FAF3F6] via-white to-[#F6FAF7] border border-[#EAD5E1] p-5 sm:p-7 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#EAD5E1]">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-2xl bg-[#FAF3F6] border border-[#EBC6DD] text-[#8E3A7A] flex items-center justify-center shrink-0">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="font-serif-arabic text-xl sm:text-2xl font-bold text-[#2B1626]">
                        {summaryLang === "en"
                          ? "Lesson Summary, Topics & PDFs"
                          : "ملخص الدرس ومحاوره وملفات القراءة"}
                      </h2>
                      <p className="text-xs text-[#6E4E65]">
                        {summaryLang === "en"
                          ? "Structured summary, key themes, practical takeaways, and downloadable transcripts"
                          : "ملخص فصيح شامل، المحاور الرئيسية، الدروس المستفادة، وملفات التفريغ (PDF)"}
                      </p>
                    </div>
                  </div>

                  {hasEnglishSummary && (
                    <div className="inline-flex items-center p-1 rounded-xl bg-[#FAF3F6] border border-[#EBC6DD]">
                      <button
                        type="button"
                        onClick={() => setSummaryLang("ar")}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          summaryLang === "ar"
                            ? "bg-[#8E3A7A] text-white"
                            : "text-[#6E4E65] hover:text-[#8E3A7A]"
                        }`}
                      >
                        العربية
                      </button>
                      <button
                        type="button"
                        onClick={() => setSummaryLang("en")}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          summaryLang === "en"
                            ? "bg-[#8E3A7A] text-white"
                            : "text-[#6E4E65] hover:text-[#8E3A7A]"
                        }`}
                      >
                        English
                      </button>
                    </div>
                  )}
                </div>

                {/* Downloadable Bilingual PDFs */}
                {(lesson.pdfArUrl || lesson.pdfEnUrl) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {lesson.pdfArUrl && (
                      <div className="rounded-2xl border border-[#EBC6DD] bg-white p-4 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-10 h-10 rounded-xl bg-[#FAF3F6] text-[#8E3A7A] flex items-center justify-center shrink-0">
                            <FileText className="w-5 h-5" />
                          </span>
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-[#2B1626]">
                              ملف الدرس بالعربية الفصحى (PDF)
                            </div>
                            <div className="text-[11px] text-[#6E4E65]">
                              تفريغ فصيح كامل + ملخص + المحاور والفوائد
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <a
                            href={lesson.pdfArUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="p-2 rounded-xl bg-[#FAF3F6] hover:bg-[#F3E2EC] text-[#8E3A7A]"
                            title="قراءة"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </a>
                          <a
                            href={lesson.pdfArUrl}
                            download
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#8E3A7A] hover:bg-[#752D64] text-white text-xs font-semibold"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>تحميل</span>
                          </a>
                        </div>
                      </div>
                    )}

                    {lesson.pdfEnUrl && (
                      <div className="rounded-2xl border border-[#C8DFCF] bg-white p-4 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-10 h-10 rounded-xl bg-[#EBF4EE] text-[#2E5741] flex items-center justify-center shrink-0">
                            <FileText className="w-5 h-5" />
                          </span>
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-[#2B1626]">
                              English Transcript & Summary (PDF)
                            </div>
                            <div className="text-[11px] text-[#5C3D55]">
                              Full English translation + themes & takeaways
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <a
                            href={lesson.pdfEnUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="p-2 rounded-xl bg-[#EBF4EE] hover:bg-[#DCECE2] text-[#2E5741]"
                            title="Read"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </a>
                          <a
                            href={lesson.pdfEnUrl}
                            download
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#2E5741] hover:bg-[#234432] text-white text-xs font-semibold"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>PDF</span>
                          </a>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Summary, Themes & Takeaways Body */}
                <div
                  dir={summaryLang === "en" ? "ltr" : "rtl"}
                  className={`space-y-4 ${summaryLang === "en" ? "text-left" : "text-right"}`}
                >
                  {(summaryLang === "en" ? lesson.summaryEn : lesson.summaryAr) && (
                    <div className="rounded-2xl bg-white border border-[#EAD5E1] p-4 sm:p-5">
                      <h3 className="font-serif-arabic text-base sm:text-lg font-bold text-[#8E3A7A] mb-2">
                        {summaryLang === "en" ? "Lesson Summary" : "ملخص الدرس"}
                      </h3>
                      <p className="text-sm sm:text-base text-[#2B1626] leading-loose whitespace-pre-line">
                        {summaryLang === "en" ? lesson.summaryEn : lesson.summaryAr}
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {((summaryLang === "en" ? lesson.themesEn : lesson.themesAr) || []).length > 0 && (
                      <div className="rounded-2xl bg-white border border-[#EAD5E1] p-4 sm:p-5">
                        <h3 className="font-serif-arabic text-base sm:text-lg font-bold text-[#8E3A7A] mb-3 flex items-center gap-2">
                          <ListChecks className="w-4 h-4 text-[#B8559B]" />
                          <span>
                            {summaryLang === "en"
                              ? "Key Topics Discussed"
                              : "المحاور التي يناقشها الدرس"}
                          </span>
                        </h3>
                        <ul className="space-y-2 text-sm text-[#2B1626] leading-relaxed">
                          {((summaryLang === "en" ? lesson.themesEn : lesson.themesAr) || []).map(
                            (theme, idx) => (
                              <li key={idx} className="flex items-start gap-2">
                                <span className="w-5 h-5 rounded-full bg-[#FAF3F6] text-[#8E3A7A] text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                                  {idx + 1}
                                </span>
                                <span>{theme}</span>
                              </li>
                            )
                          )}
                        </ul>
                      </div>
                    )}

                    {((summaryLang === "en" ? lesson.takeawaysEn : lesson.takeawaysAr) || []).length >
                      0 && (
                      <div className="rounded-2xl bg-[#F7FBF8] border border-[#C8DFCF] p-4 sm:p-5">
                        <h3 className="font-serif-arabic text-base sm:text-lg font-bold text-[#2E5741] mb-3 flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-[#3D6B52]" />
                          <span>
                            {summaryLang === "en" ? "Key Takeaways" : "الدروس المستفادة"}
                          </span>
                        </h3>
                        <ul className="space-y-2 text-sm text-[#2B1626] leading-relaxed">
                          {((summaryLang === "en" ? lesson.takeawaysEn : lesson.takeawaysAr) || []).map(
                            (item, idx) => (
                              <li key={idx} className="flex items-start gap-2">
                                <span className="w-2 h-2 rounded-full bg-[#3D6B52] shrink-0 mt-2" />
                                <span>{item}</span>
                              </li>
                            )
                          )}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            {lesson.notes && (
              <div className="rounded-2xl bg-[#FAF3F6] border border-[#EAD5E1] p-6">
                <h2 className="font-serif-arabic text-xl font-bold text-[#8E3A7A] mb-3 flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-[#B8559B]" />
                  <span>محاور وفوائد الدرس</span>
                </h2>
                <div className="text-sm sm:text-base text-[#2B1626] leading-loose whitespace-pre-line">
                  {lesson.notes}
                </div>
              </div>
            )}

            {/* Mind Maps Section — Shown ONLY when mind maps exist for this lesson */}
            {mindMaps.length > 0 && (
              <section className="rounded-3xl bg-gradient-to-br from-[#F7FBF8] via-white to-[#FAF3F6] border border-[#C8DFCF] p-5 sm:p-7">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-5 pb-3 border-b border-[#E2EFE6]">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-2xl bg-[#EBF4EE] border border-[#C8DFCF] text-[#2E5741] flex items-center justify-center shrink-0">
                      <ImageIcon className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="font-serif-arabic text-xl sm:text-2xl font-bold text-[#2B1626]">
                        الخرائط الذهنية
                      </h2>
                      <p className="text-xs text-[#5C3D55]">
                        اضغط على أي خريطة لتكبيرها وقراءتها بوضوح أو تحميلها
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold px-3 py-1 rounded-full bg-[#EBF4EE] text-[#2E5741] border border-[#C8DFCF]">
                    {mindMaps.length === 1 ? "خريطة واحدة" : `${mindMaps.length} خرائط ذهنية`}
                  </span>
                </div>

                <div
                  className={
                    mindMaps.length === 1
                      ? "max-w-3xl mx-auto"
                      : "grid grid-cols-1 sm:grid-cols-2 gap-4"
                  }
                >
                  {mindMaps.map((item, idx) => {
                    const caption =
                      item.title?.trim() ||
                      (mindMaps.length === 1
                        ? "الخريطة الذهنية للدرس"
                        : `خريطة ذهنية ${idx + 1} من ${mindMaps.length}`);
                    return (
                      <div
                        key={`${item.url}-${idx}`}
                        className="group rounded-2xl border border-[#EAD5E1] bg-white overflow-hidden shadow-2xs hover:border-[#3D6B52] hover:shadow-md transition-all flex flex-col"
                      >
                        <button
                          type="button"
                          onClick={() => setLightboxIndex(idx)}
                          className="relative block w-full overflow-hidden bg-[#FAF3F6]/40 cursor-zoom-in focus:outline-none"
                        >
                          <img
                            src={item.url}
                            alt={`${caption} — ${lesson.title}`}
                            className={`w-full object-contain transition-transform duration-300 group-hover:scale-[1.02] ${
                              mindMaps.length === 1 ? "max-h-[34rem]" : "h-64 sm:h-72"
                            }`}
                          />
                          <div className="absolute inset-0 bg-[#2B1626]/0 group-hover:bg-[#2B1626]/15 transition-colors flex items-center justify-center">
                            <span className="opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/95 text-[#8E3A7A] text-xs font-bold shadow-md">
                              <ZoomIn className="w-4 h-4" />
                              <span>تكبير الخريطة</span>
                            </span>
                          </div>
                        </button>

                        <div className="px-4 py-3 border-t border-[#FAF3F6] flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0 flex-1 flex items-center gap-2">
                            {mindMaps.length > 1 && (
                              <span className="shrink-0 w-5 h-5 rounded-full bg-[#EBF4EE] text-[#2E5741] border border-[#C8DFCF] text-[10px] font-bold flex items-center justify-center">
                                {idx + 1}
                              </span>
                            )}
                            <span
                              className={
                                item.title?.trim()
                                  ? "text-sm font-bold text-[#2B1626] leading-snug"
                                  : "text-xs font-semibold text-[#5C3D55]"
                              }
                            >
                              {caption}
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5 text-xs shrink-0">
                            <button
                              type="button"
                              onClick={() => setLightboxIndex(idx)}
                              className="inline-flex items-center gap-1 text-[#2E5741] hover:underline font-semibold cursor-pointer"
                            >
                              <ZoomIn className="w-3.5 h-3.5" />
                              <span>تكبير</span>
                            </button>
                            <a
                              href={item.url}
                              download
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[#8E3A7A] hover:underline font-semibold"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>تحميل</span>
                            </a>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}
      </article>

      {/* Full-Screen Lightbox Viewer for Mind Map Images */}
      {lightboxIndex !== null && mindMaps[lightboxIndex] && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="عرض الخريطة الذهنية بالحجم الكامل"
          className="fixed inset-0 z-[9999] bg-[#1A0D17]/90 backdrop-blur-sm flex flex-col items-center justify-center p-4 sm:p-8"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightboxIndex(null);
          }}
        >
          {/* Top Bar */}
          <div className="w-full max-w-5xl flex items-center justify-between gap-3 mb-4 text-white">
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-bold truncate">
                {mindMaps[lightboxIndex].title?.trim() || `الخرائط الذهنية — ${lesson.title}`}
              </div>
              <div className="text-[11px] sm:text-xs text-[#EBC6DD] truncate">
                {mindMaps[lightboxIndex].title?.trim() ? lesson.title : "الخرائط الذهنية"}
                {mindMaps.length > 1 && (
                  <span className="mr-2">
                    ({lightboxIndex + 1} / {mindMaps.length})
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={mindMaps[lightboxIndex].url}
                download
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>تحميل الصورة</span>
              </a>
              <button
                type="button"
                onClick={() => setLightboxIndex(null)}
                aria-label="إغلاق"
                className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Image + Prev/Next */}
          <div className="relative w-full max-w-5xl flex-1 flex items-center justify-center min-h-0">
            {mindMaps.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightboxIndex((lightboxIndex - 1 + mindMaps.length) % mindMaps.length)
                }
                aria-label="الخريطة السابقة"
                className="absolute right-2 z-10 p-3 rounded-full bg-white/20 hover:bg-white/35 text-white cursor-pointer backdrop-blur-xs"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            )}

            <img
              src={mindMaps[lightboxIndex].url}
              alt={
                mindMaps[lightboxIndex].title?.trim() ||
                `الخريطة الذهنية ${lightboxIndex + 1}`
              }
              className="max-h-[82vh] max-w-full rounded-2xl bg-white object-contain shadow-2xl"
            />

            {mindMaps.length > 1 && (
              <button
                type="button"
                onClick={() => setLightboxIndex((lightboxIndex + 1) % mindMaps.length)}
                aria-label="الخريطة التالية"
                className="absolute left-2 z-10 p-3 rounded-full bg-white/20 hover:bg-white/35 text-white cursor-pointer backdrop-blur-xs"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* 2. Previous & Next Lesson Navigation Cards (only when series has 2+ lessons) */}
      {(prevLesson || nextLesson) && (
        <section
          className={`mt-7 grid grid-cols-1 gap-3.5 ${
            queueToUse.length >= 3 || (prevLesson && nextLesson)
              ? "sm:grid-cols-2"
              : "sm:grid-cols-1"
          }`}
        >
          {/* Previous Lesson Card */}
          {prevLesson ? (
            <Link
              href={`/lessons/${prevLesson.id}`}
              className="group px-4 sm:px-5 py-3.5 rounded-2xl border border-[#EAD5E1] bg-gradient-to-r from-white via-white to-[#FDF7FA] hover:border-[#8E3A7A]/60 hover:shadow-md hover:shadow-[#8E3A7A]/5 transition-all flex items-center gap-3.5"
            >
              <span className="w-10 h-10 rounded-full bg-[#FAF0F6] text-[#8E3A7A] group-hover:bg-[#8E3A7A] group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                <ChevronRight className="w-5 h-5 transition-transform group-hover:translate-x-0.5" />
              </span>
              <div className="min-w-0 flex-1 text-right">
                <div className="flex items-center gap-2 mb-0.5">
                  <span className="text-[11px] font-bold text-[#8E3A7A] bg-[#FAF0F6] px-2 py-0.5 rounded-full">
                    الدرس السابق
                  </span>
                  {prevLesson.durationSeconds > 0 && (
                    <span className="text-[11px] text-[#6E4E65] inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatDuration(prevLesson.durationSeconds)}
                    </span>
                  )}
                </div>
                <div className="font-serif-arabic text-base sm:text-lg font-bold text-[#2B1626] group-hover:text-[#8E3A7A] truncate transition-colors">
                  {prevLesson.title}
                </div>
              </div>
            </Link>
          ) : queueToUse.length >= 3 ? (
            <div className="px-5 py-3.5 rounded-2xl border border-dashed border-[#EAD5E1] bg-[#FAF3F6]/40 text-xs text-[#6E4E65] flex items-center justify-center">
              هذا هو الدرس الأول في هذه المجموعة
            </div>
          ) : null}

          {/* Next Lesson Card */}
          {nextLesson ? (
            <Link
              href={`/lessons/${nextLesson.id}`}
              className="group px-4 sm:px-5 py-3.5 rounded-2xl border border-[#EAD5E1] bg-gradient-to-l from-white via-white to-[#FDF7FA] hover:border-[#8E3A7A]/60 hover:shadow-md hover:shadow-[#8E3A7A]/5 transition-all flex items-center justify-between gap-3.5"
            >
              <div className="min-w-0 flex-1 text-right">
                <div className="flex items-center gap-2 mb-0.5">
                  <span className="text-[11px] font-bold text-[#8E3A7A] bg-[#FAF0F6] px-2 py-0.5 rounded-full">
                    الدرس التالي
                  </span>
                  {nextLesson.durationSeconds > 0 && (
                    <span className="text-[11px] text-[#6E4E65] inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatDuration(nextLesson.durationSeconds)}
                    </span>
                  )}
                </div>
                <div className="font-serif-arabic text-base sm:text-lg font-bold text-[#2B1626] group-hover:text-[#8E3A7A] truncate transition-colors">
                  {nextLesson.title}
                </div>
              </div>
              <span className="w-10 h-10 rounded-full bg-[#FAF0F6] text-[#8E3A7A] group-hover:bg-[#8E3A7A] group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                <ChevronLeft className="w-5 h-5 transition-transform group-hover:-translate-x-0.5" />
              </span>
            </Link>
          ) : queueToUse.length >= 3 ? (
            <div className="px-5 py-3.5 rounded-2xl border border-dashed border-[#EAD5E1] bg-[#FAF3F6]/40 text-xs text-[#6E4E65] flex items-center justify-center">
              وصلت إلى آخر درس مسجل في هذه المجموعة
            </div>
          ) : null}
        </section>
      )}

      {/* 3. Related Lessons / Series Lessons (only when there are other lessons) */}
      {otherRelatedLessons.length > 0 && (
        <section className="mt-14">
          <div className="flex items-center justify-between gap-4 mb-6 pb-3 border-b border-[#EAD5E1]">
            <div>
              <h2 className="font-serif-arabic text-xl sm:text-2xl font-bold text-[#2B1626]">
                {series ? `بقية دروس سلسلة: ${series.title}` : "دروس ومحاضرات أخرى مرتبطة بالموضوع"}
              </h2>
              <p className="text-xs text-[#6E4E65] mt-0.5">
                {series ? "تابع بقية السلسلة بالترتيب" : "استمع إلى دروس أخرى في نفس الباب العلمي"}
              </p>
            </div>

            {series && (
              <Link
                href={`/series/${series.id}`}
                className="text-xs font-bold text-[#8E3A7A] hover:text-[#B8559B]"
              >
                عرض فهرس السلسلة كاملة
              </Link>
            )}
          </div>

          <div className="space-y-3.5">
            {otherRelatedLessons.map((item) => (
                <LessonRow
                  key={item.id}
                  lesson={item}
                  series={series}
                  queue={relatedLessons}
                  showEpisodeBadge={Boolean(series)}
                />
              ))}
          </div>
        </section>
      )}
    </main>
  );
}
