import { NextResponse } from "next/server";
import { getSettings, saveSettings } from "@/lib/db";
import { AppSettings } from "@/lib/types";

export async function GET() {
  return NextResponse.json(getSettings());
}

export async function PUT(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  saveSettings(body as Partial<AppSettings>);
  return NextResponse.json(getSettings());
}
