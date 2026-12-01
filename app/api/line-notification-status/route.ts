import { NextRequest, NextResponse } from "next/server";
import { verifiedIdentity } from "@/lib/contact-auth";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
function json(data: object, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
export async function GET(req: NextRequest) {
  try {
    const { admin, lineUserId, email } = await verifiedIdentity(req);
    const { data, error } = await admin.from("line_notification_bindings")
      .select("verified_email, messaging_user_id").eq("line_login_user_id", lineUserId).maybeSingle();
    if (error) return json({ success: false, error: "無法確認通知綁定狀態" }, 503);
    const enabled = Boolean(data && /^U[0-9a-f]{32}$/i.test(data.messaging_user_id || "") && data.verified_email?.trim().toLowerCase() === email.trim().toLowerCase());
    if (enabled) return json({ success: true, enabled: true });
    const token = process.env.LINE_MESSAGING_CHANNEL_ACCESS_TOKEN;
    if (!token) return json({ success: false, error: "通知服務尚未設定" }, 503);
    const response = await fetch("https://api.line.me/v2/bot/info", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!response.ok) { console.error("[LINE bot info] HTTP", response.status); return json({ success: false, error: "暫時無法取得官方帳號資訊" }, 502); }
    const info = await response.json();
    if (typeof info.basicId !== "string" || !/^@[a-zA-Z0-9._-]+$/.test(info.basicId)) return json({ success: false, error: "官方帳號資訊不正確" }, 502);
    return json({ success: true, enabled: false, enableUrl: `https://line.me/R/oaMessage/${encodeURIComponent(info.basicId)}/?${encodeURIComponent("啟用通知")}` });
  } catch (e) {
    const message = e instanceof Error ? e.message : "無法確認通知狀態";
    console.error("[Notification status]", message);
    const status = /伺服器設定|服務回應異常/.test(message) ? 500 : /無法連線/.test(message) ? 503 : /登入|憑證|驗證|身分/.test(message) ? 401 : 500;
    return json({ success: false, error: status === 401 ? message : "暫時無法確認通知狀態" }, status);
  }
}
