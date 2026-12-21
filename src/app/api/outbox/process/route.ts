import { NextResponse } from "next/server";
import { isAuthorizedCron } from "../../../../lib/cronAuth";
import { processOutbox } from "../../../../lib/outboxProcessor";

// Vercel Cron calls this with GET and sends CRON_SECRET as a bearer token
export async function GET(request: Request) {
  if (!isAuthorizedCron(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await processOutbox());
}