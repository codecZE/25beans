import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { api, errorText, Submission } from './api';

@Component({
  imports: [FormsModule, RouterLink],
  template: `
    <section class="interior wrap">
      <div class="split-page">
        <div>
          <p class="eyebrow">Functions at 25 Beans</p>
          <h1>Request a quote.</h1>
          <p class="intro">Tell us about your gathering. You’ll get a link to check your request, review the café’s quote and respond when it’s ready.</p>
          <a class="text-link" routerLink="/track" [queryParams]="{ type: 'function' }">Track a function request</a>
        </div>
        <div class="panel">
          <form ngNativeValidate (ngSubmit)="submit()">
            <label>Your name <input name="name" autocomplete="name" [(ngModel)]="model.name" maxlength="80" required></label>
            <label>Phone number <input name="phone" type="tel" autocomplete="tel" [(ngModel)]="model.phone" maxlength="30" required></label>
            <label>Occasion <input name="occasion" [(ngModel)]="model.occasion" maxlength="80" required></label>
            <div class="form-row">
              <label>Event date <input type="date" name="date" [min]="today" [(ngModel)]="model.date" required></label>
              <label>Start time in Bhutan <input type="time" name="time" [(ngModel)]="model.time" required></label>
            </div>
            <label>Number of guests <input name="guests" type="number" min="1" max="999" [(ngModel)]="model.guests" required></label>
            <label>Anything else we should know? (optional) <textarea name="notes" [(ngModel)]="model.notes" rows="3" maxlength="1000"></textarea></label>
            @if (error()) { <p class="notice error" role="alert">{{ error() }}</p> }
            <button class="button button-gold" type="submit" [disabled]="busy()">{{ busy() ? 'Sending…' : 'Send enquiry' }}</button>
          </form>
        </div>
      </div>
    </section>
  `
})
export class FunctionRequest {
  protected readonly today = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);
  protected readonly model = { name: '', phone: '', occasion: '', date: '', time: '', guests: 1, notes: '' };
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  private readonly router = inject(Router);
  private readonly submission = new Submission();

  protected async submit() {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const { code } = await api<{ code: string }>('functions', 'POST', { ...this.model, requestId: this.submission.id(this.model) });
      await this.router.navigate(['/functions', code]);
    } catch (error) {
      this.error.set(errorText(error));
    } finally {
      this.busy.set(false);
    }
  }
}
