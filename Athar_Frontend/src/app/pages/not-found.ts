import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { IconComponent } from '../ui/icon';

@Component({
  selector: 'app-not-found',
  imports: [RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="nf">
      <a class="brand" routerLink="/"><span class="logo"><app-icon name="cart" [size]="19" /></span><b>Athar</b></a>
      <i class="orb o1"></i><i class="orb o2"></i>
      <main>
        <div class="num" aria-label="404">
          <span>4</span>
          <svg viewBox="0 0 100 100" width="1em" height="1em" aria-hidden="true">
            <circle cx="50" cy="50" r="34" fill="none" stroke="#f2a63b" stroke-width="22" stroke-dasharray="107 214" transform="rotate(20 50 50)"/>
            <circle cx="50" cy="50" r="34" fill="none" stroke="#1f8fd6" stroke-width="22" stroke-dasharray="53 214" transform="rotate(200 50 50)"/>
            <circle cx="50" cy="50" r="34" fill="none" stroke="#44c4a1" stroke-width="22" stroke-dasharray="40 214" transform="rotate(270 50 50)"/>
            <circle cx="50" cy="50" r="34" fill="none" stroke="#2d3540" stroke-width="22" stroke-dasharray="14 214" transform="rotate(330 50 50)"/>
          </svg>
          <span>4</span>
        </div>
        <h1>Page not found</h1>
        <p>This page may have moved or no longer exists.<br />Go home or open your dashboard.</p>
        <div class="acts">
          <a class="btn primary sm" routerLink="/">Back to home</a>
          <a class="btn secondary sm" [routerLink]="auth.loggedIn() ? '/app' : '/login'">Open dashboard</a>
        </div>
        <div class="tip">Tip: your customer segments are one click away in the dashboard.</div>
      </main>
    </div>
  `,
  styles: [`
    :host { display: block; width: 100%; height: 100%; }
    .nf { position: relative; width: 100vw; min-height: 100vh; display: grid; place-items: center; overflow: hidden; background: linear-gradient(135deg, #f1f7fd 0%, #e8f1fb 55%, #d8e9fb 100%); }
    :root[data-theme='dark'] .nf { background: linear-gradient(135deg, #0c141d, #102033); }
    .brand { position: absolute; top: 26px; left: 4vw; display: flex; align-items: center; gap: 10px; color: var(--text); font-size: 17px; z-index: 2; }
    .logo { width: 34px; height: 34px; border-radius: 10px; background: #2aa4f4; color: #fff; display: grid; place-items: center; }
    .orb { position: absolute; border-radius: 50%; background: linear-gradient(160deg, #bdeedd, #9fe5cf); opacity: .85; }
    .o1 { width: 14vw; height: 14vw; right: 6vw; top: 8vh; } .o2 { width: 20vw; height: 20vw; left: -6vw; bottom: -8vw; }
    main { position: relative; z-index: 1; text-align: center; padding: 20px; display: flex; flex-direction: column; align-items: center; gap: 14px; }
    .num { display: flex; align-items: center; justify-content: center; font-size: clamp(110px, 16vw, 220px); font-weight: 800; line-height: 1; letter-spacing: -.04em; color: #11161c; }
    :root[data-theme='dark'] .num { color: #fff; }
    .num svg { width: .82em; height: .82em; margin: 0 -.02em; }
    h1 { font-size: clamp(26px, 3vw, 40px); font-weight: 700; letter-spacing: -.02em; }
    p { color: var(--muted); line-height: 1.5; font-size: 14.5px; }
    .acts { display: flex; gap: 12px; margin-top: 6px; flex-wrap: wrap; justify-content: center; }
    .tip { margin-top: 10px; background: var(--surface); border-radius: 14px; padding: 12px 22px; font-size: 12.5px; box-shadow: var(--shadow); }
  `],
})
export class NotFoundPage {
  auth = inject(AuthService);
}
