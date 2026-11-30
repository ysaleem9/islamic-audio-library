import crypto from "crypto";
import { cookies } from "next/headers";
import {
  ALL_ADMIN_PERMISSIONS,
  type AdminPermission,
  type AdminUser,
} from "./types";
import {
  getAdminUserById,
  getAdminUserByUsername,
  toPublicAdminUser,
  touchAdminActivity,
  verifyPasswordHash,
} from "./store";

const COOKIE_NAME = "islamic_audio_admin_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

function getAuthSecret(): string {
  return process.env.AUTH_SECRET || "local-dev-secret-change-in-production-32chars";
}

export const PRIMARY_OWNER_EMAIL = "abdullah.abusalah@gmail.com";

export function getAdminCredentials() {
  const username = PRIMARY_OWNER_EMAIL;
  const password = "";
  const isDefault = false;
  return { username, password, isDefault };
}

export async function isOwnerSetupRequired(): Promise<boolean> {
  const dbOwner =
    (await getAdminUserById("owner")) || (await getAdminUserByUsername(PRIMARY_OWNER_EMAIL));
  return !(dbOwner && dbOwner.passwordHash);
}

function getOwnerProfile(): AdminUser {
  const { username } = getAdminCredentials();
  return {
    id: "owner",
    username,
    displayName: "المدير العام (المالك)",
    role: "owner",
    permissions: [...ALL_ADMIN_PERMISSIONS],
    isActive: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    lastActiveAt: new Date().toISOString(),
  };
}

function signPayload(payloadB64: string): string {
  return crypto
    .createHmac("sha256", getAuthSecret())
    .update(payloadB64)
    .digest("base64url");
}

export function createSessionToken(user: { id: string; username: string }): string {
  const payload = JSON.stringify({
    uid: user.id,
    u: user.username,
    exp: Date.now() + SESSION_TTL_MS,
  });
  const payloadB64 = Buffer.from(payload, "utf8").toString("base64url");
  const sig = signPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined
): { id: string; username: string } | null {
  if (!token || !token.includes(".")) return null;
  const [payloadB64, sig] = token.split(".");
  if (!payloadB64 || !sig) return null;

  const expectedSig = signPayload(payloadB64);
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const data = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as {
      uid?: string;
      u?: string;
      exp?: number;
    };
    if (!data.u || !data.exp || Date.now() > data.exp) return null;
    return {
      id: data.uid || (data.u === getAdminCredentials().username ? "owner" : data.u),
      username: data.u,
    };
  } catch {
    return null;
  }
}

export async function getAdminSession(): Promise<AdminUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  const parsed = verifySessionToken(token);
  if (!parsed) return null;

  const record =
    (await getAdminUserById(parsed.id)) || (await getAdminUserByUsername(parsed.username));
  if (!record || !record.isActive || !record.passwordHash) return null;
  if (record.role !== "owner" && record.approvalStatus && record.approvalStatus !== "approved") {
    return null;
  }

  // Non-blocking activity timestamp update so concurrent admins show live activity
  void touchAdminActivity(record.id).catch(() => undefined);
  return toPublicAdminUser(record);
}

export function hasAdminPermission(
  session: AdminUser | null,
  permission: AdminPermission
): boolean {
  if (!session || !session.isActive) return false;
  if (session.role === "owner") return true;
  return session.permissions.includes(permission);
}

export async function setAdminSessionCookie(user: {
  id: string;
  username: string;
}): Promise<void> {
  const token = createSessionToken(user);
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export async function clearAdminSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

export async function authenticateAdminUserDetailed(
  username: string,
  password: string
): Promise<{ user?: AdminUser; error?: string }> {
  const cleanUser = username.trim().toLowerCase();
  if (!cleanUser || !password) {
    return { error: "يرجى إدخال البريد الإلكتروني وكلمة المرور" };
  }

  const record = await getAdminUserByUsername(cleanUser);
  if (!record || !record.passwordHash) {
    return { error: "البريد الإلكتروني أو كلمة المرور غير صحيحة" };
  }
  if (!verifyPasswordHash(password, record.passwordHash)) {
    return { error: "البريد الإلكتروني أو كلمة المرور غير صحيحة" };
  }
  if (record.role !== "owner") {
    if (record.approvalStatus === "pending") {
      return {
        error: `حسابك قيد الاعتماد من المدير الرئيسي (${PRIMARY_OWNER_EMAIL}). يرجى الانتظار حتى تتم الموافقة عليه.`,
      };
    }
    if (record.approvalStatus === "rejected") {
      return { error: "تم رفض طلب انضمام هذا الحساب من قبل المدير الرئيسي." };
    }
  }
  if (!record.isActive) {
    return { error: "هذا الحساب موقوف حالياً من قبل المدير الرئيسي." };
  }

  await touchAdminActivity(record.id);
  return { user: toPublicAdminUser(record) };
}

export async function authenticateAdminUser(
  username: string,
  password: string
): Promise<AdminUser | null> {
  const result = await authenticateAdminUserDetailed(username, password);
  return result.user || null;
}
