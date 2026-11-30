import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { getAdminUserById, updateAdminUser, verifyPasswordHash } from "@/lib/store";

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      currentPassword?: string;
      newPassword?: string;
      confirmPassword?: string;
    };
    const currentPassword = body.currentPassword || "";
    const newPassword = body.newPassword || "";
    const confirmPassword = body.confirmPassword || "";

    if (!currentPassword || !newPassword) {
      return NextResponse.json(
        { error: "يرجى إدخال كلمة المرور الحالية والجديدة" },
        { status: 400 }
      );
    }
    if (newPassword.length < 8) {
      return NextResponse.json(
        { error: "كلمة المرور الجديدة يجب أن تكون 8 خانات على الأقل" },
        { status: 400 }
      );
    }
    if (newPassword !== confirmPassword) {
      return NextResponse.json(
        { error: "تأكيد كلمة المرور الجديدة غير متطابق" },
        { status: 400 }
      );
    }

    const record = await getAdminUserById(session.id);
    if (!record) {
      return NextResponse.json(
        { error: "تعذر العثور على سجل الحساب في قاعدة البيانات" },
        { status: 400 }
      );
    }

    if (!verifyPasswordHash(currentPassword, record.passwordHash)) {
      return NextResponse.json(
        { error: "كلمة المرور الحالية غير صحيحة" },
        { status: 400 }
      );
    }

    await updateAdminUser(record.id, { password: newPassword });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر تحديث كلمة المرور" },
      { status: 400 }
    );
  }
}
