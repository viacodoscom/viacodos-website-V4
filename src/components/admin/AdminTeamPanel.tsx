"use client";

import React, { useState } from "react";
import {
  ArrowUp,
  ArrowDown,
  History,
  Plus,
  Trash2,
  Upload,
  Eye,
  EyeOff,
} from "lucide-react";
import { TeamMemberCard } from "@/components/TeamMemberCard";
import { normalizeImagePosition, parseImagePosition } from "@/lib/sanitize";

interface TeamMemberItem {
  id?: string;
  name: string;
  role: string;
  imageUrl?: string | null;
  imagePosition?: string | null;
  bio: string;
  sortOrder: number;
  isVisible: boolean;
}

const POSITION_PRESETS = [
  { label: "Top / Face", value: "50% 0%" },
  { label: "Upper", value: "50% 20%" },
  { label: "Center", value: "50% 50%" },
  { label: "Bottom", value: "50% 100%" },
];

/** Admin CMS panel for editing the Meet Our Team section header, member cards, photo upload, crop position, and order. */
export function AdminTeamPanel({
  teamMembers,
  settings,
  onReload,
  notify,
  onOpenVersions,
}: {
  teamMembers: TeamMemberItem[];
  settings: Array<{ key: string; valueJson: string }>;
  onReload: () => void;
  notify: (msg: string) => void;
  onOpenVersions: (target: { type: string; id: string; title: string }) => void;
}) {
  const existingSetting = settings.find((s) => s.key === "team_section");
  let initialSec: { eyebrow?: string; heading?: string; subtitle?: string } = {};
  try {
    if (existingSetting?.valueJson) initialSec = JSON.parse(existingSetting.valueJson);
  } catch {
    initialSec = {};
  }

  const [eyebrow, setEyebrow] = useState(initialSec.eyebrow || "Leadership");
  const [heading, setHeading] = useState(initialSec.heading || "Meet Our Team");
  const [subtitle, setSubtitle] = useState(initialSec.subtitle || "");
  const [savingHeader, setSavingHeader] = useState(false);

  const [editing, setEditing] = useState<TeamMemberItem | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingMember, setSavingMember] = useState(false);

  const saveSectionHeader = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingHeader(true);
    try {
      const res = await fetch("/api/admin/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity: "SiteSetting",
          payload: {
            key: "team_section",
            value: {
              eyebrow: eyebrow.trim() || "Leadership",
              heading: heading.trim() || "Meet Our Team",
              subtitle: subtitle.trim(),
            },
          },
        }),
      });
      if (res.ok) {
        notify("Updated Meet Our Team section heading.");
        onReload();
      } else {
        notify("Failed to save section header.");
      }
    } finally {
      setSavingHeader(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editing) return;
    setUploadingPhoto(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "team");
      fd.append("altText", editing.name || file.name);
      const res = await fetch("/api/admin/upload", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.asset?.url) {
        setEditing({ ...editing, imageUrl: data.asset.url });
        notify("Uploaded new team photo. Save member to apply.");
      } else {
        notify(data?.error || "Photo upload failed.");
      }
    } finally {
      setUploadingPhoto(false);
      e.target.value = "";
    }
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSavingMember(true);
    try {
      const res = await fetch("/api/admin/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity: "TeamMember", payload: editing }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        notify(`Saved team member "${editing.name}" (version snapshot recorded).`);
        setEditing(null);
        onReload();
      } else {
        notify(data?.error || "Failed to save team member.");
      }
    } finally {
      setSavingMember(false);
    }
  };

  const handleDeleteMember = async (m: TeamMemberItem) => {
    if (!m.id || !confirm(`Remove "${m.name}" from Meet Our Team?`)) return;
    const res = await fetch("/api/admin/content", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entity: "TeamMember",
        action: "DELETE",
        payload: { id: m.id, name: m.name },
      }),
    });
    if (res.ok) {
      notify(`Removed "${m.name}".`);
      onReload();
    } else {
      notify("Failed to delete team member.");
    }
  };

  const handleToggleVisible = async (m: TeamMemberItem) => {
    const res = await fetch("/api/admin/content", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entity: "TeamMember",
        payload: {
          ...m,
          isVisible: !m.isVisible,
          changeNote: `${!m.isVisible ? "Shown" : "Hidden"} on website`,
        },
      }),
    });
    if (res.ok) {
      notify(`"${m.name}" is now ${!m.isVisible ? "visible" : "hidden"}.`);
      onReload();
    }
  };

  const handleMove = async (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= teamMembers.length) return;
    const reordered = [...teamMembers];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(nextIdx, 0, moved);
    const orderedIds = reordered.map((m) => m.id).filter(Boolean);
    const res = await fetch("/api/admin/content", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entity: "TeamMember",
        action: "REORDER",
        payload: { orderedIds },
      }),
    });
    if (res.ok) {
      notify(`Moved "${moved.name}" to position #${nextIdx + 1}.`);
      onReload();
    }
  };

  if (editing) {
    const pos = parseImagePosition(editing.imagePosition);
    const updateAxis = (axis: "x" | "y", val: number) => {
      const nextX = axis === "x" ? val : pos.x;
      const nextY = axis === "y" ? val : pos.y;
      setEditing({ ...editing, imagePosition: `${nextX}% ${nextY}%` });
    };

    return (
      <form
        onSubmit={handleSaveMember}
        className="rounded-2xl border border-slate-200 bg-white p-6 space-y-6"
      >
        <div className="flex items-center justify-between border-b pb-3">
          <h3 className="font-heading text-lg font-bold text-[#0A0F1A]">
            {editing.id ? `Editing Team Member: ${editing.name}` : "Add Team Member"}
          </h3>
          <button
            type="button"
            onClick={() => setEditing(null)}
            className="text-xs font-semibold text-slate-500 hover:text-slate-800 px-2"
          >
            Cancel
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          <div className="lg:col-span-2 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Full Name</label>
                <input
                  required
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="e.g. Oshan Ekanayake"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Role / Title</label>
                <input
                  required
                  value={editing.role}
                  onChange={(e) => setEditing({ ...editing, role: e.target.value })}
                  placeholder="e.g. Head of Engineering — Full Stack Development"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Description (Bio)</label>
              <textarea
                required
                rows={4}
                value={editing.bio}
                onChange={(e) => setEditing({ ...editing, bio: e.target.value })}
                className="w-full rounded-xl border border-slate-300 p-3 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Photo URL / Path
                </label>
                <input
                  value={editing.imageUrl || ""}
                  onChange={(e) => setEditing({ ...editing, imageUrl: e.target.value })}
                  placeholder="/assets/team_1.jpg or /api/media/..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="inline-flex items-center justify-center gap-2 w-full rounded-xl border border-[#0A192F] bg-[#F8FAFC] px-4 py-2 text-xs font-bold text-[#0A192F] cursor-pointer hover:bg-slate-100 transition">
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingPhoto ? "Uploading photo..." : "Upload New Photo"}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoUpload}
                    disabled={uploadingPhoto}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* Photo crop position inside circular frame */}
            <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[#0A0F1A]">
                    Photo Crop Position ({normalizeImagePosition(editing.imagePosition)})
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Adjust how the photo is framed inside the circular portrait.
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {POSITION_PRESETS.map((preset) => (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => setEditing({ ...editing, imagePosition: preset.value })}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border transition ${
                        normalizeImagePosition(editing.imagePosition) === preset.value
                          ? "bg-[#0A192F] text-white border-[#0A192F]"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex justify-between text-[11px] font-semibold text-slate-600 mb-1">
                    <span>Horizontal Position (Left ↔ Right)</span>
                    <span>{pos.x}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={pos.x}
                    onChange={(e) => updateAxis("x", Number(e.target.value))}
                    className="w-full accent-[#1D4ED8]"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] font-semibold text-slate-600 mb-1">
                    <span>Vertical Position (Top ↔ Bottom)</span>
                    <span>{pos.y}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={pos.y}
                    onChange={(e) => updateAxis("y", Number(e.target.value))}
                    className="w-full accent-[#1D4ED8]"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Display Order Position (0 = first)
                </label>
                <input
                  type="number"
                  min={0}
                  value={editing.sortOrder}
                  onChange={(e) =>
                    setEditing({ ...editing, sortOrder: Number(e.target.value || 0) })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#0A0F1A] mt-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editing.isVisible}
                  onChange={(e) => setEditing({ ...editing, isVisible: e.target.checked })}
                  className="h-4 w-4 accent-[#1D4ED8]"
                />
                Visible on Homepage &amp; Team Page
              </label>
            </div>
          </div>

          {/* Live preview card */}
          <div className="rounded-2xl border border-dashed border-slate-300 bg-[#F8FAFC] p-4 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 text-center">
              Live Card Preview
            </div>
            <TeamMemberCard
              name={editing.name || "Team Member Name"}
              role={editing.role || "ROLE TITLE"}
              imageUrl={editing.imageUrl}
              imagePosition={editing.imagePosition}
              bio={editing.bio || "Member description appears here..."}
              headingAs="h3"
            />
          </div>
        </div>

        <div className="flex items-center gap-3 pt-2 border-t">
          <button
            type="submit"
            disabled={savingMember}
            className="rounded-full bg-[#0A192F] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#1E3A8A] disabled:opacity-60"
          >
            {savingMember ? "Saving..." : "Save & Snapshot Version"}
          </button>
          <button
            type="button"
            onClick={() => setEditing(null)}
            className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-600"
          >
            Cancel
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-6">
      {/* Section Heading Settings */}
      <form
        onSubmit={saveSectionHeader}
        className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-heading text-base font-bold text-[#0A0F1A]">
            Meet Our Team Section Header
          </h3>
          <button
            type="submit"
            disabled={savingHeader}
            className="rounded-full bg-[#0A192F] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#1E3A8A] disabled:opacity-60"
          >
            {savingHeader ? "Saving..." : "Save Section Header"}
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Eyebrow Label</label>
            <input
              value={eyebrow}
              onChange={(e) => setEyebrow(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Section Title</label>
            <input
              value={heading}
              onChange={(e) => setHeading(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Optional Subtitle</label>
            <input
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Optional description under Meet Our Team"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
      </form>

      {/* Member Cards Manager */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-600">
            Reorder cards using the arrows, or edit any member&apos;s photo, focal position, name, role, and description.
          </p>
          <button
            type="button"
            onClick={() =>
              setEditing({
                name: "",
                role: "",
                imageUrl: "/assets/team_1.jpg",
                imagePosition: "50% 0%",
                bio: "",
                sortOrder: teamMembers.length,
                isVisible: true,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0A192F] px-4 py-2 text-xs font-bold text-white hover:bg-[#1E3A8A]"
          >
            <Plus className="h-3.5 w-3.5" /> Add Team Member
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {teamMembers.map((m, idx) => (
            <div
              key={m.id || idx}
              className="rounded-xl border border-slate-200 bg-white p-4 flex items-start justify-between gap-4"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <img
                  src={m.imageUrl || "/assets/team_1.jpg"}
                  alt={m.name}
                  style={{ objectPosition: normalizeImagePosition(m.imagePosition) }}
                  className="h-16 w-16 rounded-full object-cover border border-slate-200 shrink-0"
                />
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-[#0A192F]/10 px-2 py-0.5 text-[10px] font-bold text-[#0A192F]">
                      Position #{idx + 1}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        m.isVisible
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {m.isVisible ? "Visible" : "Hidden"}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-mono text-slate-600">
                      Crop: {normalizeImagePosition(m.imagePosition)}
                    </span>
                  </div>
                  <div className="font-bold text-sm text-[#0A0F1A] truncate">{m.name}</div>
                  <div className="text-[11px] font-semibold text-[#1D4ED8] uppercase tracking-wide truncate">
                    {m.role}
                  </div>
                  <p className="text-xs text-slate-600 line-clamp-2">{m.bio}</p>
                </div>
              </div>

              <div className="flex flex-col items-end gap-1.5 shrink-0">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => handleMove(idx, -1)}
                    title="Move earlier"
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-35"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === teamMembers.length - 1}
                    onClick={() => handleMove(idx, 1)}
                    title="Move later"
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-35"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleVisible(m)}
                    title={m.isVisible ? "Hide on website" : "Show on website"}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                  >
                    {m.isVisible ? (
                      <Eye className="h-3.5 w-3.5" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5" />
                    )}
                  </button>
                  {m.id && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenVersions({
                          type: "TeamMember",
                          id: m.id!,
                          title: m.name,
                        })
                      }
                      title="Version History & Rollback"
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                    >
                      <History className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDeleteMember(m)}
                    title="Remove team member"
                    className="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setEditing({
                      ...m,
                      imagePosition: normalizeImagePosition(m.imagePosition),
                    })
                  }
                  className="rounded-full bg-[#0A192F] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1E3A8A]"
                >
                  Edit
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

