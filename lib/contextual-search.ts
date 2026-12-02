export const MAX_CONTEXT_QUERY_LENGTH = 120;
export const MAX_PRICE = 2147483647;

export const SCENARIOS = [
  "搬宿舍",
  "大一新生",
  "期末考",
  "專題製作",
  "租屋生活",
  "運動健身",
] as const;

export function normalize(value: string) {
  return value.normalize("NFKC").toLowerCase().trim()
    .replace(/厠/g, "廁")
    .replace(/筆店/g, "筆電")
    .replace(/台燈/g, "檯燈")
    .replace(/瑜珈/g, "瑜伽");
}

export function cleanKeywords(
  value: unknown,
  limit = 12
): string[] {
  if (!Array.isArray(value)) return [];

  const terms = new Set<string>();

  for (const item of value) {
    if (typeof item !== "string") continue;

    const term = normalize(item);

    if (
      term.length < 2 ||
      term.length > 24 ||
      !/^[a-z0-9\u3400-\u9fff +._-]+$/.test(term) ||
      /^(商品|物品|用品|二手|東西|推薦|便宜)$/.test(term)
    ) continue;

    terms.add(term);

    if (terms.size >= limit) break;
  }

  return [...terms];
}

// 數字及常見中文金額

function amount(raw: string): number | null {
  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    const n = Number(raw);

    return Number.isFinite(n) && n <= MAX_PRICE
      ? n
      : null;
  }

  const digits = "零一二三四五六七八九";

  const text = raw
    .replace(/兩/g, "二")
    .replace(/〇/g, "零");

  if (![...text].some(c => "十百千萬".includes(c))) {
    const n = Number(
      [...text].map(c => digits.indexOf(c)).join("")
    );

    return Number.isSafeInteger(n) &&
      n >= 0 &&
      n <= MAX_PRICE
      ? n
      : null;
  }

  // 三百五等口語金額交由AI判斷

  if (/[百千萬][一二三四五六七八九]$/.test(text)) {
    return null;
  }

  let total = 0;
  let section = 0;
  let digit = 0;

  const units: Record<string, number> = {
    十: 10,
    百: 100,
    千: 1000,
  };

  for (const c of text) {
    if (digits.includes(c)) {
      digit = digits.indexOf(c);
    } else if (c === "萬") {
      total += (section + digit || 1) * 10000;
      section = 0;
      digit = 0;
    } else if (units[c]) {
      section += (digit || 1) * units[c];
      digit = 0;
    } else {
      return null;
    }
  }

  const n = total + section + digit;

  return n <= MAX_PRICE ? n : null;
}

// 自然語言預算解析

export function parseSearchQuery(query: string) {
  let text = normalize(query).replace(
    /(\d),(?=\d{3}(?:\D|$))/g,
    "$1"
  );

  let minPrice: number | null = null;
  let maxPrice: number | null = null;

  const cheapest =
    /便宜|最低價|最便宜|由低到高|價格低到高/.test(text);

  const num =
    "(\\d+(?:\\.\\d+)?|[零〇一二兩三四五六七八九十百千萬]+)";

  const currency =
    "(?:nt\\$|ntd|\\$|新台幣|新臺幣)?\\s*";

  const unit =
    "\\s*(?:元|塊錢|塊|ntd)?";

  const lower = (n: number) => {
    minPrice = Math.max(
      minPrice ?? 0,
      Math.ceil(n)
    );
  };

  const upper = (n: number) => {
    maxPrice = Math.min(
      maxPrice ?? MAX_PRICE,
      Math.floor(n)
    );
  };

  // 200～500元

  text = text.replace(
    new RegExp(
      `${currency}${num}${unit}\\s*(?:~|至|到|-)\\s*${currency}${num}\\s*(?:元|塊錢|塊|ntd)`,
      "g"
    ),
    (match, a: string, b: string) => {
      const lo = amount(a);
      const hi = amount(b);

      if (lo === null || hi === null) return match;

      lower(lo);
      upper(hi);

      return " ";
    }
  );

  // 500元以下、五百塊以內

  text = text.replace(
    new RegExp(
      `${currency}${num}${unit}\\s*(以下|以內|內|以上|起)`,
      "g"
    ),
    (match, a: string, op: string) => {
      const n = amount(a);

      if (n === null) return match;

      if (op === "以上" || op === "起") {
        lower(n);
      } else {
        upper(n);
      }

      return " ";
    }
  );

  // 我只有300元、預算五百塊、不超過1000元

  text = text.replace(
    new RegExp(
      `(不超過|最多|預算(?:為|是|約)?|上限|只有|不到|低於|高於|超過|至少)\\s*[:：]?\\s*${currency}${num}(?:\\s*(?:元|塊錢|塊|ntd)|(?=\\s*(?:$|[,，。;；!?！？])))`,
      "g"
    ),
    (match, op: string, a: string) => {
      const n = amount(a);

      if (n === null) return match;

      if (op === "不到" || op === "低於") {
        upper(Math.ceil(n) - 1);
      } else if (op === "高於" || op === "超過") {
        lower(Math.floor(n) + 1);
      } else if (op === "至少") {
        lower(n);
      } else {
        upper(n);
      }

      return " ";
    }
  );

  text = text
    .replace(/^[\s,，。的]+|[\s,，。的]+$/g, "")
    .replace(
      /^(?:我想要|我想買|我要買|我要|我想|想要|想買|需要|請推薦|幫我找|找)/,
      ""
    )
    .replace(/(?:但我?|而且|的)?\s*$/, "")
    .trim();

  if (
    /^(?:我|我有|我的|我只|我想|想買|想要|商品|東西|用品)?$/.test(text)
  ) {
    text = "";
  }

  return {
    text,
    minPrice,
    maxPrice,
    cheapest,
  };
}

// 本地備援搜尋
// 只有訪客或AI故障時使用

const RULES: [string[], string[]][] = [
  [
    ["宿舍", "搬家", "租屋", "住宿"],
    [
      "收納箱", "衣架", "電風扇", "檯燈",
      "延長線", "桌子", "椅子", "電鍋", "床墊",
    ],
  ],
  [
    ["新生", "開學", "大一"],
    [
      "課本", "教科書", "文具", "筆記本",
      "計算機", "書包", "檯燈",
    ],
  ],
  [
    ["期末", "期中", "考試", "讀書", "複習"],
    [
      "課本", "教科書", "參考書", "筆記",
      "計算機", "文具", "檯燈",
    ],
  ],
  [
    ["專題", "寫程式", "報告", "剪片"],
    [
      "筆電", "筆記型電腦", "電腦",
      "滑鼠", "鍵盤", "螢幕", "隨身碟",
    ],
  ],
  [
    ["夏天", "好熱", "很熱", "消暑", "降溫"],
    ["電風扇", "風扇", "循環扇", "冷氣"],
  ],
  [
    ["運動", "健身", "跑步", "打球"],
    [
      "球鞋", "運動鞋", "球拍", "籃球",
      "瑜伽墊", "啞鈴", "跳繩",
    ],
  ],
  [
    ["上廁所", "廁所", "如廁"],
    ["衛生紙", "面紙", "濕紙巾", "捲筒紙", "廁紙"],
  ],
  [
    ["肚子餓", "好餓", "想吃"],
    ["泡麵", "餅乾", "零食", "麵包"],
  ],
  [
    ["沒電", "充電"],
    ["行動電源", "充電器", "充電線", "power bank"],
  ],
  [
    ["房間很亂", "收納", "整理房間"],
    ["收納箱", "收納盒", "置物架", "衣架"],
  ],
  [
    ["好冷", "很冷", "保暖"],
    ["外套", "毛毯", "暖暖包"],
  ],
  [
    ["睡不著", "睡覺"],
    ["枕頭", "眼罩", "耳塞"],
  ],
  [
    ["筆電", "筆記型電腦", "laptop", "notebook"],
    ["筆電", "筆記型電腦", "laptop", "notebook"],
  ],
  [
    ["耳機", "headphone", "earphone"],
    ["耳機", "headphone", "earphone"],
  ],
];

export function localKeywords(query: string) {
  const { text } = parseSearchQuery(query);

  const terms = [text];

  for (const [triggers, related] of RULES) {
    if (triggers.some(t => text.includes(t))) {
      terms.push(...related);
    }
  }

  return cleanKeywords(terms, 40);
}

export interface SearchProduct {
  id: string;
  name: string;
  description?: string | null;
  category?: string | null;
  condition?: string | null;
  price: number;
  status: string;
  is_approved: boolean;
}

export function isPublicProduct(p: SearchProduct) {
  return (
    p.status === "approved" &&
    p.is_approved === true
  );
}

// 本地關聯搜尋及排序

export function rankContextProducts<
  T extends SearchProduct
>(
  products: T[],
  query: string
): T[] {
  const {
    text,
    minPrice,
    maxPrice,
    cheapest,
  } = parseSearchQuery(query);

  const terms = localKeywords(query);

  const budgetOnly =
    !text &&
    (minPrice !== null || maxPrice !== null);

  // 本地無法可靠理解否定句
  // 避免推薦使用者明確排除的商品

  if (/不要|不想要|排除|除了|不需要|不含/.test(text)) {
    return [];
  }

  return products
    .flatMap((product, index) => {
      const price = Number(product.price);

      if (
        !isPublicProduct(product) ||
        !Number.isFinite(price) ||
        price < 0 ||
        (minPrice !== null && price < minPrice) ||
        (maxPrice !== null && price > maxPrice)
      ) {
        return [];
      }

      const name = normalize(product.name);

      const description = normalize(
        product.description || ""
      );

      let score =
        text && name.includes(text) ? 100 : 0;

      for (const term of terms) {
        if (name.includes(term)) {
          score += 12;
        } else if (description.includes(term)) {
          score += 3;
        }
      }

      return score > 0 || budgetOnly
        ? [{ product, index, score, price }]
        : [];
    })
    .sort(
      (a, b) =>
        (cheapest ? a.price - b.price : 0) ||
        b.score - a.score ||
        a.index - b.index
    )
    .map(item => item.product);
}
