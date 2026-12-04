import { Injectable, computed, signal } from '@angular/core';
import type { MenuOption, OrderLine } from '../../shared/models';

export class RequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export async function api<T>(path: string, method = 'GET', payload?: unknown): Promise<T> {
  const image = payload instanceof Blob;
  const response = await fetch('/api/' + path, {
    method,
    headers: payload === undefined ? undefined : { 'Content-Type': image ? payload.type : 'application/json' },
    body: image ? payload : JSON.stringify(payload),
    cache: 'no-store'
  }).catch(() => { throw new Error('Could not reach the café. Check your connection and try again.'); });
  const result = await response.json().catch(() => null);
  if (!response.ok || result === null) {
    throw new RequestError(response.status, result?.error ?? 'The café system is temporarily unavailable. Please try again.');
  }
  return result as T;
}

export const money = (amount: number) => 'Nu. ' + amount.toLocaleString('en');
export const errorText = (error: unknown) => error instanceof Error ? error.message : 'Please try again.';

@Injectable({ providedIn: 'root' })
export class Cart {
  private readonly storageKey = '25beans.cart';
  private readonly entries = signal<OrderLine[]>(this.load());
  readonly lines = this.entries.asReadonly();
  readonly count = computed(() => this.lines().reduce((sum, item) => sum + item.quantity, 0));
  readonly subtotal = computed(() => this.lines().reduce((sum, item) => sum + item.price * item.quantity, 0));

  private load(): OrderLine[] {
    try {
      const saved: unknown = JSON.parse(sessionStorage.getItem(this.storageKey) ?? '[]');
      return Array.isArray(saved) ? saved.filter(line =>
        line && typeof line.id === 'string' && typeof line.name === 'string' &&
        ['Hot', 'Iced', 'Regular'].includes(line.variant) && Number.isInteger(line.price) &&
        line.price >= 0 && Number.isInteger(line.quantity) && line.quantity > 0 && line.quantity <= 20
      ) : [];
    } catch {
      return [];
    }
  }

  private save(lines: OrderLine[]) {
    this.entries.set(lines);
    try { sessionStorage.setItem(this.storageKey, JSON.stringify(lines)); } catch { /* Cart stays available in memory. */ }
  }

  add(option: MenuOption) {
    if (!option.available || option.price === null) return false;
    const existing = this.lines().find(line => line.id === option.id);
    if (existing) return this.change(existing.id, 1);
    if (this.lines().length >= 25 || this.count() >= 60) return false;
    this.save([...this.lines(), { id: option.id, name: option.name, variant: option.variant, price: option.price, quantity: 1 }]);
    return true;
  }

  change(id: string, delta: number) {
    const line = this.lines().find(item => item.id === id);
    if (!line || line.quantity + delta > 20 || this.count() + delta > 60) return false;
    this.save(this.lines().map(item => item.id === id ? { ...item, quantity: item.quantity + delta } : item)
      .filter(item => item.quantity > 0));
    return true;
  }

  sync(menu: MenuOption[]) {
    const choices = new Map(menu.map(option => [option.id, option]));
    this.save(this.lines().flatMap(line => {
      const option = choices.get(line.id);
      return option?.available && option.price !== null
        ? [{ ...line, name: option.name, variant: option.variant, price: option.price }]
        : [];
    }));
  }

  clear() { this.save([]); }
}

export class Submission {
  private fingerprint = '';
  private key = '';

  id(payload: unknown) {
    const fingerprint = JSON.stringify(payload);
    if (this.fingerprint !== fingerprint) {
      this.fingerprint = fingerprint;
      this.key = crypto.randomUUID();
    }
    return this.key;
  }
}
