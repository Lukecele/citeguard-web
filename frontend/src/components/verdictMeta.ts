import type { Verdict } from "@/lib/types";

export const VERDICT_META: Record<
  Verdict,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    borderClass: string;
    dotClass: string;
  }
> = {
  VERIFIED: {
    label: "Verified Registry Match",
    shortLabel: "VERIFIED",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    borderClass: "border-l-emerald-500",
    dotClass: "bg-emerald-500",
  },
  CHIMERA_MISMATCH: {
    label: "Chimera Hallucination",
    shortLabel: "CHIMERA",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-300",
    borderClass: "border-l-amber-500",
    dotClass: "bg-amber-500",
  },
  RETRACTED: {
    label: "Retracted Paper",
    shortLabel: "RETRACTED",
    badgeClass: "bg-rose-50 text-rose-800 border-rose-300",
    borderClass: "border-l-rose-600",
    dotClass: "bg-rose-600",
  },
  FABRICATED_OR_UNRESOLVED: {
    label: "Fabricated / Unresolved",
    shortLabel: "FABRICATED",
    badgeClass: "bg-red-50 text-red-800 border-red-300",
    borderClass: "border-l-red-600",
    dotClass: "bg-red-600",
  },
  REGISTRY_UNAVAILABLE: {
    label: "Registry Unavailable",
    shortLabel: "UNAVAILABLE",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-300",
    borderClass: "border-l-slate-400",
    dotClass: "bg-slate-400",
  },
};
