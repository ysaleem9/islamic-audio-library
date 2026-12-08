import crypto from "node:crypto";
import { EmailMessage } from "cloudflare:email";

const COOKIE_NAME = "islamic_audio_admin_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;
const ALL_PERMISSIONS = [
  "manage_lessons",
  "import_archive",
  "manage_series",
  "manage_settings",
  "manage_admins",
];
const AUDIO_EXTENSIONS = [".mp3", ".m4a", ".ogg", ".opus", ".wav", ".aac"];
const VALID_ACCENTS = [
  "purple",
  "rose",
  "plum",
  "blush",
  "sage",
  "emerald",
  "gold",
  "teal",
  "slate",
];

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
  });
}

function createSlug(text) {
  const cleaned = String(text || "")
    .trim()
    .toLowerCase()
    .replace(/[^\u0600-\u06FFa-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return cleaned || "series";
}

const PRIMARY_OWNER_EMAIL = "abdullah.abusalah@gmail.com";
const ADMIN_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isValidAdminEmail(value) {
  return ADMIN_EMAIL_REGEX.test(String(value || "").trim().toLowerCase());
}

let d1RateLimitEnsured = false;
async function ensureD1RateLimitTable(env) {
  if (d1RateLimitEnsured) return;
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS auth_rate_limits (
      ip TEXT NOT NULL,
      endpoint TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 1,
      window_start INTEGER NOT NULL,
      PRIMARY KEY (ip, endpoint)
    )`
  ).run();
  d1RateLimitEnsured = true;
}

function getClientIp(request) {
  return String(
    request.headers.get("CF-Connecting-IP") ||
      request.headers.get("X-Forwarded-For")?.split(",")[0] ||
      "unknown"
  )
    .trim()
    .slice(0, 64);
}

async function checkRateLimit(env, ip, endpoint, maxAttempts, windowMs) {
  await ensureD1RateLimitTable(env);
  const now = Date.now();
  const row = await env.DB.prepare(
    "SELECT attempts, window_start FROM auth_rate_limits WHERE ip = ?1 AND endpoint = ?2 LIMIT 1"
  )
    .bind(ip, endpoint)
    .first();
  if (!row) return { blocked: false, remaining: maxAttempts };
  const windowStart = Number(row.window_start || 0);
  if (now - windowStart > windowMs) {
    return { blocked: false, remaining: maxAttempts };
  }
  const attempts = Number(row.attempts || 0);
  if (attempts >= maxAttempts) {
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - windowStart)) / 1000));
    return { blocked: true, retryAfterSec };
  }
  return { blocked: false, remaining: maxAttempts - attempts };
}

async function recordRateLimitHit(env, ip, endpoint, windowMs) {
  await ensureD1RateLimitTable(env);
  const now = Date.now();
  const row = await env.DB.prepare(
    "SELECT attempts, window_start FROM auth_rate_limits WHERE ip = ?1 AND endpoint = ?2 LIMIT 1"
  )
    .bind(ip, endpoint)
    .first();
  if (!row || now - Number(row.window_start || 0) > windowMs) {
    await env.DB.prepare(
      `INSERT INTO auth_rate_limits (ip, endpoint, attempts, window_start)
       VALUES (?1, ?2, 1, ?3)
       ON CONFLICT(ip, endpoint) DO UPDATE SET attempts = 1, window_start = ?3`
    )
      .bind(ip, endpoint, now)
      .run();
  } else {
    await env.DB.prepare(
      "UPDATE auth_rate_limits SET attempts = attempts + 1 WHERE ip = ?1 AND endpoint = ?2"
    )
      .bind(ip, endpoint)
      .run();
  }
}

async function clearRateLimit(env, ip, endpoint) {
  await ensureD1RateLimitTable(env);
  await env.DB.prepare("DELETE FROM auth_rate_limits WHERE ip = ?1 AND endpoint = ?2")
    .bind(ip, endpoint)
    .run();
}

function getAuthSecret(env) {
  return env.AUTH_SECRET || "fatima-hijazi-audio-library-secret-key-2026";
}

function getOwnerCreds() {
  return { username: PRIMARY_OWNER_EMAIL, password: "", isDefault: false };
}

async function isOwnerSetupRequired(env) {
  const row = await env.DB.prepare(
    "SELECT id, password_hash FROM admin_users WHERE id = 'owner' OR lower(username) = ?1 LIMIT 1"
  )
    .bind(PRIMARY_OWNER_EMAIL)
    .first();
  return !(row && row.password_hash);
}

function getOwnerProfile(env) {
  const { username } = getOwnerCreds(env);
  return {
    id: "owner",
    username,
    displayName: "المدير العام (المالك)",
    role: "owner",
    permissions: [...ALL_PERMISSIONS],
    isActive: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    lastActiveAt: new Date().toISOString(),
  };
}

function signPayload(payloadB64, env) {
  return crypto.createHmac("sha256", getAuthSecret(env)).update(payloadB64).digest("base64url");
}

function createSessionToken(user, env) {
  const payload = JSON.stringify({
    uid: user.id,
    u: user.username,
    exp: Date.now() + SESSION_TTL_MS,
  });
  const payloadB64 = Buffer.from(payload, "utf8").toString("base64url");
  const sig = signPayload(payloadB64, env);
  return `${payloadB64}.${sig}`;
}

function verifySessionToken(token, env) {
  if (!token || !token.includes(".")) return null;
  const [payloadB64, sig] = token.split(".");
  if (!payloadB64 || !sig) return null;
  const expectedSig = signPayload(payloadB64, env);
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;
  try {
    const data = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (!data.u || !data.exp || Date.now() > data.exp) return null;
    return {
      id: data.uid || (data.u === getOwnerCreds(env).username ? "owner" : data.u),
      username: data.u,
    };
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx > -1) {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return out;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPasswordHash(password, storedHash) {
  const [salt, key] = String(storedHash || "").split(":");
  if (!salt || !key) return false;
  const hashBuffer = crypto.scryptSync(password, salt, 64);
  const keyBuffer = Buffer.from(key, "hex");
  if (hashBuffer.length !== keyBuffer.length) return false;
  return crypto.timingSafeEqual(hashBuffer, keyBuffer);
}

function normalizePermissions(perms) {
  let arr = perms;
  if (typeof arr === "string") {
    try {
      arr = JSON.parse(arr);
    } catch {
      arr = [];
    }
  }
  if (!Array.isArray(arr)) return [];
  return arr.filter((p) => ALL_PERMISSIONS.includes(p));
}

function mapSettings(row) {
  if (!row) {
    return {
      id: "main",
      siteName: "الأستاذة فاطمة حجازي | أنزله بعلمه",
      sheikhName: "الأستاذة فاطمة حجازي",
      sheikhTitle: "الدروس العلمية والشروحات المنهجية والمحاضرات الصوتية",
      bio: "منصة علمية دعوية مخصصة لنشر الدروس الصوتية المرتبة في العقيدة والتفسير والفقه والرقائق والتربية، متاحة للاستماع المباشر والتحميل المجاني.",
      telegramUrl: "https://t.me/",
      youtubeUrl: "",
      whatsappUrl: "",
    };
  }
  return {
    id: String(row.id ?? "main"),
    siteName: String(row.site_name ?? "الأستاذة فاطمة حجازي | أنزله بعلمه"),
    sheikhName: String(row.sheikh_name ?? "الأستاذة فاطمة حجازي"),
    sheikhTitle: String(row.sheikh_title ?? ""),
    bio: String(row.bio ?? ""),
    telegramUrl: String(row.telegram_url ?? ""),
    youtubeUrl: String(row.youtube_url ?? ""),
    whatsappUrl: String(row.whatsapp_url ?? ""),
  };
}

function mapSeries(row) {
  const accent = String(row.cover_accent ?? "emerald");
  return {
    id: String(row.id),
    title: String(row.title),
    slug: String(row.slug),
    parentId: row.parent_id ? String(row.parent_id) : null,
    category: String(row.category ?? "تفسير القرآن الكريم"),
    description: String(row.description ?? ""),
    status: row.status === "completed" ? "completed" : "ongoing",
    coverAccent: VALID_ACCENTS.includes(accent) ? accent : "emerald",
    sortOrder: Number(row.sort_order ?? 0),
    mindMapImages: parseMindMapImages(row.mind_map_images),
    pdfAttachments: parseMindMapImages(row.pdf_attachments),
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

function parseMindMapImages(val) {
  let arr = [];
  if (Array.isArray(val)) {
    arr = val;
  } else if (typeof val === "string" && val.trim()) {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) arr = parsed;
    } catch {
      return [];
    }
  }
  const out = [];
  for (const item of arr) {
    if (typeof item === "string") {
      const url = item.trim();
      if (url) out.push({ url, title: "" });
    } else if (item && typeof item === "object" && item.url) {
      const url = String(item.url).trim();
      const title = String(item.title || "").trim();
      if (url) out.push({ url, title });
    }
  }
  return out;
}

let d1ApprovalEnsured = false;
async function ensureD1AdminApprovalColumn(env) {
  if (d1ApprovalEnsured) return;
  try {
    await env.DB.prepare(
      "ALTER TABLE admin_users ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'approved'"
    ).run();
  } catch {
    // Already exists
  }
  d1ApprovalEnsured = true;
}

let d1LessonAuditEnsured = false;
async function ensureD1LessonAuditColumns(env) {
  if (d1LessonAuditEnsured) return;
  for (const col of ["added_by_id", "added_by_name", "added_by_email"]) {
    try {
      await env.DB.prepare(`ALTER TABLE lessons ADD COLUMN ${col} TEXT`).run();
    } catch {
      // Already exists
    }
  }
  d1LessonAuditEnsured = true;
}

function parseStringList(val) {
  if (Array.isArray(val)) return val.map((x) => String(x || "").trim()).filter(Boolean);
  if (typeof val === "string" && val.trim()) {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed.map((x) => String(x || "").trim()).filter(Boolean);
    } catch {
      return [];
    }
  }
  return [];
}

function mapLesson(row) {
  return {
    id: String(row.id),
    title: String(row.title),
    seriesId: row.series_id ? String(row.series_id) : null,
    episodeNumber: row.episode_number != null ? Number(row.episode_number) : null,
    category: String(row.category ?? "تفسير القرآن الكريم"),
    description: String(row.description ?? ""),
    notes: String(row.notes ?? ""),
    audioUrl: String(row.audio_url ?? ""),
    archiveIdentifier: String(row.archive_identifier ?? ""),
    durationSeconds: Number(row.duration_seconds ?? 0),
    publishedAt: String(row.published_at ?? ""),
    playsCount: Number(row.plays_count ?? 0),
    downloadsCount: Number(row.downloads_count ?? 0),
    isFeatured: Boolean(row.is_featured),
    mindMapImages: parseMindMapImages(row.mind_map_images),
    pdfArUrl: row.pdf_ar_url ? String(row.pdf_ar_url) : null,
    pdfEnUrl: row.pdf_en_url ? String(row.pdf_en_url) : null,
    summaryAr: row.summary_ar ? String(row.summary_ar) : null,
    themesAr: parseStringList(row.themes_ar),
    takeawaysAr: parseStringList(row.takeaways_ar),
    summaryEn: row.summary_en ? String(row.summary_en) : null,
    themesEn: parseStringList(row.themes_en),
    takeawaysEn: parseStringList(row.takeaways_en),
    addedById: row.added_by_id ? String(row.added_by_id) : null,
    addedByName: row.added_by_name ? String(row.added_by_name) : null,
    addedByEmail: row.added_by_email ? String(row.added_by_email) : null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapAdmin(row, includeHash = false) {
  const role = row.role === "owner" ? "owner" : "admin";
  const rawStatus = String(row.approval_status ?? "approved");
  const approvalStatus =
    role === "owner"
      ? "approved"
      : rawStatus === "pending" || rawStatus === "rejected"
        ? rawStatus
        : "approved";
  const base = {
    id: String(row.id),
    username: String(row.username),
    displayName: String(row.display_name ?? row.username),
    role,
    approvalStatus,
    permissions: role === "owner" ? [...ALL_PERMISSIONS] : normalizePermissions(row.permissions),
    isActive: row.is_active !== false && row.is_active !== 0,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    lastActiveAt: row.last_active_at ? String(row.last_active_at) : undefined,
  };
  if (includeHash) base.passwordHash = String(row.password_hash ?? "");
  return base;
}

async function getAdminSession(request, env) {
  const cookies = parseCookies(request.headers.get("Cookie"));
  const token = cookies[COOKIE_NAME];
  const parsed = verifySessionToken(token, env);
  if (!parsed) return null;

  const row = await env.DB.prepare(
    "SELECT * FROM admin_users WHERE id = ?1 OR lower(username) = ?2 LIMIT 1"
  )
    .bind(parsed.id, parsed.username.toLowerCase())
    .first();
  if (!row || !row.password_hash) return null;
  const admin = mapAdmin(row, false);
  if (!admin.isActive) return null;
  if (admin.role !== "owner" && admin.approvalStatus && admin.approvalStatus !== "approved") {
    return null;
  }

  const now = new Date().toISOString();
  env.DB.prepare("UPDATE admin_users SET last_active_at = ?1 WHERE id = ?2")
    .bind(now, admin.id)
    .run()
    .catch(() => undefined);

  return admin;
}

function hasPerm(session, perm) {
  if (!session || !session.isActive) return false;
  if (session.role === "owner") return true;
  return session.permissions.includes(perm);
}

async function getAllData(env) {
  const [settingsRow, seriesRes, lessonsRes] = await Promise.all([
    env.DB.prepare("SELECT * FROM site_settings WHERE id = 'main' LIMIT 1").first(),
    env.DB.prepare("SELECT * FROM series ORDER BY sort_order ASC, created_at DESC").all(),
    env.DB.prepare("SELECT * FROM lessons ORDER BY episode_number ASC, published_at DESC, created_at DESC").all(),
  ]);
  return {
    settings: mapSettings(settingsRow),
    series: (seriesRes.results || []).map(mapSeries),
    lessons: (lessonsRes.results || []).map(mapLesson),
  };
}

function getDescendantIds(allSeries, rootId) {
  const set = new Set([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const s of allSeries) {
      if (s.parentId && set.has(s.parentId) && !set.has(s.id)) {
        set.add(s.id);
        changed = true;
      }
    }
  }
  return set;
}

function extractArchiveIdentifier(urlOrId) {
  const trimmed = String(urlOrId || "").trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z0-9._-]{3,100}$/.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (!parsed.hostname.includes("archive.org")) return null;
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts.length >= 2 && ["details", "download", "metadata", "embed"].includes(parts[0])) {
      return parts[1];
    }
    return null;
  } catch {
    return null;
  }
}

function parseArchiveLength(val) {
  if (typeof val === "number" && Number.isFinite(val)) return Math.round(val);
  if (typeof val !== "string") return 0;
  const t = val.trim();
  if (!t) return 0;
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(Number.parseFloat(t));
  const parts = t.split(":").map((p) => Number.parseFloat(p));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 2) return Math.round(parts[0] * 60 + parts[1]);
  if (parts.length === 3) return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
  return 0;
}

async function handleApi(request, env, url) {
  const path = url.pathname;
  const method = request.method.toUpperCase();

  if (path === "/api/data" && method === "GET") {
    const data = await getAllData(env);
    return jsonResponse(data);
  }

  if (path === "/api/auth/setup-status" && method === "GET") {
    const needsOwnerSetup = await isOwnerSetupRequired(env);
    const owner = getOwnerCreds(env);
    return jsonResponse({
      needsOwnerSetup,
      ownerEmail: needsOwnerSetup ? owner.username : undefined,
    });
  }

  if (path === "/api/auth/setup-owner" && method === "POST") {
    const needsSetup = await isOwnerSetupRequired(env);
    if (!needsSetup) {
      return jsonResponse(
        { error: "تم إعداد كلمة مرور المدير الرئيسي مسبقاً. يرجى تسجيل الدخول." },
        403
      );
    }
    const body = await request.json();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const confirmPassword = String(body.confirmPassword || "");
    const expectedOwner = getOwnerCreds(env).username.toLowerCase();

    if (email !== expectedOwner) {
      return jsonResponse(
        { error: "البريد الإلكتروني لا يطابق بريد المدير الرئيسي المعتمد للموقع" },
        403
      );
    }
    if (password.length < 8) {
      return jsonResponse({ error: "كلمة المرور يجب أن تتكون من 8 خانات على الأقل" }, 400);
    }
    if (password !== confirmPassword) {
      return jsonResponse({ error: "تأكيد كلمة المرور غير متطابق" }, 400);
    }

    const now = new Date().toISOString();
    const passwordHash = hashPassword(password);
    await env.DB.prepare(
      `INSERT INTO admin_users (id, username, display_name, password_hash, role, permissions, is_active, created_at, last_active_at)
       VALUES ('owner', ?1, 'المدير العام (المالك)', ?2, 'owner', ?3, 1, ?4, ?4)`
    )
      .bind(email, passwordHash, JSON.stringify(ALL_PERMISSIONS), now)
      .run();

    const ownerUser = {
      id: "owner",
      username: email,
      displayName: "المدير العام (المالك)",
      role: "owner",
      permissions: [...ALL_PERMISSIONS],
      isActive: true,
      createdAt: now,
      lastActiveAt: now,
    };
    const token = createSessionToken({ id: ownerUser.id, username: ownerUser.username }, env);
    const maxAge = Math.floor(SESSION_TTL_MS / 1000);
    const cookie = `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=${maxAge}`;
    return jsonResponse({ ok: true, user: ownerUser }, 201, { "Set-Cookie": cookie });
  }

  if (path === "/api/auth/change-password" && method === "POST") {
    const session = await getAdminSession(request, env);
    if (!session) return jsonResponse({ error: "غير مصرح" }, 401);
    const body = await request.json();
    const currentPassword = String(body.currentPassword || "");
    const newPassword = String(body.newPassword || "");
    const confirmPassword = String(body.confirmPassword || "");

    if (!currentPassword || !newPassword) {
      return jsonResponse({ error: "يرجى إدخال كلمة المرور الحالية والجديدة" }, 400);
    }
    if (newPassword.length < 8) {
      return jsonResponse({ error: "كلمة المرور الجديدة يجب أن تكون 8 خانات على الأقل" }, 400);
    }
    if (newPassword !== confirmPassword) {
      return jsonResponse({ error: "تأكيد كلمة المرور الجديدة غير متطابق" }, 400);
    }

    const row = await env.DB.prepare("SELECT * FROM admin_users WHERE id = ?1 LIMIT 1")
      .bind(session.id)
      .first();
    if (!row) {
      return jsonResponse({ error: "تعذر العثور على سجل الحساب في قاعدة البيانات" }, 400);
    }
    const rec = mapAdmin(row, true);
    if (!verifyPasswordHash(currentPassword, rec.passwordHash)) {
      return jsonResponse({ error: "كلمة المرور الحالية غير صحيحة" }, 400);
    }

    const nextHash = hashPassword(newPassword);
    await env.DB.prepare("UPDATE admin_users SET password_hash = ?1 WHERE id = ?2")
      .bind(nextHash, rec.id)
      .run();
    return jsonResponse({ ok: true });
  }

  if (path === "/api/auth/register" && method === "POST") {
    const clientIp = getClientIp(request);
    const regLimit = await checkRateLimit(env, clientIp, "register", 5, 60 * 60 * 1000);
    if (regLimit.blocked) {
      return jsonResponse(
        { error: "تم تجاوز الحد المسموح لطلبات التسجيل. يرجى المحاولة لاحقاً." },
        429,
        { "Retry-After": String(regLimit.retryAfterSec) }
      );
    }
    await recordRateLimitHit(env, clientIp, "register", 60 * 60 * 1000);
    await ensureD1AdminApprovalColumn(env);
    const body = await request.json();
    const email = String(body.email || "").trim().toLowerCase();
    const displayName = String(body.displayName || "").trim();
    const password = String(body.password || "");
    const confirmPassword = String(body.confirmPassword || "");

    if (!displayName || displayName.length < 2) {
      return jsonResponse({ error: "يرجى إدخال الاسم الكامل" }, 400);
    }
    if (!isValidAdminEmail(email)) {
      return jsonResponse({ error: "يرجى إدخال بريد إلكتروني صالح" }, 400);
    }
    if (email === PRIMARY_OWNER_EMAIL.toLowerCase()) {
      return jsonResponse({ error: "هذا البريد مخصص للمدير الرئيسي للموقع" }, 400);
    }
    if (password.length < 8) {
      return jsonResponse({ error: "كلمة المرور يجب أن تتكون من 8 خانات على الأقل" }, 400);
    }
    if (password !== confirmPassword) {
      return jsonResponse({ error: "تأكيد كلمة المرور غير متطابق" }, 400);
    }

    const existing = await env.DB.prepare(
      "SELECT id FROM admin_users WHERE lower(username) = ?1 LIMIT 1"
    )
      .bind(email)
      .first();
    if (existing) {
      return jsonResponse({ error: "هذا البريد الإلكتروني مسجل مسبقاً" }, 400);
    }

    const id = `adm-${crypto.randomBytes(5).toString("hex")}`;
    const createdAt = new Date().toISOString();
    const passwordHash = hashPassword(password);
    await env.DB.prepare(
      `INSERT INTO admin_users (id, username, display_name, password_hash, role, approval_status, permissions, is_active, created_at)
       VALUES (?1, ?2, ?3, ?4, 'admin', 'pending', '[]', 0, ?5)`
    )
      .bind(id, email, displayName, passwordHash, createdAt)
      .run();

    return jsonResponse(
      {
        ok: true,
        user: {
          id,
          username: email,
          displayName,
          role: "admin",
          approvalStatus: "pending",
          permissions: [],
          isActive: false,
          createdAt,
        },
        message:
          "تم تسجيل طلبك بنجاح وحالتك الآن «قيد الاعتماد». سيتمكن حسابك من الدخول فور موافقة المدير الرئيسي.",
      },
      201
    );
  }

  if (path === "/api/auth/login" && method === "POST") {
    const clientIp = getClientIp(request);
    const LOGIN_WINDOW_MS = 10 * 60 * 1000;
    const loginLimit = await checkRateLimit(env, clientIp, "login", 5, LOGIN_WINDOW_MS);
    if (loginLimit.blocked) {
      return jsonResponse(
        {
          error:
            "تم إيقاف محاولات تسجيل الدخول مؤقتاً بسبب تكرار المحاولات الخاطئة. يرجى المحاولة بعد عدة دقائق.",
        },
        429,
        { "Retry-After": String(loginLimit.retryAfterSec) }
      );
    }

    const body = await request.json();
    const username = String(body.email || body.username || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!isValidAdminEmail(username) || !password) {
      await recordRateLimitHit(env, clientIp, "login", LOGIN_WINDOW_MS);
      return jsonResponse({ error: "يرجى إدخال بريد إلكتروني صالح وكلمة المرور" }, 400);
    }

    const row = await env.DB.prepare("SELECT * FROM admin_users WHERE lower(username) = ?1 LIMIT 1")
      .bind(username)
      .first();
    if (!row) {
      await recordRateLimitHit(env, clientIp, "login", LOGIN_WINDOW_MS);
      return jsonResponse({ error: "البريد الإلكتروني أو كلمة المرور غير صحيحة" }, 401);
    }

    const rec = mapAdmin(row, true);
    if (!rec.passwordHash || !verifyPasswordHash(password, rec.passwordHash)) {
      await recordRateLimitHit(env, clientIp, "login", LOGIN_WINDOW_MS);
      return jsonResponse({ error: "البريد الإلكتروني أو كلمة المرور غير صحيحة" }, 401);
    }
    if (rec.role !== "owner") {
      if (rec.approvalStatus === "pending") {
        return jsonResponse(
          {
            error: `حسابك قيد الاعتماد من المدير الرئيسي (${PRIMARY_OWNER_EMAIL}). يرجى الانتظار حتى تتم الموافقة عليه.`,
          },
          401
        );
      }
      if (rec.approvalStatus === "rejected") {
        return jsonResponse({ error: "تم رفض طلب انضمام هذا الحساب من قبل المدير الرئيسي." }, 401);
      }
    }
    if (!rec.isActive) {
      return jsonResponse({ error: "هذا الحساب موقوف حالياً من قبل المدير الرئيسي." }, 401);
    }

    await clearRateLimit(env, clientIp, "login");
    const now = new Date().toISOString();
    await env.DB.prepare("UPDATE admin_users SET last_active_at = ?1 WHERE id = ?2").bind(now, rec.id).run();
    delete rec.passwordHash;
    const adminUser = rec;

    const token = createSessionToken({ id: adminUser.id, username: adminUser.username }, env);
    const maxAge = Math.floor(SESSION_TTL_MS / 1000);
    const cookie = `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=${maxAge}`;
    return jsonResponse({ ok: true, user: adminUser }, 200, { "Set-Cookie": cookie });
  }

  if (path === "/api/auth/logout" && method === "POST") {
    const cookie = `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=0`;
    return jsonResponse({ ok: true }, 200, { "Set-Cookie": cookie });
  }

  if (path === "/api/auth/me" && method === "GET") {
    const session = await getAdminSession(request, env);
    if (!session) return jsonResponse({ authenticated: false }, 401);
    return jsonResponse({
      authenticated: true,
      username: session.username,
      user: session,
      config: {
        supabaseConfigured: true,
        archiveConfigured: true,
        isDefaultCredentials: false,
      },
    });
  }

  if (path === "/api/lessons") {
    if (method === "GET") {
      const data = await getAllData(env);
      return jsonResponse(data.lessons);
    }
    if (method === "POST") {
      const session = await getAdminSession(request, env);
      if (!session) return jsonResponse({ error: "غير مصرح" }, 401);
      const body = await request.json();

      if (Array.isArray(body.lessons)) {
        if (!hasPerm(session, "import_archive") && !hasPerm(session, "manage_lessons")) {
          return jsonResponse({ error: "ليس لديك صلاحية استيراد الدروس" }, 403);
        }
        await ensureD1LessonAuditColumns(env);
        const created = [];
        for (const item of body.lessons) {
          if (!item.title || !item.audioUrl) continue;
          const id = `les-${crypto.randomBytes(5).toString("hex")}`;
          const today = new Date().toISOString().slice(0, 10);
          const now = new Date().toISOString();
          const l = {
            id,
            title: String(item.title).trim(),
            seriesId: item.seriesId ? String(item.seriesId) : null,
            episodeNumber: item.episodeNumber != null ? Number(item.episodeNumber) : null,
            category: String(item.category || "تفسير القرآن الكريم").trim(),
            description: String(item.description || "").trim(),
            notes: String(item.notes || "").trim(),
            audioUrl: String(item.audioUrl).trim(),
            archiveIdentifier: String(item.archiveIdentifier || ""),
            durationSeconds: Math.max(0, Math.round(Number(item.durationSeconds || 0))),
            publishedAt: String(item.publishedAt || today),
            playsCount: 0,
            isFeatured: Boolean(item.isFeatured),
            addedById: session.id,
            addedByName: session.displayName,
            addedByEmail: session.username,
            createdAt: now,
          };
          await env.DB.prepare(
            `INSERT INTO lessons (id, title, series_id, episode_number, category, description, notes, audio_url, archive_identifier, duration_seconds, published_at, plays_count, is_featured, added_by_id, added_by_name, added_by_email, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 0, ?12, ?13, ?14, ?15, ?16)`
          )
            .bind(l.id, l.title, l.seriesId, l.episodeNumber, l.category, l.description, l.notes, l.audioUrl, l.archiveIdentifier, l.durationSeconds, l.publishedAt, l.isFeatured ? 1 : 0, l.addedById, l.addedByName, l.addedByEmail, l.createdAt)
            .run();
          created.push(l);
        }
        return jsonResponse({ created, count: created.length }, 201);
      }

      if (!hasPerm(session, "manage_lessons")) {
        return jsonResponse({ error: "ليس لديك صلاحية إدارة الدروس" }, 403);
      }
      await ensureD1LessonAuditColumns(env);
      const id = `les-${crypto.randomBytes(5).toString("hex")}`;
      const today = new Date().toISOString().slice(0, 10);
      const now = new Date().toISOString();
      const l = {
        id,
        title: String(body.title || "").trim(),
        seriesId: body.seriesId ? String(body.seriesId) : null,
        episodeNumber: body.episodeNumber !== "" && body.episodeNumber != null ? Number(body.episodeNumber) : null,
        category: String(body.category || "تفسير القرآن الكريم").trim(),
        description: String(body.description || "").trim(),
        notes: String(body.notes || "").trim(),
        audioUrl: String(body.audioUrl || "").trim(),
        archiveIdentifier: String(body.archiveIdentifier || ""),
        durationSeconds: Math.max(0, Math.round(Number(body.durationSeconds || 0))),
        publishedAt: String(body.publishedAt || today),
        playsCount: 0,
        isFeatured: Boolean(body.isFeatured),
        mindMapImages: parseMindMapImages(body.mindMapImages),
        addedById: session.id,
        addedByName: session.displayName,
        addedByEmail: session.username,
        createdAt: now,
      };
      await env.DB.prepare(
        `INSERT INTO lessons (id, title, series_id, episode_number, category, description, notes, audio_url, archive_identifier, duration_seconds, published_at, plays_count, is_featured, mind_map_images, added_by_id, added_by_name, added_by_email, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 0, ?12, ?13, ?14, ?15, ?16, ?17)`
      )
        .bind(l.id, l.title, l.seriesId, l.episodeNumber, l.category, l.description, l.notes, l.audioUrl, l.archiveIdentifier, l.durationSeconds, l.publishedAt, l.isFeatured ? 1 : 0, JSON.stringify(l.mindMapImages || []), l.addedById, l.addedByName, l.addedByEmail, l.createdAt)
        .run();
      return jsonResponse(l, 201);
    }
  }

  const playMatch = path.match(/^\/api\/lessons\/([^/]+)\/play$/);
  if (playMatch && method === "POST") {
    const id = decodeURIComponent(playMatch[1]);
    await env.DB.prepare("UPDATE lessons SET plays_count = COALESCE(plays_count, 0) + 1 WHERE id = ?1").bind(id).run();
    return jsonResponse({ ok: true });
  }

  const downloadMatch = path.match(/^\/api\/lessons\/([^/]+)\/download$/);
  if (downloadMatch && method === "POST") {
    const id = decodeURIComponent(downloadMatch[1]);
    try {
      await env.DB.prepare("ALTER TABLE lessons ADD COLUMN downloads_count INTEGER NOT NULL DEFAULT 0").run();
    } catch {
      // Column already exists
    }
    await env.DB.prepare("UPDATE lessons SET downloads_count = COALESCE(downloads_count, 0) + 1 WHERE id = ?1").bind(id).run();
    return jsonResponse({ ok: true });
  }

  const lessonMatch = path.match(/^\/api\/lessons\/([^/]+)$/);
  if (lessonMatch) {
    const session = await getAdminSession(request, env);
    if (!session) return jsonResponse({ error: "غير مصرح" }, 401);
    if (!hasPerm(session, "manage_lessons")) return jsonResponse({ error: "ليس لديك صلاحية" }, 403);
    const id = decodeURIComponent(lessonMatch[1]);

    if (method === "PUT") {
      const existing = await env.DB.prepare("SELECT * FROM lessons WHERE id = ?1 LIMIT 1").bind(id).first();
      if (!existing) return jsonResponse({ error: "الدرس غير موجود" }, 404);
      const cur = mapLesson(existing);
      const body = await request.json();
      const updated = {
        ...cur,
        title: body.title !== undefined ? String(body.title).trim() : cur.title,
        seriesId: body.seriesId !== undefined ? (body.seriesId ? String(body.seriesId) : null) : cur.seriesId,
        episodeNumber: body.episodeNumber !== undefined ? (body.episodeNumber !== "" && body.episodeNumber != null ? Number(body.episodeNumber) : null) : cur.episodeNumber,
        category: body.category !== undefined ? String(body.category).trim() : cur.category,
        description: body.description !== undefined ? String(body.description).trim() : cur.description,
        notes: body.notes !== undefined ? String(body.notes).trim() : cur.notes,
        audioUrl: body.audioUrl !== undefined ? String(body.audioUrl).trim() : cur.audioUrl,
        archiveIdentifier: body.archiveIdentifier !== undefined ? String(body.archiveIdentifier) : cur.archiveIdentifier,
        durationSeconds: body.durationSeconds !== undefined ? Number(body.durationSeconds) : cur.durationSeconds,
        publishedAt: body.publishedAt !== undefined ? String(body.publishedAt) : cur.publishedAt,
        isFeatured: body.isFeatured !== undefined ? Boolean(body.isFeatured) : cur.isFeatured,
        mindMapImages:
          body.mindMapImages !== undefined
            ? parseMindMapImages(body.mindMapImages)
            : cur.mindMapImages || [],
      };
      await env.DB.prepare(
        `UPDATE lessons SET title = ?1, series_id = ?2, episode_number = ?3, category = ?4, description = ?5, notes = ?6, audio_url = ?7, archive_identifier = ?8, duration_seconds = ?9, published_at = ?10, is_featured = ?11, mind_map_images = ?12 WHERE id = ?13`
      )
        .bind(updated.title, updated.seriesId, updated.episodeNumber, updated.category, updated.description, updated.notes, updated.audioUrl, updated.archiveIdentifier, updated.durationSeconds, updated.publishedAt, updated.isFeatured ? 1 : 0, JSON.stringify(updated.mindMapImages || []), id)
        .run();
      return jsonResponse(updated);
    }

    if (method === "DELETE") {
      await env.DB.prepare("DELETE FROM lessons WHERE id = ?1").bind(id).run();
      return jsonResponse({ ok: true });
    }
  }

  if (path === "/api/series") {
    if (method === "GET") {
      const data = await getAllData(env);
      return jsonResponse(data.series);
    }
    if (method === "POST") {
      const session = await getAdminSession(request, env);
      if (!session) return jsonResponse({ error: "غير مصرح" }, 401);
      if (!hasPerm(session, "manage_series")) return jsonResponse({ error: "ليس لديك صلاحية" }, 403);
      const body = await request.json();
      const id = `ser-${crypto.randomBytes(5).toString("hex")}`;
      const slug = `${createSlug(body.title)}-${id.slice(-4)}`;
      const parentId = body.parentId && String(body.parentId).trim() ? String(body.parentId).trim() : null;
      const item = {
        id,
        title: String(body.title || "").trim(),
        slug,
        parentId,
        category: String(body.category || "تفسير القرآن الكريم").trim(),
        description: String(body.description || "").trim(),
        status: body.status === "completed" ? "completed" : "ongoing",
        coverAccent: body.coverAccent || "emerald",
        sortOrder: Number(body.sortOrder || 0),
        mindMapImages: parseMindMapImages(body.mindMapImages),
        pdfAttachments: parseMindMapImages(body.pdfAttachments),
        createdAt: new Date().toISOString(),
      };
      for (const col of ["mind_map_images", "pdf_attachments"]) {
        try {
          await env.DB.prepare(`ALTER TABLE series ADD COLUMN ${col} TEXT DEFAULT '[]'`).run();
        } catch {
          // Already exists
        }
      }
      await env.DB.prepare(
        `INSERT INTO series (id, title, slug, parent_id, category, description, status, cover_accent, sort_order, mind_map_images, pdf_attachments, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)`
      )
        .bind(item.id, item.title, item.slug, item.parentId, item.category, item.description, item.status, item.coverAccent, item.sortOrder, JSON.stringify(item.mindMapImages || []), JSON.stringify(item.pdfAttachments || []), item.createdAt)
        .run();
      return jsonResponse(item, 201);
    }
  }

  const seriesMatch = path.match(/^\/api\/series\/([^/]+)$/);
  if (seriesMatch) {
    const session = await getAdminSession(request, env);
    if (!session) return jsonResponse({ error: "غير مصرح" }, 401);
    if (!hasPerm(session, "manage_series")) return jsonResponse({ error: "ليس لديك صلاحية" }, 403);
    const id = decodeURIComponent(seriesMatch[1]);

    if (method === "PUT") {
      const allRes = await env.DB.prepare("SELECT * FROM series").all();
      const allSeries = (allRes.results || []).map(mapSeries);
      const cur = allSeries.find((s) => s.id === id);
      if (!cur) return jsonResponse({ error: "السلسلة غير موجودة" }, 404);
      const body = await request.json();
      const nextParentId =
        body.parentId !== undefined
          ? body.parentId && String(body.parentId).trim()
            ? String(body.parentId).trim()
            : null
          : cur.parentId;
      if (nextParentId) {
        const descendants = getDescendantIds(allSeries, id);
        if (descendants.has(nextParentId)) {
          return jsonResponse({ error: "لا يمكن نقل القائمة داخل إحدى قوائمها الفرعية" }, 400);
        }
      }
      const updated = {
        ...cur,
        title: body.title !== undefined ? String(body.title).trim() : cur.title,
        parentId: nextParentId,
        category: body.category !== undefined ? String(body.category).trim() : cur.category,
        description: body.description !== undefined ? String(body.description).trim() : cur.description,
        status: body.status !== undefined ? body.status : cur.status,
        coverAccent: body.coverAccent !== undefined ? body.coverAccent : cur.coverAccent,
        sortOrder: body.sortOrder !== undefined ? Number(body.sortOrder) : cur.sortOrder,
        mindMapImages:
          body.mindMapImages !== undefined
            ? parseMindMapImages(body.mindMapImages)
            : cur.mindMapImages || [],
        pdfAttachments:
          body.pdfAttachments !== undefined
            ? parseMindMapImages(body.pdfAttachments)
            : cur.pdfAttachments || [],
      };
      for (const col of ["mind_map_images", "pdf_attachments"]) {
        try {
          await env.DB.prepare(`ALTER TABLE series ADD COLUMN ${col} TEXT DEFAULT '[]'`).run();
        } catch {
          // Already exists
        }
      }
      await env.DB.prepare(
        `UPDATE series SET title = ?1, parent_id = ?2, category = ?3, description = ?4, status = ?5, cover_accent = ?6, sort_order = ?7, mind_map_images = ?8, pdf_attachments = ?9 WHERE id = ?10`
      )
        .bind(updated.title, updated.parentId, updated.category, updated.description, updated.status, updated.coverAccent, updated.sortOrder, JSON.stringify(updated.mindMapImages || []), JSON.stringify(updated.pdfAttachments || []), id)
        .run();
      return jsonResponse(updated);
    }

    if (method === "DELETE") {
      const existing = await env.DB.prepare("SELECT parent_id FROM series WHERE id = ?1 LIMIT 1").bind(id).first();
      const grandParentId = existing?.parent_id ? String(existing.parent_id) : null;
      await env.DB.prepare("UPDATE series SET parent_id = ?1 WHERE parent_id = ?2").bind(grandParentId, id).run();
      await env.DB.prepare("UPDATE lessons SET series_id = NULL WHERE series_id = ?1").bind(id).run();
      await env.DB.prepare("DELETE FROM series WHERE id = ?1").bind(id).run();
      return jsonResponse({ ok: true });
    }
  }

  if (path === "/api/settings" && method === "PUT") {
    const session = await getAdminSession(request, env);
    if (!session) return jsonResponse({ error: "غير مصرح" }, 401);
    if (!hasPerm(session, "manage_settings")) return jsonResponse({ error: "ليس لديك صلاحية" }, 403);
    const body = await request.json();
    await env.DB.prepare(
      `INSERT INTO site_settings (id, site_name, sheikh_name, sheikh_title, bio, telegram_url, youtube_url, whatsapp_url, updated_at)
       VALUES ('main', ?1, ?2, ?3, ?4, ?5, ?6, ?7, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         site_name = excluded.site_name,
         sheikh_name = excluded.sheikh_name,
         sheikh_title = excluded.sheikh_title,
         bio = excluded.bio,
         telegram_url = excluded.telegram_url,
         youtube_url = excluded.youtube_url,
         whatsapp_url = excluded.whatsapp_url,
         updated_at = datetime('now')`
    )
      .bind(
        String(body.siteName || "الأستاذة فاطمة حجازي | أنزله بعلمه").trim(),
        String(body.sheikhName || "الأستاذة فاطمة حجازي").trim(),
        String(body.sheikhTitle || "").trim(),
        String(body.bio || "").trim(),
        String(body.telegramUrl || "").trim(),
        String(body.youtubeUrl || "").trim(),
        String(body.whatsappUrl || "").trim()
      )
      .run();
    const row = await env.DB.prepare("SELECT * FROM site_settings WHERE id = 'main' LIMIT 1").first();
    return jsonResponse(mapSettings(row));
  }

  if (path === "/api/admins") {
    const session = await getAdminSession(request, env);
    if (!session) return jsonResponse({ error: "غير مصرح" }, 401);
    if (method === "GET") {
      const res = await env.DB.prepare("SELECT * FROM admin_users ORDER BY created_at ASC").all();
      return jsonResponse((res.results || []).map((r) => mapAdmin(r, false)));
    }
    if (method === "POST") {
      if (!hasPerm(session, "manage_admins")) return jsonResponse({ error: "ليس لديك صلاحية" }, 403);
      const body = await request.json();
      const username = String(body.username || "").trim().toLowerCase();
      if (!isValidAdminEmail(username)) {
        return jsonResponse({ error: "يرجى إدخال بريد إلكتروني صالح كاسم مستخدم للمشرف" }, 400);
      }
      if (!body.password || String(body.password).length < 8) {
        return jsonResponse({ error: "كلمة المرور يجب أن تكون 8 خانات على الأقل" }, 400);
      }
      const existing = await env.DB.prepare("SELECT id FROM admin_users WHERE lower(username) = ?1 LIMIT 1").bind(username).first();
      if (existing) return jsonResponse({ error: "اسم المستخدم مستخدم بالفعل" }, 400);

      const id = `adm-${crypto.randomBytes(5).toString("hex")}`;
      const displayName = String(body.displayName || username).trim();
      const passwordHash = hashPassword(String(body.password));
      const permissions = normalizePermissions(body.permissions);
      const createdAt = new Date().toISOString();

      await env.DB.prepare(
        `INSERT INTO admin_users (id, username, display_name, password_hash, role, permissions, is_active, created_at)
         VALUES (?1, ?2, ?3, ?4, 'admin', ?5, 1, ?6)`
      )
        .bind(id, username, displayName, passwordHash, JSON.stringify(permissions), createdAt)
        .run();

      return jsonResponse(
        {
          id,
          username,
          displayName,
          role: "admin",
          permissions,
          isActive: true,
          createdAt,
        },
        201
      );
    }
  }

  const adminMatch = path.match(/^\/api\/admins\/([^/]+)$/);
  if (adminMatch) {
    const session = await getAdminSession(request, env);
    if (!session) return jsonResponse({ error: "غير مصرح" }, 401);
    if (!hasPerm(session, "manage_admins")) return jsonResponse({ error: "ليس لديك صلاحية" }, 403);
    const id = decodeURIComponent(adminMatch[1]);
    if (id === "owner") return jsonResponse({ error: "لا يمكن تعديل حساب المالك" }, 400);

    if (method === "PUT") {
      await ensureD1AdminApprovalColumn(env);
      const existing = await env.DB.prepare("SELECT * FROM admin_users WHERE id = ?1 LIMIT 1").bind(id).first();
      if (!existing) return jsonResponse({ error: "المشرف غير موجود" }, 404);
      const cur = mapAdmin(existing, true);
      const body = await request.json();
      if (id === session.id && body.isActive === false) {
        return jsonResponse({ error: "لا يمكنك إيقاف حسابك الحالي" }, 400);
      }
      const displayName = body.displayName !== undefined ? String(body.displayName).trim() || cur.username : cur.displayName;
      let passwordHash = cur.passwordHash;
      if (body.password && String(body.password).trim()) {
        if (String(body.password).length < 8) {
          return jsonResponse({ error: "كلمة المرور يجب أن تكون 8 خانات على الأقل" }, 400);
        }
        passwordHash = hashPassword(String(body.password));
      }
      const permissions = body.permissions !== undefined ? normalizePermissions(body.permissions) : cur.permissions;
      const approvalStatus =
        body.approvalStatus === "pending" ||
        body.approvalStatus === "approved" ||
        body.approvalStatus === "rejected"
          ? body.approvalStatus
          : cur.approvalStatus || "approved";
      const isActive =
        approvalStatus === "approved"
          ? body.isActive !== undefined
            ? Boolean(body.isActive)
            : true
          : false;

      await env.DB.prepare(
        `UPDATE admin_users SET display_name = ?1, password_hash = ?2, permissions = ?3, is_active = ?4, approval_status = ?5 WHERE id = ?6`
      )
        .bind(displayName, passwordHash, JSON.stringify(permissions), isActive ? 1 : 0, approvalStatus, id)
        .run();
      return jsonResponse({
        id: cur.id,
        username: cur.username,
        displayName,
        role: cur.role,
        approvalStatus,
        permissions,
        isActive,
        createdAt: cur.createdAt,
        lastActiveAt: cur.lastActiveAt,
      });
    }

    if (method === "DELETE") {
      if (id === session.id) return jsonResponse({ error: "لا يمكنك حذف حسابك الحالي" }, 400);
      await env.DB.prepare("DELETE FROM admin_users WHERE id = ?1").bind(id).run();
      return jsonResponse({ ok: true });
    }
  }

  if (path === "/api/archive/upload" && method === "POST") {
    const session = await getAdminSession(request, env);
    if (!session) return jsonResponse({ error: "غير مصرح" }, 401);
    if (!hasPerm(session, "manage_lessons")) return jsonResponse({ error: "ليس لديك صلاحية رفع الملفات" }, 403);

    const formData = await request.formData();
    const file = formData.get("file");
    const isImage = Boolean(file && typeof file.type === "string" && file.type.startsWith("image/"));
    const folder = String(formData.get("identifier") || (isImage ? "mindmaps" : "lessons")).trim() || (isImage ? "mindmaps" : "lessons");
    if (!file || typeof file.arrayBuffer !== "function") {
      return jsonResponse({ error: "يرجى اختيار ملف للرفع" }, 400);
    }

    const cleanName = String(file.name || (isImage ? "mindmap.png" : "lesson.mp3")).replace(/[/\\]/g, "_").trim();
    const objectKey = `${folder}/${Date.now()}-${cleanName}`;
    const buf = await file.arrayBuffer();

    await env.AUDIO_BUCKET.put(objectKey, buf, {
      httpMetadata: { contentType: file.type || (isImage ? "image/png" : "audio/mpeg") },
    });

    const encodedKey = objectKey.split("/").map((s) => encodeURIComponent(s)).join("/");
    const publicBase = (env.R2_PUBLIC_URL || "https://audio.fatimahijazi.com").replace(/\/+$/, "");
    const uploadedUrl = `${publicBase}/${encodedKey}`;

    return jsonResponse({
      storageMode: "r2",
      audioUrl: uploadedUrl,
      imageUrl: uploadedUrl,
      identifier: "msfatimawebsite",
      fileName: objectKey,
      message: isImage
        ? "تم رفع صورة الخريطة الذهنية إلى Cloudflare R2 بنجاح!"
        : "تم رفع الملف الصوتي مباشرة إلى Cloudflare R2 بنجاح!",
    });
  }

  if (path === "/api/archive/resolve" && method === "POST") {
    const session = await getAdminSession(request, env);
    if (!session) return jsonResponse({ error: "غير مصرح" }, 401);
    const body = await request.json();
    const identifier = extractArchiveIdentifier(body.url || "");
    if (!identifier) return jsonResponse({ error: "رابط أرشيف الإنترنت غير صالح" }, 400);
    const res = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`);
    if (!res.ok) return jsonResponse({ error: "تعذر جلب البيانات من أرشيف الإنترنت" }, 400);
    const data = await res.json();
    const rawFiles = (data.files || []).filter((f) => f.name && AUDIO_EXTENSIONS.some((e) => f.name.toLowerCase().endsWith(e)));
    const originals = rawFiles.filter((f) => f.source === "original");
    const selected = originals.length > 0 ? originals : rawFiles;
    const files = selected.map((f) => {
      const encoded = f.name.split("/").map((s) => encodeURIComponent(s)).join("/");
      return {
        name: f.name,
        title: f.title || f.name.split("/").pop().replace(/\.[^.]+$/, ""),
        downloadUrl: `https://archive.org/download/${encodeURIComponent(identifier)}/${encoded}`,
        durationSeconds: parseArchiveLength(f.length),
        sizeBytes: Number(f.size || 0),
        format: f.format || "MP3",
      };
    });
    return jsonResponse({
      identifier,
      itemTitle: (Array.isArray(data.metadata?.title) ? data.metadata.title[0] : data.metadata?.title) || identifier,
      creator: "",
      files,
    });
  }

  if (path === "/api/notifications") {
    await env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL DEFAULT 'announcement',
        title TEXT NOT NULL DEFAULT '',
        message TEXT NOT NULL DEFAULT '',
        meeting_date TEXT DEFAULT '',
        meeting_time TEXT DEFAULT '',
        zoom_url TEXT DEFAULT '',
        duration_days INTEGER NOT NULL DEFAULT 7,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`
    ).run();

    if (method === "GET") {
      const activeOnly = url.searchParams.get("active") === "1";
      const res = await env.DB.prepare("SELECT * FROM notifications ORDER BY created_at DESC").all();
      let items = (res.results || []).map((row) => ({
        id: String(row.id),
        type: row.type === "faith_meeting" ? "faith_meeting" : "announcement",
        title: String(row.title ?? ""),
        message: String(row.message ?? ""),
        meetingDate: row.meeting_date ? String(row.meeting_date) : "",
        meetingTime: row.meeting_time ? String(row.meeting_time) : "",
        zoomUrl: row.zoom_url ? String(row.zoom_url) : "",
        durationDays: Math.max(1, Number(row.duration_days ?? 7)),
        expiresAt: String(row.expires_at ?? new Date().toISOString()),
        createdAt: String(row.created_at ?? new Date().toISOString()),
      }));
      if (activeOnly) {
        const now = Date.now();
        items = items.filter((n) => new Date(n.expiresAt).getTime() > now);
      }
      return jsonResponse(items);
    }

    if (method === "POST") {
      const session = await getAdminSession(request, env);
      if (!session) return jsonResponse({ error: "غير مصرح" }, 401);
      const body = await request.json();
      const type = body.type === "faith_meeting" ? "faith_meeting" : "announcement";

      if (type === "announcement" && !String(body.message || "").trim()) {
        return jsonResponse({ error: "يرجى كتابة نص الإعلان" }, 400);
      }
      if (type === "faith_meeting") {
        if (!String(body.title || "").trim()) {
          return jsonResponse({ error: "يرجى إدخال عنوان اللقاء الإيماني" }, 400);
        }
        if (!String(body.meetingDate || "").trim() || !String(body.meetingTime || "").trim()) {
          return jsonResponse({ error: "يرجى تحديد تاريخ ووقت اللقاء" }, 400);
        }
      }

      const durationDays = Math.max(1, Math.min(365, Math.round(Number(body.durationDays || 7))));
      const nowDate = new Date();
      const createdAt = nowDate.toISOString();
      const expiresAt = new Date(nowDate.getTime() + durationDays * 24 * 60 * 60 * 1000).toISOString();
      const item = {
        id: `ntf-${crypto.randomBytes(5).toString("hex")}`,
        type,
        title: String(body.title || "").trim(),
        message: String(body.message || "").trim(),
        meetingDate: String(body.meetingDate || "").trim(),
        meetingTime: String(body.meetingTime || "").trim(),
        zoomUrl: String(body.zoomUrl || "").trim(),
        durationDays,
        expiresAt,
        createdAt,
      };

      await env.DB.prepare(
        `INSERT INTO notifications (id, type, title, message, meeting_date, meeting_time, zoom_url, duration_days, expires_at, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`
      )
        .bind(
          item.id,
          item.type,
          item.title,
          item.message,
          item.meetingDate,
          item.meetingTime,
          item.zoomUrl,
          item.durationDays,
          item.expiresAt,
          item.createdAt
        )
        .run();

      return jsonResponse(item, 201);
    }
  }

  const notifMatch = path.match(/^\/api\/notifications\/([^/]+)$/);
  if (notifMatch && method === "PUT") {
    const session = await getAdminSession(request, env);
    if (!session) return jsonResponse({ error: "غير مصرح" }, 401);
    const id = decodeURIComponent(notifMatch[1]);
    const body = await request.json();
    const type = body.type === "faith_meeting" ? "faith_meeting" : "announcement";

    if (type === "announcement" && !String(body.message || "").trim()) {
      return jsonResponse({ error: "يرجى كتابة نص الإعلان" }, 400);
    }
    if (type === "faith_meeting") {
      if (!String(body.title || "").trim()) {
        return jsonResponse({ error: "يرجى إدخال عنوان اللقاء الإيماني" }, 400);
      }
      if (!String(body.meetingDate || "").trim() || !String(body.meetingTime || "").trim()) {
        return jsonResponse({ error: "يرجى تحديد تاريخ ووقت اللقاء" }, 400);
      }
    }

    const existing = await env.DB.prepare("SELECT created_at FROM notifications WHERE id = ?1")
      .bind(id)
      .first();
    if (!existing) return jsonResponse({ error: "الإشعار غير موجود" }, 404);

    const durationDays = Math.max(1, Math.min(365, Math.round(Number(body.durationDays || 7))));
    const expiresAt = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString();
    const item = {
      id,
      type,
      title: String(body.title || "").trim(),
      message: String(body.message || "").trim(),
      meetingDate: type === "faith_meeting" ? String(body.meetingDate || "").trim() : "",
      meetingTime: type === "faith_meeting" ? String(body.meetingTime || "").trim() : "",
      zoomUrl: type === "faith_meeting" ? String(body.zoomUrl || "").trim() : "",
      durationDays,
      expiresAt,
      createdAt: String(existing.created_at ?? new Date().toISOString()),
    };

    await env.DB.prepare(
      `UPDATE notifications
       SET type = ?1, title = ?2, message = ?3, meeting_date = ?4, meeting_time = ?5, zoom_url = ?6, duration_days = ?7, expires_at = ?8
       WHERE id = ?9`
    )
      .bind(
        item.type,
        item.title,
        item.message,
        item.meetingDate,
        item.meetingTime,
        item.zoomUrl,
        item.durationDays,
        item.expiresAt,
        id
      )
      .run();

    return jsonResponse(item);
  }

  if (notifMatch && method === "DELETE") {
    const session = await getAdminSession(request, env);
    if (!session) return jsonResponse({ error: "غير مصرح" }, 401);
    const id = decodeURIComponent(notifMatch[1]);
    await env.DB.prepare("DELETE FROM notifications WHERE id = ?1").bind(id).run();
    return jsonResponse({ ok: true });
  }

const ARABIC_COUNTRY_NAMES = {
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
  UNKNOWN: "غير محددة",
};

let d1VisitsTableEnsured = false;
async function ensureD1SiteVisitsTable(env) {
  if (d1VisitsTableEnsured) return;
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS site_visits (
      id TEXT PRIMARY KEY,
      visitor_id TEXT NOT NULL,
      path TEXT NOT NULL,
      country TEXT NOT NULL DEFAULT 'UNKNOWN',
      source TEXT NOT NULL DEFAULT 'دخول مباشر',
      device TEXT NOT NULL DEFAULT 'desktop',
      is_bot INTEGER NOT NULL DEFAULT 0,
      visited_at TEXT NOT NULL
    )`
  ).run();
  try {
    await env.DB.prepare(
      "ALTER TABLE site_visits ADD COLUMN is_bot INTEGER NOT NULL DEFAULT 0"
    ).run();
  } catch {
    // Already exists
  }
  await env.DB.prepare(
    "CREATE INDEX IF NOT EXISTS idx_site_visits_at ON site_visits (visited_at)"
  ).run();
  d1VisitsTableEnsured = true;
}

function isBotUserAgent(ua) {
  return /bot|crawler|spider|slurp|mediapartners|facebookexternalhit|whatsapp|telegrambot|curl|wget|python|headless|lighthouse/i.test(
    String(ua || "")
  );
}

function classifyReferrerSource(referrer) {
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

  if (path === "/api/analytics/visit" && method === "POST") {
    try {
      const ua = request.headers.get("User-Agent") || "";
      if (isBotUserAgent(ua)) {
        return jsonResponse({ ok: true, skipped: "bot" });
      }
      const body = await request.json();
      const visitorId = String(body.visitorId || "").trim().slice(0, 64);
      const visitPath = String(body.path || "/").trim().slice(0, 200);
      if (!visitorId || visitPath.startsWith("/admin")) {
        return jsonResponse({ ok: true, skipped: true });
      }
      const device = body.device === "mobile" ? "mobile" : "desktop";
      const source = classifyReferrerSource(body.referrer || "");
      const country = String(
        (request.cf && request.cf.country) || request.headers.get("CF-IPCountry") || "UNKNOWN"
      )
        .trim()
        .toUpperCase()
        .slice(0, 10);

      await ensureD1SiteVisitsTable(env);
      const id = `vis-${crypto.randomBytes(6).toString("hex")}`;
      const visitedAt = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO site_visits (id, visitor_id, path, country, source, device, visited_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
      )
        .bind(id, visitorId, visitPath, country, source, device, visitedAt)
        .run();
      return jsonResponse({ ok: true });
    } catch {
      return jsonResponse({ ok: false }, 400);
    }
  }

  if (path === "/api/analytics/summary" && method === "GET") {
    const session = await getAdminSession(request, env);
    if (!session) return jsonResponse({ error: "غير مصرح" }, 401);

    await ensureD1SiteVisitsTable(env);
    const now = Date.now();
    const thirtyDaysAgoIso = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();
    const fiveMinAgo = now - 5 * 60 * 1000;
    const todayStr = new Date(now).toISOString().slice(0, 10);
    const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;

    const [recentRes, allTimeRow, botAllTimeRow, data] = await Promise.all([
      env.DB.prepare(
        "SELECT visitor_id, path, country, source, device, COALESCE(is_bot, 0) as is_bot, visited_at FROM site_visits WHERE visited_at >= ?1 ORDER BY visited_at ASC"
      )
        .bind(thirtyDaysAgoIso)
        .all(),
      env.DB.prepare(
        "SELECT COUNT(*) as total_views, COUNT(DISTINCT visitor_id) as total_visitors FROM site_visits WHERE COALESCE(is_bot, 0) = 0"
      ).first(),
      env.DB.prepare(
        "SELECT COUNT(*) as total_bots FROM site_visits WHERE COALESCE(is_bot, 0) = 1"
      ).first(),
      getAllData(env),
    ]);

    const rows = recentRes.results || [];
    const activeSet = new Set();
    const todaySet = new Set();
    const last7Set = new Set();
    const last30Set = new Set();
    let todayViews = 0;
    let last7DaysViews = 0;
    let last30DaysViews = 0;
    let botHitsToday = 0;
    let botHitsLast7Days = 0;
    let botHitsLast30Days = 0;

    const dailyMap = new Map();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now - i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      dailyMap.set(d, { visitors: new Set(), views: 0 });
    }

    const sourceCounts = new Map();
    const countryCounts = new Map();
    const pageMap = new Map();
    let mobileCount = 0;
    let desktopCount = 0;

    for (const r of rows) {
      const visitedAt = String(r.visited_at || "");
      const ts = new Date(visitedAt).getTime();
      if (Number.isNaN(ts)) continue;
      const vid = String(r.visitor_id || "");
      const dayStr = visitedAt.slice(0, 10);

      if (Number(r.is_bot || 0) === 1) {
        botHitsLast30Days += 1;
        if (dayStr === todayStr) botHitsToday += 1;
        if (ts >= sevenDaysAgo) botHitsLast7Days += 1;
        continue;
      }

      last30DaysViews += 1;
      last30Set.add(vid);
      if (ts >= fiveMinAgo) activeSet.add(vid);
      if (dayStr === todayStr) {
        todayViews += 1;
        todaySet.add(vid);
      }
      if (ts >= sevenDaysAgo) {
        last7DaysViews += 1;
        last7Set.add(vid);
      }

      const src = String(r.source || "دخول مباشر");
      sourceCounts.set(src, (sourceCounts.get(src) || 0) + 1);

      const country = String(r.country || "UNKNOWN").toUpperCase();
      countryCounts.set(country, (countryCounts.get(country) || 0) + 1);

      if (r.device === "mobile") mobileCount += 1;
      else desktopCount += 1;

      const p = String(r.path || "/");
      const pg = pageMap.get(p) || { views: 0, visitors: new Set() };
      pg.views += 1;
      pg.visitors.add(vid);
      pageMap.set(p, pg);

      const dailyBucket = dailyMap.get(dayStr);
      if (dailyBucket) {
        dailyBucket.views += 1;
        dailyBucket.visitors.add(vid);
      }
    }

    const total30 = Math.max(1, last30DaysViews);
    const sources = Array.from(sourceCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, count]) => ({ name, count, pct: Math.round((count / total30) * 100) }));

    const countries = Array.from(countryCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([code, count]) => ({
        code,
        name: ARABIC_COUNTRY_NAMES[code] || code,
        count,
        pct: Math.round((count / total30) * 100),
      }));

    const seriesById = new Map(data.series.map((s) => [s.id, s.title]));
    const lessonById = new Map(data.lessons.map((l) => [l.id, l.title]));
    const labelForPath = (p) => {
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

    const totalPlays = data.lessons.reduce((sum, l) => sum + (l.playsCount || 0), 0);
    const totalDownloads = data.lessons.reduce((sum, l) => sum + (l.downloadsCount || 0), 0);
    const topLessons = [...data.lessons]
      .filter((l) => (l.playsCount || 0) > 0)
      .sort((a, b) => (b.playsCount || 0) - (a.playsCount || 0))
      .slice(0, 8)
      .map((l) => ({
        id: l.id,
        title: l.title,
        category: l.category,
        playsCount: l.playsCount || 0,
      }));
    const topDownloadedLessons = [...data.lessons]
      .filter((l) => (l.downloadsCount || 0) > 0)
      .sort((a, b) => (b.downloadsCount || 0) - (a.downloadsCount || 0))
      .slice(0, 8)
      .map((l) => ({
        id: l.id,
        title: l.title,
        category: l.category,
        downloadsCount: l.downloadsCount || 0,
      }));

    const devTotal = Math.max(1, mobileCount + desktopCount);

    return jsonResponse({
      activeNow: activeSet.size,
      todayVisitors: todaySet.size,
      todayViews,
      last7DaysVisitors: last7Set.size,
      last7DaysViews,
      last30DaysVisitors: last30Set.size,
      last30DaysViews,
      allTimeVisitors: Number(allTimeRow?.total_visitors || 0),
      allTimeViews: Number(allTimeRow?.total_views || 0),
      botHitsToday,
      botHitsLast7Days,
      botHitsLast30Days,
      botHitsAllTime: Number(botAllTimeRow?.total_bots || 0),
      totalLessons: data.lessons.length,
      totalSeries: data.series.length,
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
        mobilePct: mobileCount + desktopCount > 0 ? Math.round((mobileCount / devTotal) * 100) : 0,
        desktopPct: mobileCount + desktopCount > 0 ? Math.round((desktopCount / devTotal) * 100) : 0,
      },
      topPages,
      topLessons,
      topDownloadedLessons,
      generatedAt: new Date().toISOString(),
    });
  }

  if (path === "/api/contact" && method === "POST") {
    const body = await request.json();
    const category = String(body.category || "استفسار عام").trim();
    const senderName = String(body.senderName || "").trim();
    const senderEmail = String(body.senderEmail || "").trim();
    const message = String(body.message || "").trim();

    if (!senderEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail)) {
      return jsonResponse({ error: "يرجى إدخال بريد إلكتروني صحيح" }, 400);
    }
    if (!message || message.length < 5) {
      return jsonResponse({ error: "يرجى كتابة نص الرسالة بشكل واضح" }, 400);
    }

    const id = `msg-${crypto.randomBytes(5).toString("hex")}`;
    const createdAt = new Date().toISOString();

    await env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS contact_messages (
        id TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        sender_name TEXT NOT NULL DEFAULT '',
        sender_email TEXT NOT NULL,
        message TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`
    ).run();

    await env.DB.prepare(
      `INSERT INTO contact_messages (id, category, sender_name, sender_email, message, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
    )
      .bind(id, category, senderName, senderEmail, message, createdAt)
      .run();

    let emailSent = false;
    let emailError = "";

    // 1. Primary (100% Free): Native Cloudflare Workers send_email binding
    if (env.CONTACT_EMAIL) {
      try {
        const fromAddr = "support@fatimahijazi.com";
        const toAddr = "abdullah.abusalah@gmail.com";
        const subjectText = `[${category}] رسالة جديدة من ${senderName || senderEmail}`;
        const encodedSubject = `=?UTF-8?B?${Buffer.from(subjectText, "utf8").toString("base64")}?=`;
        const encodedFromName = `=?UTF-8?B?${Buffer.from("منصة الأستاذة فاطمة حجازي", "utf8").toString("base64")}?=`;
        const safeReplyTo = senderEmail.replace(/[\r\n<>]/g, "").trim();
        const plainBody = [
          `نوع الرسالة: ${category}`,
          `الاسم: ${senderName || "غير محدد"}`,
          `البريد الإلكتروني للمرسل: ${safeReplyTo}`,
          `التاريخ: ${createdAt}`,
          "",
          "نص الرسالة:",
          message,
          "",
          "----------------------------------------",
          "يمكنك الضغط على «رد / Reply» مباشرة ليصل ردك إلى بريد المرسل الشخصي.",
        ].join("\r\n");

        const bodyBase64 = Buffer.from(plainBody, "utf8")
          .toString("base64")
          .replace(/(.{76})/g, "$1\r\n");

        const rawMime = [
          `From: ${encodedFromName} <${fromAddr}>`,
          `To: <${toAddr}>`,
          `Reply-To: <${safeReplyTo}>`,
          `Subject: ${encodedSubject}`,
          `Date: ${new Date().toUTCString()}`,
          `Message-ID: <${id}@fatimahijazi.com>`,
          `MIME-Version: 1.0`,
          `Content-Type: text/plain; charset="utf-8"`,
          `Content-Transfer-Encoding: base64`,
          "",
          bodyBase64,
          "",
        ].join("\r\n");

        const emailMsg = new EmailMessage(fromAddr, toAddr, rawMime);
        await env.CONTACT_EMAIL.send(emailMsg);
        emailSent = true;
      } catch (err) {
        emailError = err instanceof Error ? err.message : String(err);
      }
    }

    // 2. Fallback: Resend API if configured and native binding wasn't used
    if (!emailSent && env.RESEND_API_KEY) {
      const fromAddress =
        env.CONTACT_FROM_EMAIL || "منصة أنزله بعلمه <noreply@fatimahijazi.com>";
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromAddress,
          to: ["support@fatimahijazi.com"],
          reply_to: senderEmail,
          subject: `[${category}] رسالة جديدة من ${senderName || senderEmail}`,
          text: [
            `نوع الرسالة: ${category}`,
            `الاسم: ${senderName || "غير محدد"}`,
            `البريد الإلكتروني للمرسل: ${senderEmail}`,
            "",
            "نص الرسالة:",
            message,
            "",
            "— يمكنك الرد مباشرة على هذه الرسالة ليصل ردك إلى بريد المرسل الشخصي.",
          ].join("\n"),
        }),
      });
      emailSent = res.ok;
    }

    return jsonResponse({ ok: true, id, emailSent, ...(emailError ? { emailError } : {}) }, 201);
  }

  return jsonResponse({ error: "Not found" }, 404);
}

async function fetchStaticAssetNoRedirect(env, targetPath, request) {
  const targetUrl = new URL(targetPath, request.url);
  let res = await env.ASSETS.fetch(new Request(targetUrl, { method: request.method, headers: request.headers }));
  if (res.status >= 300 && res.status < 400) {
    const loc = res.headers.get("Location");
    if (loc) {
      const nextUrl = new URL(loc, request.url);
      res = await env.ASSETS.fetch(new Request(nextUrl, { method: request.method, headers: request.headers }));
    }
  }
  return res;
}

function escapeHtmlAttr(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

async function injectSocialMeta(res, title, description, canonicalPath = "", extraJsonLd = null) {
  const ct = res.headers.get("content-type") || "";
  if (!ct.includes("text/html") || !title) return res;
  const html = await res.text();
  const safeTitle = escapeHtmlAttr(`${title} — الأستاذة فاطمة حجازي`);
  const safeDesc = escapeHtmlAttr(
    description ||
      `استمع وحمّل درس ${title} للأستاذة فاطمة حجازي (الداعية فاطمة حجازي) — منصة أنزله بعلمه في رحاب القرآن الكريم.`
  );
  const canonicalUrl = canonicalPath
    ? `https://www.fatimahijazi.com${canonicalPath}`
    : "https://www.fatimahijazi.com/";
  const jsonLdTag = extraJsonLd
    ? `<script type="application/ld+json">${JSON.stringify(extraJsonLd)}</script>`
    : "";
  const seoTags =
    `<meta name="description" content="${safeDesc}" />` +
    `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />` +
    `<meta property="og:title" content="${safeTitle}" />` +
    `<meta property="og:description" content="${safeDesc}" />` +
    `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />` +
    `<meta name="twitter:title" content="${safeTitle}" />` +
    `<meta name="twitter:description" content="${safeDesc}" />` +
    jsonLdTag;

  const updatedHtml = html
    .replace(/<meta name="description"[^>]*>/i, "")
    .replace(/<link rel="canonical"[^>]*>/i, "")
    .replace(/<title>[^<]*<\/title>/i, `<title>${safeTitle}</title>${seoTags}`);
  const headers = new Headers(res.headers);
  headers.delete("content-length");
  return new Response(updatedHtml, { status: res.status, headers });
}

function escapeXml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

async function handleRobotsTxt() {
  const body = [
    "User-agent: *",
    "Allow: /",
    "Disallow: /admin",
    "Disallow: /admin/",
    "Disallow: /api/",
    "",
    "Sitemap: https://www.fatimahijazi.com/sitemap.xml",
    "",
  ].join("\n");
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=86400",
    },
  });
}

async function handleSitemapXml(env) {
  const base = "https://www.fatimahijazi.com";
  const today = new Date().toISOString().slice(0, 10);
  const [seriesRes, lessonsRes] = await Promise.all([
    env.DB.prepare("SELECT id, created_at FROM series ORDER BY sort_order ASC, created_at DESC").all(),
    env.DB.prepare("SELECT id, published_at, created_at FROM lessons ORDER BY published_at DESC, created_at DESC").all(),
  ]);

  const urls = [
    `  <url><loc>${base}/</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>`,
  ];

  for (const s of seriesRes.results || []) {
    const lastmod = String(s.created_at || today).slice(0, 10);
    urls.push(
      `  <url><loc>${base}/series/${escapeXml(encodeURIComponent(String(s.id)))}</loc><lastmod>${escapeXml(lastmod)}</lastmod><changefreq>weekly</changefreq><priority>0.85</priority></url>`
    );
  }

  for (const l of lessonsRes.results || []) {
    const lastmod = String(l.published_at || l.created_at || today).slice(0, 10);
    urls.push(
      `  <url><loc>${base}/lessons/${escapeXml(encodeURIComponent(String(l.id)))}</loc><lastmod>${escapeXml(lastmod)}</lastmod><changefreq>monthly</changefreq><priority>0.80</priority></url>`
    );
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}

function withSecurityHeaders(res) {
  const headers = new Headers(res.headers);
  headers.set("X-Frame-Options", "SAMEORIGIN");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

async function logBotPageHit(request, env, pathname) {
  try {
    const ua = request.headers.get("User-Agent") || "";
    if (!/bot|crawler|spider|slurp|mediapartners|facebookexternalhit|whatsapp|telegrambot|curl|wget|python|headless|lighthouse/i.test(ua)) {
      return;
    }
    await env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS site_visits (
        id TEXT PRIMARY KEY,
        visitor_id TEXT NOT NULL,
        path TEXT NOT NULL,
        country TEXT NOT NULL DEFAULT 'UNKNOWN',
        source TEXT NOT NULL DEFAULT 'دخول مباشر',
        device TEXT NOT NULL DEFAULT 'desktop',
        is_bot INTEGER NOT NULL DEFAULT 0,
        visited_at TEXT NOT NULL
      )`
    ).run();
    const id = `bot-${crypto.randomBytes(6).toString("hex")}`;
    const country = String((request.cf && request.cf.country) || "UNKNOWN").toUpperCase().slice(0, 10);
    await env.DB.prepare(
      `INSERT INTO site_visits (id, visitor_id, path, country, source, device, is_bot, visited_at)
       VALUES (?1, 'bot', ?2, ?3, 'عناكب وبوتات', 'desktop', 1, ?4)`
    )
      .bind(id, pathname.slice(0, 200), country, new Date().toISOString())
      .run();
  } catch {
    // Non-blocking best-effort bot counter
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (
      request.method === "GET" &&
      !url.pathname.startsWith("/api/") &&
      !url.pathname.startsWith("/_next/") &&
      !url.pathname.startsWith("/admin") &&
      !/\.(ico|png|jpg|jpeg|webp|svg|css|js|txt|xml|json|webmanifest|mp3|wav)$/i.test(url.pathname)
    ) {
      if (ctx && typeof ctx.waitUntil === "function") {
        ctx.waitUntil(logBotPageHit(request, env, url.pathname));
      }
    }
    const res = await handleRequest(request, env);
    return withSecurityHeaders(res);
  },
};

async function handleRequest(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/googlec323364ba8c8a7ad.html") {
      return new Response("google-site-verification: googlec323364ba8c8a7ad.html", {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    if (url.pathname === "/robots.txt") {
      return handleRobotsTxt();
    }

    if (url.pathname === "/sitemap.xml") {
      try {
        return await handleSitemapXml(env);
      } catch {
        return new Response("Sitemap error", { status: 500 });
      }
    }

    if (url.pathname.startsWith("/api/")) {
      try {
        return await handleApi(request, env, url);
      } catch (err) {
        return jsonResponse({ error: err instanceof Error ? err.message : "خطأ في الخادم" }, 500);
      }
    }

    const assetRes = await env.ASSETS.fetch(request);
    if (assetRes.status !== 404) {
      return assetRes;
    }

    if (url.pathname.startsWith("/lessons/")) {
      const isRsc = url.pathname.endsWith(".txt");
      const target = isRsc ? "/lessons/placeholder.txt" : "/lessons/placeholder";
      const res = await fetchStaticAssetNoRedirect(env, target, request);
      if (!isRsc && request.method === "GET") {
        try {
          const seg = decodeURIComponent(url.pathname.split("/").filter(Boolean)[1] || "");
          if (seg && seg !== "placeholder") {
            const row = await env.DB.prepare(
              "SELECT id, title, description, audio_url, published_at FROM lessons WHERE id = ?1 LIMIT 1"
            )
              .bind(seg)
              .first();
            if (row?.title) {
              const lessonPath = `/lessons/${encodeURIComponent(String(row.id))}`;
              const audioLd = {
                "@context": "https://schema.org",
                "@type": "AudioObject",
                name: row.title,
                description:
                  row.description ||
                  `درس ${row.title} للأستاذة فاطمة حجازي — منصة أنزله بعلمه.`,
                contentUrl: row.audio_url || undefined,
                url: `https://www.fatimahijazi.com${lessonPath}`,
                inLanguage: "ar",
                author: {
                  "@type": "Person",
                  name: "الأستاذة فاطمة حجازي",
                  alternateName: ["فاطمة حجازي", "الداعية فاطمة حجازي"],
                },
              };
              return injectSocialMeta(res, row.title, row.description, lessonPath, audioLd);
            }
          }
        } catch {
          // Ignore meta lookup errors and return plain HTML
        }
      }
      return res;
    }

    if (url.pathname.startsWith("/series/")) {
      const isRsc = url.pathname.endsWith(".txt");
      const target = isRsc ? "/series/placeholder.txt" : "/series/placeholder";
      const res = await fetchStaticAssetNoRedirect(env, target, request);
      if (!isRsc && request.method === "GET") {
        try {
          const seg = decodeURIComponent(url.pathname.split("/").filter(Boolean)[1] || "");
          if (seg && seg !== "placeholder") {
            const row = await env.DB.prepare(
              "SELECT id, title, description FROM series WHERE id = ?1 OR slug = ?1 LIMIT 1"
            )
              .bind(seg)
              .first();
            if (row?.title) {
              const seriesPath = `/series/${encodeURIComponent(String(row.id))}`;
              const colLd = {
                "@context": "https://schema.org",
                "@type": "CollectionPage",
                name: `${row.title} — الأستاذة فاطمة حجازي`,
                description:
                  row.description ||
                  `سلسلة دروس ${row.title} للأستاذة فاطمة حجازي — في رحاب القرآن الكريم.`,
                url: `https://www.fatimahijazi.com${seriesPath}`,
                inLanguage: "ar",
              };
              return injectSocialMeta(res, row.title, row.description, seriesPath, colLd);
            }
          }
        } catch {
          // Ignore meta lookup errors and return plain HTML
        }
      }
      return res;
    }

    return assetRes;
}
