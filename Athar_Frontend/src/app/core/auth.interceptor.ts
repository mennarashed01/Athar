import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { API_BASE_URL } from './api.config';
import { AuthService } from './auth.service';

const PUBLIC_PATHS = [
  '/api/auth/login',
  '/api/auth/signup',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
  '/api/demo/start',
  '/api/data/template',
  '/api/help',
  '/api/health',
];

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  const isApi = req.url.startsWith(API_BASE_URL);
  const path = isApi ? req.url.slice(API_BASE_URL.length) : req.url;
  const isPublic = PUBLIC_PATHS.some(p => path === p || path.startsWith(p + '?'));
  const token = auth.getToken();

  let request = req;
  if (isApi && token && !isPublic && !req.headers.has('Authorization')) {
    request = req.clone({
      setHeaders: { Authorization: `Bearer ${token}` },
    });
  }

  return next(request).pipe(
    catchError((err: unknown) => {
      if (err instanceof HttpErrorResponse && err.status === 401 && isApi && !isPublic && token) {
        auth.handleUnauthorized();
        void router.navigateByUrl('/login');
      }
      return throwError(() => err);
    }),
  );
};
