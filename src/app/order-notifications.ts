import { Component, DestroyRef, inject, output, signal } from '@angular/core';
import { api, errorText } from './api';

@Component({
  selector: 'beans-order-notifications',
  template: `
    <section class="panel order-notifications" aria-labelledby="order-notifications-title">
      <div>
        <h2 id="order-notifications-title">Order notifications</h2>
        <p class="form-help">{{ description() }}</p>
        @if (error()) { <p class="notice error" role="alert">{{ error() }}</p> }
        @if (message()) { <p class="form-help" role="status">{{ message() }}</p> }
      </div>
      <div class="action-row">
        @if (available()) {
          @if (enabled()) {
            <button type="button" class="button button-outline" [disabled]="busy()" (click)="sendTest()">Send test notification</button>
            <button type="button" class="button button-outline" [disabled]="busy()" (click)="disable()">Turn off on this device</button>
          } @else {
            <button type="button" class="button button-gold" [disabled]="busy()" (click)="enable()">Enable order notifications</button>
          }
        } @else if (error()) {
          <button type="button" class="button button-outline" [disabled]="busy()" (click)="load()">Try again</button>
        }
      </div>
    </section>
  `
})
export class OrderNotifications {
  readonly newOrder = output<void>();
  readonly openOrders = output<void>();
  protected readonly enabled = signal(false);
  protected readonly available = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly message = signal('');
  protected readonly description = signal('Checking this browser…');
  private readonly destroyRef = inject(DestroyRef);
  private registration?: ServiceWorkerRegistration;
  private subscription: PushSubscription | null = null;
  private applicationKey?: Uint8Array<ArrayBuffer>;

  constructor() {
    if (window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) {
      const listener = (event: MessageEvent) => {
        if (event.data?.type === 'new-order') this.newOrder.emit();
        if (event.data?.type === 'open-orders') this.openOrders.emit();
      };
      navigator.serviceWorker.addEventListener('message', listener);
      this.destroyRef.onDestroy(() => navigator.serviceWorker.removeEventListener('message', listener));
      void this.load();
    } else {
      this.description.set('Use a browser that supports Web Push. On iPhone or iPad, add the site to your Home Screen and open it there.');
    }
  }

  private async run(action: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    try {
      await action();
    } catch (error) {
      this.error.set(errorText(error));
    } finally {
      this.busy.set(false);
    }
  }

  protected load() {
    return this.run(async () => {
      if (Notification.permission === 'denied') {
        this.description.set('Notifications are blocked in this browser. Allow them in your site settings and reload this page.');
        return;
      }
      const { publicKey } = await api<{ publicKey: string | null }>('staff/push');
      if (!publicKey) {
        this.description.set('Order notifications have not been set up for this site yet.');
        return;
      }
      const raw = publicKey.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(publicKey.length / 4) * 4, '=');
      const applicationKey = Uint8Array.from(atob(raw), byte => byte.charCodeAt(0));
      await navigator.serviceWorker.register('/order-notifications-sw.js');
      const registration = await navigator.serviceWorker.ready;
      if (this.destroyRef.destroyed) return;
      this.registration = registration;
      this.applicationKey = applicationKey;

      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        const keyInUse = new Uint8Array(subscription.options.applicationServerKey ?? new ArrayBuffer(0));
        if (keyInUse.length === applicationKey.length && keyInUse.every((byte, index) => byte === applicationKey[index])) {
          await api('staff/push', 'POST', subscription.toJSON());
          this.subscription = subscription;
          this.enabled.set(true);
        } else {
          await subscription.unsubscribe();
        }
      }
      this.available.set(true);
      this.description.set('This device can receive alerts even when the dashboard tab is closed.');
    });
  }

  protected enable() {
    const registration = this.registration;
    const applicationServerKey = this.applicationKey;
    if (!registration || !applicationServerKey) return;
    return this.run(async () => {
      let subscription: PushSubscription;
      try {
        // The browser permission prompt must be triggered directly by the button click.
        subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      } catch {
        if (Notification.permission === 'denied') {
          this.available.set(false);
          this.description.set('Notifications are blocked in this browser. Allow them in your site settings and reload this page.');
          return;
        }
        throw new Error('The browser could not enable notifications. Check that notifications are allowed and try again.');
      }
      await api('staff/push', 'POST', subscription.toJSON());
      this.subscription = subscription;
      this.enabled.set(true);
      this.message.set('Order notifications are on for this device.');
    });
  }

  protected disable() {
    const subscription = this.subscription;
    if (!subscription) return;
    return this.run(async () => {
      await subscription.unsubscribe();
      this.subscription = null;
      this.enabled.set(false);
      await api('staff/push', 'DELETE', { endpoint: subscription.endpoint });
      this.message.set('Order notifications are off for this device.');
    });
  }

  protected sendTest() {
    const subscription = this.subscription;
    if (!subscription) return;
    return this.run(async () => {
      await api('staff/push/test', 'POST', { endpoint: subscription.endpoint });
      this.message.set('Test sent. Check this device’s notifications.');
    });
  }
}
