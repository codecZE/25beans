import { NgTemplateOutlet } from "@angular/common";
import { Component, computed, inject, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
  categories,
  groupMenu,
  menuPhotoRoute,
  type MenuOption,
} from "../../shared/models";
import { api, Cart, errorText, money } from "./api";

@Component({
  template: `
    <section class="hero">
      <img
        class="hero-photo"
        src="/images/rosetta-latte.webp"
        alt=""
        fetchpriority="high"
      />
      <div class="wrap hero-inner">
        <div class="hero-copy">
          <p class="eyebrow hero-location">Nemjo, Paro, Bhutan</p>
          <h1>Good coffee.<br /><em>Good day.</em></h1>
          <p>
            Espresso, iced drinks and house favourites at 25 Beans Coffee in
            Nemjo.
          </p>
          <div class="action-row">
            <a class="button button-gold" routerLink="/" fragment="menu"
              >Explore the menu</a
            >
            <a class="button button-outline" routerLink="/" fragment="visit"
              >Find the café</a
            >
          </div>
        </div>
      </div>
    </section>

    <section class="menu-section" id="menu" aria-labelledby="menu-title">
      <div class="wrap">
        <div class="section-heading">
          <div>
            <p class="eyebrow">Drink &amp; food</p>
            <h2 id="menu-title">The menu</h2>
          </div>
          <a
            class="text-link"
            [href]="printedMenu"
            target="_blank"
            rel="noopener"
            >View the printed menu</a
          >
        </div>
        <div class="category-bar" aria-label="Menu categories">
          @for (category of categories; track category) {
            <button
              type="button"
              class="category"
              [attr.aria-pressed]="selected() === category"
              (click)="selected.set(category)"
            >
              {{ category }}
            </button>
          }
        </div>
        @if (loading()) {
          <p role="status">Loading the menu…</p>
        } @else if (error()) {
          <p class="notice error" role="alert">{{ error() }}</p>
          <button type="button" class="button button-outline" (click)="load()">
            Try again
          </button>
        } @else if (!items().length) {
          <p>There are no items in this category yet.</p>
        } @else {
          @if (featured().length) {
            <div class="featured-grid">
              @for (item of featured(); track item.id) {
                <article class="menu-card featured">
                  <img
                    [src]="item.image"
                    alt=""
                    loading="lazy"
                    width="360"
                    height="180"
                  />
                  <div class="card-body">
                    <h3>{{ item.name }}</h3>
                    <ng-container
                      [ngTemplateOutlet]="options"
                      [ngTemplateOutletContext]="{ $implicit: item }"
                    ></ng-container>
                  </div>
                </article>
              }
            </div>
          }
          <div class="menu-list">
            @for (item of remaining(); track item.id) {
              <article class="menu-card card-body">
                <h3>{{ item.name }}</h3>
                <ng-container
                  [ngTemplateOutlet]="options"
                  [ngTemplateOutletContext]="{ $implicit: item }"
                ></ng-container>
              </article>
            }
          </div>
          <p class="sr-only" role="status">{{ feedback() }}</p>
          @if (cart.count()) {
            <div class="menu-order" aria-label="Order summary">
              <span
                >{{ cart.count() }}
                {{ cart.count() === 1 ? "item" : "items" }} ·
                {{ money(cart.subtotal()) }}</span
              >
              <a class="button button-gold" routerLink="/order"
                >View your order</a
              >
            </div>
          }
        }
        <ng-template #options let-item>
          <div class="menu-options">
            @for (option of item.options; track option.id) {
              <div class="menu-option">
                <span>{{
                  option.variant === "Regular" ? "" : option.variant
                }}</span>
                <strong>{{
                  option.price === null ? "Ask in café" : money(option.price)
                }}</strong>
                @if (option.available && option.price !== null) {
                  <button
                    class="add-button"
                    type="button"
                    [attr.aria-label]="
                      'Add ' +
                      (option.variant === 'Regular'
                        ? ''
                        : option.variant.toLowerCase() + ' ') +
                      option.name
                    "
                    (click)="add(option)"
                  >
                    +
                  </button>
                } @else if (!option.available) {
                  <small>Sold out</small>
                }
              </div>
            }
          </div>
        </ng-template>
      </div>
    </section>

    <section class="functions-promo" aria-labelledby="functions-title">
      <div class="wrap promo-inner">
        <div>
          <p class="eyebrow">Functions</p>
          <h2 id="functions-title">Get together at 25 Beans.</h2>
          <p>
            Planning a birthday or a group gathering? Share your date and guest
            count with us for a quote.
          </p>
        </div>
        <a class="button button-gold" routerLink="/functions"
          >Request a quote</a
        >
      </div>
    </section>
  `,
  imports: [RouterLink, NgTemplateOutlet],
})
export class Home {
  protected readonly categories = categories;
  protected readonly selected = signal<(typeof categories)[number]>("Espresso");
  protected readonly menu = signal<MenuOption[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal("");
  protected readonly feedback = signal("");
  protected readonly cart = inject(Cart);
  protected readonly money = money;
  protected readonly printedMenu = menuPhotoRoute + "printed";

  protected readonly items = computed(() =>
    groupMenu(this.menu(), this.selected()),
  );
  protected readonly featured = computed(() =>
    this.items().filter((item) => item.image),
  );
  protected readonly remaining = computed(() =>
    this.items().filter((item) => !item.image),
  );

  constructor() {
    void this.load();
  }

  protected async load() {
    this.loading.set(true);
    this.error.set("");
    try {
      this.menu.set(await api<MenuOption[]>("menu"));
    } catch (error) {
      this.error.set(errorText(error));
    } finally {
      this.loading.set(false);
    }
  }

  protected add(option: MenuOption) {
    const added = this.cart.add(option);
    this.feedback.set(
      added
        ? `${option.name} added. ${this.cart.count()} in your order.`
        : "Your order has reached the item limit.",
    );
  }
}
