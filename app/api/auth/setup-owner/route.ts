import { NextResponse } from "next/server";
import {
  getAdminCredentials,
  isOwnerSetupRequired,
  setAdminSessionCookie,
} from "@/lib/auth";
import { setupOwnerAccount } from "@/lib/store";

export async function POST(request: Request) {
  try {
    const needsSetup = await isOwnerSetupRequired();
    if (!needsSetup) {
      return NextResponse.json(
        { error: "تم إعداد كلمة مرور المدير الرئيسي مسبقاً. يرجى تسجيل الدخول." },
        { status: 403 }
      );
    }

    const body = (await request.json()) as {
      email?: string;
      password?: string;
      confirmPassword?: string;
    };
    const email = (body.email || "").trim().toLowerCase();
    const password = body.password || "";
    const confirmPassword = body.confirmPassword || "";
    const expectedOwnerEmail = getAdminCredentials().username.toLowerCase();

    if (email !== expectedOwnerEmail) {
      return NextResponse.json(
        { error: "البريد الإلكتروني لا يطابق بريد المدير الرئيسي المعتمد للموقع" },
        { status: 403 }
      );
    }
    if (password.length < 8) {
      return NextResponse.json(
        { error: "كلمة المرور يجب أن تتكون من 8 خانات على الأقل" },
        { status: 400 }
      );
    }
    if (password !== confirmPassword) {
      return NextResponse.json(
        { error: "تأكيد كلمة المرور غير متطابق" },
        { status: 400 }
      );
    }

    const ownerUser = await setupOwnerAccount({
      email,
      password,
      displayName: "المدير العام (المالك)",
    });

    await setAdminSessionCookie({ id: ownerUser.id, username: ownerUser.username });
    return NextResponse.json({ ok: true, user: ownerUser }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر إعداد كلمة المرور" },
      { status: 400 }
    );
  }
}
