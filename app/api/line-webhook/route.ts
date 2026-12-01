
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  createHmac,
  createHash,
  randomBytes,
  timingSafeEqual,
} from "crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SITE_URL =
  "https://v0-supabase-form-integration-two.vercel.app";

const LINE_USER_ID_REGEX =
  /^U[0-9a-fA-F]{32}$/;

const LINE_REQUEST_TIMEOUT_MS = 10000;

const ENABLE_NOTIFICATION_ACTION =
  "action=enable_notification";

interface LineEvent {
  type: string;
  source?: {
    type?: string;
    userId?: string;
  };
  message?: {
    type?: string;
    text?: string;
  };
  postback?: {
    data?: string;
  };
  link?: {
    result?: string;
    nonce?: string;
  };
  replyToken?: string;
}

interface LineWebhookBody {
  events?: LineEvent[];
}

type LineMessage = Record<string, unknown>;

// ==========================================
// SHA-256 雜湊
// ==========================================

function hashValue(value: string): string {
  return createHash("sha256")
    .update(value, "utf8")
    .digest("hex");
}

// ==========================================
// 驗證 LINE 官方簽章
// ==========================================

function verifySignature(
  rawBody: Buffer,
  signature: string,
  channelSecret: string
): boolean {
  const expected = createHmac(
    "sha256",
    channelSecret
  )
    .update(rawBody)
    .digest();

  const received = Buffer.from(
    signature,
    "base64"
  );

  return (
    received.length === expected.length &&
    timingSafeEqual(expected, received)
  );
}

// ==========================================
// 共用 LINE API 請求
// ==========================================

async function requestLine(
  endpoint: "reply" | "push",
  payload: Record<string, unknown>,
  accessToken: string
): Promise<boolean> {
  const controller = new AbortController();

  const timer = setTimeout(
    () => controller.abort(),
    LINE_REQUEST_TIMEOUT_MS
  );

  try {
    const response = await fetch(
      `https://api.line.me/v2/bot/message/${endpoint}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        cache: "no-store",
        redirect: "error",
        signal: controller.signal,
      }
    );

    if (!response.ok) {
      console.error(
        `LINE ${endpoint} 失敗：HTTP`,
        response.status
      );

      return false;
    }

    return true;
  } catch {
    console.error(
      `LINE ${endpoint} 請求失敗或逾時`
    );

    return false;
  } finally {
    clearTimeout(timer);
  }
}

// ==========================================
// 回覆 LINE 訊息
// 支援文字及 Flex Message
// ==========================================

async function replyMessages(
  replyToken: string,
  messages: LineMessage[],
  accessToken: string
): Promise<boolean> {
  return requestLine(
    "reply",
    {
      replyToken,
      messages,
    },
    accessToken
  );
}

async function replyLine(
  replyToken: string,
  message: string,
  accessToken: string
): Promise<boolean> {
  return replyMessages(
    replyToken,
    [
      {
        type: "text",
        text: message,
      },
    ],
    accessToken
  );
}

// ==========================================
// 主動發送 LINE 訊息
// ==========================================

async function pushLine(
  messagingUserId: string,
  message: string,
  accessToken: string
): Promise<boolean> {
  return requestLine(
    "push",
    {
      to: messagingUserId,
      messages: [
        {
          type: "text",
          text: message,
        },
      ],
    },
    accessToken
  );
}

// ==========================================
// 啟用通知 Flex Message
// ==========================================

function enableNotificationMessage(): LineMessage {
  return {
    type: "flex",
    altText: "資想聽你說－啟用 LINE 通知",
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#D35400",
        paddingAll: "20px",
        contents: [
          {
            type: "text",
            text: "資想聽你說",
            color: "#FFFFFF",
            weight: "bold",
            size: "xl",
          },
          {
            type: "text",
            text: "南臺二手物平台",
            color: "#FFFFFF",
            size: "sm",
            margin: "sm",
          },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        paddingAll: "20px",
        contents: [
          {
            type: "text",
            text: "啟用 LINE 通知",
            weight: "bold",
            size: "xl",
            color: "#111827",
          },
          {
            type: "text",
            text: "完成帳號綁定後，即可使用以下通知服務：",
            wrap: true,
            size: "sm",
            color: "#6B7280",
          },
          {
            type: "separator",
            margin: "md",
          },
          {
            type: "text",
            text: "✓ 商品審核結果通知",
            size: "sm",
            color: "#374151",
            wrap: true,
          },
          {
            type: "text",
            text: "✓ 買家聯繫商品通知",
            size: "sm",
            color: "#374151",
            wrap: true,
          },
          {
            type: "text",
            text: "✓ 智慧媒合關鍵字通知",
            size: "sm",
            color: "#374151",
            wrap: true,
          },
        ],
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        contents: [
          {
            type: "button",
            style: "primary",
            color: "#D35400",
            action: {
              type: "postback",
              label: "啟用通知",
              data: ENABLE_NOTIFICATION_ACTION,
            },
          },
          {
            type: "button",
            style: "link",
            action: {
              type: "uri",
              label: "前往二手市集",
              uri: `${SITE_URL}/products`,
            },
          },
        ],
      },
    },
  };
}

// ==========================================
// 正式帳號綁定 Flex Message
// ==========================================

function accountBindingMessage(
  link: string
): LineMessage {
  return {
    type: "flex",
    altText: "請完成 LINE 通知帳號綁定",
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#D35400",
        paddingAll: "20px",
        contents: [
          {
            type: "text",
            text: "LINE 通知服務",
            color: "#FFFFFF",
            weight: "bold",
            size: "xl",
          },
          {
            type: "text",
            text: "安全帳號配對",
            color: "#FFFFFF",
            size: "sm",
            margin: "sm",
          },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        paddingAll: "20px",
        contents: [
          {
            type: "text",
            text: "開始帳號綁定",
            weight: "bold",
            size: "xl",
            color: "#111827",
          },
          {
            type: "text",
            text: "請點擊下方按鈕，完成網站帳號與 LINE 官方帳號的安全配對。",
            wrap: true,
            size: "sm",
            color: "#4B5563",
          },
          {
            type: "separator",
            margin: "md",
          },
          {
            type: "text",
            text: "⏰ 配對連結有效時間：10 分鐘",
            wrap: true,
            size: "sm",
            color: "#D97706",
          },
          {
            type: "text",
            text: "🔒 此連結僅供本人使用，請勿分享給其他人。",
            wrap: true,
            size: "sm",
            color: "#6B7280",
          },
        ],
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        contents: [
          {
            type: "button",
            style: "primary",
            color: "#D35400",
            action: {
              type: "uri",
              label: "開始帳號綁定",
              uri: link,
            },
          },
          {
            type: "button",
            style: "link",
            action: {
              type: "postback",
              label: "重新取得綁定連結",
              data: ENABLE_NOTIFICATION_ACTION,
            },
          },
        ],
      },
    },
  };
}

// ==========================================
// 已完成綁定 Flex Message
// ==========================================

function alreadyBoundMessage(): LineMessage {
  return {
    type: "flex",
    altText: "LINE 通知已完成帳號綁定",
    contents: {
      type: "bubble",
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        contents: [
          {
            type: "text",
            text: "✓ 已完成帳號綁定",
            color: "#D35400",
            weight: "bold",
            size: "xl",
            wrap: true,
          },
          {
            type: "text",
            text: "你的 LINE 帳號已完成通知配對，不需要再次綁定。",
            size: "sm",
            color: "#4B5563",
            wrap: true,
          },
        ],
      },
      footer: {
        type: "box",
        layout: "vertical",
        contents: [
          {
            type: "button",
            style: "primary",
            color: "#D35400",
            action: {
              type: "uri",
              label: "返回二手物平台",
              uri: SITE_URL,
            },
          },
        ],
      },
    },
  };
}

// ==========================================
// 新版帳號配對結果
// ==========================================

function accountLinkMessage(
  result: string
): string {
  switch (result) {
    case "success":
      return (
        "🎉 LINE 商品通知啟用成功！\n\n" +
        "你的「資想聽你說」網站帳號" +
        "已經成功連結官方帳號。\n\n" +
        "之後即可使用商品審核、買家聯繫" +
        "及智慧媒合通知服務。🧡"
      );

    case "already_bound":
      return (
        "⚠️ 此 LINE 或網站帳號" +
        "已經完成綁定。"
      );

    default:
      return (
        "⚠️ 配對連結無效、已使用或已過期，" +
        "請重新點擊「啟用通知」。"
      );
  }
}

// ==========================================
// LINE Webhook
// ==========================================

export async function POST(
  req: NextRequest
) {
  const channelSecret =
    process.env.LINE_MESSAGING_CHANNEL_SECRET;

  const accessToken =
    process.env.LINE_MESSAGING_CHANNEL_ACCESS_TOKEN;

  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL;

  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  // ==================================
  // 1. 檢查環境變數
  // ==================================

  if (
    !channelSecret ||
    !accessToken ||
    !supabaseUrl ||
    !serviceKey
  ) {
    console.error(
      "LINE Webhook 缺少環境變數"
    );

    return NextResponse.json(
      { error: "伺服器設定不完整" },
      { status: 500 }
    );
  }

  // ==================================
  // 2. 驗證 LINE 官方簽章
  // ==================================

  const signature =
    req.headers.get("x-line-signature");

  if (!signature) {
    return NextResponse.json(
      { error: "缺少簽章" },
      { status: 401 }
    );
  }

  let rawBody: Buffer;

  try {
    rawBody = Buffer.from(
      await req.arrayBuffer()
    );
  } catch {
    return NextResponse.json(
      { error: "無法讀取請求內容" },
      { status: 400 }
    );
  }

  if (
    !verifySignature(
      rawBody,
      signature,
      channelSecret
    )
  ) {
    return NextResponse.json(
      { error: "簽章驗證失敗" },
      { status: 401 }
    );
  }

  // ==================================
  // 3. 解析 Webhook 事件
  // ==================================

  let body: LineWebhookBody;

  try {
    body = JSON.parse(
      rawBody.toString("utf8")
    );

    if (
      !body ||
      typeof body !== "object" ||
      !Array.isArray(body.events)
    ) {
      throw new Error("Invalid body");
    }
  } catch {
    return NextResponse.json(
      { error: "JSON 格式錯誤" },
      { status: 400 }
    );
  }

  const admin = createClient(
    supabaseUrl,
    serviceKey,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }
  );

  let processingFailed = false;

  for (const event of body.events ?? []) {
    if (
      !event ||
      typeof event !== "object"
    ) {
      continue;
    }

    const messagingUserId =
      event.source?.userId;

    if (
      event.source?.type !== "user" ||
      typeof messagingUserId !== "string" ||
      !LINE_USER_ID_REGEX.test(
        messagingUserId
      )
    ) {
      continue;
    }

    try {
      // ==================================
      // 4. 正式 LINE Account Linking
      // ==================================

      if (event.type === "accountLink") {
        const nonce = event.link?.nonce;

        if (
          event.link?.result !== "ok" ||
          typeof nonce !== "string" ||
          nonce.length === 0 ||
          nonce.length > 255
        ) {
          continue;
        }

        const nonceHash =
          hashValue(nonce);

        const { data, error } =
          await admin.rpc(
            "complete_line_account_link",
            {
              p_nonce_hash: nonceHash,
              p_messaging_user_id:
                messagingUserId,
            }
          );

        if (error) {
          console.error(
            "Account Linking RPC 錯誤：",
            error.code
          );

          throw error;
        }

        const result =
          typeof data === "string"
            ? data
            : "invalid";

        await pushLine(
          messagingUserId,
          accountLinkMessage(result),
          accessToken
        );

        continue;
      }

      // ==================================
      // 5. 確認 Reply Token
      // ==================================

      if (
        typeof event.replyToken !== "string" ||
        !event.replyToken
      ) {
        continue;
      }

      const replyToken = event.replyToken;

      // ==================================
      // 6. 加入好友時顯示啟用通知按鈕
      // ==================================

      if (event.type === "follow") {
        await replyMessages(
          replyToken,
          [enableNotificationMessage()],
          accessToken
        );

        continue;
      }

      // ==================================
      // 7. 解析文字及 Postback 按鈕
      // ==================================

      const isTextMessage =
        event.type === "message" &&
        event.message?.type === "text" &&
        typeof event.message.text === "string";

      const message = isTextMessage
        ? event.message!.text!.trim()
        : "";

      const isEnablePostback =
        event.type === "postback" &&
        event.postback?.data ===
          ENABLE_NOTIFICATION_ACTION;

      const isEnableText =
        message === "啟用通知";

      // ==================================
      // 8. 啟用 LINE 商品通知
      // 支援文字及按鈕
      // ==================================

      if (isEnablePostback || isEnableText) {
        const {
          data: existing,
          error: lookupError,
        } = await admin
          .from("line_notification_bindings")
          .select("line_login_user_id")
          .eq(
            "messaging_user_id",
            messagingUserId
          )
          .maybeSingle();

        if (lookupError) {
          throw lookupError;
        }

        if (existing) {
          await replyMessages(
            replyToken,
            [alreadyBoundMessage()],
            accessToken
          );

          continue;
        }

        // 建立一次性隨機配對票券

        const ticket = randomBytes(32)
          .toString("hex");

        const ticketHash =
          hashValue(ticket);

        const expiresAt = new Date(
          Date.now() + 10 * 60 * 1000
        ).toISOString();

        const { error: insertError } =
          await admin
            .from("line_link_tickets")
            .insert({
              ticket_hash: ticketHash,
              messaging_user_id:
                messagingUserId,
              expires_at: expiresAt,
            });

        if (insertError) {
          console.error(
            "建立配對邀請失敗：",
            insertError.code
          );

          throw insertError;
        }

        const link =
          `${SITE_URL}/line-link?ticket=${ticket}`;

        await replyMessages(
          replyToken,
          [accountBindingMessage(link)],
          accessToken
        );

        continue;
      }

      // ==================================
      // 9. 舊版六位數綁定已停止
      // ==================================

      if (/^[0-9]{6}$/.test(message)) {
        await replyMessages(
          replyToken,
          [
            {
              type: "text",
              text:
                "⚠️ 舊版六位數綁定功能已停止使用。\n\n" +
                "請使用下方的「啟用通知」按鈕，" +
                "取得新版專屬配對連結。",
            },
            enableNotificationMessage(),
          ],
          accessToken
        );

        continue;
      }

      // ==================================
      // 10. 通知服務選單
      // ==================================

      if (
        message === "通知設定" ||
        message === "通知服務" ||
        message === "功能選單" ||
        message === "開始使用"
      ) {
        await replyMessages(
          replyToken,
          [enableNotificationMessage()],
          accessToken
        );

        continue;
      }
    } catch (error) {
      console.error(
        "LINE Webhook 事件處理失敗",
        error instanceof Error
          ? error.name
          : "Unknown error"
      );

      processingFailed = true;
    }
  }

  // ==================================
  // 11. 回傳 Webhook 處理結果
  // ==================================

  if (processingFailed) {
    return NextResponse.json(
      { error: "Webhook 處理失敗" },
      { status: 500 }
    );
  }

  return NextResponse.json({
    success: true,
  });
}
