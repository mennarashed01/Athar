import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { SEGMENT_INFO } from '../core/content';
import { DataService } from '../core/data.service';
import { DialogsService } from '../core/dialogs.service';
import { fmtInt } from '../core/format';
import { SegmentName } from '../core/models';
import { WorkspaceService } from '../core/workspace.service';
import { IconComponent } from '../ui/icon';

@Component({
  selector: 'app-recommendations',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './recommendations.html',
  styleUrl: './recommendations.css',
})
export class RecommendationsPage {
  data = inject(DataService);
  ws = inject(WorkspaceService);
  private dialogs = inject(DialogsService);
  info = SEGMENT_INFO;
  fmtInt = fmtInt;
  a = this.data.analysis;

  queue = computed(() => {
    const a = this.a()!;
    const order: SegmentName[] = ['Champions', 'Lost', 'Loyal', 'At Risk'];
    return order.map(n => {
      const s = a.segments.find(x => x.name === n)!;
      return { name: n, customers: s.customers, status: this.ws.recStatus(n) };
    });
  });

  steps = [
    { icon: 'download', who: 'Data analyst', title: 'Upload data', text: 'Sales file added, cleaned automatically' },
    { icon: 'pie', who: 'Athar', title: 'Segment', text: 'RFM scoring and clustering run' },
    { icon: 'mail', who: 'Marketing', title: 'Act', text: 'Campaigns launched per segment' },
    { icon: 'trend', who: 'Owner', title: 'Track impact', text: 'Revenue and churn reviewed monthly' },
  ];

  models = computed(() => {
    const m = this.a()!.model;
    const clamp = (v: number) => Math.max(4, Math.min(100, Math.round(Math.max(0, v) * 100)));
    return [
      { name: 'K-Means', score: m.kmeansSilhouette.toFixed(2), fill: clamp(m.kmeansSilhouette), selected: true },
      { name: 'Agglomerative', score: m.aggloSilhouette.toFixed(2), fill: clamp(m.aggloSilhouette), selected: false },
    ];
  });

  accept(n: SegmentName) { this.ws.setRec(n, 'accepted'); }
  dismiss(n: SegmentName) { this.ws.setRec(n, 'dismissed'); }
  view(n: SegmentName) { this.dialogs.go('/app/segments'); setTimeout(() => this.dialogs.segmentDetail(n), 60); }
}
