"use client";

import { useId } from "react";

export const CONDITIONS = [
  {
    id: "new_sealed",
    label: "全新未拆封",
    short: "全新未拆封",
  },
  {
    id: "new_opened",
    label: "全新已拆封",
    short: "全新已拆封",
  },
  {
    id: "like_new",
    label: "近全新（9成新以上）",
    short: "近全新",
  },
  {
    id: "good",
    label: "保存良好（7～8成新）",
    short: "保存良好",
  },
  {
    id: "fair",
    label: "有使用痕跡（5～6成新）",
    short: "有使用痕跡",
  },
  {
    id: "used",
    label: "明顯使用痕跡（5成新以下）",
    short: "明顯痕跡",
  },
] as const;

interface ConditionSliderProps {
  value?: string | null;
  onChange?: (value: string) => void;
  disabled?: boolean;
}

export function ConditionSlider({
  value,
  onChange,
  disabled = false,
}: ConditionSliderProps) {
  const titleId = useId();

  const editable = typeof onChange === "function";

  const raw =
    typeof value === "string" ? value.trim() : "";

  const index = CONDITIONS.findIndex(
    (item) =>
      item.id === (editable ? raw : raw.toLowerCase())
  );

  const selected =
    index >= 0 ? CONDITIONS[index] : undefined;

  const currentLabel =
    selected?.label ??
    (editable
      ? "請選擇商品新舊程度"
      : raw || "未提供");

  const choose = (nextIndex: number) => {
    const item = CONDITIONS[nextIndex];

    if (!disabled && item) {
      onChange?.(item.id);
    }
  };

  return (
    <section
      aria-labelledby={titleId}
      className="min-w-0 rounded-2xl border-4 border-[#FFF3E7] bg-white px-3 py-2.5 sm:px-4 sm:py-3"
    >
      {/* 商品新舊程度標題 */}

      <h3
        id={titleId}
        className="text-left text-sm font-semibold text-slate-800"
      >
        商品新舊程度

        {editable && (
          <span className="ml-1 text-[#D95300]">
            *
          </span>
        )}
      </h3>

      {/* 目前選擇的商品狀態 */}

      <p
        aria-live={editable ? "polite" : undefined}
        className={`mt-1.5 text-center text-base font-semibold ${
          selected
            ? "text-[#D95300]"
            : "text-slate-500"
        }`}
      >
        {currentLabel}
      </p>

      {/* 扁平式橘色漸層拉條 */}

      <div className="relative mt-1 pt-3">
        <div
          className="relative h-5 rounded-full sm:h-6"
          style={{
            background:
              "linear-gradient(to right, #FFEBD1 0%, #FFD3A1 20%, #FFAA60 40%, #FF8C32 60%, #E87519 80%, #BE4B10 100%)",
          }}
        >

          {/* 縮小版倒三角形與圓形指標 */}

          {selected && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 z-10 flex -translate-x-1/2 items-center justify-center"
              style={{
                left: `${
                  ((index + 0.5) /
                    CONDITIONS.length) *
                  100
                }%`,
              }}
            >
              <span
                className="absolute -top-3 h-0 w-0 border-x-[6px] border-t-[9px] border-x-transparent border-t-[#96300F]"
              />

              <span
                className="h-4 w-4 rounded-full border-[3px] border-[#96300F] bg-white sm:h-5 sm:w-5"
              />
            </div>
          )}

          {/* 刊登頁與編輯頁可拖曳 */}

          {editable && (
            <div
              className="absolute inset-y-0 z-20 rounded-full focus-within:ring-2 focus-within:ring-[#D95300] focus-within:ring-offset-2"
              style={{
                left: "calc(8.333333% - 8px)",
                right: "calc(8.333333% - 8px)",
              }}
            >
              <input
                type="range"
                min={0}
                max={CONDITIONS.length - 1}
                step={1}
                value={index < 0 ? 0 : index}
                disabled={disabled}
                aria-labelledby={titleId}
                aria-valuetext={currentLabel}
                className="absolute inset-0 m-0 h-full w-full cursor-pointer appearance-none rounded-full bg-transparent opacity-0 disabled:cursor-not-allowed [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:border-0"
                onChange={(event) =>
                  choose(
                    Number(event.currentTarget.value)
                  )
                }
                onClick={(event) => {
                  if (index < 0) {
                    choose(
                      Number(event.currentTarget.value)
                    );
                  }
                }}
                onKeyDown={(event) => {
                  if (index >= 0) return;

                  if (
                    [
                      "ArrowLeft",
                      "ArrowRight",
                      "ArrowUp",
                      "ArrowDown",
                      "Home",
                      "End",
                      "Enter",
                      " ",
                    ].includes(event.key)
                  ) {
                    event.preventDefault();

                    choose(
                      event.key === "End"
                        ? CONDITIONS.length - 1
                        : 0
                    );
                  }
                }}
              />
            </div>
          )}
        </div>
      </div>

      {/* 六個商品新舊程度選項 */}

      <div className="mt-1.5 grid grid-cols-6 gap-0.5 text-center text-[11px] leading-tight sm:text-xs">
        {CONDITIONS.map((item, i) => {
          const labelClass =
            `min-w-0 break-words rounded-md px-0.5 py-1 ${
              i === index
                ? "font-semibold text-[#D95300]"
                : "text-[#806C60]"
            }`;

          return editable ? (
            <button
              key={item.id}
              type="button"
              disabled={disabled}
              aria-label={item.label}
              aria-pressed={i === index}
              className={`${labelClass} transition-colors hover:bg-orange-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D95300] disabled:cursor-not-allowed disabled:opacity-60`}
              onClick={() => choose(i)}
            >
              {item.short}
            </button>
          ) : (
            <span
              key={item.id}
              className={labelClass}
            >
              {item.short}
            </span>
          );
        })}
      </div>

      {/* 保留原本資料庫儲存值 */}

      {editable && (
        <input
          type="hidden"
          name="condition"
          value={value ?? ""}
          disabled={disabled}
        />
      )}
    </section>
  );
}
