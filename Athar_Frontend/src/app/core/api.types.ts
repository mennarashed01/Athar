import { RecStatus, SegmentName } from './models';

export type BackendRole = 'data_analyst' | 'business_owner' | 'marketing';
export type BackendDateFormat = 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';
export type BackendDefaultPage = 'business-overview' | 'customer-analysis' | 'segment-profiles' | 'recommendations';
export type BackendTheme = 'light' | 'dark' | 'auto';

export interface ApiUser {
  id: number;
  full_name: string;
  email: string;
  role: BackendRole;
  workspace: string;
  about: string;
  job_title: string | null;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: ApiUser;
}

export interface ForgotPasswordResponse {
  message: string;
  dev_reset_token?: string | null;
}

export interface MessageResponse {
  message: string;
}

export interface AppContextResponse {
  user: {
    id: number;
    full_name: string;
    initial: string;
    role: BackendRole;
    job_title: string | null;
    workspace: string;
  };
  has_data: boolean;
  period_label: string | null;
  search_available: boolean;
  unread_notifications: number;
  analysis_banner: {
    run_id: number;
    file_name: string;
    progress: number;
    label: string | null;
    showing_last_results: boolean;
  } | null;
  is_sample_workspace: boolean;
}

export interface TemplateResponse {
  required_columns: string[];
  optional_columns: string[];
  example_row: Record<string, string | number>;
  rules: string;
}

export interface ValidationIssueDto {
  code: string;
  message: string;
  hint: string;
  blocks_run: boolean;
  affected_rows: number | null;
}

export interface ValidateResponse {
  upload_id: string;
  file_name: string;
  file_size: number;
  file_size_mb: number;
  rows: number;
  passed: boolean;
  blocking_issues: number;
  issues: ValidationIssueDto[];
  required_columns: string[];
  optional_columns: string[];
}

export interface AnalysisStepDto {
  key: string;
  label: string;
  status: 'complete' | 'running' | 'queued' | 'failed';
  duration_s: number | null;
  elapsed_s: number | null;
}

export interface AnalysisErrorDto {
  code: string;
  message: string;
  hints?: string[];
}

export interface AnalysisRunDto {
  id: number;
  status: 'running' | 'completed' | 'failed';
  progress: number;
  file_name: string;
  steps: AnalysisStepDto[];
  current_step: string | null;
  started_at: string;
  finished_at: string | null;
  elapsed_s: number;
  banner_label: string | null;
  failed_step: string | null;
  failure_title: string | null;
  failure_summary: string | null;
  error: AnalysisErrorDto | null;
}

export interface AnalysisStatusResponse {
  run: AnalysisRunDto | null;
  has_results: boolean;
  last_successful: {
    run_id: number;
    file_name: string;
    finished_at: string;
  } | null;
}

export interface AnalysisResultResponse {
  run_id: number;
  file_name: string;
  last_analysed: string;
  rows_read: number;
  rows_kept: number;
  customers: number;
  model_k: number;
  reference_date: string;
  segments: { segment: SegmentName; customers: number }[];
}

export interface KpiValueDto {
  value: number;
  change_pct: number | null;
}

export interface PeriodInfoDto {
  start: string;
  end: string;
  label: string | null;
  short_label: string | null;
  comparison_start: string | null;
  comparison_end: string | null;
  comparison_label: string | null;
  comparison_available: boolean;
  date_selection_available: boolean;
}

export interface DashboardOverviewResponse {
  has_data: boolean;
  analysis_running: boolean;
  currency?: string;
  dataset?: {
    file_name: string;
    last_analysed: string;
    customers: number;
  };
  period?: PeriodInfoDto;
  headline?: string;
  kpis?: {
    customers: KpiValueDto;
    orders: KpiValueDto;
    revenue: KpiValueDto;
    avg_order_value: KpiValueDto;
  };
  customer_share?: {
    segment_count: number;
    segments: {
      segment: SegmentName;
      customers: number;
      share: number;
      share_label: number;
    }[];
  };
  revenue_share?: {
    segment: SegmentName;
    revenue: number;
    share: number;
    share_label: number;
  }[];
  rfm?: {
    recency_days: number;
    frequency_orders: number;
    monetary: number;
    recency_reference_date: string;
  };
  key_insights?: { kind: string; text: string }[];
  monthly_revenue?: { month: string; label: string; revenue: number }[];
  recommended_actions?: {
    id: number;
    segment: SegmentName;
    title: string;
    priority: 'High' | 'Medium';
    customers: number;
    status: RecStatus;
  }[];
}

export interface DashboardInfoResponse {
  currency: string;
  revenue: string;
  kpi_change: string;
  unavailable: string;
  current_period: string | null;
  prior_period: string | null;
}

export interface DistributionBinDto {
  label: string;
  customers: number;
  share: number;
}

export interface CustomerAnalysisResponse {
  has_data: boolean;
  currency?: string;
  subtitle?: string;
  rfm?: {
    recency_days: number;
    frequency_orders: number;
    monetary: number;
  };
  recency_note?: string;
  recency_reference_date?: string;
  what_this_means?: string[];
  segment_averages?: {
    segment: SegmentName;
    avg_recency: number;
    avg_frequency: number;
    avg_monetary: number;
  }[];
  distributions?: {
    recency: DistributionBinDto[];
    frequency: DistributionBinDto[];
    monetary: DistributionBinDto[];
  };
}

export interface SegmentCardDto {
  segment: SegmentName;
  slug: string;
  customers: number;
  customer_share: number;
  customer_share_label: number;
  revenue: number;
  revenue_share: number;
  revenue_share_label: number;
  avg_recency: number | null;
  avg_frequency: number | null;
  avg_monetary: number | null;
  short_action: string;
  description: string;
  action: {
    title: string;
    priority: 'High' | 'Medium';
    cta_label: string;
    recommendation_id: number | null;
    status: RecStatus | null;
  };
}

export interface ModelComparisonItemDto {
  model: string;
  silhouette: number | null;
  selected: boolean;
}

export interface SegmentsResponse {
  has_data: boolean;
  total_customers?: number;
  segment_count?: number;
  note?: string;
  segments?: SegmentCardDto[];
  model_comparison?: ModelComparisonItemDto[];
}

export interface SegmentSearchResultDto {
  segment: SegmentName;
  slug: string;
  customers: number;
  customer_share_label: number;
  revenue_share_label: number;
  summary: string;
}

export interface SegmentSearchResponse {
  has_data: boolean;
  message?: string;
  query?: string;
  mode?: 'search' | 'browse';
  total?: number;
  results?: SegmentSearchResultDto[];
  note?: string;
  empty_message?: string;
  hint?: string;
}

export interface RecommendationItemDto {
  id: number;
  segment: SegmentName;
  title: string;
  description: string;
  customers: number;
  priority: 'High' | 'Medium';
  status: RecStatus;
  plan_reviewed: boolean;
}

export interface RecommendationsResponse {
  has_data: boolean;
  subtitle?: string;
  note?: string;
  counts?: { new: number; accepted: number; dismissed: number };
  total?: number;
  items?: RecommendationItemDto[];
}

export interface RecommendationPlanResponse extends RecommendationItemDto {
  plan_title: string;
  plan_subtitle: string;
  steps: string[];
  measure: string;
  updated_at: string;
}

export interface PlanReviewedResponse {
  title: string;
  message: string;
  recommendation: RecommendationItemDto;
}

export interface NotificationItemDto {
  id: number;
  kind: string;
  title: string;
  body: string;
  link: string;
  cta_label: string;
  is_read: boolean;
  created_at: string;
  group: 'today' | 'earlier';
  time_label: string;
}

export interface NotificationsResponse {
  total: number;
  unread: number;
  subtitle: string;
  items: NotificationItemDto[];
}

export interface SettingsNotificationRowDto {
  key: 'analysis_results' | 'personalized_recommendations' | 'team_activity' | 'product_news';
  label: string;
  description: string;
  in_app: boolean;
  email: boolean;
}

export interface SettingsResponse {
  appearance: {
    language: 'en';
    time_zone: string;
    date_format: BackendDateFormat;
    default_page: BackendDefaultPage;
    theme: BackendTheme;
    show_tips: boolean;
  };
  notifications: SettingsNotificationRowDto[];
  options: {
    language: { value: string; label: string }[];
    date_format: { value: BackendDateFormat; label: string }[];
    default_page: { value: BackendDefaultPage; label: string }[];
    theme: { value: BackendTheme; label: string }[];
  };
  summary: {
    language_and_zone: string;
    format_and_theme: string;
  };
}

export interface SecurityResponse {
  password: { title: string; description: string; min_length: number };
  two_factor: { enabled: boolean; available: boolean; message: string };
  sessions: { current: { device: string; current: boolean }; note: string };
  tip: string;
}

export interface SignOutOthersResponse {
  message: string;
  token_type: string;
  access_token: string;
}

export interface CurrentDatasetResponse {
  has_dataset: boolean;
  run_id?: number;
  file_name?: string;
  rows?: number;
  rows_kept?: number;
  customers?: number;
  last_analysed?: string;
  rfm_reference_date?: string;
  reporting_period?: { start: string; end: string };
  comparison_period?: { start: string | null; end: string | null };
}

export interface DatasetDetailsResponse {
  has_dataset: boolean;
  file_name?: string;
  counts?: {
    rows_read: number;
    rows_kept: number;
    rows_removed: number;
    customers: number;
  };
  fields: { name: string; required: boolean; description: string; example: string }[];
  cleaning_notes: string[];
}

export interface SegmentsExportPreviewResponse {
  columns: string[];
  rows: (string | number | null)[][];
}

export interface PreferencesExportPreviewResponse {
  exported_at: string;
  workspace: string;
  appearance: SettingsResponse['appearance'];
  notifications: Record<string, { in_app: boolean; email: boolean }>;
}

export interface HelpResponse {
  subtitle: string;
  cards: { key: string; title: string; description: string; cta: string }[];
  guide: { title: string; items: string[] };
  rfm: { title: string; items: { name: string; meaning: string }[] };
  faq: { question: string; answer: string }[];
  privacy_note: string;
}

export interface FeedbackResponse {
  title: string;
  message: string;
}
