import { Component, computed, signal } from '@angular/core';
import { FormsModule, type NgForm } from '@angular/forms';
import {
  categories, functionLabels, orderFlows, orderLabels, type MenuOption, type OrderStatus, type Page,
  type StaffEnquiry, type StaffOrder
} from '../../shared/models';
import { api, errorText, money, RequestError } from './api';

@Component({
  imports: [FormsModule],
  template: `
    <section class="interior wrap">
      <p class="eyebrow">25 Beans Coffee</p>
      <h1>Staff dashboard</h1>
      @if (error()) { <p class="notice error" role="alert">{{ error() }}</p> }
      @if (message()) { <p class="notice" role="status">{{ message() }}</p> }
      @if (checking()) {
        <p role="status">Checking staff access…</p>
      } @else if (!signedIn()) {
        <div class="panel tracking-page">
          <form ngNativeValidate (ngSubmit)="login()">
            <label>Staff password <input type="password" name="password" autocomplete="current-password" required [(ngModel)]="password"></label>
            <button class="button button-gold" type="submit" [disabled]="busy()">{{ busy() ? 'Signing in…' : 'Sign in' }}</button>
          </form>
        </div>
      } @else {
        <div class="staff-controls">
          <div class="category-bar" aria-label="Staff sections">
            <button class="category" type="button" [attr.aria-pressed]="section() === 'orders'" [disabled]="busy()" (click)="changeSection('orders')">Orders</button>
            <button class="category" type="button" [attr.aria-pressed]="section() === 'functions'" [disabled]="busy()" (click)="changeSection('functions')">Functions</button>
            <button class="category" type="button" [attr.aria-pressed]="section() === 'menu'" [disabled]="busy()" (click)="changeSection('menu')">Menu</button>
          </div>
          <button class="button button-outline" type="button" [disabled]="busy()" (click)="logout()">Sign out</button>
        </div>

        <div class="staff-controls">
          @if (section() === 'menu') {
            <label>Category
              <select [ngModel]="category()" (ngModelChange)="category.set($event)" name="category">
                @for (group of categories; track group) { <option>{{ group }}</option> }
              </select>
            </label>
          } @else {
            <label>Show
              <select [ngModel]="view()" (ngModelChange)="changeView($event)" [disabled]="busy()" name="view">
                <option value="active">Active</option><option value="history">History</option>
              </select>
            </label>
          }
          <button class="button button-outline" type="button" [disabled]="busy()" (click)="refresh()">Refresh</button>
        </div>
        @if (busy()) { <p role="status">Working…</p> }

        @if (section() === 'menu') {
          <div class="staff-grid">
            @for (item of visibleMenu(); track item.id) {
              <article class="panel">
                <h2>{{ item.name }}</h2>
                @if (item.variant !== 'Regular') { <p>{{ item.variant }}</p> }
                <form ngNativeValidate #edit="ngForm" (ngSubmit)="saveMenu(item, edit)">
                  <label>Price in Nu. (leave blank when unknown)
                    <input name="price" type="number" min="0" max="100000" [ngModel]="item.price">
                  </label>
                  <label class="check-label"><input name="available" type="checkbox" [ngModel]="!!item.available"> Available</label>
                  <button class="button button-gold" type="submit" [disabled]="busy() || edit.invalid">Save item</button>
                </form>
              </article>
            }
          </div>
        } @else if (section() === 'orders') {
          <div class="staff-grid">
            @for (item of orders(); track item.code) {
              <article class="panel">
                <p class="eyebrow">{{ item.mode === 'table' ? 'Table service' : 'Delivery' }} · {{ orderLabels[item.status] }}</p>
                <h2>{{ item.name }}</h2>
                <p>{{ item.mode === 'table' ? 'Table ' : '' }}{{ item.location }} @if (item.phone) { · <a [href]="'tel:' + item.phone">{{ item.phone }}</a> }</p>
                @if (item.notes) { <p class="customer-note">{{ item.notes }}</p> }
                @for (line of item.items; track line.id) {
                  <div class="summary-line"><span>{{ line.quantity }} × {{ line.name }} @if (line.variant !== 'Regular') { ({{ line.variant }}) }</span><strong>{{ money(line.quantity * line.price) }}</strong></div>
                }
                @if (item.delivery_fee !== null) {
                  <div class="summary-line"><span>Delivery fee</span><strong>{{ money(item.delivery_fee) }}</strong></div>
                }
                <div class="total"><span>{{ item.mode === 'delivery' && item.delivery_fee === null ? 'Subtotal' : 'Total' }}</span><strong>{{ money(item.subtotal + (item.delivery_fee ?? 0)) }}</strong></div>
                @if (nextOrder(item); as next) {
                  <form ngNativeValidate #orderForm="ngForm" (ngSubmit)="saveOrder(item, next, orderForm.value.deliveryFee)">
                    @if (item.mode === 'delivery' && next === 'confirmed') {
                      <label>Delivery fee in Nu. <input name="deliveryFee" type="number" min="0" max="100000" ngModel required></label>
                    }
                    <div class="action-row">
                      <button class="button button-gold" type="submit" [disabled]="busy() || orderForm.invalid">{{ orderActions[next] }}</button>
                      <button class="button button-outline" type="button" [disabled]="busy()" (click)="saveOrder(item, 'cancelled')">Cancel order</button>
                    </div>
                  </form>
                }
              </article>
            } @empty {
              @if (!busy()) { <p>No {{ view() === 'active' ? 'active' : 'past' }} orders.</p> }
            }
          </div>
        } @else {
          <div class="staff-grid">
            @for (item of enquiries(); track item.code) {
              <article class="panel">
                <p class="eyebrow">{{ functionLabels[item.status] }}</p>
                <h2>{{ item.occasion }}</h2>
                <p>{{ item.name }} · <a [href]="'tel:' + item.phone">{{ item.phone }}</a></p>
                <p>{{ item.event_date }} at {{ item.event_time }} · {{ item.guests }} guests</p>
                @if (item.notes) { <p class="customer-note">{{ item.notes }}</p> }
                @if (item.status === 'received' || item.status === 'quoted') {
                  <form ngNativeValidate #quote="ngForm" (ngSubmit)="saveEnquiry(item, 'quoted', quote.value)">
                    <label>Quote amount in Nu. <input name="amount" type="number" min="0" max="1000000" required [ngModel]="item.quote_amount"></label>
                    <label>Quote details <textarea name="details" maxlength="1200" rows="3" required [ngModel]="item.quote_details ?? ''"></textarea></label>
                    <div class="action-row">
                      <button class="button button-gold" type="submit" [disabled]="busy() || quote.invalid">{{ item.status === 'quoted' ? 'Update quote' : 'Send quote' }}</button>
                      <button class="button button-outline" type="button" [disabled]="busy()" (click)="saveEnquiry(item, 'declined')">Decline request</button>
                    </div>
                  </form>
                } @else {
                  @if (item.quote_amount !== null) {
                    <div class="quote"><h3>Quote · {{ money(item.quote_amount) }}</h3><p>{{ item.quote_details }}</p></div>
                  }
                  @if (item.status === 'accepted') {
                    <div class="action-row">
                      <button class="button button-gold" type="button" [disabled]="busy()" (click)="saveEnquiry(item, 'booked')">Confirm booking</button>
                      <button class="button button-outline" type="button" [disabled]="busy()" (click)="saveEnquiry(item, 'declined')">Decline request</button>
                    </div>
                  }
                }
              </article>
            } @empty {
              @if (!busy()) { <p>No {{ view() === 'active' ? 'active' : 'past' }} function requests.</p> }
            }
          </div>
        }
        @if (section() !== 'menu' && (page() || hasMore())) {
          <div class="action-row pagination">
            <button type="button" class="button button-outline" [disabled]="busy() || !page()" (click)="changePage(-1)">Previous</button>
            <span>Page {{ page() + 1 }}</span>
            <button type="button" class="button button-outline" [disabled]="busy() || !hasMore()" (click)="changePage(1)">Next</button>
          </div>
        }
      }
    </section>
  `
})
export class Staff {
  protected readonly checking = signal(true);
  protected readonly signedIn = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly message = signal('');
  protected readonly section = signal<'orders' | 'functions' | 'menu'>('orders');
  protected readonly view = signal<'active' | 'history'>('active');
  protected readonly page = signal(0);
  protected readonly hasMore = signal(false);
  protected readonly orders = signal<StaffOrder[]>([]);
  protected readonly enquiries = signal<StaffEnquiry[]>([]);
  protected readonly menu = signal<MenuOption[]>([]);
  protected readonly categories = categories;
  protected readonly category = signal<typeof categories[number]>('Espresso');
  protected readonly visibleMenu = computed(() => this.menu().filter(item => item.category === this.category()));
  protected readonly money = money;
  protected readonly orderLabels = orderLabels;
  protected readonly functionLabels = functionLabels;
  protected readonly orderActions = {
    received: 'Mark received', confirmed: 'Confirm order', preparing: 'Start preparing', ready: 'Mark ready to serve',
    served: 'Mark served', on_the_way: 'Mark on the way', delivered: 'Mark delivered', cancelled: 'Cancel order'
  };
  protected password = '';

  constructor() { void this.check(); }

  private async check() {
    try {
      await api('staff/session');
      this.signedIn.set(true);
      await this.refresh();
    } catch (error) {
      if (!(error instanceof RequestError) || error.status !== 401) this.error.set(errorText(error));
    } finally {
      this.checking.set(false);
    }
  }

  private async run(action: () => Promise<void>, login = false) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    try {
      await action();
    } catch (error) {
      this.error.set(errorText(error));
      if (!login && error instanceof RequestError && error.status === 401) this.clear();
    } finally {
      this.busy.set(false);
    }
  }

  private clear() {
    this.signedIn.set(false);
    this.orders.set([]);
    this.enquiries.set([]);
    this.menu.set([]);
    this.page.set(0);
    this.hasMore.set(false);
    this.view.set('active');
    this.section.set('orders');
  }

  private async load() {
    const section = this.section();
    if (section === 'menu') {
      this.menu.set(await api<MenuOption[]>('menu'));
      return;
    }
    const url = `staff/${section}?view=${this.view()}&page=${this.page()}`;
    if (section === 'orders') {
      const result = await api<Page<StaffOrder>>(url);
      this.orders.set(result.records);
      this.hasMore.set(result.hasMore);
    } else {
      const result = await api<Page<StaffEnquiry>>(url);
      this.enquiries.set(result.records);
      this.hasMore.set(result.hasMore);
    }
  }

  protected refresh() { return this.run(() => this.load()); }

  protected login() {
    return this.run(async () => {
      await api('staff/login', 'POST', { password: this.password });
      this.password = '';
      this.signedIn.set(true);
      await this.load();
    }, true);
  }

  protected logout() {
    return this.run(async () => {
      await api('staff/logout', 'POST', {});
      this.clear();
    });
  }

  protected changeSection(section: 'orders' | 'functions' | 'menu') {
    this.section.set(section);
    this.changeView('active');
  }

  protected changeView(view: 'active' | 'history') {
    this.view.set(view);
    this.orders.set([]);
    this.enquiries.set([]);
    this.page.set(0);
    this.hasMore.set(false);
    void this.refresh();
  }

  protected changePage(delta: number) {
    this.page.update(page => page + delta);
    this.orders.set([]);
    this.enquiries.set([]);
    this.hasMore.set(false);
    void this.refresh();
  }

  protected nextOrder(item: StaffOrder) {
    const stages: readonly OrderStatus[] = orderFlows[item.mode];
    const index = stages.indexOf(item.status);
    return index < 0 ? undefined : stages[index + 1];
  }

  protected saveOrder(item: StaffOrder, status: OrderStatus, deliveryFee?: number) {
    if (status === 'cancelled' && !window.confirm('Cancel this order?')) return;
    return this.run(async () => {
      await api('staff/orders/' + item.code, 'PATCH', { status, deliveryFee, previousStatus: item.status });
      await this.load();
      this.message.set('Order updated.');
    });
  }

  protected saveEnquiry(item: StaffEnquiry, status: 'quoted' | 'booked' | 'declined', quote?: { amount: number; details: string }) {
    if (status === 'declined' && !window.confirm('Decline this function request?')) return;
    return this.run(async () => {
      await api('staff/functions/' + item.code, 'PATCH', { ...quote, status, revision: item.revision });
      await this.load();
      this.message.set('Function request updated.');
    });
  }

  protected saveMenu(item: MenuOption, form: NgForm) {
    return this.run(async () => {
      await api('staff/menu/' + item.id, 'PATCH', { price: form.value.price ?? null, available: form.value.available });
      await this.load();
      this.message.set(item.name + ' updated.');
    });
  }
}
