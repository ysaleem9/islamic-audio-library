import { NextResponse } from "next/server";
import { authenticateAdminUserDetailed, setAdminSessionCookie } from "@/lib/auth";
import { isValidAdminEmail } from "@/lib/store";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { username?: string; email?: string; password?: string };
    const username = (body.email || body.username || "").trim().toLowerCase();
    const password = body.password || "";

    if (!isValidAdminEmail(username) || !password) {
      return NextResponse.json(
        { error: "يرجى إدخال بريد إلكتروني صالح وكلمة المرور" },
        { status: 400 }
      );
    }

    const authResult = await authenticateAdminUserDetailed(username, password);
    if (!authResult.user) {
      return NextResponse.json(
        { error: authResult.error || "البريد الإلكتروني أو كلمة المرور غير صحيحة" },
        { status: 401 }
      );
    }

    await setAdminSessionCookie({ id: authResult.user.id, username: authResult.user.username });
    return NextResponse.json({ ok: true, user: authResult.user });
  } catch {
    return NextResponse.json({ error: "حدث خطأ أثناء تسجيل الدخول" }, { status: 400 });
  }
}
