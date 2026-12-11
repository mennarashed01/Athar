export type SegmentName = 'Champions' | 'Loyal' | 'At Risk' | 'Lost';
export const SEGMENT_ORDER: SegmentName[] = ['Champions', 'Loyal', 'At Risk', 'Lost'];

export interface SegmentStat {
  name: SegmentName;
  slug: string;
  customers: number;
  customerShare: number;
  customerShareLabel: number;
  revenue: number;
  revenueShare: number;
  revenueShareLabel: number;
  avgRecency: number;
  avgFrequency: number;
  avgMonetary: number;
  shortAction?: string;
  description?: string;
  actionTitle?: string;
  actionPriority?: 'High' | 'Medium';
  ctaLabel?: string;
  recommendationId?: number | null;
  recommendationStatus?: RecStatus | null;
}

export interface MonthPoint {
  key: string;
  label: string;
  revenue: number;
}

export interface KpiMetric {
  value: number;
  changePct: number | null;
}

export interface Histogram {
  bins: number[];
  labels: string[];
  labelStart: string;
  labelEnd: string;
}

export interface Analysis {
  fileName: string;
  rowsRead: number;
  rowsKept: number;
  customers: number;
  orders: number;
  revenue: number;
  aov: number;
  kpis: {
    revenue: KpiMetric;
    customers: KpiMetric;
    orders: KpiMetric;
    aov: KpiMetric;
  };
  periodStart: string;
  periodEnd: string;
  periodLabel: string | null;
  periodShortLabel: string | null;
  priorStart: string | null;
  priorEnd: string | null;
  priorLabel: string | null;
  analysedAt: string;
  refDate: string;
  currency: string;
  headline: string;
  keyInsights: string[];
  months: MonthPoint[];
  segments: SegmentStat[];
  recommendedActions: {
    id: number;
    segment: SegmentName;
    title: string;
    priority: 'High' | 'Medium';
    customers: number;
    status: RecStatus;
  }[];
  rfm: {
    recencyMedian: number;
    frequencyMedian: number;
    monetaryMedian: number;
    recencyFill: number;
    frequencyFill: number;
    monetaryFill: number;
    recencyNote: string;
    whatThisMeans: string[];
    recency: Histogram;
    frequency: Histogram;
    monetary: Histogram;
  };
  model: {
    k: number;
    comparison: { model: string; silhouette: number | null; selected: boolean }[];
    sampleSize: number;
  };
}

export type AccountType = 'Data analyst' | 'Business owner' | 'Marketing';

export interface Account {
  id: number;
  name: string;
  email: string;
  accountType: AccountType;
  role: string;
  workspace: string;
  about: string;
  createdAt: string;
}

export interface NotifToggle {
  app: boolean;
  email: boolean;
}

export interface Prefs {
  language: string;
  timeZone: string;
  dateFormat: 'DD / MM / YYYY' | 'MM / DD / YYYY' | 'YYYY / MM / DD';
  defaultPage: string;
  theme: 'Light' | 'Dark' | 'Auto';
  showTips: boolean;
  notif: {
    analysis: NotifToggle;
    recommendations: NotifToggle;
    team: NotifToggle;
    news: NotifToggle;
  };
}

export interface AppNotification {
  id: number;
  kind: string;
  title: string;
  body: string;
  time: string;
  timeLabel: string;
  group: 'today' | 'earlier';
  read: boolean;
  linkLabel: string;
  route: string;
}

export type RecStatus = 'new' | 'accepted' | 'dismissed';

export type Stage = 'ready' | 'selected' | 'invalid' | 'processing' | 'success' | 'failure';

export interface ValidationIssue {
  code?: string;
  title: string;
  hint: string;
  blocking: boolean;
  affectedRows?: number | null;
}

export interface ValidationReport {
  uploadId?: string;
  ok: boolean;
  issues: ValidationIssue[];
  rowsRead: number;
  rowsKept: number;
  missingColumns: string[];
}

export const REQUIRED_COLUMNS = ['InvoiceNo', 'InvoiceDate', 'Quantity', 'UnitPrice', 'CustomerID'];
export const OPTIONAL_COLUMNS = ['StockCode', 'Description', 'Country'];
