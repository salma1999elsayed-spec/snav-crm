import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';

@Component({
  selector: 'app-your-account',
  standalone: true,
  imports: [CommonModule, FormsModule, DialogModule, InputTextModule],
  templateUrl: './your-account.component.html',
  styleUrl: './your-account.component.scss'
})
export class YourAccountComponent {

  // ── State ──────────────────────────────────────────
  showDialog = false;
  currentStep = 1; // 1=Plan, 2=Users, 3=Summary
  selectedPlan: any = null;
  billingTerm: 'annual' | 'monthly' = 'annual';
  userCount: number | null = null;
Math = Math;

  plans = [
    {
      key: 'starter',
      badge: 'Simple and Efficient',
      name: 'CRM Starter',
      monthlyPrice: 25,
      annualPrice: 18,
      promo: '30% off with promo SAVE30',
      desc: 'Start fast with marketing, sales, and service tools all in a single app.',
      highlight: true,
      features: [
        'Sales opportunity tracking',
        'Marketing segmentation and campaigns',
        'Secure online payment links',
        'Customer service case management',
        'Pre-built reports and dashboards',
        'Gmail and Outlook email integration',
        'Custom online store'
      ]
    },
    {
      key: 'pro',
      badge: 'Flexible and Customizable',
      name: 'CRM Pro Suite',
      monthlyPrice: 100,
      annualPrice: 80,
      promo: null,
      desc: 'Grow faster with enhanced customization, automation, and integration.',
      highlight: false,
      features: [
        'Custom apps and objects',
        'Personalized navigation and layouts',
        'Workflow and process automation',
        'Integration capabilities',
        'Sales quoting and forecasting',
        'Marketing campaigns and analytics',
        'In-app and web messaging',
        'Multiple markets per online store'
      ]
    }
  ];

  // ── Computed ───────────────────────────────────────
  get currentPrice() {
    if (!this.selectedPlan) return 0;
    return this.billingTerm === 'annual'
      ? this.selectedPlan.annualPrice
      : this.selectedPlan.monthlyPrice;
  }

  get annualSubtotal() {
    if (!this.userCount || !this.selectedPlan) return 0;
    return this.userCount * this.selectedPlan.annualPrice * 12;
  }

  get monthlySubtotal() {
    if (!this.userCount || !this.selectedPlan) return 0;
    return this.userCount * this.currentPrice;
  }

  get progressWidth() {
    return ((this.currentStep - 1) / 2) * 100;
  }

  // ── Methods ────────────────────────────────────────
  openDialog() {
    this.currentStep = 1;
    this.selectedPlan = null;
    this.userCount = null;
    this.showDialog = true;
  }

  selectPlan(plan: any) { this.selectedPlan = plan; }

  goToStep2() {
    if (!this.selectedPlan) return;
    this.currentStep = 2;
  }

  goToSummary() {
    if (!this.userCount || this.userCount < 1) return;
    this.currentStep = 3;
  }

  goBack() {
    if (this.currentStep > 1) this.currentStep--;
  }
}