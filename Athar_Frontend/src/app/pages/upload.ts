import { ChangeDetectionStrategy, Component, ElementRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { SEGMENT_INFO } from '../core/content';
import { DataService } from '../core/data.service';
import { DialogsService } from '../core/dialogs.service';
import { fmtBytes, fmtDec, fmtInt } from '../core/format';
import { ModalService } from '../core/modal.service';
import { OPTIONAL_COLUMNS, REQUIRED_COLUMNS } from '../core/models';
import { csvEscape, downloadText, sampleCsv } from '../core/util';
import { WorkspaceService } from '../core/workspace.service';
import { IconComponent } from '../ui/icon';

@Component({
  selector: 'app-upload',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './upload.html',
  styleUrl: './upload.css',
})
export class UploadPage implements OnInit {
  data = inject(DataService);
  ws = inject(WorkspaceService);
  private modal = inject(ModalService);
  private dialogs = inject(DialogsService);
  private router = inject(Router);

  input = viewChild.required<ElementRef<HTMLInputElement>>('picker');
  dragging = signal(false);
  required = computed(() => this.data.templateInfo()?.required_columns ?? REQUIRED_COLUMNS);
  optional = computed(() => this.data.templateInfo()?.optional_columns ?? OPTIONAL_COLUMNS);
  info = SEGMENT_INFO;
  fmtBytes = fmtBytes; fmtInt = fmtInt; fmtDec = fmtDec;

  ngOnInit() {
    this.data.leaveFinished();
    void this.data.loadTemplate();
    if (this.ws.analysisBanner() && this.data.stage() !== 'processing') {
      void this.data.syncRunningStatus();
    }
  }

  stepper = computed(() => {
    const s = this.data.stage();
    const f = this.data.failure();
    type St = { n: number; label: string; state: string; tone: 'current' | 'done' | 'blocked' | 'idle' | 'failed' };
    const mk = (n: number, label: string, state: string, tone: St['tone']): St => ({ n, label, state, tone });
    switch (s) {
      case 'ready': return [mk(1, 'Upload', 'Current step', 'current'), mk(2, 'Validate', 'Upcoming', 'idle'), mk(3, 'Analyse', 'Upcoming', 'idle'), mk(4, 'Dashboard', 'Upcoming', 'idle')];
      case 'invalid': return [mk(1, 'Upload', 'Complete', 'done'), mk(2, 'Validate', 'Blocked', 'blocked'), mk(3, 'Analyse', 'Upcoming', 'idle'), mk(4, 'Dashboard', 'Upcoming', 'idle')];
      case 'selected': return [mk(1, 'Upload', 'Complete', 'done'), mk(2, 'Validate', 'Passed', 'done'), mk(3, 'Analyse', 'Ready to run', 'current'), mk(4, 'Dashboard', 'Upcoming', 'idle')];
      case 'processing': return [mk(1, 'Upload', 'Complete', 'done'), mk(2, 'Validate', 'Complete', 'done'), mk(3, 'Analyse', 'In progress', 'current'), mk(4, 'Dashboard', 'Upcoming', 'idle')];
      case 'failure': return [mk(1, 'Upload', 'Complete', 'done'), mk(2, 'Validate', 'Complete', 'done'), mk(3, 'Analyse', f ? 'Failed' : 'Failed', 'failed'), mk(4, 'Dashboard', 'Upcoming', 'idle')];
      default: return [mk(1, 'Upload', 'Complete', 'done'), mk(2, 'Validate', 'Complete', 'done'), mk(3, 'Analyse', 'Complete', 'done'), mk(4, 'Dashboard', 'Ready to open', 'current')];
    }
  });

  blocking = computed(() => this.data.validation()?.issues.filter(i => i.blocking) ?? []);
  warnings = computed(() => this.data.validation()?.issues.filter(i => !i.blocking) ?? []);

  completionSummary = computed(() => {
    const res = this.data.completionResult();
    if (res) {
      const total = res.customers || 1;
      return {
        analysedAt: res.last_analysed,
        rowsRead: res.rows_read,
        rowsKept: res.rows_kept,
        customers: res.customers,
        modelK: res.model_k,
        segments: res.segments.map(s => ({
          name: s.segment,
          customers: s.customers,
          share: (s.customers / total) * 100,
        })),
      };
    }
    const a = this.data.analysis();
    if (!a) return null;
    return {
      analysedAt: a.analysedAt,
      rowsRead: a.rowsRead,
      rowsKept: a.rowsKept,
      customers: a.customers,
      modelK: a.model.k,
      segments: a.segments.map(s => ({
        name: s.name,
        customers: s.customers,
        share: s.customerShare,
      })),
    };
  });

  subtitle = computed(() => {
    const s = this.data.stage();
    if (s === 'selected') return 'Review the selected file and run the analysis.';
    return 'Upload invoice-level sales data to generate customer segments and recommendations.';
  });

  choose() { this.input().nativeElement.click(); }

  onPick(ev: Event) {
    const el = ev.target as HTMLInputElement;
    const f = el.files?.[0];
    el.value = '';
    if (f) void this.data.selectFile(f);
  }

  onDrop(ev: DragEvent) {
    ev.preventDefault();
    this.dragging.set(false);
    const f = ev.dataTransfer?.files?.[0];
    if (f) void this.data.selectFile(f);
  }

  onDrag(ev: DragEvent, on: boolean) {
    ev.preventDefault();
    this.dragging.set(on);
  }

  async template() {
    const tpl = await this.data.loadTemplate();
    const req = tpl?.required_columns ?? REQUIRED_COLUMNS;
    const opt = tpl?.optional_columns ?? OPTIONAL_COLUMNS;
    const rules = tpl?.rules ?? 'UTF-8 CSV, one row per invoice line, up to 50 MB.';
    const headers = [...req, ...opt];
    const ex = tpl?.example_row ?? {
      InvoiceNo: '536365', InvoiceDate: '2010-12-01 08:26', Quantity: 6, UnitPrice: 2.55,
      CustomerID: '17850', StockCode: '85123A', Description: 'WHITE HANGING HEART T-LIGHT HOLDER', Country: 'United Kingdom',
    };
    const csvContent = `${headers.join(',')}\n${headers.map(h => csvEscape(ex[h] ?? '')).join(',')}\n`;

    this.modal.open({
      title: 'File template preview',
      blocks: [
        { type: 'p', text: `Required columns: ${req.slice(0, 4).join(', ')} and ${req[4]}.` },
        { type: 'p', text: `Optional columns: ${opt.slice(0, 2).join(', ')} and ${opt[2]}.` },
        { type: 'p', text: rules },
      ],
      actions: [
        { label: 'Download template', kind: 'primary', keepOpen: true, run: () => { downloadText('athar_template.csv', csvContent); return false; } },
        { label: 'Download sample data', kind: 'secondary', keepOpen: true, run: () => { downloadText('athar_sample_sales.csv', sampleCsv()); return false; } },
        { label: 'Close', kind: 'ghost' },
      ],
    });
  }

  run() { void this.data.run(); }
  background() { void this.router.navigateByUrl('/app/overview'); }
  retry() { void this.data.run(); }
  openOverview() { void this.router.navigateByUrl('/app/overview'); }
  profiles() { void this.router.navigateByUrl('/app/segments'); }
  clear() { this.data.clearFile(); }

  openInfo() { this.dialogs.helpFeedback(); }
}
