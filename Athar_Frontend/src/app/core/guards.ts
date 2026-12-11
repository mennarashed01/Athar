import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { DataService } from './data.service';
import { DEFAULT_PAGES, WorkspaceService } from './workspace.service';

export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const ws = inject(WorkspaceService);
  const router = inject(Router);
  if (!(await auth.ensureInitialized())) {
    return router.createUrlTree(['/login']);
  }
  await ws.ensureLoaded();
  return true;
};

export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const ws = inject(WorkspaceService);
  const router = inject(Router);
  if (!(await auth.ensureInitialized())) return true;
  await ws.ensureLoaded();
  const page = DEFAULT_PAGES.find(p => p.label === ws.prefs().defaultPage) ?? DEFAULT_PAGES[0];
  return router.parseUrl(page.route);
};

export const analysisGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const ws = inject(WorkspaceService);
  const data = inject(DataService);
  const router = inject(Router);
  if (!(await auth.ensureInitialized())) return router.createUrlTree(['/login']);
  await ws.ensureLoaded();
  if (!ws.hasData() && !data.hasAnalysis()) {
    await data.loadDashboardData();
  }
  return ws.hasData() || data.hasAnalysis() ? true : router.createUrlTree(['/app/overview']);
};
