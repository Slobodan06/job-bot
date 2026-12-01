export type User = {
  id: string;
  email: string;
  name: string;
  avatar_url: string;
  headline: string;
  target_role: string;
  location: string;
  bio: string;
  role: "owner" | "member";
  email_verified: boolean;
  has_access: boolean;
  /** Owner, or a member allowed to see/edit every member's tracked applications. */
  can_manage_applications: boolean;
  /** Bidders' applications are what delegated managers see; team members' are hidden from them. */
  member_type: MemberType;
  /** Can open Team applications (team members see their assigned bidders, read-only). */
  can_view_team_applications: boolean;
  /** Owner-controlled per member: may use the Resume builder's "Application questions" tab. */
  can_use_application_questions: boolean;
  /** Owner-controlled per member: may use the browser extension's Auto-fill button. */
  can_use_autofill: boolean;
  /** Whether this member saved a base resume (team members' bidders work from it). */
  has_base_resume: boolean;
  /** Bidders: the team member they work under. */
  assigned_team_member_id: string | null;
  cv_template_key: string;
  cv_template_label: string;
  created_at: string | null;
  updated_at: string | null;
};

export type MemberType = "team_member" | "bidder";

export const MEMBER_TYPE_LABEL: Record<MemberType, string> = {
  team_member: "Team member",
  bidder: "Bidder",
};

export type AuthResponse = {
  access_token: string;
  token_type: string;
  user: User;
};

export type AuthResult = {
  status: "pending_verification" | "pending_access" | "authenticated";
  message: string;
  email: string;
  access_token?: string | null;
  user?: User | null;
};

export type ProfileUpdatePayload = {
  name?: string;
  headline?: string;
  target_role?: string;
  location?: string;
  bio?: string;
};

const TOKEN_KEY = "jobbot_access_token";

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

/** Fired when the server says this browser's session has ended. */
export const SESSION_ENDED_EVENT = "jobbot:session-ended";

function notifySessionEnded(message: string) {
  setStoredToken(null);
  window.dispatchEvent(new CustomEvent(SESSION_ENDED_EVENT, { detail: message }));
}

export async function parseError(res: Response): Promise<string> {
  if (res.status === 401 && res.headers.get("X-Session-Ended")) {
    let message = "You were signed out. Please sign in again.";
    try {
      const data = await res.clone().json();
      if (typeof data?.detail === "string") message = data.detail;
    } catch {
      /* keep default */
    }
    notifySessionEnded(message);
    return message;
  }
  try {
    const data = await res.json();
    if (typeof data?.detail === "string") return data.detail;
    if (typeof data?.detail?.message === "string") return data.detail.message;
    if (Array.isArray(data?.detail)) {
      return data.detail.map((d: { msg?: string }) => d.msg).filter(Boolean).join(", ") || res.statusText;
    }
  } catch {
    /* ignore */
  }
  return res.statusText || `Request failed (${res.status})`;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  const authToken = token ?? getStoredToken();
  if (authToken) headers.set("Authorization", `Bearer ${authToken}`);

  const res = await fetch(path, { ...options, headers });
  if (!res.ok) {
    const detail = await res
      .clone()
      .json()
      .then((data) => data?.detail)
      .catch(() => undefined);
    throw new ApiError(await parseError(res), res.status, detail);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** An HTTP error that keeps the server's structured `detail` (e.g. job-filter block reasons). */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly detail: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export type JobFilterReason = {
  category: "hybrid" | "onsite" | "federal";
  label: string;
  evidence: string;
};

export type JobFilterBlock = {
  code: "job_filter_blocked";
  message: string;
  reasons: JobFilterReason[];
};

export function jobFilterBlockFrom(error: unknown): JobFilterBlock | null {
  if (!(error instanceof ApiError)) return null;
  const detail = error.detail as Partial<JobFilterBlock> | undefined;
  return detail?.code === "job_filter_blocked" ? (detail as JobFilterBlock) : null;
}

export function userHasTemplate(user: User | null): boolean {
  return Boolean(user?.cv_template_key);
}

export function userCanBuild(user: User | null): boolean {
  if (!user) return false;
  if (user.role === "owner") return true;
  return user.email_verified && user.has_access;
}

export function userIsOwner(user: User | null): boolean {
  return user?.role === "owner";
}

export const authApi = {
  register(email: string, password: string, name: string) {
    return apiFetch<AuthResult>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, name }),
    });
  },
  login(email: string, password: string) {
    return apiFetch<AuthResult>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  },
  verifyEmail(token: string) {
    return apiFetch<AuthResult>(`/api/auth/verify-email?token=${encodeURIComponent(token)}`);
  },
  resendVerification(email: string) {
    return apiFetch<{ message: string }>("/api/auth/resend-verification", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  },
  me(token?: string) {
    return apiFetch<User>("/api/auth/me", {}, token);
  },
  /** Ends the session on the server too, so the token stops working everywhere. */
  logout() {
    return apiFetch<void>("/api/auth/logout", { method: "POST" });
  },
  updateProfile(payload: ProfileUpdatePayload) {
    return apiFetch<User>("/api/auth/profile", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
  changePassword(currentPassword: string, newPassword: string) {
    return apiFetch<{ message: string }>("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    });
  },
};

export type AppliedResume = {
  file_id: string;
  filename: string;
  content_type: string;
  size: number;
  source: "attached_by_extension" | "selected_on_page" | "uploaded_manually";
  stored_at: string | null;
};

export type JobApplication = {
  id: string;
  job_url: string;
  ats: string;
  company: string;
  job_title: string;
  location: string;
  status: string;
  resume_variant_id: string | null;
  notes: string;
  scores: Record<string, number>;
  applied_resume: AppliedResume | null;
  /** Whether the posting text was saved with the application. */
  has_jd: boolean;
  /** Full posting text — only returned by `get(id)`, not by lists. */
  jd_text?: string | null;
  /** Only on search results: why this job came up. */
  match?: SearchMatch | null;
  /** Present on the manager's view: whose tracker this job is in. */
  member?: MemberRef;
  created_at: string | null;
  updated_at: string | null;
  submitted_at: string | null;
};

export type SearchMatch = {
  score: number;
  matched_terms: string[];
  /** Where the terms were found: "company", "title", "job link", "job description", … */
  fields: string[];
  /** Job-description passage around the first hit. */
  snippet: string;
  /** The pasted link is this exact job. */
  exact_link: boolean;
};

export const APPLICATION_STATUSES = [
  "detected",
  "drafting",
  "ready",
  "submitted",
  "assessment",
  "interviewing",
  "offer",
  "rejected",
  "withdrawn",
] as const;

/** Applied-date filter: local calendar days (YYYY-MM-DD), both inclusive, either open. */
export type DateRange = { date_from?: string; date_to?: string };

/** Query string for tracker requests; dates are read in the viewer's own time zone. */
function trackerQuery(params: Record<string, string | number | undefined | null>): string {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v != null && v !== "" && qs.set(k, String(v)));
  if ((qs.has("date_from") || qs.has("date_to") || qs.has("day")) && !qs.has("tz")) qs.set("tz", viewerTimeZone());
  return qs.toString() ? `?${qs}` : "";
}

export const applicationsApi = {
  list(params: { status?: string; q?: string; cursor?: string; limit?: number } & DateRange = {}) {
    return apiFetch<ApplicationList>(`/api/applications${trackerQuery(params)}`);
  },
  stats(range: DateRange = {}) {
    return apiFetch<{ total: number; by_status: Record<string, number> }>(
      `/api/applications/stats${trackerQuery(range)}`,
    );
  },
  get(id: string) {
    return apiFetch<JobApplication>(`/api/applications/${id}`);
  },
  /** Manual insert from the dashboard; fails (409) if the job URL is already tracked. */
  create(body: ApplicationInput) {
    return apiFetch<JobApplication>("/api/applications?strict=true", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },
  update(id: string, patch: Partial<ApplicationInput>) {
    return apiFetch<JobApplication>(`/api/applications/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },
  remove(id: string) {
    return apiFetch<void>(`/api/applications/${id}`, { method: "DELETE" });
  },
  uploadResume(id: string, file: File) {
    const body = new FormData();
    body.append("resume", file);
    return apiFetch<JobApplication>(`/api/applications/${id}/resume`, { method: "PUT", body });
  },
  removeResume(id: string) {
    return apiFetch<JobApplication>(`/api/applications/${id}/resume`, { method: "DELETE" });
  },
  downloadResume(app: JobApplication) {
    return downloadWithAuth(`/api/applications/${app.id}/resume`, app.applied_resume?.filename || "resume");
  },
};

/** The download needs the bearer token, so fetch it and hand the browser a blob. */
async function downloadWithAuth(path: string, filename: string) {
  const token = getStoredToken();
  const res = await fetch(path, { headers: token ? { Authorization: `Bearer ${token}` } : undefined });
  if (!res.ok) throw new Error(await parseError(res));
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** `search_terms`: how the search box was read (empty when not searching), for highlighting. */
type ApplicationList = { items: JobApplication[]; next_cursor: string | null; search_terms?: string[] };
type ApplicationStats = { total: number; by_status: Record<string, number> };

/** What the tracker table needs — implemented for a member's own tracker and for the manager's view. */
export type TrackerApi = {
  list(params: { status?: string; q?: string; limit?: number } & DateRange): Promise<ApplicationList>;
  stats(range?: DateRange): Promise<ApplicationStats>;
  /** One application including its full job description. */
  get(id: string): Promise<JobApplication>;
  create(body: ApplicationInput): Promise<JobApplication>;
  update(id: string, patch: Partial<ApplicationInput>): Promise<JobApplication>;
  remove(id: string): Promise<void>;
  uploadResume(id: string, file: File): Promise<JobApplication>;
  removeResume(id: string): Promise<JobApplication>;
  downloadResume(app: JobApplication): Promise<void>;
};

export type MemberRef = { id: string; name: string; email: string };

export type MemberTrackingSummary = {
  member: MemberRef;
  role: "owner" | "member";
  member_type: MemberType;
  has_access: boolean;
  total: number;
  by_status: Record<string, number>;
  last_applied_at: string | null;
  last_activity_at: string | null;
};

const ADMIN_APPS = "/api/admin/applications";

/** The viewer's IANA time zone, so "a day" means their calendar day. */
export const viewerTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/**
 * Manager access to members' trackers. `memberId` scopes list/stats/create to one member;
 * `day` (YYYY-MM-DD, viewer's time zone) narrows list/stats to jobs applied that day.
 */
export function adminApplicationsApi(memberId: string | null, day: string | null = null): TrackerApi {
  const scope = (params: Record<string, string | number | undefined>) =>
    trackerQuery({ ...params, day, member_id: memberId });
  return {
    list: (params) => apiFetch<ApplicationList>(`${ADMIN_APPS}${scope(params)}`),
    stats: (range = {}) => apiFetch<ApplicationStats>(`${ADMIN_APPS}/stats${scope(range)}`),
    get: (id) => apiFetch<JobApplication>(`${ADMIN_APPS}/${id}`),
    create(body) {
      if (!memberId) return Promise.reject(new Error("Pick a member first."));
      return apiFetch<JobApplication>(`${ADMIN_APPS}${scope({})}`, { method: "POST", body: JSON.stringify(body) });
    },
    update: (id, patch) =>
      apiFetch<JobApplication>(`${ADMIN_APPS}/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
    remove: (id) => apiFetch<void>(`${ADMIN_APPS}/${id}`, { method: "DELETE" }),
    uploadResume(id, file) {
      const body = new FormData();
      body.append("resume", file);
      return apiFetch<JobApplication>(`${ADMIN_APPS}/${id}/resume`, { method: "PUT", body });
    },
    removeResume: (id) => apiFetch<JobApplication>(`${ADMIN_APPS}/${id}/resume`, { method: "DELETE" }),
    downloadResume: (app) =>
      downloadWithAuth(`${ADMIN_APPS}/${app.id}/resume`, app.applied_resume?.filename || "resume"),
  };
}

export type DailyApplications = {
  days: { date: string; count: number; members: { id: string; name: string; count: number }[] }[];
  total: number;
  tz: string;
};

export const adminTrackingApi = {
  summary() {
    return apiFetch<MemberTrackingSummary[]>(`${ADMIN_APPS}/summary`);
  },
  daily(memberId: string | null, days: number) {
    const qs = new URLSearchParams({ days: String(days), tz: viewerTimeZone() });
    if (memberId) qs.set("member_id", memberId);
    return apiFetch<DailyApplications>(`${ADMIN_APPS}/daily?${qs}`);
  },
};

export type ApplicationInput = {
  job_url: string;
  company?: string;
  job_title?: string;
  location?: string;
  status?: string;
  notes?: string;
  jd_text?: string;
  submitted_at?: string | null;
};

export type ExtensionProfile = {
  name: string;
  email: string;
  has_base_resume: boolean;
  autofill_profile: Record<string, unknown>;
  /** Bidders: the profile shown is their team member's and can't be edited. */
  read_only: boolean;
  profile_owner_name: string;
};

export const extensionApi = {
  getProfile() {
    return apiFetch<ExtensionProfile>("/api/extension/profile");
  },
  saveProfile(profile: Record<string, unknown>) {
    return apiFetch<ExtensionProfile>("/api/extension/profile", {
      method: "PUT",
      body: JSON.stringify(profile),
    });
  },
};

export type JobListing = {
  title: string;
  company: string;
  location: string;
  url: string;
  source: string;
  remote: boolean;
  employment_type: string;
  posted_at: string | null;
  description_snippet: string;
};

export const jobSearchApi = {
  search(params: {
    keyword: string;
    country?: string;
    remote?: boolean;
    posted_within_days?: number;
    page?: number;
  }) {
    const qs = new URLSearchParams();
    qs.set("keyword", params.keyword);
    qs.set("country", params.country || "us");
    qs.set("remote", String(params.remote ?? true));
    qs.set("posted_within_days", String(params.posted_within_days ?? 1));
    qs.set("page", String(params.page ?? 1));
    return apiFetch<{ items: JobListing[]; count: number }>(`/api/jobs/search?${qs.toString()}`);
  },
};

export type JobBoard = {
  id: string;
  platform: string;
  company: string;
  board_url: string;
  added_at: string | null;
  last_synced_at: string | null;
  job_count: number;
};

export type PlatformCredential = {
  platform: string;
  label: string;
  has_key: boolean;
  updated_at: string | null;
  signup_url: string;
  signup_note: string;
};

export class ApiKeyRequiredError extends Error {
  platform: string;
  label: string;
  signupUrl: string;
  signupNote: string;
  constructor(platform: string, label: string, message: string, signupUrl: string, signupNote: string) {
    super(message);
    this.name = "ApiKeyRequiredError";
    this.platform = platform;
    this.label = label;
    this.signupUrl = signupUrl;
    this.signupNote = signupNote;
  }
}

type AddJobBoardResult = {
  board: JobBoard;
  added_count: number;
  skipped_duplicate_count: number;
  filtered_out_count: number;
};

export const jobBoardsApi = {
  // Admin-only on the backend (get_owner_user) — a non-owner call fails with 403.
  async add(url: string): Promise<AddJobBoardResult> {
    const authToken = getStoredToken();
    const headers = new Headers({ "Content-Type": "application/json" });
    if (authToken) headers.set("Authorization", `Bearer ${authToken}`);
    const res = await fetch("/api/job-boards", {
      method: "POST",
      headers,
      body: JSON.stringify({ url }),
    });
    if (res.status === 428) {
      const data = await res.json().catch(() => ({}));
      const d = (data?.detail ?? {}) as {
        platform?: string;
        label?: string;
        message?: string;
        signup_url?: string;
        signup_note?: string;
      };
      throw new ApiKeyRequiredError(
        d.platform || "",
        d.label || "This platform",
        d.message || "This platform requires an API key.",
        d.signup_url || "",
        d.signup_note || "",
      );
    }
    if (!res.ok) throw new Error(await parseError(res));
    return (await res.json()) as AddJobBoardResult;
  },
  list() {
    return apiFetch<{ items: JobBoard[] }>("/api/job-boards");
  },
  remove(id: string) {
    return apiFetch<void>(`/api/job-boards/${id}`, { method: "DELETE" });
  },
  listJobs(platform?: string) {
    const qs = platform ? `?platform=${encodeURIComponent(platform)}` : "";
    return apiFetch<{ items: JobListing[]; count: number }>(`/api/job-boards/jobs${qs}`);
  },
  // Admin-only: manage per-platform API keys for sources that need them (e.g. ZipRecruiter).
  listPlatformCredentials() {
    return apiFetch<{ items: PlatformCredential[] }>("/api/job-boards/platform-credentials");
  },
  setPlatformCredential(platform: string, apiKey: string) {
    return apiFetch<PlatformCredential>(
      `/api/job-boards/platform-credentials/${encodeURIComponent(platform)}`,
      { method: "PUT", body: JSON.stringify({ api_key: apiKey }) },
    );
  },
  removePlatformCredential(platform: string) {
    return apiFetch<void>(`/api/job-boards/platform-credentials/${encodeURIComponent(platform)}`, {
      method: "DELETE",
    });
  },
};

export const resumeApi = {
  get() {
    return apiFetch<Record<string, unknown>>("/api/resume");
  },
  saveFromFile(file: File) {
    const body = new FormData();
    body.append("resume", file);
    return apiFetch<Record<string, unknown>>("/api/resume", { method: "POST", body });
  },
  remove() {
    return apiFetch<void>("/api/resume", { method: "DELETE" });
  },
  /** Whose base resume this user works from (bidders: their team member's). */
  access() {
    return apiFetch<ResumeAccess>("/api/resume/access");
  },
};

export type ResumeAccess = {
  /** Bidders: everything uses the assigned team member's base resume; no uploads. */
  uses_team_member_resume: boolean;
  team_member_name: string;
  /** Why a bidder can't generate yet (e.g. not assigned). */
  reason: string;
  has_base_resume: boolean;
  base_resume_name: string;
  base_resume_updated_at: string | null;
};

export const adminApi = {
  listMembers() {
    return apiFetch<User[]>("/api/admin/members");
  },
  listTemplates() {
    return apiFetch<Array<{ key: string; label: string; description: string; accent_color: string; layout_family: string }>>(
      "/api/admin/templates",
    );
  },
  setMemberAccess(memberId: string, hasAccess: boolean) {
    return apiFetch<User>(`/api/admin/members/${memberId}/access`, {
      method: "PATCH",
      body: JSON.stringify({ has_access: hasAccess }),
    });
  },
  setMemberPermissions(memberId: string, canManageApplications: boolean) {
    return apiFetch<User>(`/api/admin/members/${memberId}/permissions`, {
      method: "PATCH",
      body: JSON.stringify({ can_manage_applications: canManageApplications }),
    });
  },
  /** Permanently deletes the member, their tracked applications and stored resume files. */
  removeMember(memberId: string) {
    return apiFetch<{ email: string; applications_deleted: number; files_deleted: number }>(
      `/api/admin/members/${memberId}`,
      { method: "DELETE" },
    );
  },
  setMemberPassword(memberId: string, newPassword: string, signOutEverywhere = true) {
    return apiFetch<{ message: string }>(`/api/admin/members/${memberId}/password`, {
      method: "POST",
      body: JSON.stringify({ new_password: newPassword, sign_out_everywhere: signOutEverywhere }),
    });
  },
  setMemberType(memberId: string, memberType: MemberType) {
    return apiFetch<User>(`/api/admin/members/${memberId}/type`, {
      method: "PATCH",
      body: JSON.stringify({ member_type: memberType }),
    });
  },
  setApplicationQuestions(memberId: string, enabled: boolean) {
    return apiFetch<User>(`/api/admin/members/${memberId}/features`, {
      method: "PATCH",
      body: JSON.stringify({ application_questions: enabled }),
    });
  },
  setAutofill(memberId: string, enabled: boolean) {
    return apiFetch<User>(`/api/admin/members/${memberId}/features`, {
      method: "PATCH",
      body: JSON.stringify({ autofill: enabled }),
    });
  },
  setAssignment(memberId: string, teamMemberId: string | null) {
    return apiFetch<User>(`/api/admin/members/${memberId}/assignment`, {
      method: "PATCH",
      body: JSON.stringify({ team_member_id: teamMemberId }),
    });
  },
  setMemberTemplate(memberId: string, templateKey: string | null) {
    return apiFetch<User>(`/api/admin/members/${memberId}/template`, {
      method: "PATCH",
      body: JSON.stringify({ template_key: templateKey }),
    });
  },
};

export type TailorResponse = {
  tailored_resume: string;
  tailored_contact: string;
  tailored_summary: string;
  tailored_experience: string;
  tailored_skills: string;
  tailored_education: string;
  tailored_other: string;
  docx_base64: string;
  download_filename: string;
  pdf_base64: string;
  pdf_download_filename: string;
  keywords_highlighted: string[];
  experience_keywords_highlighted: string[];
  skills_keywords_highlighted: string[];
  ats_tips: string[];
  used_llm: boolean;
  openai_configured?: boolean;
  llm_error?: string;
  enable_bold_applied: boolean;
  export_mode?: string;
  template_key?: string;
  template_label?: string;
  match_scores?: Record<string, number>;
  gap_report?: string[];
  clarifying_questions?: string[];
  integration_report?: string[];
  audit_report?: {
    validation?: { status?: string; issues?: Array<{ severity?: string; claim?: string; reason?: string }> };
    scoring?: Record<string, unknown>;
    bullet_audit?: Array<Record<string, unknown>>;
    [key: string]: unknown;
  };
};

export type QualificationQuestion = {
  id: string;
  category: string;
  title: string;
  prompt: string;
  why_it_matters: string;
  detail_prompt: string;
  suggested_details: string[];
  missing_requirements: string[];
  confirmation_claim: string;
  example_answer: string;
  example_skills: string;
  skills_prompt: string;
  details_required_when_yes: boolean;
};

export type QualificationAnalysisResponse = {
  target_role: string;
  intro: string;
  questions: QualificationQuestion[];
  already_supported: string[];
  question_count: number;
};

export type CandidateQualificationAnswer = {
  question_id?: string;
  category?: string;
  question: string;
  answer: string;
};

export const tailorApi = {
  /** `resume` null = use the base resume (a bidder's is always their team member's). */
  tailor(
    resume: File | null,
    jobDescription: string,
    enableBold = true,
    candidateAnswers: CandidateQualificationAnswer[] = [],
    confirmedSkills = "",
    confirmedExperience = "",
    remoteNonFederalOnly = false,
    signal?: AbortSignal,
  ) {
    const body = new FormData();
    if (resume) body.append("resume", resume);
    body.append("job_description", jobDescription);
    body.append("remote_nonfederal_only", remoteNonFederalOnly ? "true" : "false");
    const verifiedAnswers = ([
      ...candidateAnswers,
      confirmedSkills.trim()
        ? { question: "Which missing skills can you personally confirm?", answer: confirmedSkills.trim() }
        : null,
      confirmedExperience.trim()
        ? { question: "What omitted experience can you personally confirm?", answer: confirmedExperience.trim() }
        : null,
    ] as Array<CandidateQualificationAnswer | null>).filter(
      (item): item is CandidateQualificationAnswer => Boolean(item),
    );
    if (verifiedAnswers.length) body.append("candidate_answers", JSON.stringify(verifiedAnswers));
    body.append("sample_mode", "true");
    body.append("enable_bold", enableBold ? "true" : "false");
    // Aborting closes the connection, which makes the server cancel its remaining AI calls.
    return apiFetch<TailorResponse>("/api/tailor", { method: "POST", body, signal });
  },
  analyzeQualifications(resume: File | null, jobDescription: string) {
    const body = new FormData();
    if (resume) body.append("resume", resume);
    body.append("job_description", jobDescription);
    return apiFetch<QualificationAnalysisResponse>("/api/qualification-analysis", {
      method: "POST",
      body,
    });
  },
};

export type CoverLetterResponse = {
  cover_letter: string;
  pdf_base64: string;
  pdf_download_filename: string;
  candidate_name: string;
  target_job_role: string;
  company_name: string;
  used_llm: boolean;
};

export const coverLetterApi = {
  generate(
    resume: File | null,
    jobDescription: string,
    companyName = "",
    targetJobRole = "",
  ) {
    const body = new FormData();
    if (resume) body.append("resume", resume);
    body.append("job_description", jobDescription);
    if (targetJobRole.trim()) {
      body.append("target_job_role", targetJobRole.trim());
    }
    if (companyName.trim()) body.append("company_name", companyName.trim());
    return apiFetch<CoverLetterResponse>("/api/cover-letter", { method: "POST", body });
  },
};

export type CvTemplate = {
  key: string;
  label: string;
  description: string;
  status: "available" | "yours" | "taken";
  accent_color: string;
  layout_family: string;
};

export const cvTemplateApi = {
  list() {
    return apiFetch<CvTemplate[]>("/api/cv-templates");
  },
  mine() {
    return apiFetch<CvTemplate | null>("/api/cv-templates/mine");
  },
  select(templateKey: string) {
    return apiFetch<{ message: string; template_key: string; template_label: string }>(
      "/api/cv-templates/select",
      {
        method: "POST",
        body: JSON.stringify({ template_key: templateKey }),
      },
    );
  },
  previewPdfUrl(templateKey: string) {
    return `/api/cv-templates/${encodeURIComponent(templateKey)}/preview.pdf`;
  },
};

export type ChatTurn = { role: "user" | "assistant"; content: string };

export type AnswerLength = "concise" | "standard" | "detailed";

export const applicationAnswerApi = {
  /**
   * Stream a resume-grounded answer to an application question. `onText` receives the
   * full answer so far after every chunk; resolves with the final text.
   */
  async stream(
    params: {
      question: string;
      resume: File | null;
      jobDescription: string;
      companyName: string;
      length: AnswerLength;
      history: ChatTurn[];
    },
    onText: (textSoFar: string) => void,
    signal?: AbortSignal,
  ): Promise<string> {
    const body = new FormData();
    body.append("question", params.question);
    body.append("job_description", params.jobDescription);
    body.append("company_name", params.companyName);
    body.append("length", params.length);
    body.append("history", JSON.stringify(params.history));
    if (params.resume) body.append("resume", params.resume);

    const token = getStoredToken();
    const res = await fetch("/api/application-answer", {
      method: "POST",
      body,
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      signal,
    });
    if (!res.ok) throw new Error(await parseError(res));
    if (!res.body) throw new Error("Streaming is not supported by this browser.");

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let text = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
      onText(text);
    }
    text += decoder.decode();
    return text;
  },
};

export type AiUsageMember = {
  member_id: string | null;
  name: string;
  email: string;
  requests: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  cost_usd: number;
  last_used_at: string | null;
  features: { feature: string; requests: number; total_tokens: number; cost_usd: number }[];
};

export type AiUsageReport = {
  days: number;
  total_requests: number;
  total_tokens: number;
  total_cost_usd: number;
  unpriced_models: string[];
  members: AiUsageMember[];
  daily: { date: string; requests: number; total_tokens: number; cost_usd: number }[];
};

export const aiUsageApi = {
  /** Owner only: OpenAI usage per member over the last `days` days. */
  report(days: number) {
    return apiFetch<AiUsageReport>(`/api/admin/ai-usage?days=${days}`);
  },
};
