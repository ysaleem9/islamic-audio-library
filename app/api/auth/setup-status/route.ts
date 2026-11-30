import { NextResponse } from "next/server";
import { getAdminCredentials, isOwnerSetupRequired } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const needsOwnerSetup = await isOwnerSetupRequired();
  const { username } = getAdminCredentials();
  return NextResponse.json({
    needsOwnerSetup,
    ownerEmail: needsOwnerSetup ? username : undefined,
  });
}
