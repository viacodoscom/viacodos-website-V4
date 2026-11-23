import { NextResponse } from "../../../../shims/next-server";
import { ADMIN_COOKIE } from "../../../../next-lib/auth";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(ADMIN_COOKIE);
  return res;
}

