"use client";

import { useEffect, useRef, useState } from "react";

export interface DropdownOption {
  value: string;
  label: string;
}

interface CustomDropdownProps {
  id?: string;
  label?: string;
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  buttonClassName?: string;
  menuClassName?: string;
  theme?: "light" | "dark";
  hasError?: boolean;
}

export default function CustomDropdown({
  id,
  label,
  value,
  options,
  onChange,
  placeholder = "Select...",
  className = "",
  buttonClassName = "",
  menuClassName = "",
  theme = "light",
  hasError = false,
}: CustomDropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  const selected = options.find((opt) => opt.value === value);

  const isDark = theme === "dark";

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {label && (
        <label
          htmlFor={id}
          className={`mb-1.5 block text-xs font-medium ${
            isDark ? "text-slate-200" : "text-slate-600"
          }`}
        >
          {label}
        </label>
      )}
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 ${
          isDark
            ? hasError
              ? "border-rose-500 bg-[#2c3347]/80 text-white ring-2 ring-rose-500/30 focus-visible:border-rose-500 focus-visible:ring-rose-500/40"
              : "border-white/12 bg-[#2c3347]/80 text-white hover:border-white/25 focus-visible:border-[#dca03a] focus-visible:ring-[#dca03a]/35"
            : hasError
            ? "border-rose-500 bg-white text-slate-700 ring-2 ring-rose-500/20 focus-visible:border-rose-500 focus-visible:ring-rose-500/30"
            : "border-slate-200 bg-white text-slate-700 shadow-xs hover:border-slate-300 focus-visible:border-[#dca03a] focus-visible:ring-[#dca03a]/25"
        } ${buttonClassName}`}
      >
        <span
          className={`truncate ${
            !selected && isDark ? "text-slate-400" : ""
          }`}
        >
          {selected?.label ?? placeholder}
        </span>
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 20 20"
          fill="currentColor"
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M5.22 8.22a.75.75 0 011.06 0L10 11.94l3.72-3.72a.75.75 0 111.06 1.06l-4.25 4.25a.75.75 0 01-1.06 0L5.22 9.28a.75.75 0 010-1.06z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {open && (
        <ul
          role="listbox"
          className={`absolute right-0 left-0 z-30 mt-1.5 max-h-52 overflow-y-auto scroll-smooth rounded-xl border p-1.5 shadow-xl ${
            isDark
              ? "border-white/15 bg-[#1e2538] text-slate-100"
              : "border-slate-200 bg-white text-slate-700"
          } ${menuClassName}`}
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <li key={opt.value} role="option" aria-selected={isSelected}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition ${
                    isDark
                      ? isSelected
                        ? "bg-[#dca03a]/20 font-semibold text-[#f0b84c]"
                        : "text-slate-200 hover:bg-white/10"
                      : isSelected
                      ? "bg-[#fef7e6] font-semibold text-[#b57917]"
                      : "text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && (
                    <span className="text-xs font-bold text-[#dca03a]">✓</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
