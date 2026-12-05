import { Component, OnInit } from '@angular/core';

/** One card of the CRM home page. */
export interface CardItem {
  title: string;
  routerLink: string;
  imagePath?: string;
  url?: string;
  id?: any;
}

/** A titled group of cards. */
export interface SubMenuCardItem {
  title: string;
  cardList: CardItem[];
}

@Component({
  selector: 'app-crm-home',
  templateUrl: './crm-home.component.html',
  styleUrls: ['./crm-home.component.css']
})
export class CrmHomeComponent implements OnInit {
  iconPath: string = '';

  constructor() { }

  getIconPathPrefix(): string {
    return document.body.classList.contains('dark') ? 'dark/' : '';
  }
  items: SubMenuCardItem[] = [];
  ngOnInit() {
    this.items = [
      {
        title: "General",
        cardList: [
          { title: "Dashboard", routerLink: "../dashboard", imagePath: "dashboard.svg" },
          { title: "Accounts", routerLink: "../accounts", imagePath: "accounts.svg" },
          { title: "Contacts", routerLink: "../contacts", imagePath: "contacts.svg" },
          { title: "Inbox", routerLink: "../inbox", imagePath: "inbox.svg" },
          { title: "Leads", routerLink: "../leads", imagePath: "leads.svg" },
          { title: "Opportunities", routerLink: "../opportunities", imagePath: "opportunity.svg" },
          { title: "Knowledge", routerLink: "../leads/knowledge", imagePath: "knowledge.svg" },
          { title: "Activities", routerLink: "../activities", imagePath: "Activities.svg" },
          { title: "Meetings", routerLink: "../meetings", imagePath: "meetings.svg" },
          // Users and Departments are not offered for now (their pages stay at /users and /departments).
          { title: "Price Books", routerLink: "../price-books", imagePath: "price.svg" },
   
          { title: "Products", routerLink: "../products", imagePath: "product.svg" },
          { title: "Calendar", routerLink: "../calendar", imagePath: "calendar.svg" },
          { title: "Analytics", routerLink: "../analytics", imagePath: "analytics.svg" },
          { title: "Campaigns", routerLink: "../campaigns", imagePath: "campaign.svg" },
          { title: "Service", routerLink: "../leads/service", imagePath: "service.svg" },
          { title: "Your Account", routerLink: "../accounts/your-account", imagePath: "account.svg" }
        ]
      },
    ];
  }
}

