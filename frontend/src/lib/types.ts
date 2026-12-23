export type Verdict =
  | "VERIFIED"
  | "CHIMERA_MISMATCH"
  | "RETRACTED"
  | "FABRICATED_OR_UNRESOLVED"
  | "REGISTRY_UNAVAILABLE";

export interface CitationRecord {
  registry?: string;
  doi?: string | null;
  pmid?: string | null;
  arxiv_id?: string | null;
  title?: string;
  authors?: string[];
  authors_total?: number;
  year?: number | null;
  journal?: string | null;
  url?: string | null;
  citation_count?: number;
  is_retracted?: boolean;
  retraction_notices?: string[];
}

export interface CitationResult {
  verified: boolean;
  verdict: Verdict;
  identifier_type?: string;
  registry?: string | null;
  query?: string;
  source_label?: string;
  raw_context?: string;
  cached?: boolean;
  claimed?: {
    title?: string | null;
    author?: string | null;
    year?: number | null;
  };
  record?: CitationRecord;
  checks?: {
    title_similarity?: number;
    author_match?: boolean;
    year_delta?: number;
    metadata_compared?: boolean;
    compared_fields?: string[];
  };
  issues?: string[];
  recommendation?: string;
  bibtex?: string;
  ris?: string;
  apa?: string;
}

export interface LockedPreview {
  index: number;
  source_label: string;
  identifier_preview: string;
  claimed_year?: number | null;
  locked: true;
}

export interface AuditReportData {
  audit_id: string;
  account_id?: string;
  filename: string;
  file_format: string;
  free_limit: number;
  daily_free_limit?: number;
  daily_free_remaining?: number;
  daily_quota_exhausted?: boolean;
  is_unlocked: boolean;
  exports_unlocked?: boolean;
  preview_incomplete?: boolean;
  unlock_source: string;
  verification_hash: string | null;
  elapsed_ms: number;
  total_citations: number;
  audited_citations: number;
  locked_citations: number;
  verified_count: number;
  metadata_verified_count?: number;
  id_only_count?: number;
  chimera_count: number;
  fabricated_count: number;
  retracted_count: number;
  unavailable_count: number;
  integrity_score: number;
  results: CitationResult[];
  locked_previews: LockedPreview[];
  summary: string;
  created_at?: number;
}

export interface AccountInfo {
  account_id: string;
  email?: string | null;
  tier: "free" | "pro";
  single_pass_credits: number;
  mini_pass_credits?: number;
  short_pass_credits?: number;
  stripe_customer_id?: string | null;
  access_key?: string | null;
}

export interface SearchLiteratureResult {
  registry: string;
  title: string;
  authors: string[];
  year?: number | null;
  journal?: string | null;
  doi?: string | null;
  pmid?: string | null;
  url?: string | null;
  open_access_url?: string | null;
  citation_count?: number;
  is_retracted?: boolean;
  clinical_metrics?: {
    sample_sizes?: string[];
    hazard_ratios?: string[];
    confidence_intervals?: string[];
    p_values?: string[];
    targets?: string[];
  };
  bibtex?: string;
  ris?: string;
  apa?: string;
}

export interface HealthInfo {
  status: string;
  version: string;
  citeguard_mcp_version: string;
  cache_backend: string;
  storage_backend: string;
  stripe_mode: string;
  free_citation_limit: number;
  free_daily_citation_limit?: number;
  mini_pass_citation_limit?: number;
  short_pass_citation_limit?: number;
  mini_pass_eur_cents?: number;
  short_pass_eur_cents?: number;
}

export interface RecentAuditSummary {
  audit_id: string;
  filename: string;
  file_format: string;
  total_citations: number;
  audited_citations: number;
  locked_citations: number;
  integrity_score: number;
  is_unlocked: boolean;
  exports_unlocked?: boolean;
  unlock_source?: string;
  created_at?: number;
}

export interface AuditJobStatus {
  job_id: string;
  status: "running" | "completed" | "failed";
  filename: string;
  total_citations: number;
  target_citations: number;
  completed_citations: number;
  audit_id?: string | null;
  audit?: AuditReportData | null;
  error?: string | null;
}
