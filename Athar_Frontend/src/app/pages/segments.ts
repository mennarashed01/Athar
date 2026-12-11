import { ChangeDetectionStrategy, Component, OnInit, computed, inject } from '@angular/core';
import { SEGMENT_INFO } from '../core/content';
import { DataService } from '../core/data.service';
import { DialogsService } from '../core/dialogs.service';
import { fmtDec, fmtInt, fmtMoney } from '../core/format';
import { WorkspaceService } from '../core/workspace.service';
import { DonutComponent } from '../ui/charts';
import { IconComponent } from '../ui/icon';

@Component({
  selector: 'app-segments',
  imports: [IconComponent, DonutComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './segments.html',
  styleUrl: './segments.css',
})
export class SegmentsPage implements OnInit {
  data = inject(DataService);
  ws = inject(WorkspaceService);
  private dialogs = inject(DialogsService);
  info = SEGMENT_INFO;
  fmtInt = fmtInt; fmtDec = fmtDec; fmtMoney = fmtMoney;
  segRes = this.data.segmentsData;

  ngOnInit() {
    void this.data.loadSegments();
  }

  segments = computed(() => this.segRes()?.segments ?? []);
  slices = computed(() => this.segments().map(s => ({ value: s.customers, color: SEGMENT_INFO[s.segment].color })));
  open(slug: string) { void this.dialogs.segmentDetail(slug); }
}
