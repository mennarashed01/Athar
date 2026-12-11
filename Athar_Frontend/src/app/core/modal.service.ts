import { Injectable, signal } from '@angular/core';

export type ModalBlock =
  | { type: 'p'; text: string }
  | { type: 'lines'; lines: string[] }
  | { type: 'list'; items: string[] };

export interface ModalField {
  key: string;
  label: string;
  type: 'text' | 'email' | 'password';
  icon: 'mail' | 'lock';
  value: string;
  revealable?: boolean;
  shown?: boolean;
}

export interface ModalAction {
  label: string;
  kind: 'primary' | 'secondary' | 'ghost' | 'danger';
  /** Return a string to show an error and keep the dialog open, false to keep it open silently. */
  run?: (values: Record<string, string>) => void | boolean | string | Promise<void | boolean | string>;
  keepOpen?: boolean;
}

export interface ModalSpec {
  title: string;
  blocks: ModalBlock[];
  fields?: ModalField[];
  actions: ModalAction[];
  variant?: 'dialog' | 'confirm';
  error?: string;
}

@Injectable({ providedIn: 'root' })
export class ModalService {
  readonly current = signal<ModalSpec | null>(null);

  open(spec: ModalSpec) {
    this.current.set({ ...spec, fields: spec.fields?.map(f => ({ ...f })) });
  }

  close() {
    this.current.set(null);
  }

  /** Convenience for simple informational dialogs with one primary action and a Close link. */
  info(title: string, blocks: ModalBlock[], primary?: { label: string; run?: ModalAction['run'] }) {
    const actions: ModalAction[] = [];
    if (primary) actions.push({ label: primary.label, kind: 'primary', run: primary.run });
    actions.push({ label: 'Close', kind: 'ghost' });
    this.open({ title, blocks, actions });
  }
}
