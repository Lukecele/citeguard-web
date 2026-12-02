"use client";

import { useRef, useState } from "react";
import {
  FileText,
  FlaskConical,
  Loader2,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  X,
} from "lucide-react";

interface UploadWorkbenchProps {
  loading: boolean;
  freeLimit: number;
  progress?: { completed: number; target: number; total: number } | null;
  onRunAudit: (files: File[], text: string) => Promise<void>;
  onRunDemo: () => Promise<void>;
}

const ACCEPTED = ".pdf,.docx,.tex,.bib,.bbl,.ris,.nbib,.enw,.md,.txt,.zip";

export default function UploadWorkbench({
  loading,
  freeLimit,
  progress,
  onRunAudit,
  onRunDemo,
}: UploadWorkbenchProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [pastedText, setPastedText] = useState("");
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const incoming = Array.from(files);
    setSelectedFiles((prev) => {
      const merged = [...prev];
      for (const f of incoming) {
        if (!merged.some((m) => m.name === f.name && m.size === f.size)) {
          merged.push(f);
        }
      }
      return merged.slice(0, 10);
    });
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const removeFile = (idx: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== idx));
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || (selectedFiles.length === 0 && !pastedText.trim())) return;
    await onRunAudit(selectedFiles, pastedText);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        onClick={() => fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        className={`group cursor-pointer rounded-2xl border-2 border-dashed p-7 text-center transition-all ${
          isDragging
            ? "border-emerald-500 bg-emerald-50/60 shadow-sm"
            : selectedFiles.length > 0
              ? "border-emerald-400 bg-emerald-50/40"
              : "border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-white"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ACCEPTED}
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />

        {selectedFiles.length > 0 ? (
          <div className="flex flex-col items-center gap-2.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <FileText className="h-6 w-6" />
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {selectedFiles.map((f, idx) => (
                <div
                  key={`${f.name}-${idx}`}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-xs shadow-2xs"
                >
                  <span className="max-w-[200px] truncate font-semibold text-slate-900 sm:max-w-[300px]">
                    {f.name}
                  </span>
                  <span className="shrink-0 font-mono text-slate-500">{(f.size / 1024).toFixed(1)} KB</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeFile(idx);
                    }}
                    aria-label={`Remove ${f.name}`}
                    className="rounded-full p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-900"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-500">
              Ready for forensic verification ({selectedFiles.length} file{selectedFiles.length > 1 ? "s" : ""})
            </p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm transition-transform group-hover:scale-105">
              <UploadCloud className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-slate-900">
              Drop manuscript, LaTeX/BibTeX, or Zotero/PubMed files here, or{" "}
              <span className="text-emerald-700 underline decoration-emerald-400 underline-offset-4">
                browse files
              </span>
            </p>
            <p className="text-xs text-slate-500">
              Supports <span className="font-mono">.pdf</span>,{" "}
              <span className="font-mono">.docx</span>,{" "}
              <span className="font-mono">.tex + .bib/.bbl</span>,{" "}
              <span className="font-mono">.ris</span> / <span className="font-mono">.nbib</span> /{" "}
              <span className="font-mono">.enw</span>,{" "}
              <span className="font-mono">.zip</span> (Overleaf),{" "}
              <span className="font-mono">.md</span> · Free preview for first {freeLimit} citations
            </p>
          </div>
        )}
      </div>

      <div className="relative">
        <label htmlFor="manuscript-paste" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500">
          Or paste References, BibTeX/BibLaTeX, RIS/NBIB, LaTeX, or LLM Draft directly
        </label>
        <textarea
          id="manuscript-paste"
          rows={4}
          value={pastedText}
          onChange={(e) => setPastedText(e.target.value)}
          placeholder="Paste DOIs (10.1038/s41586-021-03819-2), PMID:34265844, arXiv:1706.03762, @article{...} BibTeX/BibLaTeX, Zotero RIS, PubMed NBIB, or full APA/Vancouver references..."
          className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
        />
      </div>

      {loading && progress && progress.target > 0 && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-950">
            <span>
              Verifying citations across 5 registries ({progress.completed} / {progress.target}
              {progress.total > progress.target ? ` of ${progress.total} extracted` : ""})
            </span>
            <span className="font-mono">
              {Math.min(100, Math.round((progress.completed / progress.target) * 100))}%
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-emerald-200/70">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-300"
              style={{
                width: `${Math.max(6, Math.min(100, Math.round((progress.completed / progress.target) * 100)))}%`,
              }}
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={onRunDemo}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-xs transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50"
        >
          <FlaskConical className="h-4 w-4 text-amber-600" />
          Load Forensic Demo (4 verdicts)
        </button>

        <button
          type="submit"
          disabled={loading || (selectedFiles.length === 0 && !pastedText.trim())}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Auditing against 5 registries...
            </>
          ) : (
            <>
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Run Citation Audit
              <Sparkles className="h-3.5 w-3.5 text-slate-300" />
            </>
          )}
        </button>
      </div>
    </form>
  );
}
