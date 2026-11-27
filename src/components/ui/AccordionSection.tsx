import type { ReactNode } from "react";

interface AccordionSectionProps {
  title: string;
  icon: ReactNode;
  iconBgClass: string;
  defaultOpen?: boolean;
  children: ReactNode;
}

export function AccordionSection({
  title,
  icon,
  iconBgClass,
  defaultOpen = false,
  children,
}: AccordionSectionProps) {
  return (
    <details
      open={defaultOpen}
      className="bg-studio-card/70 border border-studio-border rounded-xl overflow-hidden"
    >
      <summary className="flex items-center justify-between px-3.5 py-3 cursor-pointer hover:bg-white/5 transition">
        <div className="flex items-center gap-2.5">
          <span
            className={`w-6 h-6 rounded-lg flex items-center justify-center ${iconBgClass}`}
          >
            {icon}
          </span>
          <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
            {title}
          </span>
        </div>
        <svg
          className="chevron-icon w-4 h-4 text-slate-400 transition-transform duration-200"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </summary>
      <div className="p-3.5 pt-2 space-y-3 border-t border-studio-border/60 text-xs">
        {children}
      </div>
    </details>
  );
}
