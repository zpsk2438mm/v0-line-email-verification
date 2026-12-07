"use client";

export const dynamic = "force-dynamic";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useLiff } from "@/components/liff-provider";
import { Navigation } from "@/components/navigation";
import { ProductCard } from "@/components/product-card";
import { Input } from "@/components/ui/input";
import { contactRequest } from "@/lib/contact-client";

import {
  Search,
  ShoppingBag,
  Flame,
  Loader2,
  RefreshCw,
  Sparkles,
} from "lucide-react";

import {
  SCENARIOS,
  MAX_CONTEXT_QUERY_LENGTH,
  MAX_PRICE,
  cleanKeywords,
  localKeywords,
  parseSearchQuery,
  rankContextProducts,
  isPublicProduct,
  type SearchProduct,
} from "@/lib/contextual-search";

// ==========================================
// 商品資料格式
// ==========================================

interface Product extends SearchProduct {
  category: string;
  created_at: string | null;
  approved_at?: string | null;
  image_url?: string | string[] | null;
}

interface ProductsResponse {
  success: boolean;
  products?: Product[];
  error?: string;

  pagination?: {
    hasNextPage: boolean;
  };
}

// ==========================================
// AI 搜尋結果格式
// ==========================================

interface ContextResult {
  query: string;
  mode: "ai" | "local";
  products: Product[] | null;
  intent: string;
  keywords: string[];
  minPrice: number | null;
  maxPrice: number | null;
  notice: string;
}

// ==========================================
// 保留原本11種商品分類
// ==========================================

const CATEGORIES = [
  { id: "all", label: "✨ 全部" },
  { id: "electronics", label: "📱 電子產品" },
  { id: "books", label: "📚 書籍教材" },
  { id: "tools_stationery", label: "✏️ 文具/專業工具" },
  { id: "dorm_supplies", label: "🏠 租屋收納/雜貨" },
  { id: "hobbies", label: "🎮 遊戲/娛樂" },
  { id: "cosmetics", label: "💄 化妝品/美妝" },
  { id: "food", label: "🍕 食物/零食" },
  { id: "clothing", label: "👕 服飾配件" },
  { id: "furniture", label: "🛋️ 家具家電" },
  { id: "sports", label: "🏀 運動用品" },
  { id: "other", label: "🔍 其他" },
];

const PAGE_LIMIT = 100;
const MAX_PAGES = 1000;
const PRIORITY_IMAGE_COUNT = 1;

// ==========================================
// 價格格式驗證
// ==========================================

function validPrice(
  value: unknown
): value is number | null {
  return (
    value === null ||
    (
      typeof value === "number" &&
      Number.isInteger(value) &&
      value >= -1 &&
      value <= MAX_PRICE + 1
    )
  );
}

// ==========================================
// 新增：訪客 AI 搜尋
// 不需要登入憑證
// ==========================================

async function guestSearch(
  query: string
) {

  const response = await fetch(
    "/api/ai-search",
    {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },

      body: JSON.stringify({
        query,
      }),

      cache: "no-store",

      signal: AbortSignal.timeout(
        55000
      ),
    }
  );

  const result = await response
    .json()
    .catch(() => null);

  if (!response.ok) {

    const message =
      typeof result?.error === "string"
        ? result.error
        : "AI搜尋暫時無法使用";

    throw new Error(
      `${message}（HTTP ${response.status}）`
    );
  }

  return result;
}

// ==========================================
// 市集首頁
// ==========================================

export default function ExploreProductsPage() {

  const {
    isLoading: liffLoading,
    isAuthenticated,
    lineUserId,
    userEmail,
  } = useLiff();

  const [products, setProducts] =
    useState<Product[]>([]);

  const [fetching, setFetching] =
    useState(true);

  const [errorMessage, setErrorMessage] =
    useState("");

  const [searchQuery, setSearchQuery] =
    useState("");

  const [
    selectedCategory,
    setSelectedCategory,
  ] = useState("all");

  const [
    refreshVersion,
    setRefreshVersion,
  ] = useState(0);

  // ========================================
  // AI 動態語意搜尋狀態
  // ========================================

  const [
    contextResult,
    setContextResult,
  ] = useState<ContextResult | null>(
    null
  );

  const [
    aiLoading,
    setAiLoading,
  ] = useState(false);

  const [
    searchNotice,
    setSearchNotice,
  ] = useState("");

  const requestVersion = useRef(0);

  // ========================================
  // 區分訪客及會員
  // 不再限制訪客使用 AI
  // ========================================

  const isVerifiedMember = Boolean(
    isAuthenticated &&
    lineUserId &&
    userEmail
      ?.toLowerCase()
      .endsWith("@stust.edu.tw")
  );

  const identityKey =
    isVerifiedMember
      ? `${lineUserId}:${userEmail}`
      : "guest";

  // 避免舊搜尋結果覆蓋新搜尋

  useEffect(() => {

    requestVersion.current++;

    setContextResult(null);
    setAiLoading(false);
    setSearchNotice("");

    return () => {
      requestVersion.current++;
    };

  }, [identityKey]);

  // ========================================
  // 1. 保留原本公開商品分頁讀取
  // ========================================

  useEffect(() => {

    if (liffLoading) return;

    let cancelled = false;

    const controller =
      new AbortController();

    async function fetchProducts() {

      try {

        setFetching(true);
        setErrorMessage("");

        const allProducts =
          new Map<string, Product>();

        let page = 1;

        while (true) {

          if (cancelled) return;

          if (page > MAX_PAGES) {

            throw new Error(
              "商品數量超過目前查詢上限。"
            );
          }

          const response = await fetch(
            `/api/products?page=${page}&limit=${PAGE_LIMIT}`,
            {
              method: "GET",
              cache: "no-store",

              headers: {
                Accept: "application/json",
              },

              signal: controller.signal,
            }
          );

          const result: ProductsResponse | null =
            await response
              .json()
              .catch(() => null);

          if (cancelled) return;

          if (!response.ok) {

            throw new Error(
              result?.error ||
                `商品載入失敗（HTTP ${response.status}）`
            );
          }

          if (
            !result?.success ||
            !Array.isArray(result.products) ||
            typeof result.pagination?.hasNextPage !==
              "boolean"
          ) {

            throw new Error(
              "商品資料回傳格式不正確。"
            );
          }

          for (
            const product of result.products
          ) {

            if (
              !product ||
              typeof product.id !== "string" ||
              !product.id ||
              typeof product.name !== "string"
            ) {

              throw new Error(
                "商品資料格式不正確。"
              );
            }

            if (isPublicProduct(product)) {

              allProducts.set(
                product.id,
                product
              );
            }
          }

          if (
            !result.pagination.hasNextPage
          ) {
            break;
          }

          page++;
        }

        if (!cancelled) {

          setProducts([
            ...allProducts.values(),
          ]);
        }

      } catch (error) {

        if (
          cancelled ||
          controller.signal.aborted
        ) {
          return;
        }

        setProducts([]);

        setErrorMessage(
          error instanceof Error
            ? error.message
            : "商品載入失敗，請重新整理頁面。"
        );

      } finally {

        if (!cancelled) {
          setFetching(false);
        }
      }
    }

    void fetchProducts();

    return () => {

      cancelled = true;
      controller.abort();
    };

  }, [
    liffLoading,
    refreshVersion,
  ]);

  // ========================================
  // 2. 返回一般搜尋
  // ========================================

  function resetContext() {

    requestVersion.current++;

    setContextResult(null);
    setAiLoading(false);
    setSearchNotice("");
  }

  function updateSearch(
    value: string
  ) {

    resetContext();
    setSearchQuery(value);
  }

  // ========================================
  // 3. 本地備援搜尋
  // ========================================

  function localResult(
    query: string,
    notice: string
  ): ContextResult {

    const budget =
      parseSearchQuery(query);

    return {
      query,
      mode: "local",
      products: null,
      intent: "",

      keywords:
        localKeywords(query).slice(0, 12),

      minPrice: budget.minPrice,
      maxPrice: budget.maxPrice,
      notice,
    };
  }

  // ========================================
  // 4. Gemini 動態語意搜尋 2.1
  // 訪客及會員皆可使用
  // ========================================

  async function handleContextSearch(
    value = searchQuery
  ) {

    const query = value.trim();

    if (
      !query ||
      aiLoading ||
      fetching ||
      errorMessage
    ) {
      return;
    }

    if (
      query.length >
      MAX_CONTEXT_QUERY_LENGTH
    ) {

      setSearchNotice(
        "情境搜尋請輸入120字以內。"
      );

      return;
    }

    const version =
      ++requestVersion.current;

    setSearchQuery(value);
    setContextResult(null);
    setSearchNotice("");
    setAiLoading(true);

    try {

      // ====================================
      // 會員使用原本安全身分驗證 API
      // 訪客使用公開 AI 搜尋 API
      // ====================================

      const result =
        isVerifiedMember

          ? await contactRequest(
              "/api/ai-search",
              "POST",
              { query }
            )

          : await guestSearch(
              query
            );

      if (
        version !== requestVersion.current
      ) {
        return;
      }

      // 驗證後端回傳資料

      if (
        !result?.success ||
        !["ai", "local"].includes(
          result.mode
        ) ||
        !Array.isArray(result.products) ||
        !result.products.every(
          (p: Product) =>
            p &&
            typeof p.id === "string" &&
            typeof p.name === "string" &&
            isPublicProduct(p)
        ) ||
        typeof result.intent !== "string" ||
        !validPrice(result.minPrice) ||
        !validPrice(result.maxPrice)
      ) {

        throw new Error(
          "AI回傳格式異常"
        );
      }

      setContextResult({
        query,
        mode: result.mode,
        products: result.products,
        intent: result.intent,

        keywords: cleanKeywords(
          result.keywords
        ),

        minPrice: result.minPrice,
        maxPrice: result.maxPrice,

        notice:
          result.mode === "ai"

            ? "已依市集實際商品內容進行AI語意分析。"

            : "目前沒有可供分析的商品。",
      });

    } catch (error) {

      if (
        version !== requestVersion.current
      ) {
        return;
      }

      const message =
        error instanceof Error
          ? error.message
          : "";

      let reason =
        "AI暫時無法使用";

      if (
        message.includes("HTTP 429")
      ) {

        if (
          message.includes("訪客每小時")
        ) {

          reason =
            "訪客每小時5次AI搜尋額度已用完，可稍後再試或完成校園身分驗證";

        } else if (
          message.includes("全站AI搜尋額度")
        ) {

          reason =
            "全站AI搜尋額度暫時用完";

        } else if (
          message.includes("至少5秒")
        ) {

          reason =
            "搜尋過於頻繁，請間隔至少5秒";

        } else {

          reason =
            "AI額度不足或搜尋過於頻繁";
        }

      } else if (
        message.includes("HTTP 401")
      ) {

        reason =
          "校園身分驗證未通過";

      } else if (
        message.includes("HTTP 422")
      ) {

        reason =
          "商品超過AI單次分析上限，請縮小預算範圍";
      }

      // AI 失敗時自動切換本地搜尋

      setContextResult(
        localResult(
          query,
          `${reason}，已切換本地關聯搜尋。複雜條件可能無法完整辨識。`
        )
      );

    } finally {

      if (
        version === requestVersion.current
      ) {

        setAiLoading(false);
      }
    }
  }

  // ========================================
  // 5. 一般搜尋及 AI 語意搜尋
  // ========================================

  const filteredProducts = useMemo(() => {

    const available = products.filter(
      p =>
        isPublicProduct(p) &&
        (
          selectedCategory === "all" ||
          p.category === selectedCategory
        )
    );

    if (contextResult) {

      // AI 回傳真實公開商品

      if (
        contextResult.products !== null
      ) {

        return contextResult.products
          .flatMap(p => {

            if (
              !isPublicProduct(p) ||
              (
                selectedCategory !== "all" &&
                p.category !== selectedCategory
              )
            ) {
              return [];
            }

            const price =
              Number(p.price);

            if (
              !Number.isFinite(price) ||
              price < 0 ||
              (
                contextResult.minPrice !== null &&
                price < contextResult.minPrice
              ) ||
              (
                contextResult.maxPrice !== null &&
                price > contextResult.maxPrice
              )
            ) {
              return [];
            }

            return [p];
          });
      }

      // 本地備援搜尋

      return rankContextProducts(
        available,
        contextResult.query
      );
    }

    // 保留原本即時關鍵字搜尋

    const query =
      searchQuery
        .trim()
        .toLowerCase();

    return query

      ? available.filter(
          p =>
            p.name
              .toLowerCase()
              .includes(query) ||

            (p.description || "")
              .toLowerCase()
              .includes(query)
        )

      : available;

  }, [
    products,
    selectedCategory,
    searchQuery,
    contextResult,
  ]);

  // ========================================
  // 6. LINE 資料同步
  // ========================================

  if (liffLoading) {

    return (

      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#FDFBF7]">

        <Loader2 className="h-8 w-8 animate-spin text-[#D35400]" />

        <p className="text-sm text-slate-500">

          正在安全同步您的 LINE 個人資料...

        </p>

      </div>
    );
  }

  // ========================================
  // 7. 市集首頁介面
  // ========================================

  return (

    <main className="min-h-screen bg-[#FDFBF7] pb-20">

      {/* 頂部導覽列 */}

      <header className="sticky top-0 z-20 flex items-center gap-3 border-b bg-white px-4 py-4 shadow-sm">

        <Navigation />

        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#D35400] shadow-md">

          <ShoppingBag className="h-5 w-5 text-white" />

        </div>

        <h1 className="text-lg font-bold text-slate-800">

          市集首頁

        </h1>

      </header>

      <div className="mx-auto max-w-lg space-y-4 px-4 pt-5">

        {/* 商品搜尋欄 */}

        <form
          onSubmit={e => {

            e.preventDefault();

            void handleContextSearch();
          }}
          className="space-y-3"
        >

          <div className="relative">

            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />

            <Input
              type="search"
              aria-label="搜尋商品或生活需求"
              placeholder="搜尋商品，或輸入生活需求..."
              className="rounded-xl border-slate-200 bg-white py-5 pl-10 pr-4 focus-visible:ring-[#D35400]"
              value={searchQuery}
              onChange={e =>
                updateSearch(
                  e.target.value
                )
              }
            />

          </div>

          {/* AI 情境式關聯搜尋 */}

          <section className="space-y-2.5 rounded-2xl border border-orange-100 bg-white p-3">

            <div className="flex flex-wrap items-center justify-between gap-2">

              <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#D35400]">

                <Sparkles className="h-4 w-4" />

                情境式關聯搜尋

              </h2>

              <span className="rounded-full bg-[#FFF3E7] px-2.5 py-1 text-[10px] font-medium text-[#A84913]">

                {isVerifiedMember
                  ? "會員 AI"
                  : "訪客 AI"}

              </span>

            </div>

            <p className="text-xs text-slate-500">

              直接輸入你的需求，例如「我手機快沒電了」。

            </p>

            {/* 快速生活情境 */}

            <div className="flex flex-wrap gap-1.5">

              {SCENARIOS.map(scenario => (

                <button
                  key={scenario}
                  type="button"
                  disabled={
                    aiLoading ||
                    fetching ||
                    Boolean(errorMessage)
                  }
                  onClick={() => {

                    void handleContextSearch(
                      scenario
                    );
                  }}
                  className={`rounded-full border px-3 py-1.5 text-xs disabled:opacity-50 ${
                    searchQuery === scenario

                      ? "border-[#D35400] bg-[#D35400] text-white"

                      : "border-orange-100 bg-orange-50/50 text-[#A84913]"
                  }`}
                >

                  {scenario}

                </button>

              ))}

            </div>

            {/* 訪客與會員共用 AI 搜尋按鈕 */}

            <button
              type="submit"
              disabled={
                !searchQuery.trim() ||
                aiLoading ||
                fetching ||
                Boolean(errorMessage)
              }
              className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#D35400] text-sm font-semibold text-white hover:bg-[#B84900] disabled:opacity-50"
            >

              {aiLoading ? (

                <Loader2 className="h-4 w-4 animate-spin" />

              ) : (

                <Sparkles className="h-4 w-4" />

              )}

              {aiLoading

                ? "AI正在分析實際商品..."

                : "AI 智慧情境搜尋"}

            </button>

            {/* AI 搜尋額度說明 */}

            <p className="text-[11px] leading-relaxed text-slate-500">

              {isVerifiedMember

                ? "會員每分鐘可使用6次AI搜尋。"

                : "免登入即可使用AI搜尋，每個網路IP每小時最多5次。"}

            </p>

            <p className="text-[10px] leading-relaxed text-slate-400">

              搜尋文字及部分公開商品資訊將傳送至Gemini分析，請勿輸入個人資料。

            </p>

            {/* 搜尋提示 */}

            {searchNotice && (

              <p
                role="alert"
                className="text-xs text-red-600"
              >

                {searchNotice}

              </p>

            )}

            {/* AI 需求分析結果 */}

            {contextResult && (

              <div
                role="status"
                className="space-y-2 rounded-xl bg-[#FFF3E7] p-3"
              >

                <div className="flex items-center justify-between gap-2">

                  <p className="text-xs font-bold text-[#A84913]">

                    {contextResult.mode === "ai"

                      ? "AI 需求分析"

                      : "本地關聯搜尋"}

                  </p>

                  <button
                    type="button"
                    onClick={resetContext}
                    className="text-xs text-[#A84913] underline"
                  >

                    返回一般搜尋

                  </button>

                </div>

                {/* AI 理解的需求 */}

                {contextResult.intent && (

                  <p className="break-words text-sm font-medium text-[#805638]">

                    {contextResult.intent}

                  </p>

                )}

                <p className="text-xs leading-relaxed text-[#805638]">

                  {contextResult.notice}

                </p>

                {/* AI 關聯關鍵字 */}

                {contextResult.keywords.length > 0 && (

                  <div className="flex flex-wrap gap-1">

                    {contextResult.keywords.map(term => (

                      <span
                        key={term}
                        className="rounded-md bg-white px-2 py-1 text-xs text-[#A84913]"
                      >

                        {term}

                      </span>

                    ))}

                  </div>

                )}

                {/* 價格條件 */}

                {(
                  contextResult.minPrice !== null ||
                  contextResult.maxPrice !== null
                ) && (

                  <p className="text-xs text-[#805638]">

                    價格條件：

                    {contextResult.minPrice !== null &&
                      `NT$ ${contextResult.minPrice} 以上`}

                    {contextResult.minPrice !== null &&
                      contextResult.maxPrice !== null &&
                      "、"}

                    {contextResult.maxPrice !== null &&
                      `NT$ ${contextResult.maxPrice} 以下`}

                  </p>

                )}

                {/* 分類限制提醒 */}

                {selectedCategory !== "all" && (

                  <button
                    type="button"
                    onClick={() =>
                      setSelectedCategory(
                        "all"
                      )
                    }
                    className="text-xs text-[#A84913] underline"
                  >

                    目前有分類限制，查看全部分類

                  </button>

                )}

              </div>

            )}

          </section>

        </form>

        {/* 保留原本商品分類 */}

        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 scrollbar-none">

          {CATEGORIES.map(category => (

            <button
              key={category.id}
              type="button"
              onClick={() =>
                setSelectedCategory(
                  category.id
                )
              }
              className={`h-9 shrink-0 rounded-full px-4 text-xs font-medium transition-all ${
                selectedCategory === category.id

                  ? "bg-[#D35400] text-white shadow-md"

                  : "border bg-white text-slate-600"
              }`}
            >

              {category.label}

            </button>

          ))}

        </div>

      </div>

      {/* 商品搜尋結果 */}

      <div className="mx-auto mt-4 max-w-lg px-4">

        <div className="mb-4 flex items-center justify-between">

          <h2 className="flex items-center gap-1 text-sm font-bold text-slate-700">

            <Flame className="h-4 w-4 fill-[#D35400] text-[#D35400]" />

            {contextResult || aiLoading

              ? "關聯搜尋結果"

              : "推薦商品"}

          </h2>

          <span className="text-xs text-slate-400">

            {fetching || aiLoading

              ? "載入中..."

              : `共 ${filteredProducts.length} 件`}

          </span>

        </div>

        {/* 商品載入及 AI 分析 */}

        {fetching || aiLoading ? (

          <div className="py-20 text-center">

            <Loader2 className="mx-auto animate-spin text-orange-300" />

            {aiLoading && (

              <p className="mt-3 text-xs text-slate-500">

                正在比對市集現有商品，請稍候...

              </p>

            )}

          </div>

        ) : errorMessage ? (

          /* 商品讀取失敗 */

          <div className="space-y-3 rounded-xl bg-red-50 p-5 text-center text-sm text-red-600">

            <p role="alert">

              {errorMessage}

            </p>

            <button
              type="button"
              onClick={() => {

                resetContext();

                setFetching(true);

                setRefreshVersion(
                  prev => prev + 1
                );
              }}
              className="mx-auto flex items-center justify-center gap-2 rounded-xl border border-red-100 bg-white px-4 py-2 text-xs font-bold text-[#D35400]"
            >

              <RefreshCw className="h-4 w-4" />

              重新讀取商品

            </button>

          </div>

        ) : filteredProducts.length === 0 ? (

          /* 沒有符合需求的商品 */

          <div className="space-y-2 rounded-xl bg-white p-10 text-center text-sm text-slate-400">

            <p>

              {contextResult?.mode === "local" &&
                contextResult.products === null

                ? "本地搜尋未找到符合條件的商品"

                : "目前沒有符合條件的商品"}

            </p>

            {contextResult && (

              <p className="text-xs">

                可調整預算、搜尋需求或商品分類後再試。

              </p>

            )}

          </div>

        ) : (

          /* 保留雙欄商品卡片及收藏功能 */

          <div className="grid grid-cols-2 gap-4">

            {filteredProducts.map(
              (product, index) => (

                <ProductCard
                  key={product.id}
                  product={product}
                  priority={
                    index <
                    PRIORITY_IMAGE_COUNT
                  }
                />

              )
            )}

          </div>

        )}

      </div>

    </main>
  );
}
