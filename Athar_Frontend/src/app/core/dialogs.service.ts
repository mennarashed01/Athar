import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { DataService } from './data.service';
import { fmtDec, fmtInt } from './format';
import { ModalService } from './modal.service';
import { SegmentName } from './models';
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
    const ov = this.data.overview();
    if (!ov?.has_data || !ov.period) return;
    const p = ov.period;
    const lines = [`Reporting range: ${this.ws.day(p.start)} to ${this.ws.day(p.end)}.`];
    lines.push(
      p.comparison_available && p.comparison_start && p.comparison_end
        ? `KPI comparison: ${this.ws.day(p.comparison_start)} to ${this.ws.day(p.comparison_end)}.`
        : 'KPI comparison: not available, because the file does not cover an earlier period.',
    );
    this.modal.info(
      'Reporting period',
      [
        { type: 'lines', lines },
        { type: 'p', text: 'The reporting period is the most recent 12 months in your dataset, or the whole file when it covers less.' },
      ],
      { label: 'View dataset details', run: () => { void this.datasetDetails(); return false; } },
    );
  }

  async datasetDetails() {
    const [curRes, detRes] = await Promise.all([
      this.data.loadCurrentDataset().then(() => this.data.currentDataset()),
      this.data.getDatasetDetails(),
    ]);
    const det = detRes.ok ? detRes.data : null;
    if (!curRes?.has_dataset && !det?.has_dataset) {
      this.modal.info('Current dataset', [{ type: 'p', text: detRes.ok ? 'No dataset analysed yet.' : detRes.error }]);
      return;
    }

    const lines: string[] = [];
    if (curRes?.file_name || det?.file_name) lines.push(`File name: ${curRes?.file_name ?? det?.file_name}`);
    if (det?.counts) {
      lines.push(`Rows: ${fmtInt(det.counts.rows_read)}`);
      lines.push(`Rows kept after cleaning: ${fmtInt(det.counts.rows_kept)}`);
      lines.push(`Customers: ${fmtInt(det.counts.customers)}`);
    } else if (curRes?.has_dataset) {
      lines.push(`Rows: ${fmtInt(curRes.rows)}`);
      lines.push(`Rows kept after cleaning: ${fmtInt(curRes.rows_kept)}`);
      lines.push(`Customers: ${fmtInt(curRes.customers)}`);
    }
    if (curRes?.last_analysed) lines.push(`Last analysed: ${this.ws.stamp(curRes.last_analysed)}`);
    if (curRes?.rfm_reference_date) lines.push(`RFM reference date: ${this.ws.day(curRes.rfm_reference_date)}`);

    const blocks: import('./modal.service').ModalBlock[] = [{ type: 'lines', lines }];
    if (det?.cleaning_notes?.length) {
      blocks.push({ type: 'list', items: det.cleaning_notes });
    } else {
      blocks.push({ type: 'p', text: 'RFM groups customers by days since last order, order frequency and total spend.' });
    }

    this.modal.open({
      title: 'Current dataset',
      blocks,
      actions: [
        { label: 'Explore segments', kind: 'primary', run: () => this.go('/app/segments') },
        { label: 'Close', kind: 'ghost' },
      ],
    });
  }

  async segmentDetail(nameOrSlug: SegmentName | string) {
    const slug = nameOrSlug.toLowerCase().replace(/\s+/g, '-');
    const res = await this.data.getSegmentDetail(slug);
    if (!res.ok) {
      this.modal.info('Segment unavailable', [{ type: 'p', text: res.error }]);
      return;
    }
    const card = res.data;
    const recId = card.action.recommendation_id;
    const isPlanDirect = (card.segment === 'Champions' || card.segment === 'Loyal') && recId !== null;
    const primary = isPlanDirect
      ? { label: card.action.cta_label, run: () => { void this.planDetail(recId!); return false; } }
      : { label: card.action.cta_label, run: () => this.go('/app/recommendations') };

    this.modal.info(
      card.segment,
      [
        {
          type: 'lines',
          lines: [
            `${fmtInt(card.customers)} customers`,
            `Customer share: ${card.customer_share_label}%`,
            `Revenue share: ${card.revenue_share_label}%`,
            `Avg. recency: ${fmtInt(card.avg_recency)} days`,
            `Avg. frequency: ${fmtDec(card.avg_frequency)} orders`,
            `Avg. monetary: EGP ${fmtInt(card.avg_monetary)}`,
          ],
        },
        { type: 'p', text: card.description },
      ],
      primary,
    );
  }

  async planDetail(recId: number) {
    const res = await this.ws.getRecommendationPlan(recId);
    if (!res.ok) {
      this.modal.info('Plan unavailable', [{ type: 'p', text: res.error }]);
      return;
    }
    const plan = res.plan;
    this.modal.info(
      plan.plan_title,
      [
        { type: 'p', text: plan.plan_subtitle },
        { type: 'list', items: plan.steps },
        { type: 'p', text: plan.measure },
      ],
      {
        label: plan.plan_reviewed ? 'Plan reviewed' : 'Mark plan reviewed',
        run: async () => {
          const rev = await this.ws.markPlanReviewed(plan.id);
          if (!rev.ok) return rev.error;
          this.modal.info(
            rev.data.title,
            [{ type: 'p', text: rev.data.message }],
            { label: 'Back to recommendations', run: () => this.go('/app/recommendations') },
          );
          return false;
        },
      },
    );
  }

  async kpiInfo() {
    const res = await this.data.getDashboardInfo();
    if (!res.ok) {
      this.modal.info('Revenue and KPI comparisons', [{ type: 'p', text: res.error }]);
      return;
    }
    const info = res.data;
    const lines = [
      `Current: ${info.current_period ?? 'No reporting period yet'}`,
      `Prior: ${info.prior_period ?? 'Not available in this file'}`,
    ];
    this.modal.info(
      'Revenue and KPI comparisons',
      [
        { type: 'p', text: info.revenue },
        { type: 'lines', lines },
        { type: 'p', text: info.kpi_change },
        { type: 'p', text: info.unavailable },
      ],
      { label: 'Open customer analysis', run: () => this.go('/app/analysis') },
    );
  }

  async usingAthar() {
    const res = await this.ws.getHelpContent();
    if (!res.ok) {
      this.modal.info('Using Athar', [{ type: 'p', text: res.error }]);
      return;
    }
    const g = res.data.guide;
    this.modal.info(
      g.title,
      g.items.map(text => ({ type: 'p' as const, text })),
      { label: 'Open business overview', run: () => this.go('/app/overview') },
    );
  }

  helpFeedback(kind: 'support' | 'feedback' = 'feedback', privacyNote = 'Do not include passwords or customer records.') {
    const isSupport = kind === 'support';
    this.modal.open({
      title: isSupport ? 'Contact support' : 'Send feedback',
      blocks: [
        { type: 'p', text: isSupport ? 'Describe the workspace issue you ran into.' : 'Share an idea or suggestion to improve Athar.' },
        { type: 'p', text: privacyNote },
      ],
      fields: [{ key: 'message', label: 'Message', type: 'text', icon: 'mail', value: '' }],
      actions: [
        {
          label: isSupport ? 'Send to support' : 'Send feedback',
          kind: 'primary',
          run: async v => {
            const msg = (v['message'] ?? '').trim();
            if (msg.length < 5) return 'Enter at least 5 characters.';
            const res = await this.ws.sendFeedback(kind, msg);
            if (!res.ok) return res.error;
            this.modal.info(res.data.title, [{ type: 'p', text: res.data.message }], { label: 'Done' });
            return false;
          },
        },
        { label: 'Close', kind: 'ghost' },
      ],
    });
  }
}
