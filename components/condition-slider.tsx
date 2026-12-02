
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
      className="min-w-0 rounded-[22px] border-[8px] border-[#FFF3E7] bg-white p-3 sm:p-5"
    >
      {/* 商品新舊程度標題 */}

      <h3
        id={titleId}
        className="text-left text-base font-semibold text-slate-800"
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
        className={`mt-4 min-h-7 text-center text-base font-semibold sm:text-xl ${
          selected
            ? "text-[#D95300]"
            : "text-slate-500"
        }`}
      >
        {currentLabel}
      </p>

      {/* 橘色漸層拉條 */}

      <div className="relative mt-4 pt-7">
        <div className="relative h-10 rounded-full bg-gradient-to-r from-[#FFEBD1] via-[#FF9B43] to-[#BE4B10] sm:h-12">

          {/* 倒三角形與白色圓形指標 */}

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
                className="absolute -top-7 h-0 w-0 border-x-[10px] border-t-[17px] border-x-transparent border-t-[#96300F] sm:border-x-[13px] sm:border-t-[22px]"
              />

              <span
                className="h-8 w-8 rounded-full border-[5px] border-[#96300F] bg-white sm:h-10 sm:w-10"
              />
            </div>
          )}

          {/* 刊登及編輯頁可拖曳 */}

          {editable && (
            <div
              className="absolute inset-y-0 z-20 rounded-full focus-within:ring-2 focus-within:ring-[#D95300] focus-within:ring-offset-2"
              style={{
                left: "calc(8.333333% - 12px)",
                right: "calc(8.333333% - 12px)",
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
                className="absolute inset-0 m-0 h-full w-full cursor-pointer appearance-none rounded-full bg-transparent opacity-0 disabled:cursor-not-allowed [&::-webkit-slider-thumb]:h-6 [&::-webkit-slider-thumb]:w-6 [&::-webkit-slider-thumb]:appearance-none [&::-moz-range-thumb]:h-6 [&::-moz-range-thumb]:w-6 [&::-moz-range-thumb]:border-0"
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

      <div className="mt-4 grid grid-cols-6 gap-0.5 text-center text-[11px] leading-snug sm:mt-6 sm:text-sm">
        {CONDITIONS.map((item, i) => {
          const labelClass =
            `min-w-0 break-words rounded-md px-0.5 py-2 ${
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
