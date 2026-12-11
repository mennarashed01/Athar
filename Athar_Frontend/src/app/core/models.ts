export type SegmentName = 'Champions' | 'Loyal' | 'At Risk' | 'Lost';
export const SEGMENT_ORDER: SegmentName[] = ['Champions', 'Loyal', 'At Risk', 'Lost'];

export interface SegmentStat {
  name: SegmentName;
  customers: number;
  customerShare: number;
  revenue: number;
  revenueShare: number;
  avgRecency: number;
  avgFrequency: number;
  avgMonetary: number;
}

export interface MonthPoint {
  key: string;
  label: string;
  longLabel: string;
  revenue: number;
  customers: number;
  orders: number;
  aov: number;
}

export interface KpiSet {
  revenue: number;
  customers: number;
  orders: number;
  aov: number;
}

export interface Histogram {
  bins: number[];
  labelStart: string;
  labelEnd: string;
}

export interface Analysis {
  fileName: string;
  fileSize: number;
  format: string;
  rowsRead: number;
  rowsKept: number;
  customers: number;
  orders: number;
  revenue: number;
  aov: number;
  periodStart: string;
  periodEnd: string;
  priorStart: string | null;
  priorEnd: string | null;
  prior: KpiSet | null;
  analysedAt: string;
  refDate: string;
  months: MonthPoint[];
  segments: SegmentStat[];
  rfm: {
    recencyMedian: number;
    frequencyMedian: number;
    monetaryMedian: number;
    recencyFill: number;
    frequencyFill: number;
    monetaryFill: number;
    recency: Histogram;
    frequency: Histogram;
    monetary: Histogram;
    recencyMean: number;
    frequencyMean: number;
    monetaryMean: number;
  };
  model: { k: number; kmeansSilhouette: number; aggloSilhouette: number; sampleSize: number };
  timings: { read: number; clean: number; score: number; cluster: number; name: number };
}

export type AccountType = 'Data analyst' | 'Business owner' | 'Marketing';

export interface Account {
  id: string;
  name: string;
  email: string;
  accountType: AccountType;
  role: string;
  workspace: string;
  about: string;
  salt: string;
  passHash: string;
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
  id: string;
  title: string;
  body: string;
  time: string;
  read: boolean;
  linkLabel: string;
  route: string;
}

export type RecStatus = 'new' | 'accepted' | 'dismissed';

export type Stage = 'ready' | 'selected' | 'invalid' | 'processing' | 'success' | 'failure';

export interface ValidationIssue {
  title: string;
  hint: string;
  blocking: boolean;
}

export interface ValidationReport {
  ok: boolean;
  issues: ValidationIssue[];
  rowsRead: number;
  rowsKept: number;
  missingColumns: string[];
}

export const REQUIRED_COLUMNS = ['InvoiceNo', 'InvoiceDate', 'Quantity', 'UnitPrice', 'CustomerID'];
export const OPTIONAL_COLUMNS = ['StockCode', 'Description', 'Country'];
