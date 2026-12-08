import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { deleteNotification, updateNotification } from "@/lib/store";

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  }
  try {
    const { id } = await context.params;
    const body = await request.json();
    const type = body.type === "faith_meeting" ? "faith_meeting" : "announcement";

    if (type === "announcement" && !String(body.message || "").trim()) {
      return NextResponse.json({ error: "يرجى كتابة نص الإعلان" }, { status: 400 });
    }
    if (type === "faith_meeting") {
      if (!String(body.title || "").trim()) {
        return NextResponse.json({ error: "يرجى إدخال عنوان اللقاء الإيماني" }, { status: 400 });
      }
      if (!String(body.meetingDate || "").trim() || !String(body.meetingTime || "").trim()) {
        return NextResponse.json({ error: "يرجى تحديد تاريخ ووقت اللقاء" }, { status: 400 });
      }
    }

    const updated = await updateNotification(id, {
      type,
      title: body.title,
      message: body.message,
      meetingDate: body.meetingDate,
      meetingTime: body.meetingTime,
      zoomUrl: body.zoomUrl,
      durationDays: Number(body.durationDays || 7),
      saveDefaultDays: Boolean(body.saveDefaultDays),
    });

    if (!updated) {
      return NextResponse.json({ error: "الإشعار غير موجود" }, { status: 404 });
    }
    return NextResponse.json(updated);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر تعديل الإشعار" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  }
  try {
    const { id } = await context.params;
    await deleteNotification(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر حذف الإشعار" },
      { status: 500 }
    );
  }
}
