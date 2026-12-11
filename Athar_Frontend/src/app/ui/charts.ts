import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface DonutSlice { value: number; color: string }

@Component({
  selector: 'app-donut',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="donut" [style.width.px]="size()" [style.height.px]="size()">
      <svg viewBox="0 0 100 100" width="100%" height="100%" role="img" aria-label="Segment distribution">
        <circle cx="50" cy="50" r="38" fill="none" stroke="var(--track)" [attr.stroke-width]="thickness()"/>
        @for (a of arcs(); track $index) {
          <circle cx="50" cy="50" r="38" fill="none" [attr.stroke]="a.color" [attr.stroke-width]="thickness()"
            [attr.stroke-dasharray]="a.dash" [attr.stroke-dashoffset]="a.offset" transform="rotate(-90 50 50)"/>
        }
      </svg>
      <div class="center">
        <strong>{{ center() }}</strong>
        @if (caption()) { <span>{{ caption() }}</span> }
      </div>
    </div>
  `,
  styles: [`
    .donut{position:relative;margin:0 auto}
    .center{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;line-height:1.1}
    .center strong{font-size:clamp(18px,2vw,28px);font-weight:700;color:var(--text)}
    .center span{font-size:10px;color:var(--muted);margin-top:2px;max-width:64%}
  `],
})
export class DonutComponent {
  slices = input.required<DonutSlice[]>();
  center = input<string>('');
  caption = input<string>('');
  size = input(130);
  thickness = input(15);

  arcs = computed(() => {
    const list = this.slices();
    const total = list.reduce((a, b) => a + b.value, 0) || 1;
    const C = 2 * Math.PI * 38;
    const gap = list.length > 1 ? 1.6 : 0;
    let acc = 0;
    return list.map(s => {
      const len = Math.max(0, (s.value / total) * C - gap);
      const a = { color: s.color, dash: `${len} ${C - len}`, offset: -acc };
      acc += (s.value / total) * C;
      return a;
    });
  });
}

@Component({
  selector: 'app-sparkline',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" width="100%" height="100%" aria-hidden="true">
      <path [attr.d]="area()" [attr.fill]="color()" fill-opacity="0.16"/>
      <path [attr.d]="line()" fill="none" [attr.stroke]="color()" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/>
    </svg>
  `,
  styles: [`:host{display:block;width:100%;height:100%}`],
})
export class SparklineComponent {
  values = input.required<number[]>();
  color = input('#0b72c1');

  private pts = computed(() => {
    const v = this.values();
    if (!v.length) return [] as [number, number][];
    const min = Math.min(...v), max = Math.max(...v);
    const span = max - min || 1;
    return v.map((y, i) => [v.length === 1 ? 50 : (i / (v.length - 1)) * 100, 36 - ((y - min) / span) * 30] as [number, number]);
  });
  line = computed(() => this.pts().map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join(' '));
  area = computed(() => {
    const p = this.pts();
    if (!p.length) return '';
    return `${this.line()} L${p[p.length - 1][0]} 40 L${p[0][0]} 40 Z`;
  });
}

@Component({
  selector: 'app-area-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap">
      <div class="y">
        @for (t of ticks(); track $index) { <span>{{ t }}</span> }
      </div>
      <div class="plot">
        <svg viewBox="0 0 400 140" preserveAspectRatio="none" width="100%" height="100%" aria-hidden="true">
          @for (g of grid; track g) { <line x1="0" x2="400" [attr.y1]="g" [attr.y2]="g" stroke="var(--border)" stroke-width="1" vector-effect="non-scaling-stroke"/> }
          <path [attr.d]="area()" fill="#1b8fd6" fill-opacity="0.14"/>
          <path [attr.d]="line()" fill="none" stroke="#1b8fd6" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/>
        </svg>
        <div class="x">
          @for (l of labels(); track $index) { <span>{{ l }}</span> }
        </div>
      </div>
    </div>
  `,
  styles: [`
    .wrap{display:flex;gap:8px;height:100%;min-height:150px}
    .y{display:flex;flex-direction:column;justify-content:space-between;font-size:10px;color:var(--muted);padding-bottom:20px;text-align:right;min-width:30px}
    .plot{flex:1;display:flex;flex-direction:column;min-width:0}
    svg{flex:1;min-height:110px}
    .x{display:flex;justify-content:space-between;font-size:10px;color:var(--muted);padding-top:6px}
  `],
})
export class AreaChartComponent {
  values = input.required<number[]>();
  labels = input.required<string[]>();
  unit = input(1);
  grid = [10, 50, 90, 130];

  private max = computed(() => {
    const m = Math.max(...this.values(), 0);
    if (m <= 0) return 1;
    const pow = Math.pow(10, Math.floor(Math.log10(m)));
    return Math.ceil(m / pow) * pow;
  });
  ticks = computed(() => {
    const m = this.max() / this.unit();
    return [m, (m * 2) / 3, m / 3, 0].map(v => (v >= 10 ? Math.round(v).toString() : (Math.round(v * 10) / 10).toString()));
  });
  private pts = computed(() => {
    const v = this.values();
    const mx = this.max();
    return v.map((y, i) => [v.length === 1 ? 200 : (i / (v.length - 1)) * 400, 130 - (y / mx) * 120] as [number, number]);
  });
  line = computed(() => this.pts().map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' '));
  area = computed(() => {
    const p = this.pts();
    return p.length ? `${this.line()} L${p[p.length - 1][0]} 130 L${p[0][0]} 130 Z` : '';
  });
}
