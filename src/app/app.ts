import { ViewportScroller } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { Cart } from './api';

@Component({
  selector: 'beans-app',
  imports: [RouterOutlet, RouterLink],
  template: `
    <a href="#content" class="skip-link" (click)="skip($event)">Skip to content</a>
    <header class="site-header">
      <div class="wrap header-inner">
        <a class="brand" routerLink="/" aria-label="25 Beans Coffee home" (click)="close()">
          <img src="/images/mark.png" alt="" width="31" height="44">
          <span>25 Beans <small>Coffee</small></span>
        </a>
        <nav class="primary-nav" [class.open]="expanded()" aria-label="Main navigation">
          <a routerLink="/" fragment="menu" (click)="close()">Menu</a>
          <a routerLink="/functions" (click)="close()">Functions</a>
          <a routerLink="/" fragment="visit" (click)="close()">Visit us</a>
        </nav>
        <div class="header-actions">
          <a class="button button-gold header-order" routerLink="/order" (click)="close()">
            Order online @if (cart.count()) { <span class="cart-count">{{ cart.count() }}</span> }
          </a>
          <button type="button" class="mobile-nav" [attr.aria-expanded]="expanded()" (click)="expanded.set(!expanded())">
            {{ expanded() ? 'Close' : 'Explore' }}
          </button>
        </div>
      </div>
    </header>
    <main id="content" tabindex="-1"><router-outlet></router-outlet></main>
    <footer class="site-footer" id="visit">
      <div class="wrap">
        <div class="visit-row">
          <div>
            <p class="eyebrow">Visit us</p>
            <h2>Find us in Nemjo.</h2>
            <p class="footer-address">25 Beans Coffee · Nemjo, Paro, Bhutan</p>
          </div>
          <a class="button button-outline" href="https://www.google.com/maps/search/?api=1&amp;query=25+Beans+Coffee+Nemjo+Paro+Bhutan" target="_blank" rel="noopener">Get directions</a>
        </div>
        <div class="footer-bottom">
          <a class="brand" routerLink="/"><img src="/images/mark.png" width="24" height="34" alt=""><span>25 Beans <small>Coffee</small></span></a>
          <nav aria-label="Footer"><a routerLink="/track">Track a request</a><a routerLink="/staff">Staff sign-in</a></nav>
        </div>
      </div>
    </footer>
  `
})
export class App {
  protected readonly cart = inject(Cart);
  protected readonly expanded = signal(false);
  constructor() {
    inject(ViewportScroller).setOffset(() => [0, (document.querySelector('.site-header')?.getBoundingClientRect().height ?? 0) + 16]);
  }
  protected close() { this.expanded.set(false); }
  protected skip(event: Event) {
    event.preventDefault();
    document.getElementById('content')?.focus();
  }
}
