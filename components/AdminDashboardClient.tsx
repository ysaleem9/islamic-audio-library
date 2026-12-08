"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  Clock,
  CloudUpload,
  Database,
  DownloadCloud,
  Edit3,
  ExternalLink,
  Folder,
  FolderOpen,
  FolderPlus,
  Headphones,
  HelpCircle,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Loader2,
  LogOut,
  Megaphone,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Video,
  X,
} from "lucide-react";
import {
  ADMIN_PERMISSION_LABELS,
  ALL_ADMIN_PERMISSIONS,
  DEFAULT_CATEGORIES,
  normalizeMindMapImages,
  type AdminPermission,
  type AdminUser,
  type DatabasePayload,
  type Lesson,
  type MindMapImage,
  type NotificationType,
  type Series,
  type SiteNotification,
  type SiteSettings,
} from "@/lib/types";
import { formatDuration, parseDurationInput } from "@/lib/format";
import {
  flattenSeriesTree,
  getDescendantSeriesIds,
  getSeriesPathLabel,
} from "@/lib/seriesTree";
import { useAudioPlayer } from "./AudioPlayerContext";
import { AdminAnalyticsPanel } from "./AdminAnalyticsPanel";

interface AdminConfig {
  supabaseConfigured: boolean;
  archiveConfigured: boolean;
  isDefaultCredentials: boolean;
}

interface ArchiveResolvedTrack {
  name: string;
  title: string;
  downloadUrl: string;
  durationSeconds: number;
  sizeBytes: number;
  format: string;
  selected: boolean;
}

type AdminTab = "analytics" | "lessons" | "series" | "notifications" | "settings" | "admins" | "guide";

export function AdminDashboardClient({
  initialData,
  currentAdmin,
  initialAdmins,
  config,
}: {
  initialData: DatabasePayload;
  currentAdmin: AdminUser;
  initialAdmins: AdminUser[];
  config: AdminConfig;
}) {
  const router = useRouter();
  const { playLesson } = useAudioPlayer();

  const canPermission = useCallback(
    (perm: AdminPermission) =>
      currentAdmin.role === "owner" || currentAdmin.permissions.includes(perm),
    [currentAdmin]
  );

  const getInitialTab = (): AdminTab => {
    if (canPermission("manage_lessons")) return "lessons";
    if (canPermission("manage_series")) return "series";
    if (canPermission("manage_settings")) return "settings";
    if (canPermission("manage_admins")) return "admins";
    return "guide";
  };

  const [tab, setTab] = useState<AdminTab>(getInitialTab);
  const [data, setData] = useState<DatabasePayload>(initialData);
  const [admins, setAdmins] = useState<AdminUser[]>(initialAdmins);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [syncing, setSyncing] = useState(false);

  // Lesson form state
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [lessonTitle, setLessonTitle] = useState("");
  const [lessonSeriesId, setLessonSeriesId] = useState("");
  const [lessonEpisode, setLessonEpisode] = useState("");
  const [lessonCategory, setLessonCategory] = useState<string>(DEFAULT_CATEGORIES[0]);
  const [lessonAudioUrl, setLessonAudioUrl] = useState("");
  const [lessonArchiveId, setLessonArchiveId] = useState("");
  const [lessonDurationText, setLessonDurationText] = useState("");
  const [lessonDate, setLessonDate] = useState(new Date().toISOString().slice(0, 10));
  const [lessonDescription, setLessonDescription] = useState("");
  const [lessonNotes, setLessonNotes] = useState("");
  const [lessonMindMapImages, setLessonMindMapImages] = useState<MindMapImage[]>([]);
  const [mindMapUrlInput, setMindMapUrlInput] = useState("");
  const [uploadingMindMap, setUploadingMindMap] = useState(false);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [savingLesson, setSavingLesson] = useState(false);

  // Internet Archive batch importer state
  const [archiveUrlInput, setArchiveUrlInput] = useState("");
  const [resolvingArchive, setResolvingArchive] = useState(false);
  const [archiveMeta, setArchiveMeta] = useState<{ identifier: string; itemTitle: string } | null>(null);
  const [archiveTracks, setArchiveTracks] = useState<ArchiveResolvedTrack[]>([]);
  const [importSeriesId, setImportSeriesId] = useState("");
  const [importCategory, setImportCategory] = useState<string>(DEFAULT_CATEGORIES[0]);
  const [importingTracks, setImportingTracks] = useState(false);

  // Series form state
  const [editingSeriesId, setEditingSeriesId] = useState<string | null>(null);
  const [seriesTitle, setSeriesTitle] = useState("");
  const [seriesParentId, setSeriesParentId] = useState<string>("");
  const [seriesCategory, setSeriesCategory] = useState<string>(DEFAULT_CATEGORIES[0]);
  const [seriesDescription, setSeriesDescription] = useState("");
  const [seriesStatus, setSeriesStatus] = useState<Series["status"]>("ongoing");
  const [seriesAccent, setSeriesAccent] = useState<Series["coverAccent"]>("emerald");
  const [seriesSortOrder, setSeriesSortOrder] = useState("0");
  const [savingSeries, setSavingSeries] = useState(false);
  const [expandedSeriesIds, setExpandedSeriesIds] = useState<Set<string>>(() => new Set());
  const [treeSearch, setTreeSearch] = useState("");

  const toggleExpandSeries = (id: string) => {
    setExpandedSeriesIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAllSeries = () => {
    setExpandedSeriesIds(new Set(data.series.map((s) => s.id)));
  };

  const collapseAllSeries = () => {
    setExpandedSeriesIds(new Set());
  };

  // Hierarchical flattened list of series for tree UI and dropdowns
  const flattenedSeries = useMemo(() => flattenSeriesTree(data.series), [data.series]);

  // Exclude self & descendants from parent options when editing a series
  const availableParentOptions = useMemo(() => {
    if (!editingSeriesId) return flattenedSeries;
    const blocked = getDescendantSeriesIds(data.series, editingSeriesId);
    return flattenedSeries.filter((item) => !blocked.has(item.series.id));
  }, [flattenedSeries, data.series, editingSeriesId]);

  // Settings form state
  const [settingsForm, setSettingsForm] = useState<SiteSettings>(initialData.settings);
  const [savingSettings, setSavingSettings] = useState(false);

  // Notifications state (إعلانات ولقاءات إيمانية)
  const [notifications, setNotifications] = useState<SiteNotification[]>(
    initialData.notifications || []
  );
  const [editingNotifId, setEditingNotifId] = useState<string | null>(null);
  const [notifType, setNotifType] = useState<NotificationType>("announcement");
  const [notifTitle, setNotifTitle] = useState("");
  const [notifMessage, setNotifMessage] = useState("");
  const [notifMeetingDate, setNotifMeetingDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [notifMeetingTime, setNotifMeetingTime] = useState("20:00");
  const [notifZoomUrl, setNotifZoomUrl] = useState("");
  const [notifDurationDays, setNotifDurationDays] = useState(
    String(initialData.settings.notificationDefaultDays || 7)
  );
  const [notifSaveDefaultDays, setNotifSaveDefaultDays] = useState(false);
  const [savingNotif, setSavingNotif] = useState(false);

  // Admins management form state
  const [editingAdminId, setEditingAdminId] = useState<string | null>(null);
  const [adminUsername, setAdminUsername] = useState("");
  const [adminDisplayName, setAdminDisplayName] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminPermissions, setAdminPermissions] = useState<AdminPermission[]>([
    "manage_lessons",
    "import_archive",
    "manage_series",
  ]);
  const [adminIsActive, setAdminIsActive] = useState(true);
  const [savingAdmin, setSavingAdmin] = useState(false);

  // Change own password state
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [currentPasswordInput, setCurrentPasswordInput] = useState("");
  const [newPasswordInput, setNewPasswordInput] = useState("");
  const [confirmPasswordInput, setConfirmPasswordInput] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);

  const subAdmins = useMemo(() => admins.filter((a) => a.role !== "owner"), [admins]);
  const pendingAdmins = useMemo(
    () => subAdmins.filter((a) => a.approvalStatus === "pending"),
    [subAdmins]
  );
  const reviewedAdmins = useMemo(
    () => subAdmins.filter((a) => a.approvalStatus !== "pending"),
    [subAdmins]
  );
  const ownerAdminRecord = useMemo(
    () => admins.find((a) => a.role === "owner") || (currentAdmin.role === "owner" ? currentAdmin : null),
    [admins, currentAdmin]
  );

  // Per-pending-admin selected permissions before clicking "اعتماد المشرف"
  const [pendingPermsMap, setPendingPermsMap] = useState<Record<string, AdminPermission[]>>({});
  const [processingApprovalId, setProcessingApprovalId] = useState<string | null>(null);

  const getPendingPerms = (adminId: string): AdminPermission[] =>
    pendingPermsMap[adminId] ?? ["manage_lessons"];

  const togglePendingPerm = (adminId: string, perm: AdminPermission) => {
    setPendingPermsMap((prev) => {
      const current = prev[adminId] ?? ["manage_lessons"];
      const next = current.includes(perm)
        ? current.filter((p) => p !== perm)
        : [...current, perm];
      return { ...prev, [adminId]: next };
    });
  };

  const handleReviewPendingAdmin = async (
    adm: AdminUser,
    decision: "approved" | "rejected"
  ) => {
    const selectedPerms = decision === "approved" ? getPendingPerms(adm.id) : [];
    if (decision === "approved" && selectedPerms.length === 0) {
      showNotice("error", "يرجى تحديد صلاحية واحدة على الأقل قبل اعتماد المشرف");
      return;
    }
    setProcessingApprovalId(adm.id);
    try {
      const res = await fetch(`/api/admins/${adm.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          approvalStatus: decision,
          isActive: decision === "approved",
          permissions: selectedPerms,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        showNotice("error", json.error || "تعذر تحديث حالة الطلب");
        return;
      }
      await refreshData();
      showNotice(
        "success",
        decision === "approved"
          ? `تم اعتماد المشرف «${adm.displayName}» وتفعيل صلاحياته بنجاح.`
          : `تم رفض طلب المشرف «${adm.displayName}».`
      );
    } catch {
      showNotice("error", "تعذر الاتصال بالخادم");
    } finally {
      setProcessingApprovalId(null);
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPasswordInput.length < 8) {
      showNotice("error", "كلمة المرور الجديدة يجب أن تكون 8 خانات على الأقل");
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      showNotice("error", "تأكيد كلمة المرور الجديدة غير متطابق");
      return;
    }
    setChangingPassword(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: currentPasswordInput,
          newPassword: newPasswordInput,
          confirmPassword: confirmPasswordInput,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        showNotice("error", json.error || "تعذر تغيير كلمة المرور");
        return;
      }
      setCurrentPasswordInput("");
      setNewPasswordInput("");
      setConfirmPasswordInput("");
      setShowChangePassword(false);
      showNotice("success", "تم تحديث كلمة المرور بنجاح.");
    } catch {
      showNotice("error", "تعذر الاتصال بالخادم");
    } finally {
      setChangingPassword(false);
    }
  };

  const showNotice = (type: "success" | "error", text: string) => {
    setNotice({ type, text });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const refreshData = useCallback(async (isBackground = false) => {
    if (!isBackground) setSyncing(true);
    try {
      const [dataRes, adminsRes, notifRes] = await Promise.all([
        fetch("/api/data", { cache: "no-store" }),
        fetch("/api/admins", { cache: "no-store" }),
        fetch("/api/notifications", { cache: "no-store" }),
      ]);
      if (dataRes.ok) {
        const fresh = (await dataRes.json()) as DatabasePayload;
        setData(fresh);
        if (!isBackground) {
          setSettingsForm(fresh.settings);
        }
      }
      if (adminsRes.ok) {
        const freshAdmins = (await adminsRes.json()) as AdminUser[];
        setAdmins(freshAdmins);
      }
      if (notifRes.ok) {
        const freshNotifs = (await notifRes.json()) as SiteNotification[];
        if (Array.isArray(freshNotifs)) setNotifications(freshNotifs);
      }
    } catch {
      // Ignore background sync failures
    } finally {
      if (!isBackground) setSyncing(false);
    }
  }, []);

  // Live background sync every 8 seconds so multiple admins working simultaneously see updates immediately
  useEffect(() => {
    const interval = setInterval(() => {
      void refreshData(true);
    }, 8000);
    return () => clearInterval(interval);
  }, [refreshData]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/admin/login");
    router.refresh();
  };

  // Detect audio duration in browser before uploading
  const detectLocalAudioDuration = (file: File): Promise<number> => {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const audio = new Audio();
      audio.preload = "metadata";
      audio.onloadedmetadata = () => {
        const dur = Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0;
        URL.revokeObjectURL(url);
        resolve(dur);
      };
      audio.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(0);
      };
      audio.src = url;
    });
  };

  const handleAudioFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAudio(true);
    setNotice(null);

    try {
      const detectedDuration = await detectLocalAudioDuration(file);
      if (detectedDuration > 0 && !lessonDurationText) {
        setLessonDurationText(formatDuration(detectedDuration));
      }
      if (!lessonTitle) {
        setLessonTitle(file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
      }

      const fd = new FormData();
      fd.append("file", file);
      fd.append("title", lessonTitle || file.name.replace(/\.[^.]+$/, ""));
      if (lessonArchiveId) fd.append("identifier", lessonArchiveId);

      const res = await fetch("/api/archive/upload", { method: "POST", body: fd });
      const result = await res.json();
      if (!res.ok) {
        showNotice("error", result.error || "فشل رفع الملف الصوتي");
        return;
      }

      setLessonAudioUrl(result.audioUrl);
      if (result.identifier) setLessonArchiveId(result.identifier);
      showNotice("success", result.message || "تم رفع الملف الصوتي بنجاح");
    } catch {
      showNotice("error", "حدث خطأ أثناء رفع الملف");
    } finally {
      setUploadingAudio(false);
      e.target.value = "";
    }
  };

  const handleMindMapFilesUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploadingMindMap(true);
    setNotice(null);
    const uploadedItems: MindMapImage[] = [];
    try {
      for (const file of files) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("identifier", "mindmaps");
        fd.append("title", lessonTitle || file.name.replace(/\.[^.]+$/, ""));
        const res = await fetch("/api/archive/upload", { method: "POST", body: fd });
        const result = await res.json();
        if (!res.ok) {
          showNotice("error", result.error || `فشل رفع الصورة: ${file.name}`);
          continue;
        }
        const url = result.imageUrl || result.audioUrl;
        if (url) uploadedItems.push({ url, title: "" });
      }
      if (uploadedItems.length > 0) {
        setLessonMindMapImages((prev) => [...prev, ...uploadedItems]);
        showNotice(
          "success",
          uploadedItems.length === 1
            ? "تم رفع صورة الخريطة الذهنية بنجاح! يمكنك كتابة عنوان لها أسفل الصورة ثم الضغط على «حفظ»."
            : `تم رفع ${uploadedItems.length} صور خرائط ذهنية بنجاح! يمكنك تسمية كل صورة ثم الضغط على «حفظ».`
        );
      }
    } catch {
      showNotice("error", "حدث خطأ أثناء رفع صور الخرائط الذهنية");
    } finally {
      setUploadingMindMap(false);
      e.target.value = "";
    }
  };

  const resetLessonForm = () => {
    setEditingLessonId(null);
    setLessonTitle("");
    setLessonSeriesId("");
    setLessonEpisode("");
    setLessonCategory(DEFAULT_CATEGORIES[0]);
    setLessonAudioUrl("");
    setLessonArchiveId("");
    setLessonDurationText("");
    setLessonDate(new Date().toISOString().slice(0, 10));
    setLessonDescription("");
    setLessonNotes("");
    setLessonMindMapImages([]);
    setMindMapUrlInput("");
  };

  const startEditLesson = (lesson: Lesson) => {
    setEditingLessonId(lesson.id);
    setLessonTitle(lesson.title);
    setLessonSeriesId(lesson.seriesId || "");
    setLessonEpisode(lesson.episodeNumber != null ? String(lesson.episodeNumber) : "");
    setLessonCategory(lesson.category);
    setLessonAudioUrl(lesson.audioUrl);
    setLessonArchiveId(lesson.archiveIdentifier || "");
    setLessonDurationText(lesson.durationSeconds ? formatDuration(lesson.durationSeconds) : "");
    setLessonDate(lesson.publishedAt || new Date().toISOString().slice(0, 10));
    setLessonDescription(lesson.description || "");
    setLessonNotes(lesson.notes || "");
    setLessonMindMapImages(normalizeMindMapImages(lesson.mindMapImages));
    setMindMapUrlInput("");
    setTab("lessons");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingLesson(true);
    setNotice(null);

    const payload = {
      title: lessonTitle,
      seriesId: lessonSeriesId || null,
      episodeNumber: lessonEpisode ? Number(lessonEpisode) : null,
      category: lessonCategory,
      audioUrl: lessonAudioUrl,
      archiveIdentifier: lessonArchiveId,
      durationSeconds: parseDurationInput(lessonDurationText),
      publishedAt: lessonDate,
      description: lessonDescription,
      notes: lessonNotes,
      mindMapImages: lessonMindMapImages,
    };

    try {
      const url = editingLessonId ? `/api/lessons/${editingLessonId}` : "/api/lessons";
      const method = editingLessonId ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await res.json();
      if (!res.ok) {
        showNotice("error", result.error || "تعذر حفظ الدرس");
        return;
      }
      await refreshData();
      resetLessonForm();
      showNotice("success", editingLessonId ? "تم تحديث الدرس بنجاح" : "تم نشر الدرس بنجاح");
    } catch {
      showNotice("error", "حدث خطأ أثناء حفظ الدرس");
    } finally {
      setSavingLesson(false);
    }
  };

  const handleDeleteLesson = async (id: string) => {
    if (!window.confirm("هل أنت متأكد من حذف هذا الدرس؟")) return;
    const res = await fetch(`/api/lessons/${id}`, { method: "DELETE" });
    if (res.ok) {
      await refreshData();
      showNotice("success", "تم حذف الدرس");
    }
  };

  // Archive importer handlers
  const handleResolveArchive = async (e: React.FormEvent) => {
    e.preventDefault();
    setResolvingArchive(true);
    setNotice(null);
    setArchiveMeta(null);
    setArchiveTracks([]);

    try {
      const res = await fetch("/api/archive/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: archiveUrlInput }),
      });
      const result = await res.json();
      if (!res.ok) {
        showNotice("error", result.error || "تعذر قراءة الملفات من أرشيف الإنترنت");
        return;
      }
      setArchiveMeta({ identifier: result.identifier, itemTitle: result.itemTitle });
      setArchiveTracks(
        (result.files || []).map((f: Omit<ArchiveResolvedTrack, "selected">) => ({
          ...f,
          selected: true,
        }))
      );
      showNotice("success", `تم العثور على ${result.files.length} ملف صوتي جاهز للاستيراد.`);
    } catch {
      showNotice("error", "تعذر الاتصال بـ archive.org");
    } finally {
      setResolvingArchive(false);
    }
  };

  const handleBatchImport = async () => {
    const selected = archiveTracks.filter((t) => t.selected);
    if (selected.length === 0 || !archiveMeta) return;

    setImportingTracks(true);
    setNotice(null);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const existingCountInSeries = importSeriesId
        ? data.lessons.filter((l) => l.seriesId === importSeriesId).length
        : 0;

      const lessonsPayload = selected.map((track, idx) => ({
        title: track.title,
        seriesId: importSeriesId || null,
        episodeNumber: importSeriesId ? existingCountInSeries + idx + 1 : null,
        category: importCategory,
        audioUrl: track.downloadUrl,
        archiveIdentifier: archiveMeta.identifier,
        durationSeconds: track.durationSeconds,
        publishedAt: today,
      }));

      const res = await fetch("/api/lessons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lessons: lessonsPayload }),
      });
      const result = await res.json();
      if (!res.ok) {
        showNotice("error", result.error || "فشل استيراد الدروس");
        return;
      }
      await refreshData();
      setArchiveTracks([]);
      setArchiveMeta(null);
      setArchiveUrlInput("");
      showNotice("success", `تم استيراد ${result.count} دروس صوتية من أرشيف الإنترنت بنجاح!`);
      setTab("lessons");
    } catch {
      showNotice("error", "حدث خطأ أثناء الاستيراد");
    } finally {
      setImportingTracks(false);
    }
  };

  // Series handlers
  const resetSeriesForm = () => {
    setEditingSeriesId(null);
    setSeriesTitle("");
    setSeriesParentId("");
    setSeriesCategory(DEFAULT_CATEGORIES[0]);
    setSeriesDescription("");
    setSeriesStatus("ongoing");
    setSeriesAccent("emerald");
    setSeriesSortOrder("0");
  };

  const startEditSeries = (s: Series) => {
    setEditingSeriesId(s.id);
    setSeriesTitle(s.title);
    setSeriesParentId(s.parentId || "");
    setSeriesCategory(s.category);
    setSeriesDescription(s.description);
    setSeriesStatus(s.status);
    setSeriesAccent(s.coverAccent);
    setSeriesSortOrder(String(s.sortOrder));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const startCreateSubSeries = (parent: Series) => {
    setEditingSeriesId(null);
    setSeriesTitle("");
    setSeriesParentId(parent.id);
    setSeriesCategory(parent.category);
    setSeriesDescription("");
    setSeriesStatus("ongoing");
    setSeriesAccent(parent.coverAccent || "emerald");
    setSeriesSortOrder("0");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSaveSeries = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSeries(true);
    setNotice(null);

    try {
      const url = editingSeriesId ? `/api/series/${editingSeriesId}` : "/api/series";
      const method = editingSeriesId ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: seriesTitle,
          parentId: seriesParentId || null,
          category: seriesCategory,
          description: seriesDescription,
          status: seriesStatus,
          coverAccent: seriesAccent,
          sortOrder: Number(seriesSortOrder || 0),
        }),
      });
      const result = await res.json();
      if (!res.ok) {
        showNotice("error", result.error || "فشل حفظ السلسلة");
        return;
      }
      await refreshData();
      resetSeriesForm();
      showNotice(
        "success",
        editingSeriesId
          ? "تم تحديث القائمة بنجاح"
          : seriesParentId
          ? "تم إنشاء القائمة الفرعية بنجاح"
          : "تم إنشاء القائمة الرئيسية بنجاح"
      );
    } catch {
      showNotice("error", "حدث خطأ أثناء حفظ السلسلة");
    } finally {
      setSavingSeries(false);
    }
  };

  const handleDeleteSeries = async (id: string) => {
    if (
      !window.confirm(
        "حذف هذه القائمة سيجعل دروسها المباشرة دروساً مفردة وسيرفع القوائم الفرعية تحتها إلى المستوى الأعلى (لن تُحذف الدروس أو القوائم الفرعية). هل تريد المتابعة؟"
      )
    ) {
      return;
    }
    const res = await fetch(`/api/series/${id}`, { method: "DELETE" });
    if (res.ok) {
      await refreshData();
      showNotice("success", "تم حذف القائمة");
    }
  };

  // Notification handlers
  const resetNotifForm = () => {
    setEditingNotifId(null);
    setNotifType("announcement");
    setNotifTitle("");
    setNotifMessage("");
    setNotifMeetingDate(new Date().toISOString().slice(0, 10));
    setNotifMeetingTime("20:00");
    setNotifZoomUrl("");
    setNotifDurationDays(String(data.settings.notificationDefaultDays || 7));
    setNotifSaveDefaultDays(false);
  };

  const startEditNotification = (n: SiteNotification) => {
    setEditingNotifId(n.id);
    setNotifType(n.type);
    setNotifTitle(n.title || "");
    setNotifMessage(n.message || "");
    setNotifMeetingDate(n.meetingDate || new Date().toISOString().slice(0, 10));
    setNotifMeetingTime(n.meetingTime || "20:00");
    setNotifZoomUrl(n.zoomUrl || "");
    setNotifDurationDays(String(n.durationDays || 7));
    setNotifSaveDefaultDays(false);
    setNotice(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSaveNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingNotif(true);
    setNotice(null);
    try {
      const isEditing = Boolean(editingNotifId);
      const res = await fetch(
        isEditing ? `/api/notifications/${editingNotifId}` : "/api/notifications",
        {
          method: isEditing ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: notifType,
            title: notifTitle,
            message: notifMessage,
            meetingDate: notifType === "faith_meeting" ? notifMeetingDate : "",
            meetingTime: notifType === "faith_meeting" ? notifMeetingTime : "",
            zoomUrl: notifType === "faith_meeting" ? notifZoomUrl : "",
            durationDays: Math.max(1, Number(notifDurationDays || 7)),
            saveDefaultDays: notifSaveDefaultDays,
          }),
        }
      );
      const result = await res.json();
      if (!res.ok) {
        showNotice("error", result.error || (isEditing ? "تعذر تعديل الإشعار" : "تعذر نشر الإشعار"));
        return;
      }
      resetNotifForm();
      await refreshData();
      showNotice(
        "success",
        isEditing
          ? notifType === "faith_meeting"
            ? "تم حفظ تعديلات اللقاء الإيماني بنجاح!"
            : "تم حفظ تعديلات الإعلان بنجاح!"
          : notifType === "faith_meeting"
            ? "تم نشر إشعار اللقاء الإيماني بنجاح!"
            : "تم نشر الإعلان لجميع زوار الموقع بنجاح!"
      );
    } catch {
      showNotice("error", editingNotifId ? "حدث خطأ أثناء تعديل الإشعار" : "حدث خطأ أثناء نشر الإشعار");
    } finally {
      setSavingNotif(false);
    }
  };

  const handleDeleteNotification = async (id: string) => {
    if (!window.confirm("هل تريد حذف هذا الإشعار نهائياً؟")) return;
    const res = await fetch(`/api/notifications/${id}`, { method: "DELETE" });
    if (res.ok) {
      if (editingNotifId === id) {
        resetNotifForm();
      }
      await refreshData();
      showNotice("success", "تم حذف الإشعار");
    }
  };

  // Load notifications on initial mount
  useEffect(() => {
    fetch("/api/notifications", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then((items) => {
        if (Array.isArray(items)) setNotifications(items);
      })
      .catch(() => undefined);
  }, []);

  // Settings handler
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setNotice(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settingsForm),
      });
      if (!res.ok) {
        showNotice("error", "تعذر حفظ الإعدادات");
        return;
      }
      await refreshData();
      showNotice("success", "تم تحديث إعدادات الموقع بنجاح");
    } catch {
      showNotice("error", "حدث خطأ أثناء الحفظ");
    } finally {
      setSavingSettings(false);
    }
  };

  const seriesNameById = (id: string | null) => getSeriesPathLabel(data.series, id);

  // Admin management handlers
  const resetAdminForm = () => {
    setEditingAdminId(null);
    setAdminUsername("");
    setAdminDisplayName("");
    setAdminPassword("");
    setAdminPermissions(["manage_lessons", "import_archive", "manage_series"]);
    setAdminIsActive(true);
  };

  const startEditAdmin = (adm: AdminUser) => {
    setEditingAdminId(adm.id);
    setAdminUsername(adm.username);
    setAdminDisplayName(adm.displayName);
    setAdminPassword("");
    setAdminPermissions(adm.permissions);
    setAdminIsActive(adm.isActive);
    setTab("admins");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const togglePermissionInForm = (perm: AdminPermission) => {
    setAdminPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const handleSaveAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adminPermissions.length === 0) {
      showNotice("error", "يرجى منح المشرف صلاحية واحدة على الأقل");
      return;
    }
    setSavingAdmin(true);
    setNotice(null);

    try {
      const url = editingAdminId ? `/api/admins/${editingAdminId}` : "/api/admins";
      const method = editingAdminId ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: adminUsername,
          displayName: adminDisplayName,
          password: adminPassword || undefined,
          permissions: adminPermissions,
          isActive: adminIsActive,
          ...(editingAdminId && adminIsActive ? { approvalStatus: "approved" as const } : {}),
        }),
      });
      const result = await res.json();
      if (!res.ok) {
        showNotice("error", result.error || "تعذر حفظ حساب المشرف");
        return;
      }
      await refreshData();
      resetAdminForm();
      showNotice(
        "success",
        editingAdminId ? "تم تحديث صلاحيات وبيانات المشرف بنجاح" : "تم إنشاء حساب المشرف الجديد بنجاح"
      );
    } catch {
      showNotice("error", "حدث خطأ أثناء حفظ حساب المشرف");
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleToggleAdminActive = async (adm: AdminUser) => {
    try {
      const res = await fetch(`/api/admins/${adm.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !adm.isActive }),
      });
      const result = await res.json();
      if (!res.ok) {
        showNotice("error", result.error || "تعذر تغيير حالة الحساب");
        return;
      }
      await refreshData();
      showNotice(
        "success",
        !adm.isActive ? `تم تفعيل حساب المشرف ${adm.displayName}` : `تم إيقاف حساب المشرف ${adm.displayName}`
      );
    } catch {
      showNotice("error", "تعذر تحديث حالة المشرف");
    }
  };

  const handleDeleteAdmin = async (adm: AdminUser) => {
    if (!window.confirm(`هل أنت متأكد من حذف حساب المشرف "${adm.displayName}" نهائياً؟`)) return;
    const res = await fetch(`/api/admins/${adm.id}`, { method: "DELETE" });
    const result = await res.json();
    if (!res.ok) {
      showNotice("error", result.error || "تعذر حذف المشرف");
      return;
    }
    await refreshData();
    if (editingAdminId === adm.id) resetAdminForm();
    showNotice("success", "تم حذف حساب المشرف");
  };

  const isRecentlyOnline = (iso?: string) => {
    if (!iso) return false;
    return Date.now() - new Date(iso).getTime() < 5 * 60 * 1000; // active within 5 minutes
  };

  const availableTabs = [
    {
      id: "lessons" as AdminTab,
      label: `الدروس (${data.lessons.length})`,
      icon: BookOpen,
      visible: canPermission("manage_lessons"),
    },
    {
      id: "series" as AdminTab,
      label: `السلاسل (${data.series.length})`,
      icon: Layers,
      visible: canPermission("manage_series"),
    },
    {
      id: "notifications" as AdminTab,
      label: `الإشعارات (${notifications.filter((n) => new Date(n.expiresAt).getTime() > Date.now()).length})`,
      icon: Bell,
      visible: canPermission("manage_settings") || canPermission("manage_lessons"),
    },
    {
      id: "settings" as AdminTab,
      label: "إعدادات الموقع والأستاذة",
      icon: Settings,
      visible: canPermission("manage_settings"),
    },
    {
      id: "admins" as AdminTab,
      label:
        pendingAdmins.length > 0
          ? `المشرفون والصلاحيات (${subAdmins.length + 1}) • ${pendingAdmins.length} قيد الاعتماد`
          : `المشرفون والصلاحيات (${subAdmins.length + 1})`,
      icon: Users,
      visible: canPermission("manage_admins"),
    },
    {
      id: "analytics" as AdminTab,
      label: "الإحصائيات والزيارات",
      icon: BarChart3,
      visible:
        currentAdmin.role === "owner" ||
        canPermission("manage_admins") ||
        canPermission("manage_settings"),
    },
    {
      id: "guide" as AdminTab,
      label: "دليل النشر المجاني",
      icon: HelpCircle,
      visible: true,
    },
  ].filter((t) => t.visible);

  return (
    <div className="min-h-screen bg-[#FAF3F6] pb-28">
      {/* Top Admin Header */}
      <header className="bg-gradient-to-l from-[#6F2B5F] via-[#8E3A7A] to-[#B8559B] text-white border-b border-[#6F2B5F]">
        <div className="max-w-6xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
              <Headphones className="w-5 h-5 text-[#FAF3F6]" />
            </div>
            <div>
              <h1 className="font-serif-arabic text-xl font-bold">لوحة إدارة المكتبة الصوتية</h1>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#EBC6DD] mt-0.5">
                <span className="inline-flex items-center gap-1">
                  <Database className="w-3 h-3" />
                  {config.supabaseConfigured ? "متصل بـ Supabase" : "وضع محلي (data/db.json)"}
                </span>
                <span>•</span>
                <span className="inline-flex items-center gap-1">
                  <CloudUpload className="w-3 h-3" />
                  {config.archiveConfigured
                    ? "الرفع المباشر لـ Internet Archive مفعّل"
                    : "الرفع عبر روابط Archive أو محلياً"}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/12 border border-[#EBC6DD]/30 text-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="font-semibold text-white">{currentAdmin.displayName}</span>
              <span className="text-[#EBC6DD] text-[11px]">
                ({currentAdmin.role === "owner" ? "مدير عام" : `@${currentAdmin.username}`})
              </span>
            </div>

            <button
              type="button"
              onClick={() => refreshData(false)}
              title="مزامنة فورية مع بقية المشرفين"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-medium transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">مزامنة</span>
            </button>

            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs sm:text-sm font-medium transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              <span>معاينة الموقع</span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/35 text-xs sm:text-sm text-red-100 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>خروج</span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 mt-6">
        {config.isDefaultCredentials && (
          <div className="mb-5 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-900 flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 shrink-0 text-amber-600 mt-0.5" />
            <div>
              <strong>تنبيه أمني:</strong> تستخدم حالياً كلمة المرور الافتراضية للتجربة المحلية. قبل
              رفع الموقع على الإنترنت، اضبط <code className="font-mono">ADMIN_PASSWORD</code> و{" "}
              <code className="font-mono">AUTH_SECRET</code> في ملف <code className="font-mono">.env.local</code> أو إعدادات Vercel.
            </div>
          </div>
        )}

        {notice && (
          <div
            className={`mb-5 rounded-2xl border px-4 py-3.5 text-sm flex items-center justify-between gap-3 ${
              notice.type === "success"
                ? "border-[#D68FBF] bg-[#FAF3F6] text-[#8E3A7A]"
                : "border-red-200 bg-red-50 text-red-800"
            }`}
          >
            <span className="flex items-center gap-2">
              {notice.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              {notice.text}
            </span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-xs underline opacity-75 hover:opacity-100"
            >
              إغلاق
            </button>
          </div>
        )}

        {/* Navigation Tabs (filtered by current admin's permissions) */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-6">
          {availableTabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`shrink-0 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                  active
                    ? "bg-[#8E3A7A] text-white shadow-sm"
                    : "bg-white border border-[#EBC6DD] text-[#6E4E65] hover:border-[#8E3A7A]"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: LESSONS */}
        {tab === "lessons" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleSaveLesson}
              className="lg:col-span-5 rounded-2xl border border-[#EBC6DD] bg-white p-5 sm:p-6 space-y-4 h-fit"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-serif-arabic text-xl font-bold text-[#8E3A7A]">
                  {editingLessonId ? "تعديل الدرس الصوتي" : "إضافة درس صوتي جديد"}
                </h2>
                {editingLessonId && (
                  <button
                    type="button"
                    onClick={resetLessonForm}
                    className="text-xs text-[#6E4E65] hover:text-red-600"
                  >
                    إلغاء التعديل
                  </button>
                )}
              </div>

              {/* Audio Upload Box */}
              <div className="rounded-xl border-2 border-dashed border-[#D68FBF] bg-[#FAF3F6] p-4">
                <label className="block text-xs font-semibold text-[#8E3A7A] mb-1.5">
                  رفع ملف صوتي (MP3 / M4A / OGG)
                </label>
                <p className="text-[11px] text-[#6E4E65] mb-3">
                  {config.archiveConfigured
                    ? "سيتم رفع الملف تلقائياً إلى حسابك المجاني في Internet Archive."
                    : "سيتم حفظه محلياً للتجربة (أو يمكنك لصق رابط من archive.org بالأسفل)."}
                </p>
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#8E3A7A] hover:bg-[#6F2B5F] text-white text-xs font-medium cursor-pointer transition-colors">
                  {uploadingAudio ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CloudUpload className="w-4 h-4" />
                  )}
                  <span>{uploadingAudio ? "جارٍ الرفع..." : "اختر ملفاً صوتياً للرفع"}</span>
                  <input
                    type="file"
                    accept="audio/*,.mp3,.m4a,.ogg,.opus,.wav"
                    onChange={handleAudioFileUpload}
                    disabled={uploadingAudio}
                    className="hidden"
                  />
                </label>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#2D1626] mb-1">
                  رابط الملف الصوتي المباشر (MP3) *
                </label>
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={lessonAudioUrl}
                  onChange={(e) => setLessonAudioUrl(e.target.value)}
                  placeholder="https://archive.org/download/item-id/lesson-01.mp3"
                  className="w-full px-3.5 py-2 rounded-xl border border-[#EBC6DD] text-sm text-left focus:outline-none focus:border-[#8E3A7A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#2D1626] mb-1">
                  عنوان الدرس *
                </label>
                <input
                  type="text"
                  required
                  value={lessonTitle}
                  onChange={(e) => setLessonTitle(e.target.value)}
                  placeholder="مثال: الدرس الأول — مقدمة في طلب العلم"
                  className="w-full px-3.5 py-2 rounded-xl border border-[#EBC6DD] text-sm focus:outline-none focus:border-[#8E3A7A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#2D1626] mb-1">
                    السلسلة (اختياري)
                  </label>
                  <select
                    value={lessonSeriesId}
                    onChange={(e) => setLessonSeriesId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#EBC6DD] text-sm bg-white focus:outline-none focus:border-[#8E3A7A]"
                  >
                    <option value="">درس مفرد (بدون قائمة)</option>
                    {flattenedSeries.map((item) => (
                      <option key={item.series.id} value={item.series.id}>
                        {item.depth > 0 ? `${"— ".repeat(item.depth)}↳ ` : ""}
                        {item.series.title}
                        {item.depth > 0 ? ` (${item.pathLabel})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#2D1626] mb-1">
                    رقم الدرس في السلسلة
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={lessonEpisode}
                    onChange={(e) => setLessonEpisode(e.target.value)}
                    placeholder="1"
                    className="w-full px-3.5 py-2 rounded-xl border border-[#EBC6DD] text-sm focus:outline-none focus:border-[#8E3A7A]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#2D1626] mb-1">التصنيف</label>
                  <select
                    value={lessonCategory}
                    onChange={(e) => setLessonCategory(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-[#EBC6DD] text-sm bg-white focus:outline-none focus:border-[#8E3A7A]"
                  >
                    {DEFAULT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#2D1626] mb-1">
                    المدة (د:ث)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={lessonDurationText}
                    onChange={(e) => setLessonDurationText(e.target.value)}
                    placeholder="35:00"
                    className="w-full px-3 py-2 rounded-xl border border-[#EBC6DD] text-sm text-left focus:outline-none focus:border-[#8E3A7A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#2D1626] mb-1">التاريخ</label>
                  <input
                    type="date"
                    value={lessonDate}
                    onChange={(e) => setLessonDate(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-[#EBC6DD] text-xs focus:outline-none focus:border-[#8E3A7A]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#2D1626] mb-1">
                  نبذة مختصرة عن الدرس
                </label>
                <textarea
                  rows={2}
                  value={lessonDescription}
                  onChange={(e) => setLessonDescription(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-[#EBC6DD] text-sm focus:outline-none focus:border-[#8E3A7A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#2D1626] mb-1">
                  محاور وفوائد الدرس (اختياري)
                </label>
                <textarea
                  rows={3}
                  value={lessonNotes}
                  onChange={(e) => setLessonNotes(e.target.value)}
                  placeholder="• المحور الأول&#10;• المحور الثاني"
                  className="w-full px-3.5 py-2 rounded-xl border border-[#EBC6DD] text-sm focus:outline-none focus:border-[#8E3A7A]"
                />
              </div>

              {/* Mind Maps Images Upload & Manager */}
              <div className="rounded-xl border border-[#C8DFCF] bg-[#F7FBF8] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-[#2E5741] flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-[#3D6B52]" />
                    <span>الخرائط الذهنية للدرس (اختياري — صورة أو أكثر)</span>
                  </label>
                  {lessonMindMapImages.length > 0 && (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#EBF4EE] text-[#2E5741] border border-[#C8DFCF]">
                      {lessonMindMapImages.length} {lessonMindMapImages.length === 1 ? "صورة" : "صور"}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#2E5741] hover:bg-[#234432] text-white text-xs font-semibold cursor-pointer transition-colors">
                    {uploadingMindMap ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ImageIcon className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {uploadingMindMap ? "جارٍ رفع الصور..." : "رفع صور الخرائط الذهنية"}
                    </span>
                    <input
                      type="file"
                      accept="image/*,.png,.jpg,.jpeg,.webp"
                      multiple
                      onChange={handleMindMapFilesUpload}
                      disabled={uploadingMindMap}
                      className="hidden"
                    />
                  </label>
                </div>

                {/* Optional paste image URL */}
                <div className="flex gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={mindMapUrlInput}
                    onChange={(e) => setMindMapUrlInput(e.target.value)}
                    placeholder="أو الصق رابط صورة مباشر (https://...)"
                    className="flex-1 px-3 py-1.5 rounded-lg border border-[#C8DFCF] bg-white text-xs text-left focus:outline-none focus:border-[#2E5741]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const trimmed = mindMapUrlInput.trim();
                      if (!trimmed) return;
                      setLessonMindMapImages((prev) => [...prev, { url: trimmed, title: "" }]);
                      setMindMapUrlInput("");
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white border border-[#C8DFCF] hover:bg-[#EBF4EE] text-[#2E5741] text-xs font-semibold cursor-pointer shrink-0"
                  >
                    إضافة رابط
                  </button>
                </div>

                {/* Thumbnails preview with per-image title input */}
                {lessonMindMapImages.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    {lessonMindMapImages.map((item, idx) => (
                      <div
                        key={`${item.url}-${idx}`}
                        className="rounded-xl overflow-hidden border border-[#C8DFCF] bg-white flex flex-col"
                      >
                        <div className="relative aspect-[16/10] bg-[#FAF3F6]/50 overflow-hidden">
                          <img
                            src={item.url}
                            alt={item.title || `خريطة ذهنية ${idx + 1}`}
                            className="w-full h-full object-contain"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setLessonMindMapImages((prev) => prev.filter((_, i) => i !== idx))
                            }
                            title="حذف الصورة"
                            className="absolute top-1.5 left-1.5 p-1 rounded-full bg-red-600/90 hover:bg-red-700 text-white shadow-xs cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/60 text-white text-[10px]">
                            #{idx + 1}
                          </span>
                        </div>
                        <div className="p-2 border-t border-[#E2EFE6] bg-[#F7FBF8]/60">
                          <input
                            type="text"
                            value={item.title || ""}
                            onChange={(e) => {
                              const nextTitle = e.target.value;
                              setLessonMindMapImages((prev) =>
                                prev.map((entry, i) =>
                                  i === idx ? { ...entry, title: nextTitle } : entry
                                )
                              );
                            }}
                            placeholder="عنوان أو فائدة الصورة (مثال: ملخص محاور الدرس)"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#C8DFCF] bg-white text-xs text-[#2D1626] placeholder:text-[#8A6D81] focus:outline-none focus:border-[#2E5741]"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={savingLesson}
                className="w-full py-3 rounded-xl bg-[#8E3A7A] hover:bg-[#6F2B5F] text-white font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
              >
                {savingLesson ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>{editingLessonId ? "حفظ التعديلات" : "نشر الدرس"}</span>
              </button>
            </form>

            {/* Lessons list */}
            <div className="lg:col-span-7 rounded-2xl border border-[#EBC6DD] bg-white p-5 sm:p-6">
              <h2 className="font-serif-arabic text-xl font-bold text-[#2D1626] mb-4">
                الدروس المنشورة ({data.lessons.length})
              </h2>

              {data.lessons.length === 0 ? (
                <p className="text-sm text-[#6E4E65] py-10 text-center">
                  لا توجد دروس بعد. أضف أول درس من النموذج أو استورد من أرشيف الإنترنت.
                </p>
              ) : (
                <div className="space-y-3">
                  {data.lessons.map((lesson) => (
                    <div
                      key={lesson.id}
                      className="rounded-xl border border-[#EBC6DD] p-3.5 flex items-center justify-between gap-3 hover:border-[#D68FBF] transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#6E4E65] mb-1">
                          <span className="px-2 py-0.5 rounded-full bg-[#EBC6DD]/40 text-[#8E3A7A] font-medium">
                            {lesson.category}
                          </span>
                          <span>{seriesNameById(lesson.seriesId)}</span>
                          {lesson.durationSeconds > 0 && (
                            <span>• {formatDuration(lesson.durationSeconds)}</span>
                          )}
                          {lesson.mindMapImages && lesson.mindMapImages.length > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EBF4EE] text-[#2E5741] font-semibold">
                              <ImageIcon className="w-3 h-3" />
                              {lesson.mindMapImages.length} خريطة ذهنية
                            </span>
                          )}
                          {currentAdmin.role === "owner" &&
                            (lesson.addedByName || lesson.addedByEmail) && (
                              <span
                                title={lesson.addedByEmail || lesson.addedByName || undefined}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200/80 text-amber-900 font-medium"
                              >
                                أضافه: {lesson.addedByName || lesson.addedByEmail}
                                {lesson.addedByName && lesson.addedByEmail ? (
                                  <span dir="ltr" className="text-[10px] text-amber-700/90 font-mono">
                                    ({lesson.addedByEmail})
                                  </span>
                                ) : null}
                              </span>
                            )}
                        </div>
                        <p className="font-semibold text-sm text-[#2D1626] truncate">
                          {lesson.title}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => playLesson(lesson, data.lessons)}
                          title="تشغيل"
                          className="p-2 rounded-lg text-[#8E3A7A] hover:bg-[#FAF3F6] cursor-pointer"
                        >
                          <Play className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditLesson(lesson)}
                          title="تعديل"
                          className="p-2 rounded-lg text-[#6E4E65] hover:bg-[#FAF3F6] cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteLesson(lesson.id)}
                          title="حذف"
                          className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: SERIES & NESTED FOLDERS */}
        {tab === "series" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleSaveSeries}
              className="lg:col-span-5 rounded-2xl border border-[#EBC6DD] bg-white p-6 space-y-4 h-fit"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-serif-arabic text-xl font-bold text-[#8E3A7A]">
                  {editingSeriesId
                    ? "تعديل القائمة / السلسلة"
                    : seriesParentId
                    ? "إنشاء قائمة فرعية جديدة"
                    : "إنشاء قائمة أو سلسلة جديدة"}
                </h2>
                {(editingSeriesId || seriesParentId) && (
                  <button
                    type="button"
                    onClick={resetSeriesForm}
                    className="text-xs text-[#6E4E65] hover:text-red-600 cursor-pointer"
                  >
                    إلغاء
                  </button>
                )}
              </div>

              {seriesParentId && !editingSeriesId && (
                <div className="rounded-xl bg-[#EBF4EE] border border-[#C8DFCF] px-3.5 py-2.5 text-xs text-[#2E5741] flex items-center gap-2">
                  <FolderPlus className="w-4 h-4 shrink-0 text-[#3D6B52]" />
                  <span>
                    سيتم إنشاء هذه القائمة داخل:{" "}
                    <strong>{getSeriesPathLabel(data.series, seriesParentId)}</strong>
                  </span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold mb-1">
                  اسم القائمة / السلسلة *
                </label>
                <input
                  type="text"
                  required
                  value={seriesTitle}
                  onChange={(e) => setSeriesTitle(e.target.value)}
                  placeholder={
                    seriesParentId
                      ? "مثال: سورة البقرة، أو السنة 2024"
                      : "مثال: تفسير القرآن، أو رمضان"
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-[#EBC6DD] text-sm focus:outline-none focus:border-[#8E3A7A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  القائمة الرئيسية (الأب) — اختياري
                </label>
                <select
                  value={seriesParentId}
                  onChange={(e) => {
                    const nextParentId = e.target.value;
                    setSeriesParentId(nextParentId);
                    if (nextParentId) {
                      const parent = data.series.find((s) => s.id === nextParentId);
                      if (parent) setSeriesCategory(parent.category);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-[#EBC6DD] text-sm bg-white focus:outline-none focus:border-[#8E3A7A]"
                >
                  <option value="">قائمة رئيسية (في المستوى الأول)</option>
                  {availableParentOptions.map((item) => (
                    <option key={item.series.id} value={item.series.id}>
                      {item.depth > 0 ? `${"— ".repeat(item.depth)}↳ ` : ""}
                      {item.series.title}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-[#6E4E65] mt-1">
                  اتركه كـ «قائمة رئيسية» لقسم مستقل، أو اختر قائمة رئيسية لإنشاء ملف فرعي داخلها.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">التصنيف</label>
                  <select
                    value={seriesCategory}
                    onChange={(e) => setSeriesCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#EBC6DD] text-sm bg-white"
                  >
                    {DEFAULT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">الحالة</label>
                  <select
                    value={seriesStatus}
                    onChange={(e) => setSeriesStatus(e.target.value as Series["status"])}
                    className="w-full px-3 py-2 rounded-xl border border-[#EBC6DD] text-sm bg-white"
                  >
                    <option value="ongoing">مستمرة</option>
                    <option value="completed">مكتملة</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">لون الشريط</label>
                  <select
                    value={seriesAccent}
                    onChange={(e) => setSeriesAccent(e.target.value as Series["coverAccent"])}
                    className="w-full px-3 py-2 rounded-xl border border-[#EBC6DD] text-sm bg-white"
                  >
                    <option value="emerald">أخضر طبيعي وبنفسجي</option>
                    <option value="sage">أخضر هادئ (#3D6B52)</option>
                    <option value="purple">بنفسجي داكن (#8E3A7A)</option>
                    <option value="rose">وردي بنفسجي (#B8559B)</option>
                    <option value="plum">أرجواني عميق</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">الترتيب</label>
                  <input
                    type="number"
                    value={seriesSortOrder}
                    onChange={(e) => setSeriesSortOrder(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-[#EBC6DD] text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">وصف القائمة / السلسلة</label>
                <textarea
                  rows={3}
                  value={seriesDescription}
                  onChange={(e) => setSeriesDescription(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-[#EBC6DD] text-sm focus:outline-none focus:border-[#8E3A7A]"
                />
              </div>

              <button
                type="submit"
                disabled={savingSeries}
                className="w-full py-3 rounded-xl bg-[#8E3A7A] hover:bg-[#6F2B5F] text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {savingSeries ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>
                  {editingSeriesId
                    ? "حفظ التعديلات"
                    : seriesParentId
                    ? "إنشاء القائمة الفرعية"
                    : "إنشاء القائمة"}
                </span>
              </button>
            </form>

            <div className="lg:col-span-7 rounded-2xl border border-[#EBC6DD] bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="font-serif-arabic text-xl font-bold text-[#2D1626]">
                    شجرة القوائم والسور والدروس ({data.series.length} قائمة • {data.lessons.length} درس)
                  </h2>
                  <p className="text-xs text-[#6E4E65] mt-0.5">
                    اضغط على أي قائمة أو سورة لفتح ما بداخلها من قوائم فرعية ودروس مباشرة.
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={expandAllSeries}
                    className="px-2.5 py-1.5 rounded-lg border border-[#EBC6DD] bg-[#FAF3F6] hover:bg-[#EBC6DD]/40 text-[#8E3A7A] text-xs font-semibold cursor-pointer"
                  >
                    توسيع الكل
                  </button>
                  <button
                    type="button"
                    onClick={collapseAllSeries}
                    className="px-2.5 py-1.5 rounded-lg border border-[#EAD5E1] bg-white hover:bg-[#FAF3F6] text-[#5C3D55] text-xs font-semibold cursor-pointer"
                  >
                    طيّ الكل
                  </button>
                </div>
              </div>

              {/* Quick Tree Search */}
              <div className="relative mb-4">
                <Search className="w-4 h-4 text-[#8E3A7A] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={treeSearch}
                  onChange={(e) => setTreeSearch(e.target.value)}
                  placeholder="ابحث داخل الشجرة عن سورة، قائمة، أو درس..."
                  className="w-full pr-9 pl-9 py-2 rounded-xl border border-[#EBC6DD] bg-[#FAF3F6]/50 text-xs sm:text-sm focus:bg-white focus:outline-none focus:border-[#8E3A7A]"
                />
                {treeSearch && (
                  <button
                    type="button"
                    onClick={() => setTreeSearch("")}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full hover:bg-[#EBC6DD]/40 text-[#8E3A7A] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {data.series.length === 0 ? (
                <p className="text-sm text-[#6E4E65] py-10 text-center">
                  لا توجد قوائم بعد. أنشئ أول قائمة من النموذج المجاور.
                </p>
              ) : (
                (() => {
                  const q = treeSearch.trim().toLowerCase();
                  const seriesById = new Map(data.series.map((s) => [s.id, s]));
                  const rootSeries = data.series
                    .filter((s) => !s.parentId || !seriesById.has(s.parentId))
                    .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title, "ar"));

                  const matchesNodeOrDescendant = (s: Series): boolean => {
                    if (!q) return true;
                    if (s.title.toLowerCase().includes(q) || s.category.toLowerCase().includes(q)) {
                      return true;
                    }
                    const directLes = data.lessons.filter((l) => l.seriesId === s.id);
                    if (directLes.some((l) => l.title.toLowerCase().includes(q))) return true;
                    const children = data.series.filter((c) => (c.parentId || null) === s.id);
                    return children.some(matchesNodeOrDescendant);
                  };

                  const renderTreeNode = (s: Series, depth: number): React.ReactNode => {
                    if (!matchesNodeOrDescendant(s)) return null;
                    const childFolders = data.series
                      .filter((c) => (c.parentId || null) === s.id)
                      .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title, "ar"));
                    const directLessons = data.lessons.filter((l) => l.seriesId === s.id);
                    const visibleLessons = q
                      ? directLessons.filter(
                          (l) =>
                            l.title.toLowerCase().includes(q) ||
                            s.title.toLowerCase().includes(q)
                        )
                      : directLessons;
                    const hasContent = childFolders.length > 0 || directLessons.length > 0;
                    const isExpanded = Boolean(q) || expandedSeriesIds.has(s.id);

                    return (
                      <div key={s.id} className="select-none">
                        <div
                          className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                            depth === 0
                              ? "border-[#EBC6DD] bg-[#FCF7FA] hover:border-[#8E3A7A]/60"
                              : depth === 1
                              ? "border-[#C8DFCF] bg-[#F7FBF8] hover:border-[#3D6B52]/60"
                              : "border-[#EAD5E1] bg-white hover:border-[#B8559B]/60"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => hasContent && toggleExpandSeries(s.id)}
                            className={`min-w-0 flex-1 flex items-center gap-2 text-right ${
                              hasContent ? "cursor-pointer" : "cursor-default"
                            }`}
                          >
                            <span
                              className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                                hasContent
                                  ? "bg-white border border-[#EAD5E1] text-[#8E3A7A]"
                                  : "text-transparent"
                              }`}
                            >
                              {hasContent ? (
                                isExpanded ? (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronLeft className="w-3.5 h-3.5" />
                                )
                              ) : null}
                            </span>

                            <span
                              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                depth === 0
                                  ? "bg-[#8E3A7A]/10 text-[#8E3A7A]"
                                  : "bg-[#EBF4EE] text-[#2E5741]"
                              }`}
                            >
                              {isExpanded && hasContent ? (
                                <FolderOpen className="w-4 h-4" />
                              ) : (
                                <Folder className="w-4 h-4" />
                              )}
                            </span>

                            <div className="min-w-0 flex-1">
                              <div className="font-bold text-sm text-[#2D1626] truncate">
                                {s.title}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-[#6E4E65]">
                                {childFolders.length > 0 && (
                                  <span className="text-[#2E5741] font-semibold">
                                    {childFolders.length} فرعي
                                  </span>
                                )}
                                {childFolders.length > 0 && directLessons.length > 0 && <span>•</span>}
                                <span>{directLessons.length} درس</span>
                              </div>
                            </div>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => startCreateSubSeries(s)}
                              title="إضافة قائمة فرعية داخلها"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#EBF4EE] hover:bg-[#D9EBDF] text-[#2E5741] text-[11px] font-semibold transition-colors cursor-pointer"
                            >
                              <FolderPlus className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">+ فرعي</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => startEditSeries(s)}
                              title="تعديل القائمة"
                              className="p-1.5 rounded-lg text-[#6E4E65] hover:bg-white cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSeries(s.id)}
                              title="حذف القائمة"
                              className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Expanded Children (Nested Folders + Direct Lessons) */}
                        {isExpanded && hasContent && (
                          <div className="mr-4 pr-3 mt-1.5 border-r-2 border-[#EBC6DD]/80 space-y-1.5">
                            {childFolders.map((child) => renderTreeNode(child, depth + 1))}

                            {visibleLessons.map((lesson) => (
                              <div
                                key={lesson.id}
                                className="rounded-lg border border-[#F0E2EA] bg-white hover:border-[#8E3A7A]/50 px-3 py-2 flex items-center justify-between gap-2 transition-colors"
                              >
                                <div className="min-w-0 flex items-center gap-2 flex-1">
                                  <Headphones className="w-3.5 h-3.5 text-[#B8559B] shrink-0" />
                                  <span className="text-xs font-semibold text-[#2D1626] truncate">
                                    {lesson.title}
                                  </span>
                                  {lesson.mindMapImages && lesson.mindMapImages.length > 0 && (
                                    <span className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#EBF4EE] text-[#2E5741] text-[10px] font-semibold">
                                      <ImageIcon className="w-2.5 h-2.5" />
                                      {lesson.mindMapImages.length}
                                    </span>
                                  )}
                                  {currentAdmin.role === "owner" &&
                                    (lesson.addedByName || lesson.addedByEmail) && (
                                      <span
                                        title={lesson.addedByEmail || lesson.addedByName || undefined}
                                        className="shrink-0 hidden sm:inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200/80 text-amber-900 text-[10px] font-medium"
                                      >
                                        أضافه: {lesson.addedByName || lesson.addedByEmail}
                                      </span>
                                    )}
                                </div>

                                <div className="flex items-center gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => playLesson(lesson, directLessons)}
                                    title="تشغيل الدرس"
                                    className="p-1.5 rounded-md text-[#8E3A7A] hover:bg-[#FAF3F6] cursor-pointer"
                                  >
                                    <Play className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => startEditLesson(lesson)}
                                    title="تعديل الدرس (أو إضافة خريطة ذهنية)"
                                    className="p-1.5 rounded-md text-[#5C3D55] hover:bg-[#FAF3F6] cursor-pointer"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteLesson(lesson.id)}
                                    title="حذف الدرس"
                                    className="p-1.5 rounded-md text-red-600 hover:bg-red-50 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  };

                  const renderedRoots = rootSeries.map((r) => renderTreeNode(r, 0)).filter(Boolean);
                  return renderedRoots.length === 0 ? (
                    <p className="text-sm text-[#6E4E65] py-8 text-center">
                      لا توجد نتائج مطابقة للبحث «{treeSearch}».
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-[68vh] overflow-y-auto pl-1">
                      {renderedRoots}
                    </div>
                  );
                })()
              )}
            </div>
          </div>
        )}

        {/* TAB 4: NOTIFICATIONS (إعلانات ولقاءات إيمانية) */}
        {tab === "notifications" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleSaveNotification}
              className="lg:col-span-5 rounded-2xl border border-[#EBC6DD] bg-white p-6 space-y-4 h-fit"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#FAF3F6] border border-[#EBC6DD] text-[#8E3A7A] flex items-center justify-center shrink-0">
                    {editingNotifId ? <Edit3 className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
                  </div>
                  <div>
                    <h2 className="font-serif-arabic text-xl font-bold text-[#8E3A7A]">
                      {editingNotifId ? "تعديل الإعلان أو اللقاء الإيماني" : "إضافة إشعار أو لقاء إيماني"}
                    </h2>
                    <p className="text-[11px] text-[#6E4E65]">
                      {editingNotifId
                        ? "عدّل البيانات ثم اضغط حفظ التعديلات (سيتم تحديث مدة الظهور وفق الأيام المحددة)"
                        : "يظهر لجميع زوار الموقع داخل أيقونة الإشعارات ويختفي تلقائياً بعد انتهاء المدة"}
                    </p>
                  </div>
                </div>
                {editingNotifId && (
                  <button
                    type="button"
                    onClick={resetNotifForm}
                    className="text-xs px-2.5 py-1.5 rounded-lg border border-[#EBC6DD] text-[#6E4E65] hover:bg-[#FAF3F6] cursor-pointer shrink-0"
                  >
                    إلغاء التعديل
                  </button>
                )}
              </div>

              {/* Type Dropdown */}
              <div>
                <label className="block text-xs font-semibold text-[#2D1626] mb-1">
                  نوع الإشعار *
                </label>
                <select
                  value={notifType}
                  onChange={(e) => setNotifType(e.target.value as NotificationType)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#EBC6DD] text-sm bg-white focus:outline-none focus:border-[#8E3A7A]"
                >
                  <option value="announcement">إعلان</option>
                  <option value="faith_meeting">لقاء إيماني</option>
                </select>
              </div>

              {notifType === "announcement" ? (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-[#2D1626] mb-1">
                      عنوان الإعلان (اختياري)
                    </label>
                    <input
                      type="text"
                      value={notifTitle}
                      onChange={(e) => setNotifTitle(e.target.value)}
                      placeholder="مثال: تنويه هام لطالبات العلم"
                      className="w-full px-3.5 py-2 rounded-xl border border-[#EBC6DD] text-sm focus:outline-none focus:border-[#8E3A7A]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#2D1626] mb-1">
                      نص الإعلان *
                    </label>
                    <textarea
                      rows={4}
                      required
                      value={notifMessage}
                      onChange={(e) => setNotifMessage(e.target.value)}
                      placeholder="اكتب نص الإعلان الذي سيظهر لجميع مستخدمي الموقع..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#EBC6DD] text-sm leading-relaxed focus:outline-none focus:border-[#8E3A7A]"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-[#2D1626] mb-1">
                      عنوان اللقاء الإيماني *
                    </label>
                    <input
                      type="text"
                      required
                      value={notifTitle}
                      onChange={(e) => setNotifTitle(e.target.value)}
                      placeholder="مثال: مجلس تدبر سورة الكهف المباشر"
                      className="w-full px-3.5 py-2 rounded-xl border border-[#EBC6DD] text-sm focus:outline-none focus:border-[#8E3A7A]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#2D1626] mb-1">
                        تاريخ اللقاء *
                      </label>
                      <input
                        type="date"
                        required
                        value={notifMeetingDate}
                        onChange={(e) => setNotifMeetingDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#EBC6DD] text-sm focus:outline-none focus:border-[#8E3A7A]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#2D1626] mb-1">
                        وقت اللقاء *
                      </label>
                      <input
                        type="time"
                        required
                        value={notifMeetingTime}
                        onChange={(e) => setNotifMeetingTime(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#EBC6DD] text-sm focus:outline-none focus:border-[#8E3A7A]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#2D1626] mb-1">
                      رابط الاجتماع على برنامج Zoom *
                    </label>
                    <input
                      type="url"
                      required
                      dir="ltr"
                      value={notifZoomUrl}
                      onChange={(e) => setNotifZoomUrl(e.target.value)}
                      placeholder="https://us02web.zoom.us/j/1234567890"
                      className="w-full px-3.5 py-2 rounded-xl border border-[#EBC6DD] text-sm text-left focus:outline-none focus:border-[#8E3A7A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#2D1626] mb-1">
                      ملاحظات إضافية (اختياري)
                    </label>
                    <textarea
                      rows={2}
                      value={notifMessage}
                      onChange={(e) => setNotifMessage(e.target.value)}
                      placeholder="مثال: الدعوة عامة للجميع — يُرجى الدخول قبل الموعد بـ 5 دقائق"
                      className="w-full px-3.5 py-2 rounded-xl border border-[#EBC6DD] text-sm focus:outline-none focus:border-[#8E3A7A]"
                    />
                  </div>
                </>
              )}

              {/* Duration Days Config Value */}
              <div className="rounded-xl bg-[#FAF3F6] border border-[#EBC6DD] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#8E3A7A]">
                    مدة بقاء الإشعار في الموقع (بالأيام) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    required
                    value={notifDurationDays}
                    onChange={(e) => setNotifDurationDays(e.target.value)}
                    className="w-20 px-2.5 py-1.5 rounded-lg border border-[#EBC6DD] bg-white text-sm text-center font-bold text-[#8E3A7A]"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[1, 3, 7, 14, 30].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setNotifDurationDays(String(d))}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                        Number(notifDurationDays) === d
                          ? "bg-[#8E3A7A] text-white"
                          : "bg-white border border-[#EBC6DD] text-[#5C3D55] hover:border-[#8E3A7A]"
                      }`}
                    >
                      {d === 1 ? "يوم واحد" : d <= 10 ? `${d} أيام` : `${d} يوماً`}
                    </button>
                  ))}
                </div>

                <label className="flex items-center gap-2 text-[11px] text-[#5C3D55] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifSaveDefaultDays}
                    onChange={(e) => setNotifSaveDefaultDays(e.target.checked)}
                    className="accent-[#8E3A7A]"
                  />
                  <span>حفظ هذا العدد كقيمة افتراضية للإشعارات القادمة</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={savingNotif}
                className="w-full py-3 rounded-xl bg-[#8E3A7A] hover:bg-[#6F2B5F] text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {savingNotif ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : editingNotifId ? (
                  <Save className="w-4 h-4" />
                ) : (
                  <Bell className="w-4 h-4" />
                )}
                <span>
                  {editingNotifId
                    ? notifType === "faith_meeting"
                      ? "حفظ تعديلات اللقاء الإيماني"
                      : "حفظ تعديلات الإعلان"
                    : notifType === "faith_meeting"
                      ? "نشر اللقاء الإيماني"
                      : "نشر الإعلان"}
                </span>
              </button>
            </form>

            {/* Notifications List */}
            <div className="lg:col-span-7 rounded-2xl border border-[#EBC6DD] bg-white p-6">
              <h2 className="font-serif-arabic text-xl font-bold text-[#2D1626] mb-4">
                الإشعارات المنشورة ({notifications.length})
              </h2>

              {notifications.length === 0 ? (
                <p className="text-sm text-[#6E4E65] py-10 text-center">
                  لا توجد إشعارات بعد. أضف إعلاناً أو لقاءً إيمانياً من النموذج المجاور.
                </p>
              ) : (
                <div className="space-y-3">
                  {notifications.map((n) => {
                    const remainingMs = new Date(n.expiresAt).getTime() - Date.now();
                    const isActive = remainingMs > 0;
                    const remainingDays = Math.max(1, Math.ceil(remainingMs / (1000 * 60 * 60 * 24)));
                    const isMeeting = n.type === "faith_meeting";

                    return (
                      <div
                        key={n.id}
                        className={`rounded-xl border p-4 flex items-start justify-between gap-3 transition-all ${
                          editingNotifId === n.id
                            ? "ring-2 ring-[#8E3A7A]/30 border-[#8E3A7A] bg-[#FDF7FA]"
                            : isActive
                              ? isMeeting
                                ? "border-[#C8DFCF] bg-[#F7FBF8]"
                                : "border-[#EBC6DD] bg-white"
                              : "border-gray-200 bg-gray-50/70 opacity-75"
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                                isMeeting
                                  ? "bg-[#EBF4EE] text-[#2E5741]"
                                  : "bg-[#FAF3F6] text-[#8E3A7A]"
                              }`}
                            >
                              {isMeeting ? <Video className="w-3 h-3" /> : <Megaphone className="w-3 h-3" />}
                              {isMeeting ? "لقاء إيماني" : "إعلان"}
                            </span>

                            <span
                              className={`px-2 py-0.5 rounded-full font-semibold ${
                                isActive
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  : "bg-gray-200 text-gray-600"
                              }`}
                            >
                              {isActive
                                ? `نشط • متبقي ${remainingDays} ${remainingDays === 1 ? "يوم" : "أيام"} (المدة: ${n.durationDays} يوم)`
                                : "منتهي الصلاحية ومخفي من الموقع"}
                            </span>
                          </div>

                          {n.title && (
                            <p className="font-bold text-sm sm:text-base text-[#2D1626]">
                              {n.title}
                            </p>
                          )}

                          {isMeeting && (n.meetingDate || n.meetingTime) && (
                            <div className="flex flex-wrap items-center gap-3 text-xs text-[#2E5741] font-medium">
                              {n.meetingDate && (
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="w-3.5 h-3.5" />
                                  {n.meetingDate}
                                </span>
                              )}
                              {n.meetingTime && (
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="w-3.5 h-3.5" />
                                  {n.meetingTime}
                                </span>
                              )}
                            </div>
                          )}

                          {n.message && (
                            <p className="text-xs sm:text-sm text-[#5C3D55] whitespace-pre-line">
                              {n.message}
                            </p>
                          )}

                          {isMeeting && n.zoomUrl && (
                            <a
                              href={n.zoomUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2E5741] hover:underline"
                              dir="ltr"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span className="truncate max-w-xs">{n.zoomUrl}</span>
                            </a>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditNotification(n)}
                            title="تعديل الإشعار"
                            className="p-2 rounded-lg text-[#8E3A7A] hover:bg-[#FAF3F6] cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteNotification(n.id)}
                            title="حذف الإشعار"
                            className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: SETTINGS */}
        {tab === "settings" && (
          <form
            onSubmit={handleSaveSettings}
            className="max-w-2xl rounded-2xl border border-[#EBC6DD] bg-white p-6 space-y-4"
          >
            <h2 className="font-serif-arabic text-2xl font-bold text-[#8E3A7A]">
              إعدادات الموقع والأستاذة
            </h2>

            <div>
              <label className="block text-xs font-semibold mb-1">اسم الموقع</label>
              <input
                type="text"
                required
                value={settingsForm.siteName}
                onChange={(e) => setSettingsForm({ ...settingsForm, siteName: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#EBC6DD] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">اسم الأستاذة / المتحدث</label>
              <input
                type="text"
                required
                value={settingsForm.sheikhName}
                onChange={(e) => setSettingsForm({ ...settingsForm, sheikhName: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#EBC6DD] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">العنوان الفرعي</label>
              <input
                type="text"
                value={settingsForm.sheikhTitle}
                onChange={(e) => setSettingsForm({ ...settingsForm, sheikhTitle: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#EBC6DD] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">النبذة التعريفية</label>
              <textarea
                rows={4}
                value={settingsForm.bio}
                onChange={(e) => setSettingsForm({ ...settingsForm, bio: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#EBC6DD] text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">رابط تيليجرام</label>
                <input
                  type="url"
                  dir="ltr"
                  value={settingsForm.telegramUrl}
                  onChange={(e) => setSettingsForm({ ...settingsForm, telegramUrl: e.target.value })}
                  placeholder="https://t.me/..."
                  className="w-full px-3 py-2 rounded-xl border border-[#EBC6DD] text-xs text-left"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">رابط يوتيوب</label>
                <input
                  type="url"
                  dir="ltr"
                  value={settingsForm.youtubeUrl}
                  onChange={(e) => setSettingsForm({ ...settingsForm, youtubeUrl: e.target.value })}
                  placeholder="https://youtube.com/..."
                  className="w-full px-3 py-2 rounded-xl border border-[#EBC6DD] text-xs text-left"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">رابط واتساب</label>
                <input
                  type="url"
                  dir="ltr"
                  value={settingsForm.whatsappUrl}
                  onChange={(e) => setSettingsForm({ ...settingsForm, whatsappUrl: e.target.value })}
                  placeholder="https://whatsapp.com/channel/..."
                  className="w-full px-3 py-2 rounded-xl border border-[#EBC6DD] text-xs text-left"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="px-6 py-3 rounded-xl bg-[#8E3A7A] hover:bg-[#6F2B5F] text-white font-semibold text-sm inline-flex items-center gap-2 cursor-pointer"
            >
              {savingSettings ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>حفظ الإعدادات</span>
            </button>
          </form>
        )}

        {/* TAB 5: ADMINS & GRANULAR PERMISSIONS */}
        {tab === "admins" && canPermission("manage_admins") && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Create / Edit Admin Form */}
            <form
              onSubmit={handleSaveAdmin}
              className="lg:col-span-5 rounded-2xl border border-[#EBC6DD] bg-white p-6 space-y-4 h-fit"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-serif-arabic text-xl font-bold text-[#8E3A7A] flex items-center gap-2">
                  <UserPlus className="w-5 h-5" />
                  <span>{editingAdminId ? "تعديل صلاحيات المشرف" : "إضافة مشرف (أدمن) جديد"}</span>
                </h2>
                {editingAdminId && (
                  <button
                    type="button"
                    onClick={resetAdminForm}
                    className="text-xs text-[#6E4E65] hover:text-red-600 cursor-pointer"
                  >
                    إلغاء التعديل
                  </button>
                )}
              </div>

              <p className="text-xs text-[#6E4E65] leading-relaxed">
                يمكن لجميع المشرفين تسجيل الدخول والعمل في نفس الوقت مع مزامنة تلقائية للبيانات،
                ويقتصر وصول كل مشرف على الأقسام التي تمنحه صلاحيتها هنا.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#2D1626] mb-1">
                    الاسم الظاهر للمشرف *
                  </label>
                  <input
                    type="text"
                    required
                    value={adminDisplayName}
                    onChange={(e) => setAdminDisplayName(e.target.value)}
                    placeholder="مثال: أ. سارة"
                    className="w-full px-3.5 py-2 rounded-xl border border-[#EBC6DD] text-sm focus:outline-none focus:border-[#8E3A7A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#2D1626] mb-1">
                    البريد الإلكتروني للدخول *
                  </label>
                  <input
                    type="email"
                    required
                    disabled={Boolean(editingAdminId)}
                    dir="ltr"
                    value={adminUsername}
                    onChange={(e) => setAdminUsername(e.target.value)}
                    placeholder="admin@example.com"
                    className="w-full px-3.5 py-2 rounded-xl border border-[#EBC6DD] text-sm text-left focus:outline-none focus:border-[#8E3A7A] disabled:bg-[#FAF3F6] disabled:text-[#6E4E65]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#2D1626] mb-1 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-[#8E3A7A]" />
                  <span>
                    {editingAdminId
                      ? "كلمة مرور جديدة (اتركها فارغة للإبقاء على الحالية)"
                      : "كلمة المرور * (8 خانات على الأقل)"}
                  </span>
                </label>
                <input
                  type="password"
                  required={!editingAdminId}
                  minLength={8}
                  dir="ltr"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2 rounded-xl border border-[#EBC6DD] text-sm text-left focus:outline-none focus:border-[#8E3A7A]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-semibold text-[#2D1626]">
                    الصلاحيات الممنوحة للمشرف *
                  </label>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setAdminPermissions([...ALL_ADMIN_PERMISSIONS])}
                      className="text-[#8E3A7A] hover:underline cursor-pointer"
                    >
                      تحديد الكل
                    </button>
                    <span className="text-[#EBC6DD]">|</span>
                    <button
                      type="button"
                      onClick={() => setAdminPermissions(["manage_lessons"])}
                      className="text-[#6E4E65] hover:underline cursor-pointer"
                    >
                      الدروس فقط
                    </button>
                  </div>
                </div>

                <div className="space-y-2 rounded-2xl bg-[#FAF3F6] border border-[#EBC6DD] p-3">
                  {ALL_ADMIN_PERMISSIONS.map((perm) => {
                    const checked = adminPermissions.includes(perm);
                    const info = ADMIN_PERMISSION_LABELS[perm];
                    return (
                      <label
                        key={perm}
                        className={`flex items-start gap-3 p-2.5 rounded-xl border transition-colors cursor-pointer ${
                          checked
                            ? "border-[#8E3A7A] bg-white shadow-xs"
                            : "border-transparent hover:bg-white/60"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePermissionInForm(perm)}
                          className="mt-1 w-4 h-4 accent-[#8E3A7A] shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#2D1626]">{info.title}</div>
                          <div className="text-[11px] text-[#6E4E65] leading-snug mt-0.5">
                            {info.description}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {editingAdminId && (
                <label className="flex items-center gap-2.5 text-xs font-semibold text-[#2D1626] pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={adminIsActive}
                    onChange={(e) => setAdminIsActive(e.target.checked)}
                    className="w-4 h-4 accent-[#8E3A7A]"
                  />
                  <span>الحساب مفعّل (يسمح له بتسجيل الدخول والعمل)</span>
                </label>
              )}

              <button
                type="submit"
                disabled={savingAdmin}
                className="w-full py-3 rounded-xl bg-[#8E3A7A] hover:bg-[#6F2B5F] text-white font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
              >
                {savingAdmin ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
                <span>{editingAdminId ? "حفظ تعديلات المشرف" : "إنشاء حساب المشرف"}</span>
              </button>
            </form>

            {/* Admins List */}
            <div className="lg:col-span-7 rounded-2xl border border-[#EBC6DD] bg-white p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif-arabic text-xl font-bold text-[#2D1626]">
                    فريق المشرفين ({subAdmins.length + 1})
                  </h2>
                  <p className="text-xs text-[#6E4E65]">
                    تتم مزامنة التعديلات تلقائياً بين جميع المشرفين المتصلين في نفس الوقت
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {/* Root Owner Card */}
                <div className="rounded-2xl border-2 border-[#8E3A7A]/30 bg-[#FAF3F6]/70 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#8E3A7A] text-white text-xs font-semibold">
                          <Shield className="w-3 h-3" />
                          المدير العام (المالك)
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
                          <span className="w-2 h-2 rounded-full bg-emerald-500" />
                          كامل الصلاحيات
                        </span>
                      </div>
                      <p dir="ltr" className="font-mono text-sm font-bold text-[#2D1626] text-right">
                        {ownerAdminRecord?.username || "abdullah.abusalah@gmail.com"}
                      </p>
                    </div>

                    {currentAdmin.role === "owner" && (
                      <button
                        type="button"
                        onClick={() => setShowChangePassword((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#EBC6DD] hover:border-[#8E3A7A] text-xs font-semibold text-[#8E3A7A] cursor-pointer transition-colors"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>{showChangePassword ? "إغلاق" : "تغيير كلمة المرور"}</span>
                      </button>
                    )}
                  </div>

                  {currentAdmin.role === "owner" && showChangePassword && (
                    <form
                      onSubmit={handleChangeOwnPassword}
                      className="pt-3 border-t border-[#EBC6DD] grid grid-cols-1 sm:grid-cols-3 gap-2.5"
                    >
                      <input
                        type="password"
                        required
                        dir="ltr"
                        value={currentPasswordInput}
                        onChange={(e) => setCurrentPasswordInput(e.target.value)}
                        placeholder="كلمة المرور الحالية"
                        className="px-3 py-2 rounded-xl border border-[#EBC6DD] bg-white text-xs text-left focus:outline-none focus:border-[#8E3A7A]"
                      />
                      <input
                        type="password"
                        required
                        minLength={8}
                        dir="ltr"
                        value={newPasswordInput}
                        onChange={(e) => setNewPasswordInput(e.target.value)}
                        placeholder="كلمة المرور الجديدة (8+)"
                        className="px-3 py-2 rounded-xl border border-[#EBC6DD] bg-white text-xs text-left focus:outline-none focus:border-[#8E3A7A]"
                      />
                      <input
                        type="password"
                        required
                        minLength={8}
                        dir="ltr"
                        value={confirmPasswordInput}
                        onChange={(e) => setConfirmPasswordInput(e.target.value)}
                        placeholder="تأكيد كلمة المرور الجديدة"
                        className="px-3 py-2 rounded-xl border border-[#EBC6DD] bg-white text-xs text-left focus:outline-none focus:border-[#8E3A7A]"
                      />
                      <div className="sm:col-span-3 flex justify-end">
                        <button
                          type="submit"
                          disabled={changingPassword}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#8E3A7A] hover:bg-[#6F2B5F] text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
                        >
                          {changingPassword && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          <span>حفظ كلمة المرور الجديدة</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                {/* Pending Sub-Admin Approval Requests */}
                {pendingAdmins.length > 0 && (
                  <div className="rounded-2xl border-2 border-amber-300 bg-amber-50/70 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-amber-950 flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse" />
                        <span>طلبات انضمام قيد الاعتماد ({pendingAdmins.length})</span>
                      </h3>
                      <span className="text-[11px] text-amber-800">
                        حدّد الصفحات والصلاحيات ثم اضغط اعتماد أو رفض
                      </span>
                    </div>

                    <div className="space-y-3">
                      {pendingAdmins.map((adm) => {
                        const selectedPerms = getPendingPerms(adm.id);
                        const busy = processingApprovalId === adm.id;
                        return (
                          <div
                            key={adm.id}
                            className="rounded-xl border border-amber-200 bg-white p-4 space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-sm text-[#2D1626]">
                                  {adm.displayName}
                                </span>
                                <span
                                  dir="ltr"
                                  className="text-xs px-2 py-0.5 rounded-md bg-[#FAF3F6] border border-[#EBC6DD] text-[#8E3A7A] font-mono"
                                >
                                  {adm.username}
                                </span>
                                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold">
                                  قيد الاعتماد
                                </span>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                              {ALL_ADMIN_PERMISSIONS.map((perm) => {
                                const checked = selectedPerms.includes(perm);
                                return (
                                  <label
                                    key={perm}
                                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                                      checked
                                        ? "border-[#8E3A7A] bg-[#FAF3F6] text-[#2D1626] font-semibold"
                                        : "border-[#EBC6DD]/60 text-[#6E4E65] hover:bg-[#FAF3F6]/50"
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => togglePendingPerm(adm.id, perm)}
                                      className="w-3.5 h-3.5 accent-[#8E3A7A]"
                                    />
                                    <span>{ADMIN_PERMISSION_LABELS[perm]?.title || perm}</span>
                                  </label>
                                );
                              })}
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleReviewPendingAdmin(adm, "rejected")}
                                className="px-3.5 py-1.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold disabled:opacity-60 cursor-pointer transition-colors"
                              >
                                رفض الطلب
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleReviewPendingAdmin(adm, "approved")}
                                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-60 cursor-pointer transition-colors"
                              >
                                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                <span>اعتماد المشرف</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {reviewedAdmins.length === 0 && pendingAdmins.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#D68FBF] p-8 text-center text-sm text-[#6E4E65]">
                    لم تقم بإضافة مشرفين إضافيين بعد. يمكن لأي مشرف التسجيل من صفحة الدخول ليظهر هنا للاعتماد، أو إضافته مباشرة من النموذج.
                  </div>
                ) : (
                  reviewedAdmins.map((adm) => {
                    const online = isRecentlyOnline(adm.lastActiveAt);
                    const isRejected = adm.approvalStatus === "rejected";
                    return (
                      <div
                        key={adm.id}
                        className={`rounded-2xl border p-4 transition-colors ${
                          isRejected
                            ? "border-red-200 bg-red-50/40"
                            : adm.isActive
                              ? "border-[#EBC6DD] bg-white hover:border-[#D68FBF]"
                              : "border-gray-200 bg-gray-50/70 opacity-75"
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 mb-1">
                              <span className="font-bold text-base text-[#2D1626]">
                                {adm.displayName}
                              </span>
                              <span
                                dir="ltr"
                                className="text-xs px-2 py-0.5 rounded-md bg-[#FAF3F6] border border-[#EBC6DD] text-[#8E3A7A] font-mono"
                              >
                                {adm.username}
                              </span>
                              {isRejected ? (
                                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-red-100 text-red-700 font-bold">
                                  مرفوض
                                </span>
                              ) : !adm.isActive ? (
                                <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-medium">
                                  موقوف
                                </span>
                              ) : online ? (
                                <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                  معتمد • متصل الآن
                                </span>
                              ) : (
                                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold">
                                  معتمد
                                </span>
                              )}
                            </div>

                            {/* Permissions badges */}
                            <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                              {adm.permissions.map((perm) => (
                                <span
                                  key={perm}
                                  className="px-2.5 py-0.5 rounded-full bg-[#EBC6DD]/40 text-[#8E3A7A] text-[11px] font-medium"
                                >
                                  {ADMIN_PERMISSION_LABELS[perm]?.title || perm}
                                </span>
                              ))}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEditAdmin(adm)}
                              title="تعديل الصلاحيات أو كلمة المرور"
                              className="p-2 rounded-lg text-[#8E3A7A] hover:bg-[#FAF3F6] cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            {adm.id !== currentAdmin.id && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleToggleAdminActive(adm)}
                                  title={adm.isActive ? "إيقاف الحساب مؤقتاً" : "تفعيل الحساب"}
                                  className={`p-2 rounded-lg cursor-pointer ${
                                    adm.isActive
                                      ? "text-amber-700 hover:bg-amber-50"
                                      : "text-emerald-700 hover:bg-emerald-50"
                                  }`}
                                >
                                  <UserCheck className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAdmin(adm)}
                                  title="حذف المشرف"
                                  className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: FREE HOSTING & ARCHIVE GUIDE */}
        {tab === "guide" && (
          <div className="rounded-2xl border border-[#EBC6DD] bg-white p-6 space-y-6 max-w-4xl">
            <h2 className="font-serif-arabic text-2xl font-bold text-[#8E3A7A]">
              دليل التشغيل والنشر المجاني 100% (بدون بطاقة بنكية)
            </h2>

            <div className="space-y-4 text-sm text-[#2D1626] leading-relaxed">
              <div className="rounded-xl bg-[#FAF3F6] border border-[#EBC6DD] p-4">
                <h3 className="font-bold text-[#8E3A7A] mb-1.5">
                  1) تخزين الصوتيات مجاناً وبلا حدود على Internet Archive
                </h3>
                <ul className="list-disc pr-5 space-y-1.5">
                  <li>
                    أنشئ حساباً مجانياً على{" "}
                    <a href="https://archive.org/account/signup" target="_blank" rel="noreferrer" className="underline text-[#8E3A7A]">
                      archive.org
                    </a>.
                  </li>
                  <li>
                    <strong>الطريقة الأولى (الأسرع للسلاسل):</strong> ارفع مجلد/سلسلة الدروس من{" "}
                    <code className="font-mono">archive.org/upload</code>، ثم انسخ رابط الصفحة والصقه في تبويب{" "}
                    <strong>«استيراد من Archive.org»</strong> هنا لاستيراد جميع الدروس بضغطة واحدة.
                  </li>
                  <li>
                    <strong>الطريقة الثانية (الرفع المباشر من لوحة التحكم):</strong> اذهب إلى{" "}
                    <code className="font-mono">https://archive.org/account/s3.php</code> واحصل على مفتاحي{" "}
                    <code className="font-mono">ARCHIVE_ACCESS_KEY</code> و{" "}
                    <code className="font-mono">ARCHIVE_SECRET_KEY</code> وأضفهما في إعدادات البيئة ليرفع الموقع الملفات مباشرة.
                  </li>
                </ul>
              </div>

              <div className="rounded-xl bg-[#FAF3F6] border border-[#EBC6DD] p-4">
                <h3 className="font-bold text-[#8E3A7A] mb-1.5">
                  2) نصيحة ذهبية لضغط الصوتيات قبل الرفع
                </h3>
                <p>
                  تحويل الدروس الصوتية إلى <strong>MP3 Mono بمعدل 48–64 kbps</strong> يجعل ساعة الدرس
                  حوالي 22 ميجابايت فقط مع صوت نقي جداً، ما يسرّع التشغيل للزوار أصحاب الإنترنت البطيء.
                  إذا كنت تستخدم أداة <code className="font-mono">ffmpeg</code>:
                </p>
                <pre
                  dir="ltr"
                  className="mt-2 p-3 rounded-lg bg-[#2D1626] text-[#FAF3F6] text-xs overflow-x-auto"
                >
                  ffmpeg -i input.mp3 -ac 1 -b:a 64k -ar 44100 output-lesson.mp3
                </pre>
              </div>

              <div className="rounded-xl bg-[#FAF3F6] border border-[#EBC6DD] p-4">
                <h3 className="font-bold text-[#8E3A7A] mb-1.5">
                  3) قاعدة البيانات المجانية (Supabase) والاستضافة المجانية (Vercel)
                </h3>
                <ol className="list-decimal pr-5 space-y-1.5">
                  <li>
                    أنشئ مشروعاً مجانياً على{" "}
                    <a href="https://supabase.com" target="_blank" rel="noreferrer" className="underline text-[#8E3A7A]">
                      supabase.com
                    </a>{" "}
                    وشغّل محتوى الملف <code className="font-mono">supabase/schema.sql</code> داخل SQL Editor.
                  </li>
                  <li>
                    ارفع هذا المشروع إلى حسابك على <strong>GitHub</strong>، ثم اربطه بـ{" "}
                    <a href="https://vercel.com" target="_blank" rel="noreferrer" className="underline text-[#8E3A7A]">
                      vercel.com
                    </a>{" "}
                    مجاناً.
                  </li>
                  <li>
                    أضف متغيرات البيئة الموجودة في <code className="font-mono">.env.example</code> داخل
                    إعدادات مشروعك في Vercel (<code className="font-mono">ADMIN_PASSWORD</code>،{" "}
                    <code className="font-mono">AUTH_SECRET</code>،{" "}
                    <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code>،{" "}
                    <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code>، ومفاتيح Archive إن أردت).
                  </li>
                </ol>
              </div>
            </div>
          </div>
        )}

        {/* TAB: ANALYTICS & VISITORS */}
        {tab === "analytics" && <AdminAnalyticsPanel />}
      </div>
    </div>
  );
}
