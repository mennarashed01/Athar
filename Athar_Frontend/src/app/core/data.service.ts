import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { AnalysisError, runAnalysis } from './analysis';
import { AuthService } from './auth.service';
import { UnsupportedFileError, parseFile } from './file-parser';
import { idbGet, idbSet } from './idb';
import { Analysis, Stage, ValidationReport } from './models';
import { Prepared, mapColumns, prepare, validate } from './prepare';
import { readJson, writeJson } from './storage';
import { WorkspaceService } from './workspace.service';

export const MAX_BYTES = 150 * 1024 * 1024;
const tick = () => new Promise<void>(r => setTimeout(r, 0));

export interface StepState {
  label: string;
  status: 'complete' | 'running' | 'queued';
  seconds: number | null;
}

const STEP_LABELS = ['Read file', 'Clean data', 'Score RFM', 'Cluster customers - K-Means k=4', 'Name segments and build recommendations'];

@Injectable({ providedIn: 'root' })
export class DataService {
  private auth = inject(AuthService);
  private ws = inject(WorkspaceService);

  readonly analysis = signal<Analysis | null>(null);
  readonly hasAnalysis = computed(() => !!this.analysis());
  readonly stage = signal<Stage>('ready');
  readonly file = signal<{ name: string; size: number; format: string; encoding: string } | null>(null);
  readonly validation = signal<ValidationReport | null>(null);
  readonly parsing = signal(false);
  readonly parseError = signal<string | null>(null);
  readonly progress = signal(0);
  readonly steps = signal<StepState[]>(STEP_LABELS.map(label => ({ label, status: 'queued', seconds: null })));
  readonly failure = signal<{ code: string; message: string } | null>(null);
  readonly running = computed(() => this.stage() === 'processing');
  readonly runningLabel = signal('Clustering customers');

  private prepared: Prepared | null = null;
  private pre = { read: 0, clean: 0 };
  private meta: { fileName: string; fileSize: number; format: string } | null = null;
  private runToken = 0;

  constructor() {
    this.loadForUser(this.auth.user()?.id ?? null);
    let first = true;
    effect(() => {
      const id = this.auth.user()?.id ?? null;
      untracked(() => {
        if (first) { first = false; return; }
        this.loadForUser(id);
      });
    });
  }

  private loadForUser(id: string | null) {
    this.runToken++;
    this.prepared = null;
    this.meta = null;
    this.stage.set('ready');
    this.file.set(null);
    this.validation.set(null);
    this.failure.set(null);
    this.parseError.set(null);
    this.analysis.set(id ? readJson<Analysis | null>(`athar.u.${id}.analysis`, null) : null);
  }

  async selectFile(file: File) {
    if (this.running()) return;
    this.parseError.set(null);
    if (file.size > MAX_BYTES) {
      this.parseError.set('This file is larger than 150 MB. Split it or export a shorter period.');
      return;
    }
    this.parsing.set(true);
    await tick();
    try {
      const t0 = performance.now();
      const table = await parseFile(file);
      const read = (performance.now() - t0) / 1000;
      await tick();
      const mapping = mapColumns(table.rows[0] ?? []);
      const hasAll = ['InvoiceNo', 'InvoiceDate', 'Quantity', 'UnitPrice', 'CustomerID'].every(c => c in mapping);
      const t1 = performance.now();
      const prep = hasAll ? prepare(table.rows, mapping) : null;
      const clean = (performance.now() - t1) / 1000;
      const report = validate(mapping, prep);
      if (!hasAll) report.rowsRead = Math.max(0, table.rows.length - 1);
      this.prepared = report.ok ? prep : null;
      this.pre = { read, clean };
      this.meta = { fileName: file.name, fileSize: file.size, format: table.format };
      this.file.set({ name: file.name, size: file.size, format: table.format, encoding: table.encoding });
      this.validation.set(report);
      this.failure.set(null);
      this.stage.set(report.ok ? 'selected' : 'invalid');
    } catch (e) {
      this.parseError.set(e instanceof UnsupportedFileError ? e.message : 'This file could not be read. Check that it contains rows of sales data.');
    } finally {
      this.parsing.set(false);
    }
  }

  clearFile() {
    if (this.running()) return;
    this.prepared = null;
    this.meta = null;
    this.file.set(null);
    this.validation.set(null);
    this.failure.set(null);
    this.parseError.set(null);
    this.stage.set('ready');
  }

  async run(): Promise<void> {
    if (!this.prepared || !this.meta || this.running()) return;
    const token = ++this.runToken;
    const prep = this.prepared;
    const meta = this.meta;
    this.failure.set(null);
    this.stage.set('processing');
    this.progress.set(20);
    const marks: number[] = [performance.now()];
    const secs: (number | null)[] = [this.pre.read, null, null, null, null];
    let lastStep = 1;
    const paint = (step: number) => {
      this.steps.set(STEP_LABELS.map((label, i) => ({
        label,
        status: i < step ? 'complete' : i === step ? 'running' : 'queued',
        seconds: secs[i] ?? null,
      })));
      this.runningLabel.set(['Reading file', 'Cleaning data', 'Scoring RFM', 'Clustering customers', 'Building recommendations'][Math.min(step, 4)]);
    };
    paint(1);
    await tick();
    try {
      const result = await runAnalysis(prep, meta, this.pre, (pct, step) => {
        if (token !== this.runToken) return;
        this.progress.set(pct);
        if (step !== lastStep) {
          const now = performance.now();
          for (let s = lastStep; s < step && s < 5; s++) secs[s] = (now - marks[marks.length - 1]) / 1000;
          marks.push(now);
          lastStep = step;
        }
        paint(Math.min(step, 5));
      });
      if (token !== this.runToken) return;
      secs[1] = result.timings.clean; secs[2] = result.timings.score; secs[3] = result.timings.cluster; secs[4] = result.timings.name;
      paint(5);
      this.analysis.set(result);
      const id = this.auth.user()?.id;
      if (id) {
        writeJson(`athar.u.${id}.analysis`, result);
        void idbSet(`prep:${id}`, { prep, meta, pre: this.pre });
      }
      this.ws.clearRecs();
      this.ws.notify('analysis', {
        title: 'Your customer analysis is ready',
        body: `Explore the behavior of ${result.customers.toLocaleString('en-US')} customers in the current dataset.`,
        linkLabel: 'View analysis',
        route: '/app/analysis',
      });
      this.ws.notify('recommendations', {
        title: 'Recommendations are ready to review',
        body: 'See suggested actions for Champions, Loyal, At Risk and Lost.',
        linkLabel: 'View recommendations',
        route: '/app/recommendations',
      });
      this.stage.set('success');
    } catch (e) {
      if (token !== this.runToken) return;
      if (e instanceof AnalysisError) this.failure.set({ code: e.code, message: e.message });
      else this.failure.set({ code: 'ANALYSIS_ERROR', message: e instanceof Error ? e.message : 'The analysis stopped unexpectedly.' });
      this.stage.set('failure');
    }
  }

  /** Re-run the analysis with the file already in memory or saved in this browser. */
  async rerun(): Promise<boolean> {
    if (!this.prepared) {
      const id = this.auth.user()?.id;
      const saved = id ? await idbGet<{ prep: Prepared; meta: { fileName: string; fileSize: number; format: string }; pre: { read: number; clean: number } }>(`prep:${id}`) : null;
      if (!saved) return false;
      this.prepared = saved.prep;
      this.meta = saved.meta;
      this.pre = saved.pre;
      const a = this.analysis();
      this.file.set({ name: saved.meta.fileName, size: saved.meta.fileSize, format: saved.meta.format, encoding: 'UTF-8' });
      this.validation.set({ ok: true, issues: [], rowsRead: a?.rowsRead ?? 0, rowsKept: a?.rowsKept ?? 0, missingColumns: [] });
    }
    void this.run();
    return true;
  }

  leaveFinished() {
    if (this.stage() === 'success') this.stage.set('ready');
  }
}
