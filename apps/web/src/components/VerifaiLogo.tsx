import React from "react";
import clsx from "clsx";

interface VerifaiLogoProps {
  size?: "sm" | "md" | "lg";
  showTagline?: boolean;
  className?: string;
}

export const VerifaiLogo = ({
  size = "md",
  showTagline = false,
  className,
}: VerifaiLogoProps): React.JSX.Element => {
  const iconSizeClass = clsx({
    "h-7 w-7": size === "sm",
    "h-8 w-8": size === "md",
    "h-10 w-10": size === "lg",
  });

  const textSizeClass = clsx("font-display font-bold tracking-tight text-zinc-50", {
    "text-base": size === "sm",
    "text-lg": size === "md",
    "text-2xl": size === "lg",
  });

  return (
    <span className={clsx("inline-flex items-center gap-2.5 select-none", className)}>
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={clsx(iconSizeClass, "shrink-0")}
        aria-hidden="true"
      >
        <rect
          x="3"
          y="3"
          width="58"
          height="58"
          rx="15"
          fill="#0B111B"
          stroke="#10B981"
          strokeWidth="2.5"
        />
        <path
          d="M17 26L28.5 46L48 18"
          stroke="#10B981"
          strokeWidth="6.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="flex flex-col leading-none">
        <span className={textSizeClass}>
          Verif<span className="text-emerald-500">ai</span>
        </span>
        {showTagline && (
          <span className="text-[10px] font-medium uppercase tracking-[0.16em] text-zinc-400 mt-0.5">
            AI Audit &bull; Stellar Escrow
          </span>
        )}
      </span>
    </span>
  );
};
