import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { functionLabels, orderFlows, orderLabels, type FunctionTracking, type OrderTracking } from '../../shared/models';
import { api, errorText, money, RequestError } from './api';

@Component({
  imports: [FormsModule, RouterLink],
  template: `
    <section class="interior wrap tracking-page">
      @if (!code()) {
        <p class="eyebrow">25 Beans Coffee</p>
        <h1>Track a request.</h1>
        <div class="panel">
          <p>Enter the reference from your order or function request.</p>
          <form ngNativeValidate (ngSubmit)="find()">
            <label>Request type
              <select name="type" [(ngModel)]="type"><option value="order">Order</option><option value="function">Function</option></select>
            </label>
            <label>Reference <input name="ref" [(ngModel)]="reference" autocapitalize="off" autocomplete="off" required></label>
            @if (error()) { <p class="notice error" role="alert">{{ error() }}</p> }
            <button class="button button-gold" type="submit">Check status</button>
          </form>
        </div>
      } @else {
        <a class="text-link" routerLink="/track">Track another request</a>
        <h1>{{ isFunction ? 'Function request' : 'Order status' }}</h1>
        @if (error()) { <p class="notice error" role="alert">{{ error() }}</p> }
        @if (order(); as item) {
          <div class="panel">
            <p class="eyebrow">{{ item.scheduled_for ? 'Table pre-order' : (item.mode === 'table' ? 'Table service' : 'Delivery') }}</p>
            <h2 aria-live="polite">{{ orderLabels[item.status] }}</h2>
            @if (item.scheduled_for; as scheduled) {
              <p>Requested for <time [attr.datetime]="scheduled + '+06:00'">{{ scheduled.replace('T', ' at ') }} (Bhutan time)</time></p>
            }
            @if (item.status !== 'cancelled') {
              <ol class="status-flow" aria-label="Order progress">
                @for (status of orderFlows[item.mode]; track status; let index = $index) {
                  <li [class.done]="index <= step()" [attr.aria-current]="status === item.status ? 'step' : null">{{ orderLabels[status] }}</li>
                }
              </ol>
            }
            @for (line of item.items; track line.id) {
              <div class="summary-line"><span>{{ line.quantity }} × {{ line.name }} @if (line.variant !== 'Regular') { ({{ line.variant }}) }</span><strong>{{ money(line.price * line.quantity) }}</strong></div>
            }
            @if (item.mode === 'delivery') {
              <div class="summary-line"><span>Delivery fee</span><span>{{ item.delivery_fee === null ? 'To be confirmed' : money(item.delivery_fee) }}</span></div>
            }
            <div class="total"><span>{{ item.delivery_fee === null && item.mode === 'delivery' ? 'Subtotal' : 'Total' }}</span><strong>{{ money(item.subtotal + (item.delivery_fee ?? 0)) }}</strong></div>
          </div>
        } @else if (enquiry(); as item) {
          <div class="panel">
            <h2 aria-live="polite">{{ functionLabels[item.status] }}</h2>
            <p><strong>{{ item.occasion }}</strong> · {{ item.event_date }} at {{ item.event_time }} (Bhutan time) · {{ item.guests }} guests</p>
            @if (item.quote_amount !== null) {
              <div class="quote"><h3>Quote · {{ money(item.quote_amount) }}</h3><p>{{ item.quote_details }}</p></div>
            }
            @if (item.status === 'quoted') {
              <div class="action-row">
                <button class="button button-gold" type="button" [disabled]="busy() || responding()" (click)="respond('accepted')">Accept quote</button>
                <button class="button button-outline" type="button" [disabled]="busy() || responding()" (click)="respond('declined')">Decline quote</button>
              </div>
            } @else if (item.status === 'accepted') {
              <p class="form-help">The café will review your acceptance and confirm the booking here.</p>
            }
          </div>
        } @else if (busy()) {
          <p role="status">Checking your request…</p>
        }
        @if (order() || enquiry()) {
          <div class="reference">
            <p>Save this link to check for updates. Anyone with the link can see the status.</p>
            <label>Reference <input [value]="code()" readonly></label>
            <div class="action-row">
              <button type="button" class="button button-outline" (click)="copy()">Copy tracking link</button>
              <button type="button" class="button button-outline" [disabled]="busy() || responding()" (click)="load()">Refresh status</button>
            </div>
            <p class="form-help" role="status">{{ message() }}</p>
          </div>
        } @else if (error()) {
          <button type="button" class="button button-outline" [disabled]="busy()" (click)="load()">Try again</button>
        }
      }
    </section>
  `
})
export class Track {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly isFunction = this.route.routeConfig?.path === 'functions/:code';
  protected readonly code = signal('');
  protected readonly order = signal<OrderTracking | null>(null);
  protected readonly enquiry = signal<FunctionTracking | null>(null);
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly responding = signal(false);
  protected readonly message = signal('');
  protected readonly money = money;
  protected readonly orderLabels = orderLabels;
  protected readonly functionLabels = functionLabels;
  protected readonly orderFlows = orderFlows;
  protected readonly step = computed(() => {
    const order = this.order();
    if (!order) return -1;
    const flow: readonly string[] = orderFlows[order.mode];
    return flow.indexOf(order.status);
  });
  protected type = 'order';
  protected reference = '';

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      this.type = params.get('type') === 'function' ? 'function' : 'order';
    });
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(params => {
      this.code.set(params.get('code') ?? '');
      this.order.set(null);
      this.enquiry.set(null);
      this.busy.set(false);
      this.message.set('');
      this.error.set('');
      if (this.code()) void this.load();
    });
    const timer = window.setInterval(() => {
      const order = this.order();
      const enquiry = this.enquiry();
      if (document.hidden || !this.code()) return;
      if (order && ['served', 'delivered', 'cancelled'].includes(order.status)) return;
      if (enquiry && ['booked', 'declined'].includes(enquiry.status)) return;
      if (!order && !enquiry) return;
      void this.load();
    }, 15000);
    this.destroyRef.onDestroy(() => window.clearInterval(timer));
  }

  protected find() {
    const code = this.reference.trim().toLowerCase();
    if (!/^[a-f0-9]{32}$/.test(code)) {
      this.error.set('Enter the 32-character reference from your tracking page.');
      return;
    }
    void this.router.navigate([this.type === 'function' ? '/functions' : '/track', code]);
  }

  protected async load() {
    if (this.busy() || this.responding()) return;
    const code = this.code();
    this.busy.set(true);
    this.error.set('');
    try {
      if (this.isFunction) {
        const result = await api<FunctionTracking>('functions/' + code);
        if (code === this.code()) this.enquiry.set(result);
      } else {
        const result = await api<OrderTracking>('orders/' + code);
        if (code === this.code()) this.order.set(result);
      }
    } catch (error) {
      if (code === this.code()) this.error.set(errorText(error));
    } finally {
      if (code === this.code()) this.busy.set(false);
    }
  }

  protected async respond(status: 'accepted' | 'declined') {
    const enquiry = this.enquiry();
    if (!enquiry || this.busy() || this.responding()) return;
    this.responding.set(true);
    this.error.set('');
    try {
      const result = await api<FunctionTracking>('functions/' + enquiry.code + '/response', 'POST', { status, revision: enquiry.revision });
      if (enquiry.code === this.code()) this.enquiry.set(result);
    } catch (error) {
      if (enquiry.code === this.code()) {
        this.error.set(error instanceof RequestError && error.status === 409
          ? 'The quote has changed. Refresh the status before responding.' : errorText(error));
      }
    } finally {
      this.responding.set(false);
    }
  }

  protected async copy() {
    try {
      await navigator.clipboard.writeText(location.href);
      this.message.set('Tracking link copied.');
    } catch {
      this.message.set('Copy the tracking link from your browser’s address bar.');
    }
  }
}
