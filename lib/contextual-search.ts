export const MAX_CONTEXT_QUERY_LENGTH = 120;

export const SCENARIOS = [
  "搬宿舍",
  "大一新生",
  "期末考",
  "專題製作",
  "租屋生活",
  "運動健身",
] as const;

// 本地情境關聯規則

const RULES: {
  triggers: string[];
  terms: string[];
}[] = [
  {
    triggers: ["宿舍", "搬家", "租屋", "搬宿", "住宿"],
    terms: [
      "收納箱", "收納盒", "衣架", "電風扇",
      "檯燈", "台燈", "延長線", "桌子",
      "椅子", "電鍋", "床墊",
    ],
  },
  {
    triggers: ["新生", "開學", "大一"],
    terms: [
      "課本", "教科書", "文具", "筆記本",
      "計算機", "書包", "檯燈", "台燈",
      "收納箱",
    ],
  },
  {
    triggers: ["期末", "期中", "考試", "讀書", "複習"],
    terms: [
      "課本", "教科書", "參考書", "筆記",
      "計算機", "文具", "檯燈", "台燈",
    ],
  },
  {
    triggers: ["專題", "寫程式", "報告", "遠距", "剪片"],
    terms: [
      "筆電", "筆記型電腦", "電腦", "滑鼠",
      "鍵盤", "螢幕", "隨身碟", "耳機",
      "網路攝影機",
    ],
  },
  {
    triggers: ["夏天", "好熱", "消暑", "降溫"],
    terms: [
      "電風扇", "風扇", "循環扇", "冷氣", "冰涼墊",
    ],
  },
  {
    triggers: ["運動", "健身", "跑步", "打球"],
    terms: [
      "球鞋", "運動鞋", "球拍", "籃球",
      "瑜珈墊", "瑜伽墊", "啞鈴", "跳繩",
    ],
  },
  {
    triggers: ["筆電", "筆記型電腦", "laptop", "notebook"],
    terms: ["筆電", "筆記型電腦", "laptop", "notebook"],
  },
  {
    triggers: ["耳機", "headphone", "earphone"],
    terms: ["耳機", "headphone", "earphone"],
  },
  {
    triggers: ["檯燈", "台燈"],
    terms: ["檯燈", "台燈"],
  },
  {
    triggers: ["瑜珈", "瑜伽"],
    terms: ["瑜珈", "瑜伽"],
  },
];

function normalize(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .trim();
}

// 排除過於廣泛的關鍵字

const GENERIC = new Set([
  "商品",
  "物品",
  "用品",
  "二手",
  "東西",
  "便宜",
  "推薦",
  "相關商品",
]);

// 清理 AI 回傳的關鍵字

export function cleanKeywords(
  value: unknown,
  limit = 12
): string[] {
  if (!Array.isArray(value)) return [];

  const result = new Set<string>();

  for (const item of value) {
    if (typeof item !== "string") continue;

    const term = normalize(item);

    if (
      term.length < 2 ||
      term.length > 24 ||
      GENERIC.has(term)
    ) {
      continue;
    }

    if (!/^[a-z0-9\u3400-\u9fff +._-]+$/.test(term)) {
      continue;
    }

    result.add(term);

    if (result.size >= limit) break;
  }

  return Array.from(result);
}

// 解析明確的數字價格條件

export function parseSearchQuery(query: string) {
  let text = normalize(query).replace(
    /(\d),(?=\d{3}(?:\D|$))/g,
    "$1"
  );

  let minPrice: number | null = null;
  let maxPrice: number | null = null;

  const number = "(\\d+(?:\\.\\d+)?)";
  const currency =
    "(?:nt\\$|ntd|\\$|新台幣|新臺幣)?\\s*";
  const unit = "\\s*(?:元|塊|ntd)?";

  const setMin = (raw: string) => {
    const n = Number(raw);

    if (Number.isFinite(n)) {
      minPrice =
        minPrice === null
          ? n
          : Math.max(minPrice, n);
    }
  };

  const setMax = (raw: string) => {
    const n = Number(raw);

    if (Number.isFinite(n)) {
      maxPrice =
        maxPrice === null
          ? n
          : Math.min(maxPrice, n);
    }
  };

  // 例如：200～500元

  text = text.replace(
    new RegExp(
      `${currency}${number}${unit}\\s*(?:~|～|至|到|-)\\s*${currency}${number}\\s*(?:元|塊|ntd)`,
      "g"
    ),
    (_, low: string, high: string) => {
      setMin(low);
      setMax(high);
      return " ";
    }
  );

  // 例如：500元以下

  text = text.replace(
    new RegExp(
      `${currency}${number}${unit}\\s*(?:以下|以內|內)`,
      "g"
    ),
    (_, n: string) => {
      setMax(n);
      return " ";
    }
  );

  // 例如：預算500元、不超過500元

  text = text.replace(
    new RegExp(
      `(?:不超過|最多|預算(?:為|是|約)?|上限)\\s*[:：]?\\s*${currency}${number}${unit}`,
      "g"
    ),
    (_, n: string) => {
      setMax(n);
      return " ";
    }
  );

  // 例如：100元以上

  text = text.replace(
    new RegExp(
      `${currency}${number}${unit}\\s*(?:以上|起)`,
      "g"
    ),
    (_, n: string) => {
      setMin(n);
      return " ";
    }
  );

  text = text.replace(
    /^[\s,，。的]+|[\s,，。的]+$/g,
    ""
  );

  text = text
    .replace(
      /^(?:我想要|我想買|我要買|我要|我想|想要|想買|需要|請推薦|幫我找|找)/,
      ""
    )
    .trim();

  if (
    (minPrice !== null || maxPrice !== null) &&
    /^(?:預算|上限|不超過|最多)?$/.test(text)
  ) {
    text = "";
  }

  return {
    text,
    minPrice,
    maxPrice,
  };
}

// 本地關聯關鍵字

export function localKeywords(query: string): string[] {
  const { text } = parseSearchQuery(query);

  const terms = [text];

  for (const rule of RULES) {
    if (
      rule.triggers.some((trigger) =>
        text.includes(trigger)
      )
    ) {
      terms.push(...rule.terms);
    }
  }

  return cleanKeywords(terms, 40);
}

// 商品搜尋資料格式

interface SearchProduct {
  name: string;
  description?: string | null;
  price: number;
  status: string;
  is_approved: boolean;
}

// 混合式關聯搜尋及排序

export function rankContextProducts<
  T extends SearchProduct
>(
  products: T[],
  query: string,
  aiKeywords: string[] = []
): T[] {
  const {
    text,
    minPrice,
    maxPrice,
  } = parseSearchQuery(query);

  const terms = cleanKeywords(
    [
      ...localKeywords(query),
      ...aiKeywords,
    ],
    52
  );

  const budgetOnly =
    !text &&
    (minPrice !== null || maxPrice !== null);

  return products
    .map((product, index) => {
      // 只允許顯示已核准商品

      if (
        product.status !== "approved" ||
        product.is_approved !== true
      ) {
        return null;
      }

      const price = Number(product.price);

      if (!Number.isFinite(price) || price < 0) {
        return null;
      }

      // 價格限制

      if (
        minPrice !== null &&
        price < minPrice
      ) {
        return null;
      }

      if (
        maxPrice !== null &&
        price > maxPrice
      ) {
        return null;
      }

      const name = normalize(product.name);

      const description = normalize(
        product.description || ""
      );

      let score = 0;

      // 完整搜尋文字優先

      if (text && name.includes(text)) {
        score += 100;
      } else if (
        text &&
        description.includes(text)
      ) {
        score += 30;
      }

      // AI 與本地關聯關鍵字加權

      for (const term of terms) {
        if (name.includes(term)) {
          score += 12;
        } else if (description.includes(term)) {
          score += 3;
        }
      }

      return score > 0 || budgetOnly
        ? {
            product,
            score,
            index,
          }
        : null;
    })
    .filter(
      (
        item
      ): item is {
        product: T;
        score: number;
        index: number;
      } => item !== null
    )
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.index - b.index
    )
    .map((item) => item.product);
}
