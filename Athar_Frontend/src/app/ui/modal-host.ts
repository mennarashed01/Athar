import { ChangeDetectionStrategy, Component, HostListener, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalAction, ModalService } from '../core/modal.service';
import { IconComponent } from './icon';

@Component({
  selector: 'app-modal-host',
  imports: [FormsModule, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (modal.current(); as m) {
      <div class="backdrop" (click)="modal.close()">
        <div class="dialog" [class.confirm]="m.variant === 'confirm'" role="dialog" aria-modal="true" [attr.aria-label]="m.title" (click)="$event.stopPropagation()">
          @if (m.variant === 'confirm') {
            <button class="x" type="button" aria-label="Close" (click)="modal.close()"><app-icon name="x" [size]="16"/></button>
            <div class="confirm-icon"><app-icon name="logout" [size]="18"/></div>
          }
          <h2>{{ m.title }}</h2>
          @for (b of m.blocks; track $index) {
            @switch (b.type) {
              @case ('p') { <p>{{ b.text }}</p> }
              @case ('lines') { <p class="lines">@for (l of b.lines; track $index) { <span>{{ l }}</span> }</p> }
              @case ('list') { <ol>@for (i of b.items; track $index) { <li>{{ i }}</li> }</ol> }
            }
          }
          @if (m.fields?.length) {
            <div class="fields">
              @for (f of m.fields; track f.key) {
                <label class="field">
                  <app-icon [name]="f.icon" [size]="18"/>
                  <span class="fl"><b>{{ f.label }}</b>
                    <input [type]="f.type === 'password' && f.shown ? 'text' : f.type" [ngModel]="values()[f.key] ?? f.value" (ngModelChange)="setValue(f.key, $event)" [attr.autocomplete]="f.type === 'password' ? 'new-password' : 'email'"/>
                  </span>
                  @if (f.type === 'password') {
                    <button type="button" class="eye" [attr.aria-label]="f.shown ? 'Hide password' : 'Show password'" (click)="f.shown = !f.shown">
                      <app-icon [name]="f.shown ? 'eyeOff' : 'eye'" [size]="18"/>
                    </button>
                  }
                </label>
              }
            </div>
          }
          @if (error() || m.error) { <div class="err" role="alert"><app-icon name="alert" [size]="16"/>{{ error() || m.error }}</div> }
          <div class="actions">
            @for (a of m.actions; track $index) {
              <button type="button" [class]="'btn ' + a.kind" [disabled]="busy()" (click)="act(a)">{{ a.label }}</button>
            }
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    .backdrop{position:fixed;inset:0;z-index:1000;background:rgba(15,30,50,.42);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:20px;animation:fade .15s ease}
    .dialog{position:relative;background:var(--surface);color:var(--text);border-radius:22px;padding:32px 34px 28px;width:min(560px,100%);max-height:calc(100vh - 40px);overflow:auto;box-shadow:0 30px 80px rgba(8,30,60,.28);animation:pop .18s ease}
    .dialog.confirm{width:min(440px,100%);padding:26px}
    h2{margin:0 0 14px;font-size:26px;font-weight:700;letter-spacing:-.01em}
    .confirm h2{font-size:20px;margin-bottom:6px}
    p{margin:0 0 14px;color:var(--text-2);line-height:1.55;font-size:15px}
    p.lines{display:flex;flex-direction:column;gap:2px}
    ol{margin:0 0 14px;padding-left:20px;color:var(--text-2);line-height:1.7;font-size:15px}
    .actions{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:20px}
    .confirm .actions{justify-content:flex-end}
    .x{position:absolute;top:16px;right:16px;border:0;background:transparent;color:var(--muted);cursor:pointer;padding:6px;border-radius:8px;display:grid;place-items:center}
    .x:hover{background:var(--hover)}
    .confirm-icon{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:var(--danger-soft);color:var(--danger);margin-bottom:12px}
    .fields{display:flex;flex-direction:column;gap:12px;margin:6px 0 4px}
    .field{display:flex;align-items:center;gap:12px;border:1px solid var(--border);border-radius:16px;padding:9px 14px;color:var(--muted);background:var(--surface);transition:border-color .15s, box-shadow .15s}
    .field:focus-within{border-color:var(--primary);box-shadow:0 0 0 3px rgba(11,114,193,.15)}
    .fl{flex:1;display:flex;flex-direction:column;min-width:0}
    .fl b{font-size:12px;color:var(--text-2);font-weight:600}
    .fl input{border:0;outline:0;background:transparent;font:inherit;font-size:15px;color:var(--text);padding:2px 0;width:100%}
    .eye{border:0;background:transparent;color:var(--muted);cursor:pointer;display:grid;place-items:center;padding:4px}
    .err{display:flex;gap:8px;align-items:center;margin-top:12px;padding:10px 12px;border-radius:12px;background:var(--danger-soft);color:var(--danger);font-size:13.5px}
    @keyframes fade{from{opacity:0}to{opacity:1}}
    @keyframes pop{from{opacity:0;transform:translateY(8px) scale(.98)}to{opacity:1;transform:none}}
  `],
})
export class ModalHostComponent {
  modal = inject(ModalService);
  values = signal<Record<string, string>>({});
  error = signal('');
  busy = signal(false);

  constructor() {
    // reset local state whenever a different dialog opens or closes
    effect(() => {
      this.modal.current();
      untracked(() => { this.values.set({}); this.error.set(''); });
    });
  }

  @HostListener('document:keydown.escape')
  onEsc() {
    if (this.modal.current()) this.modal.close();
  }

  setValue(k: string, v: string) {
    this.values.update(o => ({ ...o, [k]: v }));
  }

  async act(a: ModalAction) {
    const spec = this.modal.current();
    if (!spec) return;
    const vals: Record<string, string> = {};
    for (const f of spec.fields ?? []) vals[f.key] = this.values()[f.key] ?? f.value;
    this.error.set('');
    if (a.run) {
      this.busy.set(true);
      try {
        const res = await a.run(vals);
        if (typeof res === 'string') { this.error.set(res); return; }
        if (res === false) return;
      } finally {
        this.busy.set(false);
      }
    }
    // an action may have opened a different dialog; only close when this one is still current
    if (!a.keepOpen && this.modal.current() === spec) this.modal.close();
  }
}
