import { Component } from '@angular/core';

@Component({
  selector: 'app-sidebar',
  templateUrl: './sidebar.component.html',
  styleUrls: ['./sidebar.component.scss']
})
export class SidebarComponent {


  
  navItems = [
    { label: 'Dashboard',     icon: 'pi pi-chart-pie',      route: '/crm/dashboard' },
    { label: 'Command Center', icon: 'pi pi-compass',       route: '/crm/command-center' },
    { label: 'Home',          icon: 'pi pi-home',           route: '/crm/leads/home',              exact: true },
    { label: 'Conversations', icon: 'pi pi-comments',       route: '/crm/conversations' },
    { label: 'Leads',         icon: 'pi pi-id-card',        route: '/crm/leads' },
    { label: 'Contacts',      icon: 'pi pi-users',          route: '/crm/contacts' },
    { label: 'Accounts',      icon: 'pi pi-building',       route: '/crm/accounts' },
    { label: 'Opportunities', icon: 'pi pi-chart-line',     route: '/crm/opportunities' },
    { label: 'Price Books',   icon: 'pi pi-book',           route: '/crm/price-books' },
    { label: 'Products',      icon: 'pi pi-box',            route: '/crm/leads/products' },
    { label: 'Sales Orders',  icon: 'pi pi-shopping-cart',  route: '/crm/orders' },
    { label: 'Invoices',      icon: 'pi pi-money-bill',     route: '/crm/invoices' },
    { label: 'Calendar',      icon: 'pi pi-calendar',       route: '/crm/leads/calendar' },
    { label: 'Analytics',     icon: 'pi pi-chart-bar',      route: '/crm/leads/analytics' },
    { label: 'Campaigns',     icon: 'pi pi-megaphone',      route: '/crm/leads/campaigns' },
    { label: 'Service',       icon: 'pi pi-heart',     route: '/crm/leads/service' },
  ];

  constructor() {}
}
