import React from "react";
import { normalizeImagePosition } from "@/lib/sanitize";

export interface TeamMemberCardProps {
  name: string;
  role: string;
  imageUrl?: string | null;
  imagePosition?: string | null;
  bio: string;
  headingAs?: "h2" | "h3";
}

/** Displays a single leadership or delivery team member card with circular headshot. */
export function TeamMemberCard({
  name,
  role,
  imageUrl,
  imagePosition,
  bio,
  headingAs = "h3",
}: TeamMemberCardProps) {
  const Heading = headingAs;
  const objectPosition = normalizeImagePosition(imagePosition);

  return (
    <div className="h-full rounded-2xl border border-slate-200 bg-white p-6 shadow-sm text-center flex flex-col items-center">
      <img
        src={imageUrl || "/assets/team_1.jpg"}
        alt={name}
        loading="lazy"
        decoding="async"
        style={{ objectPosition }}
        className="h-24 w-24 rounded-full object-cover mx-auto border-2 border-[#0A192F]/15 shadow-sm"
      />
      <div className="mt-4 text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
        {role}
      </div>
      <Heading className="font-heading mt-1 text-lg font-bold text-[#0A0F1A]">
        {name}
      </Heading>
      <p className="mt-2 text-xs text-slate-600 leading-relaxed">{bio}</p>
    </div>
  );
}

