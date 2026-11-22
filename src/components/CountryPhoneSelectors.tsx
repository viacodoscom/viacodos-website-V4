"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import {
  WORLD_COUNTRIES,
  findCountryByCode,
  type CountryOption,
} from "@/lib/countries";
import { sanitizePhoneInput } from "@/lib/sanitize";

/**
 * Renders a crisp inline SVG flag icon so country flags always appear reliably
 * on Windows, macOS, and Linux without relying on system emoji fonts or external URLs.
 */
export function CountryFlagIcon({
  country,
  className = "h-4 w-6 shrink-0 rounded-[3px] border border-slate-200 overflow-hidden",
}: {
  country: CountryOption;
  className?: string;
}) {
  const { code, colors } = country;
  const c0 = colors[0];
  const c1 = colors[1] || c0;
  const c2 = colors[2];

  // Authentic geometric patterns for major countries + clean bi/tricolor fallback
  switch (code) {
    case "LK":
      return (
        <svg viewBox="0 0 24 16" className={className} aria-hidden="true">
          <rect width="24" height="16" fill="#FFBE29" />
          <rect x="1.2" y="1.4" width="2.8" height="13.2" fill="#00534E" />
          <rect x="4" y="1.4" width="2.8" height="13.2" fill="#EB7400" />
          <rect x="7.8" y="1.4" width="14.8" height="13.2" fill="#8D153A" />
          <circle cx="15.2" cy="8" r="3" fill="#FFBE29" />
        </svg>
      );
    case "US":
      return (
        <svg viewBox="0 0 24 16" className={className} aria-hidden="true">
          <rect width="24" height="16" fill="#FFFFFF" />
          {[0, 2.3, 4.6, 6.9, 9.2, 11.5, 13.8].map((y, idx) => (
            <rect key={idx} y={y} width="24" height="1.25" fill="#B22234" />
          ))}
          <rect width="11" height="8.6" fill="#3C3B6E" />
          <circle cx="3" cy="2.5" r="0.6" fill="#FFF" />
          <circle cx="5.5" cy="2.5" r="0.6" fill="#FFF" />
          <circle cx="8" cy="2.5" r="0.6" fill="#FFF" />
          <circle cx="4.2" cy="4.4" r="0.6" fill="#FFF" />
          <circle cx="6.8" cy="4.4" r="0.6" fill="#FFF" />
          <circle cx="3" cy="6.2" r="0.6" fill="#FFF" />
          <circle cx="5.5" cy="6.2" r="0.6" fill="#FFF" />
          <circle cx="8" cy="6.2" r="0.6" fill="#FFF" />
        </svg>
      );
    case "GB":
      return (
        <svg viewBox="0 0 24 16" className={className} aria-hidden="true">
          <rect width="24" height="16" fill="#012169" />
          <path d="M0 0 L24 16 M24 0 L0 16" stroke="#FFFFFF" strokeWidth="3.2" />
          <path d="M0 0 L24 16 M24 0 L0 16" stroke="#C8102E" strokeWidth="1.4" />
          <rect x="9.6" width="4.8" height="16" fill="#FFFFFF" />
          <rect y="5.6" width="24" height="4.8" fill="#FFFFFF" />
          <rect x="10.6" width="2.8" height="16" fill="#C8102E" />
          <rect y="6.6" width="24" height="2.8" fill="#C8102E" />
        </svg>
      );
    case "CA":
      return (
        <svg viewBox="0 0 24 16" className={className} aria-hidden="true">
          <rect width="6" height="16" fill="#FF0000" />
          <rect x="6" width="12" height="16" fill="#FFFFFF" />
          <rect x="18" width="6" height="16" fill="#FF0000" />
          <path d="M12 3.2 L13.4 6.2 L16 5.6 L14.5 8.2 L16.2 9.4 L13 9.8 L12.5 12.6 L11.5 12.6 L11 9.8 L7.8 9.4 L9.5 8.2 L8 5.6 L10.6 6.2 Z" fill="#FF0000" />
        </svg>
      );
    case "AU":
    case "NZ":
      return (
        <svg viewBox="0 0 24 16" className={className} aria-hidden="true">
          <rect width="24" height="16" fill="#00008B" />
          <rect width="11" height="8" fill="#012169" />
          <rect x="4.5" width="2" height="8" fill="#FFFFFF" />
          <rect y="3" width="11" height="2" fill="#FFFFFF" />
          <rect x="5" width="1" height="8" fill="#C8102E" />
          <rect y="3.5" width="11" height="1" fill="#C8102E" />
          <circle cx="18" cy="4.5" r="0.9" fill={code === "NZ" ? "#CC142B" : "#FFF"} />
          <circle cx="20.5" cy="8" r="0.9" fill={code === "NZ" ? "#CC142B" : "#FFF"} />
          <circle cx="17.5" cy="11.5" r="1.1" fill={code === "NZ" ? "#CC142B" : "#FFF"} />
          <circle cx="14.5" cy="8.2" r="0.8" fill={code === "NZ" ? "#CC142B" : "#FFF"} />
        </svg>
      );
    case "IN":
      return (
        <svg viewBox="0 0 24 16" className={className} aria-hidden="true">
          <rect width="24" height="5.33" fill="#FF9933" />
          <rect y="5.33" width="24" height="5.34" fill="#FFFFFF" />
          <rect y="10.67" width="24" height="5.33" fill="#138808" />
          <circle cx="12" cy="8" r="2.1" fill="none" stroke="#000080" strokeWidth="0.9" />
          <circle cx="12" cy="8" r="0.6" fill="#000080" />
        </svg>
      );
    case "SG":
      return (
        <svg viewBox="0 0 24 16" className={className} aria-hidden="true">
          <rect width="24" height="8" fill="#EF3340" />
          <rect y="8" width="24" height="8" fill="#FFFFFF" />
          <circle cx="5.2" cy="4" r="2.3" fill="#FFFFFF" />
          <circle cx="6.2" cy="4" r="2" fill="#EF3340" />
        </svg>
      );
    case "JP":
      return (
        <svg viewBox="0 0 24 16" className={className} aria-hidden="true">
          <rect width="24" height="16" fill="#FFFFFF" />
          <circle cx="12" cy="8" r="4.2" fill="#BC002D" />
        </svg>
      );
    case "BD":
      return (
        <svg viewBox="0 0 24 16" className={className} aria-hidden="true">
          <rect width="24" height="16" fill="#006A4E" />
          <circle cx="10.8" cy="8" r="4.3" fill="#F42A41" />
        </svg>
      );
    case "PK":
      return (
        <svg viewBox="0 0 24 16" className={className} aria-hidden="true">
          <rect width="6" height="16" fill="#FFFFFF" />
          <rect x="6" width="18" height="16" fill="#01411C" />
          <circle cx="15" cy="8" r="3.8" fill="#FFFFFF" />
          <circle cx="16.2" cy="7.4" r="3.2" fill="#01411C" />
        </svg>
      );
    case "AE":
      return (
        <svg viewBox="0 0 24 16" className={className} aria-hidden="true">
          <rect width="6.5" height="16" fill="#FF0000" />
          <rect x="6.5" width="17.5" height="5.33" fill="#00732F" />
          <rect x="6.5" y="5.33" width="17.5" height="5.34" fill="#FFFFFF" />
          <rect x="6.5" y="10.67" width="17.5" height="5.33" fill="#000000" />
        </svg>
      );
    case "CH":
      return (
        <svg viewBox="0 0 24 16" className={className} aria-hidden="true">
          <rect width="24" height="16" fill="#FF0000" />
          <rect x="10.4" y="3.2" width="3.2" height="9.6" fill="#FFFFFF" />
          <rect x="7.2" y="6.4" width="9.6" height="3.2" fill="#FFFFFF" />
        </svg>
      );
    case "SE":
    case "FI":
    case "DK":
    case "NO":
    case "IS":
      return (
        <svg viewBox="0 0 24 16" className={className} aria-hidden="true">
          <rect width="24" height="16" fill={c0} />
          <rect x="6.8" width="3.4" height="16" fill={c1} />
          <rect y="6.3" width="24" height="3.4" fill={c1} />
          {c2 && (
            <>
              <rect x="7.6" width="1.8" height="16" fill={c2} />
              <rect y="7.1" width="24" height="1.8" fill={c2} />
            </>
          )}
        </svg>
      );
    case "FR":
    case "IT":
    case "IE":
    case "BE":
    case "RO":
    case "NG":
    case "MX":
    case "PE":
    case "CM":
    case "SN":
      return (
        <svg viewBox="0 0 24 16" className={className} aria-hidden="true">
          <rect width="8" height="16" fill={c0} />
          <rect x="8" width="8" height="16" fill={c1} />
          <rect x="16" width="8" height="16" fill={c2 || c0} />
        </svg>
      );
    case "BR":
      return (
        <svg viewBox="0 0 24 16" className={className} aria-hidden="true">
          <rect width="24" height="16" fill="#009C3B" />
          <polygon points="12,2 21,8 12,14 3,8" fill="#FFDF00" />
          <circle cx="12" cy="8" r="3" fill="#002776" />
        </svg>
      );
    case "KR":
      return (
        <svg viewBox="0 0 24 16" className={className} aria-hidden="true">
          <rect width="24" height="16" fill="#FFFFFF" />
          <circle cx="12" cy="8" r="3.8" fill="#CD2E3A" />
          <path d="M8.2 8 A3.8 3.8 0 0 0 15.8 8 Z" fill="#0047A0" />
        </svg>
      );
    case "TR":
      return (
        <svg viewBox="0 0 24 16" className={className} aria-hidden="true">
          <rect width="24" height="16" fill="#E30A17" />
          <circle cx="10" cy="8" r="3.6" fill="#FFFFFF" />
          <circle cx="11.2" cy="8" r="2.8" fill="#E30A17" />
          <circle cx="14.8" cy="8" r="1.2" fill="#FFFFFF" />
        </svg>
      );
    case "CN":
    case "VN":
      return (
        <svg viewBox="0 0 24 16" className={className} aria-hidden="true">
          <rect width="24" height="16" fill={c0} />
          <circle cx={code === "VN" ? 12 : 5.5} cy={code === "VN" ? 8 : 5} r="2.4" fill={c1} />
        </svg>
      );
    default:
      if (c2) {
        return (
          <svg viewBox="0 0 24 16" className={className} aria-hidden="true">
            <rect width="24" height="5.33" fill={c0} />
            <rect y="5.33" width="24" height="5.34" fill={c1} />
            <rect y="10.67" width="24" height="5.33" fill={c2} />
          </svg>
        );
      }
      return (
        <svg viewBox="0 0 24 16" className={className} aria-hidden="true">
          <rect width="24" height="8" fill={c0} />
          <rect y="8" width="24" height="8" fill={c1} />
        </svg>
      );
  }
}

export function CountryDropdown({
  valueCode,
  onSelect,
  hasError = false,
}: {
  valueCode: string;
  onSelect: (country: CountryOption) => void;
  hasError?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  const selected = findCountryByCode(valueCode) ?? WORLD_COUNTRIES[0];

  useEffect(() => {
    const onDocClick = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return WORLD_COUNTRIES;
    return WORLD_COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.dialCode.includes(q)
    );
  }, [search]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`w-full flex items-center justify-between gap-2 rounded-xl border bg-white px-3.5 py-2.5 text-sm text-left focus:outline-none ${
          hasError
            ? "border-red-500 focus:border-red-600"
            : "border-slate-300 hover:border-slate-400 focus:border-[#0A192F]"
        }`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <CountryFlagIcon country={selected} />
          <span className="truncate font-medium text-[#0A0F1A]">
            {selected.name}
          </span>
          <span className="text-xs font-mono text-slate-400 shrink-0">
            {selected.code}
          </span>
        </span>
        <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-50 mt-1.5 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
          <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2 bg-[#F8FAFC]">
            <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search country..."
              className="w-full bg-transparent text-xs text-[#0A0F1A] focus:outline-none"
            />
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-slate-50">
            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-400">
                No country matches &ldquo;{search}&rdquo;
              </div>
            ) : (
              filtered.map((c) => {
                const isSelected = c.code === selected.code;
                return (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => {
                      onSelect(c);
                      setOpen(false);
                      setSearch("");
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs text-left transition ${
                      isSelected
                        ? "bg-sky-50 font-bold text-[#1D4ED8]"
                        : "hover:bg-slate-50 text-[#0A0F1A]"
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <CountryFlagIcon country={c} />
                      <span className="truncate">{c.name}</span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-400 shrink-0">
                      {c.dialCode}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function PhoneCountryCodeInput({
  phoneCountryCode,
  onCountryCodeChange,
  phoneNumber,
  onPhoneNumberChange,
  onBlur,
  hasError = false,
}: {
  phoneCountryCode: string;
  onCountryCodeChange: (country: CountryOption) => void;
  phoneNumber: string;
  onPhoneNumberChange: (val: string) => void;
  onBlur?: () => void;
  hasError?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  const selected = findCountryByCode(phoneCountryCode) ?? WORLD_COUNTRIES[0];

  useEffect(() => {
    const onDocClick = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return WORLD_COUNTRIES;
    return WORLD_COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.dialCode.includes(q)
    );
  }, [search]);

  return (
    <div ref={containerRef} className="relative">
      <div
        className={`flex items-stretch rounded-xl border bg-white overflow-hidden focus-within:ring-0 ${
          hasError
            ? "border-red-500 focus-within:border-red-600"
            : "border-slate-300 focus-within:border-[#0A192F]"
        }`}
      >
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          title={`Selected code: ${selected.name} (${selected.dialCode})`}
          className="inline-flex items-center gap-1.5 px-3 py-2.5 bg-[#F8FAFC] border-r border-slate-200 hover:bg-slate-100 text-xs font-semibold text-[#0A0F1A] shrink-0 transition"
        >
          <CountryFlagIcon country={selected} />
          <span className="font-mono">{selected.dialCode}</span>
          <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
        </button>

        <input
          required
          type="tel"
          inputMode="tel"
          pattern="[0-9\s().-]*"
          autoComplete="tel-national"
          value={phoneNumber}
          onChange={(e) => onPhoneNumberChange(sanitizePhoneInput(e.target.value, false))}
          onBlur={onBlur}
          placeholder="77 123 4567"
          className="flex-1 min-w-0 bg-white px-3.5 py-2.5 text-sm text-[#0A0F1A] focus:outline-none"
        />
      </div>

      {open && (
        <div className="absolute left-0 right-0 z-50 mt-1.5 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
          <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2 bg-[#F8FAFC]">
            <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search country or +code (e.g. +94, UK)..."
              className="w-full bg-transparent text-xs text-[#0A0F1A] focus:outline-none"
            />
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-slate-50">
            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-400">
                No dial code matches &ldquo;{search}&rdquo;
              </div>
            ) : (
              filtered.map((c) => {
                const isSelected = c.code === selected.code;
                return (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => {
                      onCountryCodeChange(c);
                      setOpen(false);
                      setSearch("");
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs text-left transition ${
                      isSelected
                        ? "bg-sky-50 font-bold text-[#1D4ED8]"
                        : "hover:bg-slate-50 text-[#0A0F1A]"
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <CountryFlagIcon country={c} />
                      <span className="truncate">{c.name}</span>
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-slate-600 shrink-0">
                      {c.dialCode}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

