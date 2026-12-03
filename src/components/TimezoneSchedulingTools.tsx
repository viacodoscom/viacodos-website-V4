"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Clock, Globe, Search } from "lucide-react";
import {
  detectLocalTimezone,
  formatInstantInTimezone,
  getAllTimezoneConversions,
  getAllTimezoneOptions,
  getLocalSlotInputValue,
  getWorldTimeConversions,
  localSlotToUtcIso,
  MAJOR_GLOBAL_TIMEZONES,
} from "@/lib/timezone";

export function TimezoneSlotPicker({
  slot,
  onSlotChange,
  timezone,
  onTimezoneChange,
  slotLabel = "Date & Time",
  timezoneLabel = "Timezone (All World Timezones)",
  required = false,
}: {
  slot: string;
  onSlotChange: (val: string) => void;
  timezone: string;
  onTimezoneChange: (tz: string) => void;
  slotLabel?: string;
  timezoneLabel?: string;
  required?: boolean;
}) {
  const [tzFilter, setTzFilter] = useState("");
  const [showAllZones, setShowAllZones] = useState(false);
  const [allZoneSearch, setAllZoneSearch] = useState("");
  const [viewerTz, setViewerTz] = useState<string>("UTC");
  const [initializedTz, setInitializedTz] = useState(false);

  useEffect(() => {
    const detected = detectLocalTimezone();
    setViewerTz(detected);
    if (!initializedTz) {
      setInitializedTz(true);
      if (!timezone || timezone === "UTC") {
        onTimezoneChange(detected);
      }
      if (!slot) {
        onSlotChange(getLocalSlotInputValue(new Date(), detected));
      }
    }
  }, [initializedTz, onSlotChange, onTimezoneChange, slot, timezone]);

  const resolvedIso = useMemo(
    () => localSlotToUtcIso(slot, timezone || "UTC"),
    [slot, timezone]
  );

  const resolvedDay = resolvedIso.slice(0, 10);
  const allOptions = useMemo(() => {
    const refDate = new Date(resolvedIso);
    return getAllTimezoneOptions(Number.isNaN(refDate.getTime()) ? new Date() : refDate);
    // Recomputing 419 timezone offsets only when the calendar date changes keeps typing instant
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedDay]);

  const filteredOptions = useMemo(() => {
    const q = tzFilter.trim().toLowerCase();
    if (!q) return allOptions;
    const matched = allOptions.filter(
      (opt) =>
        opt.id.toLowerCase().includes(q) ||
        opt.label.toLowerCase().includes(q) ||
        opt.offsetLabel.toLowerCase().includes(q)
    );
    // Keep currently selected timezone visible even if search doesn't match it
    if (timezone && !matched.some((m) => m.id === timezone)) {
      const current = allOptions.find((m) => m.id === timezone);
      if (current) return [current, ...matched];
    }
    return matched;
  }, [allOptions, tzFilter, timezone]);

  const featuredZones = useMemo(() => {
    const zones = [timezone, viewerTz, ...MAJOR_GLOBAL_TIMEZONES];
    return getWorldTimeConversions(resolvedIso, zones);
  }, [resolvedIso, timezone, viewerTz]);

  const allZoneConversions = useMemo(() => {
    if (!showAllZones) return [];
    return getAllTimezoneConversions(resolvedIso, allZoneSearch);
  }, [allZoneSearch, resolvedIso, showAllZones]);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
            {slotLabel}
          </label>
          <input
            required={required}
            type="datetime-local"
            value={slot}
            onChange={(e) => onSlotChange(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <label className="block text-[11px] font-semibold text-slate-700">
              {timezoneLabel}
            </label>
            {viewerTz && timezone !== viewerTz && (
              <button
                type="button"
                onClick={() => onTimezoneChange(viewerTz)}
                className="text-[10px] font-semibold text-[#1D4ED8] hover:underline"
              >
                Use Mine ({viewerTz.split("/").pop()?.replace(/_/g, " ")})
              </button>
            )}
          </div>
          <div className="space-y-1.5">
            <div className="relative">
              <Search className="h-3 w-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={tzFilter}
                onChange={(e) => setTzFilter(e.target.value)}
                placeholder="Search city, region, or UTC+05:30..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-7 pr-2.5 py-1 text-[11px] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
              />
            </div>
            <select
              value={timezone || "UTC"}
              onChange={(e) => onTimezoneChange(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs bg-white focus:border-[#1D4ED8] focus:outline-none"
            >
              {filteredOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Live Multi-Timezone & Every-Timezone Preview */}
      <div className="rounded-xl border border-sky-200 bg-sky-50/55 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0A192F]">
            <Globe className="h-3.5 w-3.5 text-[#1D4ED8]" />
            Selected Time Across World Timezones
          </div>
          <button
            type="button"
            onClick={() => setShowAllZones((v) => !v)}
            className="inline-flex items-center gap-1 rounded-full bg-white border border-sky-200 px-2.5 py-0.5 text-[10px] font-bold text-[#1D4ED8] hover:bg-sky-100 transition"
          >
            {showAllZones
              ? "Hide Full World List"
              : `View Every Timezone (${allOptions.length})`}
            {showAllZones ? (
              <ChevronUp className="h-3 w-3" />
            ) : (
              <ChevronDown className="h-3 w-3" />
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
          {featuredZones.slice(0, 9).map((z) => {
            const isSelected = z.timeZone === timezone;
            const isLocal = z.timeZone === viewerTz;
            return (
              <div
                key={z.timeZone}
                className={`rounded-lg px-2.5 py-1.5 text-[10px] border ${
                  isSelected
                    ? "bg-[#0A192F] text-white border-[#0A192F]"
                    : "bg-white text-slate-700 border-slate-200"
                }`}
              >
                <div className="flex items-center justify-between gap-1 font-bold truncate">
                  <span className="truncate">
                    {z.timeZone.replace(/_/g, " ")}
                    {isSelected ? " (Selected)" : isLocal ? " (Yours)" : ""}
                  </span>
                  <span className={isSelected ? "text-sky-200 shrink-0" : "text-slate-400 shrink-0"}>
                    {z.offsetLabel}
                  </span>
                </div>
                <div className={isSelected ? "text-sky-100 mt-0.5" : "text-slate-600 mt-0.5"}>
                  {z.shortTime}
                </div>
              </div>
            );
          })}
        </div>

        {showAllZones && (
          <div className="pt-2 border-t border-sky-200 space-y-2">
            <div className="relative">
              <Search className="h-3 w-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={allZoneSearch}
                onChange={(e) => setAllZoneSearch(e.target.value)}
                placeholder="Filter all world timezones (e.g. Asia/Colombo, Tokyo, New_York, +05:30)..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-7 pr-3 py-1.5 text-[11px] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <div className="max-h-52 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
              {allZoneConversions.map((z) => (
                <div
                  key={z.timeZone}
                  className="flex items-center justify-between gap-2 rounded-lg bg-white border border-slate-200 px-2.5 py-1.5 text-[10px]"
                >
                  <div className="truncate">
                    <span className="font-bold text-[#0A0F1A]">
                      {z.timeZone.replace(/_/g, " ")}
                    </span>{" "}
                    <span className="text-slate-400">({z.offsetLabel})</span>
                  </div>
                  <span className="shrink-0 font-semibold text-[#1D4ED8]">{z.shortTime}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function MeetingTimeWithAllTimezones({
  scheduledSlot,
  timezone,
}: {
  scheduledSlot: string;
  timezone: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [viewerTz, setViewerTz] = useState<string>("UTC");
  const [search, setSearch] = useState("");

  useEffect(() => {
    setViewerTz(detectLocalTimezone());
  }, []);

  const primaryTz = timezone || "UTC";
  const primaryDisplay = useMemo(
    () => formatInstantInTimezone(scheduledSlot, primaryTz),
    [primaryTz, scheduledSlot]
  );
  const viewerDisplay = useMemo(
    () => formatInstantInTimezone(scheduledSlot, viewerTz),
    [scheduledSlot, viewerTz]
  );

  const globalList = useMemo(() => {
    if (!expanded) return [];
    return getAllTimezoneConversions(scheduledSlot, search);
  }, [expanded, scheduledSlot, search]);

  return (
    <div className="space-y-1.5 text-[11px] text-slate-600">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="inline-flex items-center gap-1 font-semibold text-[#0A0F1A]">
          <Clock className="h-3 w-3 text-[#1D4ED8]" />
          {primaryDisplay} ({primaryTz})
        </span>
        {viewerTz !== primaryTz && (
          <span className="text-slate-500">
            · Your TZ ({viewerTz}): <strong>{viewerDisplay}</strong>
          </span>
        )}
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#1D4ED8] hover:underline"
        >
          <Globe className="h-2.5 w-2.5" />
          {expanded ? "Hide All Timezones" : "All Timezones"}
        </button>
      </div>

      {expanded && (
        <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2">
          <div className="relative">
            <Search className="h-3 w-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search every timezone (e.g. America/New_York, London, Colombo)..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-6 pr-2.5 py-1 text-[10px] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
            />
          </div>
          <div className="max-h-40 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1 pr-1">
            {globalList.map((z) => (
              <div
                key={z.timeZone}
                className="flex items-center justify-between gap-2 rounded bg-slate-50 px-2 py-1 text-[10px]"
              >
                <span className="truncate font-medium text-slate-700">
                  {z.timeZone.replace(/_/g, " ")} ({z.offsetLabel})
                </span>
                <span className="shrink-0 font-bold text-[#0A192F]">{z.shortTime}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
