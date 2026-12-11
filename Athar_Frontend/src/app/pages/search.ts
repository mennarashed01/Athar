import { ChangeDetectionStrategy, Component, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { SegmentSearchResponse } from '../core/api.types';
import { DataService } from '../core/data.service';
import { DialogsService } from '../core/dialogs.service';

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

  q = toSignal(this.route.queryParamMap.pipe(map(p => (p.get('q') ?? '').trim())), { initialValue: '' });
  loading = signal(false);
  error = signal<string | null>(null);
  response = signal<SegmentSearchResponse | null>(null);

  constructor() {
    effect(() => {
      const query = this.q();
      untracked(() => void this.runSearch(query));
    });
  }

  private async runSearch(query: string) {
    this.loading.set(true);
    this.error.set(null);
    const res = await this.data.searchSegments(query);
    if (res.ok) {
      this.response.set(res.data);
    } else {
      this.error.set(res.error);
    }
    this.loading.set(false);
  }

  open(slug: string) { void this.dialogs.segmentDetail(slug); }
  clear() { void this.router.navigate(['/app/search']); }
}
