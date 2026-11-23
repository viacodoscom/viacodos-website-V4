import { NextResponse } from "../../../../shims/next-server";
import { CLIENT_COOKIE } from "../../../../next-lib/auth";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(CLIENT_COOKIE);
  return res;
}

