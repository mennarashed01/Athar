import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { SEGMENT_INFO } from '../core/content';
import { DataService } from '../core/data.service';
import { DialogsService } from '../core/dialogs.service';
import { fmtDec, fmtInt } from '../core/format';
import { SegmentName } from '../core/models';

@Component({
  selector: 'app-search',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './search.html',
  styleUrl: './search.css',
})
export class SearchPage {
  private data = inject(DataService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private dialogs = inject(DialogsService);
  fmtDec = fmtDec; fmtInt = fmtInt;

  q = toSignal(this.route.queryParamMap.pipe(map(p => (p.get('q') ?? '').trim())), { initialValue: '' });

  results = computed(() => {
    const a = this.data.analysis();
    if (!a) return [];
    const q = this.q().toLowerCase();
    return a.segments.filter(s => {
      if (!q) return true;
      const i = SEGMENT_INFO[s.name];
      return [s.name, i.blurb, i.action, i.recTitle, i.actionShort].some(t => t.toLowerCase().includes(q));
    });
  });

  open(n: SegmentName) { this.dialogs.segmentDetail(n); }
  clear() { void this.router.navigate(['/app/search']); }
}
