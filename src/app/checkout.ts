import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { bhutanLocalTime, type MenuOption, type OrderMode } from '../../shared/models';
import { api, Cart, errorText, money, RequestError, Submission } from './api';

@Component({
  imports: [FormsModule, RouterLink],
  template: `
    <section class="interior wrap">
      <a class="text-link" routerLink="/" fragment="menu">Back to the menu</a>
      <h1>Your order</h1>
      @if (!cart.count()) {
        <div class="panel">
          <p>Your order is empty. Add a drink or something to eat to get started.</p>
          <a class="button button-gold" routerLink="/" fragment="menu">Browse the menu</a>
        </div>
      } @else {
        <div class="checkout-grid">
          <section class="panel">
            <h2>Order details</h2>
            <form ngNativeValidate (ngSubmit)="submit()">
              <fieldset>
                <legend>How would you like your order?</legend>
                <div class="radio-row">
                  <label><input type="radio" name="mode" [(ngModel)]="mode" value="table"> At my table</label>
                  <label><input type="radio" name="mode" [(ngModel)]="mode" value="delivery"> Delivery</label>
                </div>
              </fieldset>
              <label>Your name <input name="name" autocomplete="name" [(ngModel)]="name" required maxlength="80"></label>
              @if (mode === 'delivery') {
                <label>Phone number <input name="phone" type="tel" autocomplete="tel" [(ngModel)]="phone" required maxlength="30"></label>
                <label>Delivery address <textarea name="address" autocomplete="street-address" [(ngModel)]="address" required maxlength="300" rows="2"></textarea></label>
                <p class="form-help">The café will confirm your delivery fee and update your tracking page.</p>
              } @else {
                <fieldset>
                  <legend>When would you like your table order?</legend>
                  <div class="radio-row">
                    <label><input type="radio" name="timing" [(ngModel)]="timing" value="now"> Order now</label>
                    <label><input type="radio" name="timing" [(ngModel)]="timing" value="preorder"> Pre-order</label>
                  </div>
                </fieldset>
                @if (timing === 'preorder') {
                  <div class="form-row">
                    <label>Pre-order date <input type="date" name="preorderDate" [min]="today" [(ngModel)]="preorderDate" required></label>
                    <label>Pre-order time (Bhutan time) <input type="time" name="preorderTime" [(ngModel)]="preorderTime" required></label>
                  </div>
                  <p class="form-help">The café will confirm your pre-order on the tracking page.</p>
                }
                <label>Table number{{ timing === 'preorder' ? ' (optional)' : '' }}
                  <input name="table" [(ngModel)]="table" [required]="timing === 'now'" maxlength="20">
                </label>
              }
              <label>Order notes (optional) <textarea name="notes" [(ngModel)]="notes" maxlength="500" rows="3"></textarea></label>
              @if (error()) { <p role="alert" class="notice error">{{ error() }}</p> }
              <button class="button button-gold" type="submit" [disabled]="busy()">{{ busy() ? 'Sending…' : (isPreorder ? 'Submit pre-order' : 'Submit order') }}</button>
            </form>
          </section>
          <aside class="panel summary" aria-labelledby="summary-title">
            <h2 id="summary-title">Order summary</h2>
            @for (item of cart.lines(); track item.id) {
              <div class="summary-line">
                <div><strong>{{ item.name }}</strong>
                  @if (item.variant !== 'Regular') { <p>{{ item.variant }}</p> }
                  <div class="quantity">
                    <button type="button" [disabled]="busy()" [attr.aria-label]="'Remove one ' + item.variant + ' ' + item.name" (click)="cart.change(item.id, -1)">−</button>
                    <span>{{ item.quantity }}</span>
                    <button type="button" [disabled]="busy() || item.quantity >= 20 || cart.count() >= 60" [attr.aria-label]="'Add one ' + item.variant + ' ' + item.name" (click)="cart.change(item.id, 1)">+</button>
                  </div>
                </div>
                <strong>{{ money(item.price * item.quantity) }}</strong>
              </div>
            }
            <div class="total"><span>Subtotal</span><strong>{{ money(cart.subtotal()) }}</strong></div>
          </aside>
        </div>
      }
      @if (error() && !cart.count()) { <p role="alert" class="notice error">{{ error() }}</p> }
    </section>
  `
})
export class Checkout {
  protected readonly cart = inject(Cart);
  protected readonly money = money;
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly today = bhutanLocalTime().slice(0, 10);
  protected mode: OrderMode = 'table';
  protected timing: 'now' | 'preorder' = 'now';
  protected preorderDate = '';
  protected preorderTime = '';
  protected name = '';
  protected phone = '';
  protected table = '';
  protected address = '';
  protected notes = '';
  private readonly router = inject(Router);
  private readonly submission = new Submission();

  protected get isPreorder() { return this.mode === 'table' && this.timing === 'preorder'; }

  protected async submit() {
    if (this.busy()) return;
    this.error.set('');
    this.busy.set(true);
    try {
      const scheduledFor = this.isPreorder ? this.preorderDate + 'T' + this.preorderTime : null;
      if (scheduledFor && (!this.preorderDate || !this.preorderTime || scheduledFor <= bhutanLocalTime())) {
        this.error.set('Choose a future date and time in Bhutan for your pre-order.');
        return;
      }
      const payload = {
        mode: this.mode,
        name: this.name,
        location: this.mode === 'table' ? this.table : this.address,
        phone: this.mode === 'delivery' ? this.phone : undefined,
        scheduledFor,
        notes: this.notes,
        items: this.cart.lines().map(({ id, price, quantity }) => ({ id, price, quantity }))
      };
      const { code } = await api<{ code: string }>('orders', 'POST', { ...payload, requestId: this.submission.id(payload) });
      this.cart.clear();
      await this.router.navigate(['/track', code]);
    } catch (error) {
      this.error.set(errorText(error));
      if (error instanceof RequestError && error.status === 409) {
        try {
          this.cart.sync(await api<MenuOption[]>('menu'));
          this.error.set('We refreshed your order. Review the prices and available items before submitting again.');
        } catch {
          this.error.set('The menu has changed. Return to the menu to check the latest prices and availability.');
        }
      }
    } finally {
      this.busy.set(false);
    }
  }
}
