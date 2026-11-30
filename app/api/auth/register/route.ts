import { NextResponse } from "next/server";
import { PRIMARY_OWNER_EMAIL } from "@/lib/auth";
import { isValidAdminEmail, registerSubAdmin } from "@/lib/store";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      email?: string;
      displayName?: string;
      password?: string;
      confirmPassword?: string;
    };
    const email = (body.email || "").trim().toLowerCase();
    const displayName = (body.displayName || "").trim();
    const password = body.password || "";
    const confirmPassword = body.confirmPassword || "";

    if (!displayName || displayName.length < 2) {
      return NextResponse.json({ error: "يرجى إدخال الاسم الكامل" }, { status: 400 });
    }
    if (!isValidAdminEmail(email)) {
      return NextResponse.json({ error: "يرجى إدخال بريد إلكتروني صالح" }, { status: 400 });
    }
    if (email === PRIMARY_OWNER_EMAIL.toLowerCase()) {
      return NextResponse.json(
        { error: "هذا البريد مخصص للمدير الرئيسي للموقع" },
        { status: 400 }
      );
    }
    if (password.length < 8) {
      return NextResponse.json(
        { error: "كلمة المرور يجب أن تتكون من 8 خانات على الأقل" },
        { status: 400 }
      );
    }
    if (password !== confirmPassword) {
      return NextResponse.json({ error: "تأكيد كلمة المرور غير متطابق" }, { status: 400 });
    }

    const created = await registerSubAdmin({ email, displayName, password });
    return NextResponse.json(
      {
        ok: true,
        user: created,
        message:
          "تم تسجيل طلبك بنجاح وحالتك الآن «قيد الاعتماد». سيتمكن حسابك من الدخول فور موافقة المدير الرئيسي.",
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر إرسال طلب التسجيل" },
      { status: 400 }
    );
  }
}
