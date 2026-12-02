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
  SCENARIOS,
  MAX_CONTEXT_QUERY_LENGTH,
  cleanKeywords,
  localKeywords,
  rankContextProducts,
  parseSearchQuery,
} from "@/lib/contextual-search";

import {
  Search,
  ShoppingBag,
  Flame,
  Loader2,
  RefreshCw,
  Sparkles,
} from "lucide-react";

// ==========================================
// 商品資料格式
// ==========================================

interface Product {
  id: string;
  name: string;
  price: number;
  category: string;
  description?: string | null;
  status: string;
  is_approved: boolean;
  created_at: string | null;
  approved_at?: string | null;
  image_url?: string | string[] | null;
}

// ==========================================
// 公開商品 API 回傳格式
// ==========================================

interface ProductsResponse {
  success: boolean;
  products?: Product[];
  error?: string;
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}

// ==========================================
// 保留原本商品分類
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

// ==========================================
// 商品分頁及圖片載入設定
// ==========================================

const PAGE_LIMIT = 100;
const MAX_PAGES = 1000;
const PRIORITY_IMAGE_COUNT = 1;

// ==========================================
// 情境搜尋結果格式
// ==========================================

type ContextResult = {
  query: string;
  keywords: string[];
  mode: "ai" | "local";
  notice: string;
};

// ==========================================
// 公開市集首頁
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

  const [selectedCategory, setSelectedCategory] =
    useState("all");

  const [refreshVersion, setRefreshVersion] =
    useState(0);

  // ========================================
  // 新增 AI 情境搜尋狀態
  // ========================================

  const [contextResult, setContextResult] =
    useState<ContextResult | null>(null);

  const [aiLoading, setAiLoading] =
    useState(false);

  const [searchNotice, setSearchNotice] =
    useState("");

  const requestVersion = useRef(0);

  const canUseAI = Boolean(
    isAuthenticated &&
    lineUserId &&
    userEmail
      ?.toLowerCase()
      .endsWith("@stust.edu.tw")
  );

  const identityKey = canUseAI
    ? `${lineUserId}:${userEmail}`
    : "guest";

  // 登入狀態改變或離開頁面時
  // 忽略舊的 AI 搜尋回應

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
  // 1. 保留原本公開商品 API
  // ========================================

  useEffect(() => {
    if (liffLoading) return;

    let cancelled = false;

    const controller = new AbortController();

    async function fetchProducts() {
      try {
        setFetching(true);
        setErrorMessage("");

        const allProducts =
          new Map<string, Product>();

        let page = 1;

        // 自動逐頁取得所有公開商品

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

          if (cancelled) return;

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
              result?.error ||
                "商品資料回傳格式不正確。"
            );
          }

          // 確認商品資料及核准狀態

          for (const product of result.products) {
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

            // 只顯示已核准商品

            if (
              product.status !== "approved" ||
              product.is_approved !== true
            ) {
              continue;
            }

            // 使用商品 ID 去除重複資料

            allProducts.set(
              product.id,
              product
            );
          }

          if (!result.pagination.hasNextPage) {
            break;
          }

          page += 1;
        }

        if (!cancelled) {
          setProducts(
            Array.from(allProducts.values())
          );
        }

      } catch (error) {
        if (
          cancelled ||
          controller.signal.aborted
        ) {
          return;
        }

        console.error(
          "載入商品失敗:",
          error
        );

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
  // 2. 更新一般搜尋文字
  // ========================================

  function updateSearch(value: string) {
    requestVersion.current++;

    setSearchQuery(value);
    setContextResult(null);
    setAiLoading(false);
    setSearchNotice("");
  }

  // 返回原本的一般搜尋

  function resetContext() {
    requestVersion.current++;

    setContextResult(null);
    setAiLoading(false);
    setSearchNotice("");
  }

  // ========================================
  // 3. Gemini AI 混合式情境搜尋
  // ========================================

  async function handleContextSearch() {
    const query = searchQuery.trim();

    if (aiLoading || !query) {
      return;
    }

    if (
      query.length > MAX_CONTEXT_QUERY_LENGTH
    ) {
      setSearchNotice(
        "情境搜尋請輸入 120 字以內。"
      );

      return;
    }

    const version = ++requestVersion.current;

    setSearchNotice("");
    setContextResult(null);

    // 未登入者使用本地關聯搜尋

    if (!canUseAI) {
      setContextResult({
        query,
        keywords: [],
        mode: "local",

        notice:
          "目前使用本地關聯搜尋；完成 LINE 與學校信箱驗證後即可使用 AI。",
      });

      return;
    }

    // 已完成校園身分驗證
    // 呼叫 Gemini AI

    setAiLoading(true);

    try {
      const result = await contactRequest(
        "/api/ai-search",
        "POST",
        {
          query,
        }
      );

      // 避免舊的搜尋結果覆蓋新搜尋

      if (version !== requestVersion.current) {
        return;
      }

      const keywords = cleanKeywords(
        result?.keywords
      );

      if (
        !result?.success ||
        !keywords.length
      ) {
        throw new Error(
          "AI 無法辨識搜尋需求"
        );
      }

      setContextResult({
        query,
        keywords,
        mode: "ai",

        notice:
          "已結合 AI 關聯關鍵字與原本商品資料進行排序。",
      });

    } catch (error) {
      if (version !== requestVersion.current) {
        return;
      }

      const limited =
        error instanceof Error &&
        error.message.includes("HTTP 429");

      // AI 發生錯誤時
      // 自動切換為本地關聯搜尋

      setContextResult({
        query,
        keywords: [],
        mode: "local",

        notice: limited
          ? "AI 額度不足或搜尋過於頻繁，已改用本地關聯搜尋。"
          : "AI 暫時無法使用，已改用本地關聯搜尋。",
      });

    } finally {
      if (version === requestVersion.current) {
        setAiLoading(false);
      }
    }
  }

  // ========================================
  // 4. 一般搜尋與 AI 關聯搜尋
  // ========================================

  const filteredProducts = useMemo(() => {
    let result = products;

    // 保留原本商品分類篩選

    if (selectedCategory !== "all") {
      result = result.filter(
        (product) =>
          product.category === selectedCategory
      );
    }

    // AI 或本地情境搜尋模式

    if (contextResult) {
      return rankContextProducts(
        result,
        contextResult.query,
        contextResult.keywords
      );
    }

    // 保留原本一般即時搜尋

    const query =
      searchQuery.trim().toLowerCase();

    if (query) {
      result = result.filter(
        (product) =>
          product.name
            .toLowerCase()
            .includes(query) ||
          (product.description || "")
            .toLowerCase()
            .includes(query)
      );
    }

    return result;

  }, [
    products,
    selectedCategory,
    searchQuery,
    contextResult,
  ]);

  // 顯示 AI 與本地關聯關鍵字

  const shownKeywords = contextResult
    ? cleanKeywords([
        ...contextResult.keywords,
        ...localKeywords(contextResult.query),
      ])
    : [];

  // 顯示搜尋價格限制

  const budget = contextResult
    ? parseSearchQuery(contextResult.query)
    : null;

  // ========================================
  // 5. LINE 資料同步畫面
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
  // 6. 市集首頁 UI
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

      {/* 商品搜尋及分類 */}

      <div className="mx-auto max-w-lg space-y-4 px-4 pt-5">

        {/* 原本商品搜尋欄 */}

        <div className="relative">

          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />

          <Input
            type="search"
            aria-label="搜尋商品或生活需求"
            placeholder="搜尋商品，或輸入生活需求..."
            className="rounded-xl border-slate-200 bg-white py-5 pl-10 pr-4 focus-visible:ring-[#D35400]"
            value={searchQuery}
            onChange={(event) =>
              updateSearch(event.target.value)
            }
          />

        </div>

        {/* 新增：情境式關聯搜尋 */}

        <section className="space-y-2.5 rounded-2xl border border-orange-100 bg-white p-3">

          <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#D35400]">

            <Sparkles className="h-4 w-4" />

            情境式關聯搜尋

          </h2>

          <p className="text-xs leading-relaxed text-slate-500">

            不知道商品名稱？試試輸入生活情境，或選擇下方情境。

          </p>

          {/* 快速情境選項 */}

          <div className="flex flex-wrap gap-1.5">

            {SCENARIOS.map((scenario) => (

              <button
                key={scenario}
                type="button"
                onClick={() =>
                  updateSearch(scenario)
                }
                className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${
                  searchQuery === scenario
                    ? "border-[#D35400] bg-[#D35400] text-white"
                    : "border-orange-100 bg-orange-50/50 text-[#A84913] hover:bg-orange-100"
                }`}
              >

                {scenario}

              </button>

            ))}

          </div>

          {/* AI 情境搜尋按鈕 */}

          <button
            type="button"
            onClick={() => {
              void handleContextSearch();
            }}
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
              ? "AI 正在分析搜尋需求..."
              : canUseAI
                ? "AI 情境關聯搜尋"
                : "情境關聯搜尋"}

          </button>

          {/* AI 使用說明 */}

          <p className="text-[11px] leading-relaxed text-slate-500">

            {canUseAI
              ? "按下 AI 搜尋後，搜尋文字將傳送至 Gemini 分析，請勿輸入個人資料。"
              : "訪客可使用本地關聯搜尋；完成校園身分驗證即可使用 Gemini AI。"}

          </p>

          {/* 搜尋提示訊息 */}

          {searchNotice && (

            <p
              role="alert"
              className="text-xs text-red-600"
            >

              {searchNotice}

            </p>

          )}

          {/* AI 情境分析結果 */}

          {contextResult && (

            <div
              role="status"
              className="space-y-2 rounded-xl bg-[#FFF3E7] p-3"
            >

              <div className="flex items-center justify-between gap-2">

                <p className="text-xs font-bold text-[#A84913]">

                  {contextResult.mode === "ai"
                    ? "AI 關聯搜尋結果"
                    : "本地關聯搜尋結果"}

                </p>

                <button
                  type="button"
                  onClick={resetContext}
                  className="text-xs font-medium text-[#A84913] underline"
                >

                  返回一般搜尋

                </button>

              </div>

              <p className="text-xs leading-relaxed text-[#805638]">

                {contextResult.notice}

              </p>

              {/* 關聯關鍵字 */}

              {shownKeywords.length > 0 && (

                <div className="flex flex-wrap gap-1">

                  {shownKeywords.map((term) => (

                    <span
                      key={term}
                      className="rounded-md bg-white px-2 py-1 text-xs text-[#A84913]"
                    >

                      {term}

                    </span>

                  ))}

                </div>

              )}

              {/* 搜尋價格條件 */}

              {budget &&
                (
                  budget.minPrice !== null ||
                  budget.maxPrice !== null
                ) && (

                <p className="text-xs text-[#805638]">

                  價格條件：

                  {budget.minPrice !== null
                    ? `NT$ ${budget.minPrice} 以上`
                    : ""}

                  {budget.minPrice !== null &&
                   budget.maxPrice !== null
                    ? "、"
                    : ""}

                  {budget.maxPrice !== null
                    ? `NT$ ${budget.maxPrice} 以下`
                    : ""}

                </p>

              )}

            </div>

          )}

        </section>

        {/* 保留原本商品分類按鈕 */}

        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 scrollbar-none">

          {CATEGORIES.map((category) => (

            <button
              type="button"
              key={category.id}
              onClick={() =>
                setSelectedCategory(category.id)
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

            {contextResult
              ? "關聯搜尋結果"
              : "推薦商品"}

          </h2>

          {/* 商品數量 */}

          <span className="text-xs text-slate-400">

            {fetching
              ? "載入中..."
              : `共 ${filteredProducts.length} 件`}

          </span>

        </div>

        {/* 商品載入畫面 */}

        {fetching ? (

          <div className="py-20 text-center">

            <Loader2 className="mx-auto animate-spin text-orange-300" />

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
                setFetching(true);

                setRefreshVersion(
                  (prev) => prev + 1
                );
              }}
              className="mx-auto flex items-center justify-center gap-2 rounded-xl border border-red-100 bg-white px-4 py-2 text-xs font-bold text-[#D35400] transition-colors hover:bg-orange-50"
            >

              <RefreshCw className="h-4 w-4" />

              重新讀取商品

            </button>

          </div>

        ) : filteredProducts.length === 0 ? (

          /* 沒有符合條件的商品 */

          <div className="rounded-xl bg-white p-10 text-center text-sm text-slate-400">

            目前沒有符合條件的商品

          </div>

        ) : (

          /* 保留原本雙欄商品卡片 */

          <div className="grid grid-cols-2 gap-4">

            {filteredProducts.map(
              (product, index) => (

                <ProductCard
                  key={product.id}
                  product={product}
                  priority={
                    index < PRIORITY_IMAGE_COUNT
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
