import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { DataService } from './data.service';
import { DEFAULT_PAGES, WorkspaceService } from './workspace.service';

export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.loggedIn() ? true : inject(Router).createUrlTree(['/login']);
};

export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  if (!auth.loggedIn()) return true;
  const ws = inject(WorkspaceService);
  const page = DEFAULT_PAGES.find(p => p.label === ws.prefs().defaultPage) ?? DEFAULT_PAGES[0];
  return inject(Router).parseUrl(page.route);
};

export const analysisGuard: CanActivateFn = () => {
  return inject(DataService).hasAnalysis() ? true : inject(Router).createUrlTree(['/app/overview']);
};
