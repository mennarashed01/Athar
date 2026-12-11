import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { apiUrl, parseApiError } from './api.config';
import {
  AnalysisResultResponse,
  AnalysisRunDto,
  AnalysisStatusResponse,
  CurrentDatasetResponse,
  CustomerAnalysisResponse,
  DashboardInfoResponse,
  DashboardOverviewResponse,
  DatasetDetailsResponse,
  SegmentCardDto,
  SegmentSearchResponse,
  SegmentsResponse,
  TemplateResponse,
  ValidateResponse,
} from './api.types';
import { AuthService } from './auth.service';
import {
  Analysis,
  Histogram,
  SegmentName,
  Stage,
  ValidationIssue,
  ValidationReport,
} from './models';
import { WorkspaceService } from './workspace.service';

export const MAX_BYTES = 50 * 1024 * 1024;

export interface StepState {
  key?: string;
  label: string;
  status: 'complete' | 'running' | 'queued' | 'failed';
  seconds: number | null;
}

const DEFAULT_STEPS: StepState[] = [
  { key: 'read_file', label: 'Read file', status: 'queued', seconds: null },
  { key: 'clean_data', label: 'Clean data', status: 'queued', seconds: null },
  { key: 'score_rfm', label: 'Score RFM', status: 'queued', seconds: null },
  { key: 'cluster', label: 'Cluster customers · K-Means k=4', status: 'queued', seconds: null },
  { key: 'build_results', label: 'Name segments and build recommendations', status: 'queued', seconds: null },
];

export interface AnalysisFailureState {
  code: string;
  message: string;
  title: string;
  summary: string;
  hints: string[];
}

function toHistogram(bins: { label: string; customers: number }[] | undefined): Histogram {
  if (!bins || !bins.length) {
    return { bins: [], labels: [], labelStart: '', labelEnd: '' };
  }
  return {
    bins: bins.map(b => b.customers),
    labels: bins.map(b => b.label),
    labelStart: bins[0].label,
    labelEnd: bins[bins.length - 1].label,
  };
}

const EXCEL_EXTS = ['.xlsx', '.xls', '.xlsm', '.xlsb', '.ods'];

function isExcelFile(name: string): boolean {
  const lower = name.toLowerCase();
  return EXCEL_EXTS.some(ext => lower.endsWith(ext));
}

async function convertExcelToCsvFile(file: File): Promise<File> {
  const XLSX = await import('xlsx');
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellNF: true });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) {
    throw new Error('This workbook has no sheets.');
  }
  const sheet = wb.Sheets[sheetName];
  for (const key of Object.keys(sheet)) {
    if (key[0] === '!') continue;
    const cell = sheet[key] as { t?: string; z?: string; w?: string } | undefined;
    if (!cell) continue;
    if (cell.t === 'd' || (cell.t === 'n' && cell.z && XLSX.SSF.is_date(cell.z))) {
      cell.z = 'yyyy-mm-dd hh:mm:ss';
      delete cell.w;
    } else if (cell.t === 'n') {
      cell.z = 'General';
      delete cell.w;
    }
  }
  const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false });
  if (!csv.trim()) {
    throw new Error('The first sheet in this workbook is empty.');
  }
  const csvName = file.name.replace(/\.[^.]+$/, '') + '.csv';
  return new File([csv], csvName, { type: 'text/csv;charset=utf-8' });
}

@Injectable({ providedIn: 'root' })
export class DataService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private ws = inject(WorkspaceService);

  readonly overview = signal<DashboardOverviewResponse | null>(null);
  readonly customerAnalysis = signal<CustomerAnalysisResponse | null>(null);
  readonly segmentsData = signal<SegmentsResponse | null>(null);
  readonly currentDataset = signal<CurrentDatasetResponse | null>(null);
  readonly completionResult = signal<AnalysisResultResponse | null>(null);
  readonly templateInfo = signal<TemplateResponse | null>(null);

  readonly loadingOverview = signal(false);
  readonly loadingRfm = signal(false);
  readonly loadingSegments = signal(false);
  readonly loadingDataSettings = signal(false);
  readonly dashboardError = signal<string | null>(null);

  readonly stage = signal<Stage>('ready');
  readonly file = signal<{ name: string; size: number; format: string; encoding: string } | null>(null);
  readonly validation = signal<ValidationReport | null>(null);
  readonly parsing = signal(false);
  readonly parseError = signal<string | null>(null);
  readonly progress = signal(0);
  readonly steps = signal<StepState[]>(DEFAULT_STEPS);
  readonly failure = signal<AnalysisFailureState | null>(null);
  readonly runningLabel = signal('Clustering customers');
  readonly running = computed(() => this.stage() === 'processing' || !!this.ws.analysisBanner());

  readonly analysis = computed<Analysis | null>(() => {
    const ov = this.overview();
    if (!ov?.has_data || !ov.kpis || !ov.period || !ov.dataset || !ov.customer_share || !ov.revenue_share || !ov.rfm) {
      return null;
    }
    const ca = this.customerAnalysis();
    const segRes = this.segmentsData();
    const cur = this.currentDataset();

    const segCards = segRes?.has_data && segRes.segments ? segRes.segments : null;
    const revMap = new Map(ov.revenue_share.map(r => [r.segment, r]));
    const caAvgMap = new Map((ca?.segment_averages ?? []).map(a => [a.segment, a]));

    const segments = ov.customer_share.segments.map(cs => {
      const card = segCards?.find(c => c.segment === cs.segment);
      const rev = revMap.get(cs.segment);
      const avg = caAvgMap.get(cs.segment);
      return {
        name: cs.segment,
        slug: card?.slug ?? cs.segment.toLowerCase().replace(/\s+/g, '-'),
        customers: cs.customers,
        customerShare: cs.share,
        customerShareLabel: cs.share_label,
        revenue: card?.revenue ?? rev?.revenue ?? 0,
        revenueShare: rev?.share ?? card?.revenue_share ?? 0,
        revenueShareLabel: rev?.share_label ?? card?.revenue_share_label ?? cs.share_label,
        avgRecency: card?.avg_recency ?? avg?.avg_recency ?? 0,
        avgFrequency: card?.avg_frequency ?? avg?.avg_frequency ?? 0,
        avgMonetary: card?.avg_monetary ?? avg?.avg_monetary ?? 0,
        shortAction: card?.short_action,
        description: card?.description,
        actionTitle: card?.action.title,
        actionPriority: card?.action.priority,
        ctaLabel: card?.action.cta_label,
        recommendationId: card?.action.recommendation_id,
        recommendationStatus: card?.action.status,
      };
    });

    const rDays = ov.rfm.recency_days;
    const fOrders = ov.rfm.frequency_orders;
    const mSpend = ov.rfm.monetary;

    return {
      fileName: ov.dataset.file_name,
      rowsRead: cur?.rows ?? ov.dataset.customers,
      rowsKept: cur?.rows_kept ?? ov.dataset.customers,
      customers: ov.kpis.customers.value,
      orders: ov.kpis.orders.value,
      revenue: ov.kpis.revenue.value,
      aov: ov.kpis.avg_order_value.value,
      kpis: {
        revenue: { value: ov.kpis.revenue.value, changePct: ov.kpis.revenue.change_pct },
        customers: { value: ov.kpis.customers.value, changePct: ov.kpis.customers.change_pct },
        orders: { value: ov.kpis.orders.value, changePct: ov.kpis.orders.change_pct },
        aov: { value: ov.kpis.avg_order_value.value, changePct: ov.kpis.avg_order_value.change_pct },
      },
      periodStart: ov.period.start,
      periodEnd: ov.period.end,
      periodLabel: ov.period.label,
      periodShortLabel: ov.period.short_label,
      priorStart: ov.period.comparison_start,
      priorEnd: ov.period.comparison_end,
      priorLabel: ov.period.comparison_label,
      analysedAt: ov.dataset.last_analysed,
      refDate: ov.rfm.recency_reference_date,
      currency: ov.currency ?? 'EGP',
      headline: ov.headline ?? '',
      keyInsights: (ov.key_insights ?? []).map(i => i.text),
      months: (ov.monthly_revenue ?? []).map(m => ({ key: m.month, label: m.label, revenue: m.revenue })),
      segments,
      recommendedActions: ov.recommended_actions ?? [],
      rfm: {
        recencyMedian: rDays,
        frequencyMedian: fOrders,
        monetaryMedian: mSpend,
        recencyFill: Math.max(0.1, Math.min(0.95, 1 - rDays / 365)),
        frequencyFill: Math.max(0.1, Math.min(0.95, fOrders / 10)),
        monetaryFill: Math.max(0.1, Math.min(0.95, mSpend / 5000)),
        recencyNote: ca?.recency_note ?? `Median time since the last order: ${Math.round(rDays)} days. Use it to time win-back offers.`,
        whatThisMeans: ca?.what_this_means ?? [],
        recency: toHistogram(ca?.distributions?.recency),
        frequency: toHistogram(ca?.distributions?.frequency),
        monetary: toHistogram(ca?.distributions?.monetary),
      },
      model: {
        k: 4,
        comparison: segRes?.model_comparison ?? [],
        sampleSize: Math.min(ov.dataset.customers, 2000),
      },
    };
  });

  readonly hasAnalysis = computed(() => this.ws.hasData() || !!this.analysis());

  private selectedUploadId: string | null = null;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private activeUserId: number | null = null;
  private pollToken = 0;

  constructor() {
    let first = true;
    effect(() => {
      const id = this.auth.user()?.id ?? null;
      untracked(() => {
        if (first) {
          first = false;
          this.activeUserId = id;
          return;
        }
        if (id !== this.activeUserId) {
          this.activeUserId = id;
          this.resetForUser();
        }
      });
    });
  }

  private resetForUser() {
    this.stopPolling();
    this.pollToken++;
    this.selectedUploadId = null;
    this.overview.set(null);
    this.customerAnalysis.set(null);
    this.segmentsData.set(null);
    this.currentDataset.set(null);
    this.completionResult.set(null);
    this.dashboardError.set(null);
    this.stage.set('ready');
    this.file.set(null);
    this.validation.set(null);
    this.failure.set(null);
    this.parseError.set(null);
    this.progress.set(0);
    this.steps.set(DEFAULT_STEPS);
  }

  private stopPolling() {
    if (this.pollTimer !== null) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
  }

  async loadDashboardData(): Promise<void> {
    await Promise.all([this.loadOverview(), this.loadSegments()]);
  }

  async loadOverview(): Promise<void> {
    if (!this.auth.getToken()) return;
    this.loadingOverview.set(true);
    this.dashboardError.set(null);
    try {
      const res = await firstValueFrom(this.http.get<DashboardOverviewResponse>(apiUrl('/api/dashboard/overview')));
      this.overview.set(res);
      if (res.analysis_running && !this.pollTimer) {
        void this.syncRunningStatus();
      }
    } catch (err) {
      this.dashboardError.set(parseApiError(err, 'Could not load business overview.').message);
    } finally {
      this.loadingOverview.set(false);
    }
  }

  async loadCustomerAnalysis(): Promise<void> {
    if (!this.auth.getToken()) return;
    this.loadingRfm.set(true);
    this.dashboardError.set(null);
    try {
      const res = await firstValueFrom(this.http.get<CustomerAnalysisResponse>(apiUrl('/api/customer-analysis')));
      this.customerAnalysis.set(res);
    } catch (err) {
      this.dashboardError.set(parseApiError(err, 'Could not load customer analysis.').message);
    } finally {
      this.loadingRfm.set(false);
    }
  }

  async loadSegments(): Promise<void> {
    if (!this.auth.getToken()) return;
    this.loadingSegments.set(true);
    this.dashboardError.set(null);
    try {
      const res = await firstValueFrom(this.http.get<SegmentsResponse>(apiUrl('/api/segments')));
      this.segmentsData.set(res);
    } catch (err) {
      this.dashboardError.set(parseApiError(err, 'Could not load customer segments.').message);
    } finally {
      this.loadingSegments.set(false);
    }
  }

  async loadCurrentDataset(): Promise<void> {
    if (!this.auth.getToken()) return;
    this.loadingDataSettings.set(true);
    try {
      const res = await firstValueFrom(this.http.get<CurrentDatasetResponse>(apiUrl('/api/data/current')));
      this.currentDataset.set(res);
    } catch {
      // non-fatal
    } finally {
      this.loadingDataSettings.set(false);
    }
  }

  async getDatasetDetails(): Promise<{ ok: true; data: DatasetDetailsResponse } | { ok: false; error: string }> {
    try {
      const data = await firstValueFrom(this.http.get<DatasetDetailsResponse>(apiUrl('/api/data/details')));
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: parseApiError(err, 'Could not load dataset details.').message };
    }
  }

  async getDashboardInfo(): Promise<{ ok: true; data: DashboardInfoResponse } | { ok: false; error: string }> {
    try {
      const data = await firstValueFrom(this.http.get<DashboardInfoResponse>(apiUrl('/api/dashboard/info')));
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: parseApiError(err, 'Could not load KPI information.').message };
    }
  }

  async getSegmentDetail(slug: string): Promise<{ ok: true; data: SegmentCardDto } | { ok: false; error: string }> {
    try {
      const data = await firstValueFrom(this.http.get<SegmentCardDto>(apiUrl(`/api/segments/${slug}`)));
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: parseApiError(err, 'Could not load segment details.').message };
    }
  }

  async searchSegments(query: string): Promise<{ ok: true; data: SegmentSearchResponse } | { ok: false; error: string }> {
    try {
      const data = await firstValueFrom(
        this.http.get<SegmentSearchResponse>(apiUrl('/api/segments/search'), { params: { q: query } }),
      );
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: parseApiError(err, 'Could not search segments.').message };
    }
  }

  async loadTemplate(): Promise<TemplateResponse | null> {
    if (this.templateInfo()) return this.templateInfo();
    try {
      const res = await firstValueFrom(this.http.get<TemplateResponse>(apiUrl('/api/data/template')));
      this.templateInfo.set(res);
      return res;
    } catch {
      return null;
    }
  }

  async selectFile(file: File): Promise<void> {
    if (this.stage() === 'processing') return;
    this.parseError.set(null);

    const lower = file.name.toLowerCase();
    const isCsv = lower.endsWith('.csv');
    const isExcel = isExcelFile(file.name);

    if (!isCsv && !isExcel) {
      this.parseError.set('Please choose a CSV or Excel file (.csv, .xlsx, .xls, .xlsm, .xlsb, .ods).');
      return;
    }
    if (file.size > MAX_BYTES) {
      this.parseError.set('File is larger than 50 MB. Split it or export a shorter period.');
      return;
    }

    this.parsing.set(true);
    try {
      const uploadFile = isExcel ? await convertExcelToCsvFile(file) : file;
      if (uploadFile.size > MAX_BYTES) {
        this.parseError.set('Converted CSV exceeds the 50 MB server limit. Split the file or export a shorter period.');
        return;
      }

      const formData = new FormData();
      formData.append('file', uploadFile, uploadFile.name);

      const res = await firstValueFrom(this.http.post<ValidateResponse>(apiUrl('/api/data/validate'), formData));
      const issues: ValidationIssue[] = res.issues.map(i => ({
        code: i.code,
        title: i.affected_rows ? `${i.message} (${i.affected_rows.toLocaleString('en-US')} rows)` : i.message,
        hint: i.hint,
        blocking: i.blocks_run,
        affectedRows: i.affected_rows,
      }));
      this.selectedUploadId = res.passed ? res.upload_id : null;
      this.file.set({
        name: file.name,
        size: file.size,
        format: isExcel ? (file.name.split('.').pop()?.toUpperCase() ?? 'EXCEL') : 'CSV',
        encoding: 'UTF-8',
      });
      this.validation.set({
        uploadId: res.upload_id,
        ok: res.passed,
        issues,
        rowsRead: res.rows,
        rowsKept: res.rows,
        missingColumns: [],
      });
      this.failure.set(null);
      this.stage.set(res.passed ? 'selected' : 'invalid');
    } catch (err) {
      const parsed = parseApiError(err, 'This file could not be validated. Check that it is a valid CSV or Excel file.');
      this.parseError.set(parsed.message);
    } finally {
      this.parsing.set(false);
    }
  }

  clearFile() {
    if (this.stage() === 'processing') return;
    this.selectedUploadId = null;
    this.file.set(null);
    this.validation.set(null);
    this.failure.set(null);
    this.parseError.set(null);
    this.stage.set('ready');
  }

  async run(): Promise<void> {
    if (!this.selectedUploadId || this.stage() === 'processing') return;
    this.parseError.set(null);
    this.failure.set(null);

    try {
      const run = await firstValueFrom(
        this.http.post<AnalysisRunDto>(apiUrl('/api/analysis/run'), { upload_id: this.selectedUploadId }),
      );
      this.applyRunState(run);
      if (run.status === 'running') {
        this.startPolling();
      } else {
        await this.finishRun(run);
      }
    } catch (err) {
      const parsed = parseApiError(err, 'Could not start analysis.');
      this.parseError.set(parsed.message);
    }
  }

  async rerun(): Promise<{ ok: true } | { ok: false; error: string }> {
    try {
      const run = await firstValueFrom(this.http.post<AnalysisRunDto>(apiUrl('/api/analysis/rerun'), {}));
      this.file.set({ name: run.file_name, size: this.currentDataset()?.rows ?? 0, format: 'CSV', encoding: 'UTF-8' });
      this.applyRunState(run);
      if (run.status === 'running') {
        this.startPolling();
      } else {
        await this.finishRun(run);
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: parseApiError(err, 'Could not re-run analysis.').message };
    }
  }

  async syncRunningStatus(): Promise<void> {
    if (!this.auth.getToken()) return;
    try {
      const status = await firstValueFrom(this.http.get<AnalysisStatusResponse>(apiUrl('/api/analysis/status')));
      if (status.run && status.run.status === 'running') {
        this.file.set({ name: status.run.file_name, size: 0, format: 'CSV', encoding: 'UTF-8' });
        this.applyRunState(status.run);
        this.startPolling();
      }
    } catch {
      // ignore transient status errors
    }
  }

  private applyRunState(run: AnalysisRunDto) {
    this.progress.set(run.progress);
    this.runningLabel.set(run.banner_label || run.current_step || 'Processing');
    this.steps.set(
      run.steps.map(s => ({
        key: s.key,
        label: s.label,
        status: s.status,
        seconds: s.duration_s ?? s.elapsed_s ?? null,
      })),
    );
    if (run.status === 'running') {
      this.stage.set('processing');
    }
  }

  private startPolling() {
    this.stopPolling();
    const token = ++this.pollToken;
    const poll = async () => {
      if (token !== this.pollToken || !this.auth.getToken()) return;
      try {
        const res = await firstValueFrom(this.http.get<AnalysisStatusResponse>(apiUrl('/api/analysis/status')));
        if (token !== this.pollToken) return;
        const run = res.run;
        if (!run) {
          this.stopPolling();
          return;
        }
        this.applyRunState(run);
        if (run.status === 'running') {
          this.pollTimer = setTimeout(() => void poll(), 1000);
        } else {
          this.stopPolling();
          await this.finishRun(run);
        }
      } catch {
        if (token === this.pollToken) {
          this.pollTimer = setTimeout(() => void poll(), 2000);
        }
      }
    };
    this.pollTimer = setTimeout(() => void poll(), 1000);
  }

  private async finishRun(run: AnalysisRunDto) {
    if (run.status === 'completed') {
      try {
        const result = await firstValueFrom(this.http.get<AnalysisResultResponse>(apiUrl('/api/analysis/result')));
        this.completionResult.set(result);
      } catch {
        // non-fatal; dashboard load will still refresh
      }
      await Promise.all([
        this.ws.refreshContext(),
        this.loadDashboardData(),
        this.loadCurrentDataset(),
        this.ws.loadRecommendations(),
        this.ws.loadNotifications(),
      ]);
      this.stage.set('success');
    } else if (run.status === 'failed') {
      this.failure.set({
        code: run.error?.code ?? 'ANALYSIS_ERROR',
        message: run.error?.message ?? 'The analysis stopped unexpectedly.',
        title: run.failure_title ?? 'Analysis failed',
        summary: run.failure_summary ?? 'The file passed validation, but the model could not complete clustering.',
        hints: run.error?.hints ?? [],
      });
      await this.ws.refreshContext();
      this.stage.set('failure');
    }
  }

  leaveFinished() {
    if (this.stage() === 'success') {
      this.stage.set('ready');
    }
  }

  segmentSlug(name: SegmentName): string {
    return name.toLowerCase().replace(/\s+/g, '-');
  }
}
