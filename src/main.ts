import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, withInMemoryScrolling } from '@angular/router';
import { App } from './app/app';
import { Home } from './app/home';
import { Checkout } from './app/checkout';
import { FunctionRequest } from './app/function-request';
import { Track } from './app/track';
import { Staff } from './app/staff';

bootstrapApplication(App, {
  providers: [
    provideRouter([
      { path: '', component: Home, title: '25 Beans Coffee | Nemjo, Paro' },
      { path: 'order', component: Checkout, title: 'Your order | 25 Beans Coffee' },
      { path: 'functions', component: FunctionRequest, title: 'Functions | 25 Beans Coffee' },
      { path: 'functions/:code', component: Track, title: 'Function request | 25 Beans Coffee' },
      { path: 'track', component: Track, title: 'Track a request | 25 Beans Coffee' },
      { path: 'track/:code', component: Track, title: 'Order status | 25 Beans Coffee' },
      { path: 'staff', component: Staff, title: 'Staff | 25 Beans Coffee' },
      { path: '**', redirectTo: '' }
    ], withInMemoryScrolling({ anchorScrolling: 'enabled', scrollPositionRestoration: 'enabled' }))
  ]
}).catch(error => console.error(error));
