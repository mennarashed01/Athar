import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { SEGMENT_INFO } from '../core/content';
import { DataService } from '../core/data.service';
import { DialogsService } from '../core/dialogs.service';
import { fmtInt } from '../core/format';
import { RecStatus, SegmentName } from '../core/models';
import { WorkspaceService } from '../core/workspace.service';
import { IconComponent } from '../ui/icon';

@Component({
  selector: 'app-recommendations',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './recommendations.html',
  styleUrl: './recommendations.css',
})
export class RecommendationsPage implements OnInit {
  data = inject(DataService);
  ws = inject(WorkspaceService);
  private dialogs = inject(DialogsService);
  info = SEGMENT_INFO;
  fmtInt = fmtInt;

  loading = signal(false);
  error = signal<string | null>(null);
  busyId = signal<number | null>(null);

  queue = this.ws.recommendations;

  steps = [
    { icon: 'download', who: 'Data analyst', title: 'Upload data', text: 'Sales file added, cleaned automatically' },
    { icon: 'pie', who: 'Athar', title: 'Segment', text: 'RFM scoring and clustering run' },
    { icon: 'mail', who: 'Marketing', title: 'Act', text: 'Campaigns launched per segment' },
    { icon: 'trend', who: 'Owner', title: 'Track impact', text: 'Revenue and churn reviewed monthly' },
  ];

  models = computed(() => {
    const list = this.data.segmentsData()?.model_comparison ?? [];
    const clamp = (v: number | null) => (v === null ? 0 : Math.max(4, Math.min(100, Math.round(Math.max(0, v) * 100))));
    return list.map(m => ({
      name: m.model,
      score: m.silhouette !== null ? m.silhouette.toFixed(2) : '—',
      fill: clamp(m.silhouette),
      selected: m.selected,
    }));
  });

  sampleSize = computed(() => Math.min(this.data.segmentsData()?.total_customers ?? this.data.analysis()?.customers ?? 0, 2000));

  ngOnInit() {
    void this.load();
  }

  async load() {
    this.loading.set(true);
    this.error.set(null);
    const [recRes] = await Promise.all([
      this.ws.loadRecommendations(),
      this.data.segmentsData() ? Promise.resolve() : this.data.loadSegments(),
    ]);
    if (!recRes.ok) this.error.set(recRes.error);
    this.loading.set(false);
  }

  async setStatus(id: number, status: RecStatus) {
    if (this.busyId() === id) return;
    this.busyId.set(id);
    this.error.set(null);
    const res = await this.ws.setRecStatus(id, status);
    if (!res.ok) this.error.set(res.error);
    this.busyId.set(null);
  }

  accept(id: number) { void this.setStatus(id, 'accepted'); }
  dismiss(id: number) { void this.setStatus(id, 'dismissed'); }
  view(segment: SegmentName) {
    this.dialogs.go('/app/segments');
    setTimeout(() => void this.dialogs.segmentDetail(segment), 60);
  }
}
