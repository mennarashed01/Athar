import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { SEGMENT_INFO } from '../core/content';
import { DataService } from '../core/data.service';
import { DialogsService } from '../core/dialogs.service';
import { fmtDec, fmtInt, fmtMoney } from '../core/format';
import { SegmentName } from '../core/models';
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
export class SegmentsPage {
  data = inject(DataService);
  ws = inject(WorkspaceService);
  private dialogs = inject(DialogsService);
  info = SEGMENT_INFO;
  fmtInt = fmtInt; fmtDec = fmtDec; fmtMoney = fmtMoney;
  a = this.data.analysis;
  slices = computed(() => this.a()!.segments.map(s => ({ value: s.customers, color: SEGMENT_INFO[s.name].color })));
  open(n: SegmentName) { this.dialogs.segmentDetail(n); }
}
