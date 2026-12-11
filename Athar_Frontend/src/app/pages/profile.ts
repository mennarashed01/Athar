import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { ModalService } from '../core/modal.service';
import { IconComponent } from '../ui/icon';

@Component({
  selector: 'app-profile',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile.html',
  styleUrl: './profile.css',
})
export class ProfilePage {
  auth = inject(AuthService);
  private router = inject(Router);
  private modal = inject(ModalService);

  settings(tab: string) { void this.router.navigate(['/app/settings'], { queryParams: { tab } }); }

  logout() {
    this.modal.open({
      variant: 'confirm',
      title: 'Log out of Athar?',
      blocks: [{ type: 'p', text: "You'll need to log in again to open your workspace." }],
      actions: [
        { label: 'Cancel', kind: 'secondary' },
        { label: 'Log out', kind: 'danger', run: () => { this.auth.logout(); void this.router.navigateByUrl('/'); } },
      ],
    });
  }
}
