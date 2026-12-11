import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { SEGMENT_INFO } from './content';
import { DataService } from './data.service';
import { fmtDec, fmtInt } from './format';
import { SegmentName } from './models';
import { ModalService } from './modal.service';
import { WorkspaceService } from './workspace.service';

@Injectable({ providedIn: 'root' })
export class DialogsService {
  private modal = inject(ModalService);
  private data = inject(DataService);
  private ws = inject(WorkspaceService);
  private router = inject(Router);

  go(route: string) {
    void this.router.navigateByUrl(route);
  }

  reportingPeriod() {
    const a = this.data.analysis();
    if (!a) return;
    const lines = [`Reporting range: ${this.ws.day(a.periodStart)} to ${this.ws.day(a.periodEnd)}.`];
    lines.push(a.priorStart && a.priorEnd
      ? `KPI comparison: ${this.ws.day(a.priorStart)} to ${this.ws.day(a.priorEnd)}.`
      : 'KPI comparison: not available, because the file does not cover an earlier period.');
    this.modal.info('Reporting period', [
      { type: 'lines', lines },
      { type: 'p', text: 'The reporting period is the most recent 12 months in your dataset, or the whole file when it covers less.' },
    ], { label: 'View dataset details', run: () => { this.datasetDetails(); return false; } });
  }

  datasetDetails() {
    const a = this.data.analysis();
    if (!a) return;
    this.modal.open({
      title: 'Current dataset',
      blocks: [
        { type: 'lines', lines: [
          `File name: ${a.fileName}`,
          `Rows: ${fmtInt(a.rowsRead)}`,
          `Rows kept after cleaning: ${fmtInt(a.rowsKept)}`,
          `Customers: ${fmtInt(a.customers)}`,
          `Last analysed: ${this.ws.stamp(a.analysedAt)}`,
          `RFM reference date: ${this.ws.day(a.refDate)}`,
        ] },
        { type: 'p', text: 'RFM groups customers by days since last order, order frequency and total spend.' },
      ],
      actions: [
        { label: 'Explore segments', kind: 'primary', run: () => this.go('/app/segments') },
        { label: 'Close', kind: 'ghost' },
      ],
    });
  }

  segmentDetail(name: SegmentName) {
    const a = this.data.analysis();
    const s = a?.segments.find(x => x.name === name);
    if (!s) return;
    const info = SEGMENT_INFO[name];
    const primary = name === 'Champions' || name === 'Loyal'
      ? { label: info.modalButton, run: () => { this.planDetail(name); return false; } }
      : { label: info.modalButton, run: () => this.go('/app/recommendations') };
    this.modal.info(name, [
      { type: 'lines', lines: [
        `${fmtInt(s.customers)} customers`,
        `Customer share: ${Math.round(s.customerShare)}%`,
        `Revenue share: ${Math.round(s.revenueShare)}%`,
        `Avg. recency: ${fmtInt(s.avgRecency)} days`,
        `Avg. frequency: ${fmtDec(s.avgFrequency)} orders`,
        `Avg. monetary: EGP ${fmtInt(s.avgMonetary)}`,
      ] },
      { type: 'p', text: info.blurb },
    ], primary);
  }

  planDetail(name: SegmentName) {
    const a = this.data.analysis();
    const s = a?.segments.find(x => x.name === name);
    if (!s) return;
    const info = SEGMENT_INFO[name];
    this.modal.info(info.plan.title, [
      { type: 'p', text: `${name} - ${fmtInt(s.customers)} customers - ${info.priority} priority` },
      { type: 'list', items: info.plan.steps },
      { type: 'p', text: info.plan.measure },
    ], {
      label: 'Mark plan reviewed',
      run: () => {
        this.ws.setRec(name, 'accepted');
        this.modal.info('Plan reviewed', [
          { type: 'p', text: 'Check audience consent, campaign costs and assumptions with your team before launch. No campaign has been sent.' },
        ], { label: 'Back to recommendations', run: () => this.go('/app/recommendations') });
        return false;
      },
    });
  }

  kpiInfo(unitLabel: string) {
    const a = this.data.analysis();
    if (!a) return;
    const lines = [`Current: ${this.ws.day(a.periodStart)} to ${this.ws.day(a.periodEnd)}`];
    lines.push(a.priorStart && a.priorEnd ? `Prior: ${this.ws.day(a.priorStart)} to ${this.ws.day(a.priorEnd)}` : 'Prior: not available in this file');
    this.modal.info('Revenue and KPI comparisons', [
      { type: 'p', text: `Revenue is the sales value reported in your dataset (quantity times unit price), shown with the EGP label. The monthly chart uses ${unitLabel}. Average order value is revenue divided by orders. Returns and cancelled invoices are excluded, and tax and discounts are used as they appear in the file.` },
      { type: 'lines', lines },
      { type: 'p', text: 'KPI badges show (current - prior) / prior x 100. A positive value is an increase; a negative value is a decrease.' },
      { type: 'p', text: 'N/A means unavailable or no valid comparison, including a zero baseline. A displayed 0 is a measured zero.' },
    ], { label: 'Open customer analysis', run: () => this.go('/app/analysis') });
  }

  usingAthar() {
    this.modal.info('Using Athar', [
      { type: 'p', text: 'Business overview: review revenue and customer patterns.' },
      { type: 'p', text: 'Customer analysis: compare recency, frequency and spend.' },
      { type: 'p', text: 'Segment profiles: compare Champions, Loyal, At Risk and Lost.' },
      { type: 'p', text: 'Recommendations: review suggested actions and how to measure them.' },
      { type: 'p', text: 'All figures are calculated from the file you upload.' },
    ], { label: 'Open business overview', run: () => this.go('/app/overview') });
  }

  helpFeedback() {
    this.modal.info('Help and feedback', [
      { type: 'p', text: 'Tell your workspace administrator which screen you used, what you expected and what happened. For feedback, describe the task you want to improve.' },
      { type: 'p', text: 'Do not include passwords or customer records. Messages are not sent from this app; share them with your team directly.' },
    ], { label: 'Browse help guide', run: () => { this.usingAthar(); return false; } });
  }
}
