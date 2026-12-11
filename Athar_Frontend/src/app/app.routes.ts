import { Routes } from '@angular/router';
import { analysisGuard, authGuard, guestGuard } from './core/guards';

export const routes: Routes = [
  { path: '', title: 'Athar - Understand. Segment. Grow.', loadComponent: () => import('./pages/landing').then(m => m.LandingPage) },
  { path: 'login', title: 'Log in - Athar', canActivate: [guestGuard], data: { mode: 'login' }, loadComponent: () => import('./pages/auth').then(m => m.AuthPage) },
  { path: 'signup', title: 'Sign up - Athar', canActivate: [guestGuard], data: { mode: 'signup' }, loadComponent: () => import('./pages/auth').then(m => m.AuthPage) },
  {
    path: 'app',
    canActivate: [authGuard],
    loadComponent: () => import('./layout/shell').then(m => m.ShellComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'overview' },
      { path: 'overview', title: 'Business overview - Athar', loadComponent: () => import('./pages/overview').then(m => m.OverviewPage) },
      { path: 'analysis', title: 'RFM analysis - Athar', canActivate: [analysisGuard], loadComponent: () => import('./pages/rfm').then(m => m.RfmPage) },
      { path: 'segments', title: 'Customer segments - Athar', canActivate: [analysisGuard], loadComponent: () => import('./pages/segments').then(m => m.SegmentsPage) },
      { path: 'recommendations', title: 'Recommendations - Athar', canActivate: [analysisGuard], loadComponent: () => import('./pages/recommendations').then(m => m.RecommendationsPage) },
      { path: 'search', title: 'Search segments - Athar', canActivate: [analysisGuard], loadComponent: () => import('./pages/search').then(m => m.SearchPage) },
      { path: 'upload', title: 'Data upload - Athar', loadComponent: () => import('./pages/upload').then(m => m.UploadPage) },
      { path: 'settings', title: 'Settings - Athar', loadComponent: () => import('./pages/settings').then(m => m.SettingsPage) },
      { path: 'profile', title: 'My profile - Athar', loadComponent: () => import('./pages/profile').then(m => m.ProfilePage) },
      { path: 'notifications', title: 'Notifications - Athar', loadComponent: () => import('./pages/notifications').then(m => m.NotificationsPage) },
      { path: '**', loadComponent: () => import('./pages/not-found').then(m => m.NotFoundPage) },
    ],
  },
  { path: '**', title: 'Page not found - Athar', loadComponent: () => import('./pages/not-found').then(m => m.NotFoundPage) },
];
