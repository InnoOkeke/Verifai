"use client";

import React, { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import {
  Check,
  ChevronDown,
  FileCheck2,
  Globe2,
  HeartPulse,
  Layers,
  Receipt,
  Scale,
  Shield,
  SlidersHorizontal,
  Truck,
  Users,
} from "lucide-react";
import { YC_VERTICALS, type TaskVerticalId } from "@/lib/verticals";

interface VerticalIconProps {
  verticalId: TaskVerticalId | "all";
  className?: string;
}

export const VerticalIcon = ({
  verticalId,
  className = "h-4 w-4",
}: VerticalIconProps): React.JSX.Element => {
  switch (verticalId) {
    case "insurance_claims":
      return <Shield className={className} />;
    case "medical_billing":
      return <HeartPulse className={className} />;
    case "taxes":
      return <Receipt className={className} />;
    case "benefits":
      return <Users className={className} />;
    case "immigration":
      return <FileCheck2 className={className} />;
    case "mergers_acquisitions":
      return <Scale className={className} />;
    case "supply_chain":
      return <Truck className={className} />;
    case "global_trade":
      return <Globe2 className={className} />;
    case "custom":
      return <SlidersHorizontal className={className} />;
    default:
      return <Layers className={className} />;
  }
};

interface VerticalFilterMenuProps {
  value: string;
  onChange: (nextValue: string) => void;
  counts: Record<string, number>;
  totalCount: number;
}

export const VerticalFilterMenu = ({
  value,
  onChange,
  counts,
  totalCount,
}: VerticalFilterMenuProps): React.JSX.Element => {
  const [open, setOpen] = useState<boolean>(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (event: MouseEvent): void => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const activeVertical = YC_VERTICALS.find((v) => v.id === value);
  const coreVerticals = YC_VERTICALS.filter((v) => v.tier === "core");
  const enterpriseVerticals = YC_VERTICALS.filter((v) => v.tier === "enterprise");

  const handleSelect = (nextId: string): void => {
    onChange(nextId);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={clsx(
          "h-10 inline-flex items-center gap-2 rounded-lg border px-3.5 text-[13px] font-medium transition-colors",
          {
            "border-emerald-500/50 bg-[#0c111b] text-zinc-100": value !== "all",
            "border-zinc-800 bg-[#0c111b] text-zinc-200 hover:border-zinc-700": value === "all",
          }
        )}
      >
        <VerticalIcon
          verticalId={(activeVertical?.id ?? "all") as TaskVerticalId | "all"}
          className={clsx("h-4 w-4 shrink-0", {
            "text-emerald-400": value !== "all",
            "text-zinc-400": value === "all",
          })}
        />
        <span>{activeVertical ? activeVertical.label : "All Verticals"}</span>
        <span className="rounded-md bg-zinc-800 px-1.5 py-0.5 tabular-nums text-[11px] text-zinc-300">
          {activeVertical ? counts[activeVertical.id] ?? 0 : totalCount}
        </span>
        <ChevronDown
          className={clsx("h-3.5 w-3.5 text-zinc-500 transition-transform", {
            "rotate-180": open,
          })}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] z-40 rounded-xl border border-zinc-800 bg-[#0c111b] p-1.5 shadow-2xl"
        >
          <button
            type="button"
            role="option"
            aria-selected={value === "all"}
            onClick={() => handleSelect("all")}
            className={clsx(
              "w-full flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors",
              {
                "bg-zinc-800/90 text-zinc-50": value === "all",
                "text-zinc-300 hover:bg-zinc-900": value !== "all",
              }
            )}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-zinc-800 bg-[#070a0f] text-zinc-300">
                <Layers className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold">All Verticals</div>
                <div className="text-xs text-zinc-500 truncate">
                  Every specialist workflow
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="tabular-nums text-xs text-zinc-400">{totalCount}</span>
              {value === "all" && <Check className="h-3.5 w-3.5 text-emerald-400" />}
            </div>
          </button>

          <div className="my-1.5 border-t border-zinc-800" />
          <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Core Operations
          </div>
          <div className="space-y-0.5">
            {coreVerticals.map((item) => {
              const selected = value === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => handleSelect(item.id)}
                  className={clsx(
                    "w-full flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors",
                    {
                      "bg-zinc-800/90 text-zinc-50": selected,
                      "text-zinc-300 hover:bg-zinc-900": !selected,
                    }
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={clsx(
                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-md border bg-[#070a0f]",
                        {
                          "border-emerald-500/40 text-emerald-400": selected,
                          "border-zinc-800 text-zinc-400": !selected,
                        }
                      )}
                    >
                      <VerticalIcon verticalId={item.id} className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium truncate">{item.label}</div>
                      <div className="text-xs text-zinc-500 truncate">{item.tagline}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="tabular-nums text-xs text-zinc-500">
                      {counts[item.id] ?? 0}
                    </span>
                    {selected && <Check className="h-3.5 w-3.5 text-emerald-400" />}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="my-1.5 border-t border-zinc-800" />
          <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Enterprise &amp; Trade
          </div>
          <div className="space-y-0.5">
            {enterpriseVerticals.map((item) => {
              const selected = value === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => handleSelect(item.id)}
                  className={clsx(
                    "w-full flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors",
                    {
                      "bg-zinc-800/90 text-zinc-50": selected,
                      "text-zinc-300 hover:bg-zinc-900": !selected,
                    }
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={clsx(
                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-md border bg-[#070a0f]",
                        {
                          "border-emerald-500/40 text-emerald-400": selected,
                          "border-zinc-800 text-zinc-400": !selected,
                        }
                      )}
                    >
                      <VerticalIcon verticalId={item.id} className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium truncate">{item.label}</div>
                      <div className="text-xs text-zinc-500 truncate">{item.tagline}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="tabular-nums text-xs text-zinc-500">
                      {counts[item.id] ?? 0}
                    </span>
                    {selected && <Check className="h-3.5 w-3.5 text-emerald-400" />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
