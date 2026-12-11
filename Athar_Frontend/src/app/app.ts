import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ModalHostComponent } from './ui/modal-host';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ModalHostComponent],
  template: `<router-outlet /><app-modal-host />`,
})
export class App {}
