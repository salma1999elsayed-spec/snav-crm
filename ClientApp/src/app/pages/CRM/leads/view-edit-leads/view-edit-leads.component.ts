import { extractApiErrorMessage } from '../../accounts/accounts.service';
import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { MessageService } from 'primeng/api';
import { LeadsService } from '../leads.service';
import { LeadDto } from '../../crm-api.models';
@Component({
  selector: 'app-view-edit-leads',
  templateUrl: './view-edit-leads.component.html',
  styleUrls: ['./view-edit-leads.component.css']
})
export class ViewEditLeadsComponent implements OnInit {
   // مراحل الـ Pipeline العلوية
  pipelineStages = [
    { label: 'Leads' }, { label: 'Contacts' }, { label: 'Accounts' }, 
    { label: 'Opportunities' }, { label: 'Products' }
  ];

  leadForm!: FormGroup;
  currentStep: number = 1;
  editId: string | null = null;
showTable: boolean = false;
  phoneRegex: RegExp = /^[0-9+]*$/;

  industries: string[] = ['Manufacturing', 'Technology', 'Finance', 'Healthcare', 'Education'];
  salutations = ['Mr.', 'Ms.', 'Mrs.', 'Dr.', 'Prof.'];
  // The standard Lead Status options; LeadsService.getLeadStatusOptions() replaces this on init.
  leadStatuses: { label: string; value: string | null; stateId?: string }[] = [
    { label: '--None--', value: null },
    { label: 'New', value: 'New' },
    { label: 'Contacted', value: 'Contacted' },
    { label: 'Nurturing', value: 'Nurturing' },
    { label: 'Qualified', value: 'Qualified' },
    { label: 'Unqualified', value: 'Unqualified' },
  ];
  leadSources = ['Advertisement', 'Referral', 'Partner', 'Public Relation', 'Seminar', 'Web', 'Word of Mouth', 'Others'];

  countries = [
    { name: 'Saudi Arabia', code: 'SA' },
    { name: 'Egypt', code: 'EG' },
    { name: 'United Arab Emirates', code: 'UAE' },
    { name: 'Kuwait', code: 'KW' },
    { name: 'Qatar', code: 'QA' },
    { name: 'Bahrain', code: 'BH' },
    { name: 'Oman', code: 'OM' }
  ];

  titles: string[] = [
    'Sales Manager',
    'Business Development Manager',
    'Commercial Director',
    'Project Manager',
    'Account Manager',
    'Technical Sales Engineer',
    'General Manager'
  ];
  companies: string[] = [
    'Gulf Metal',
    'Steel & Iron Co.',
    'Al-Jazirah Metals',
    'United Industrial Solutions',
    'Global Metal Fabrication',
    'Advanced Casting Corp.'
  ];
constructor(
  private fb: FormBuilder,
  private router: Router,
  private route: ActivatedRoute,
  private leadsService: LeadsService,
  private messageService: MessageService,
) { }
  ngOnInit(): void {
    this.initForm(); // استدعاء دالة بناء الفورم
    this.editId = this.route.snapshot.paramMap.get('id');
    // The tenant's lead states (or the defaults) — the statuses ChangeLeadState can save.
    this.leadsService.getLeadStatusOptions().subscribe(options => {
      this.leadStatuses = options;
      if (this.editId) {
        this.loadLead(this.editId);
      }
    });
  }

  initForm() {
    this.leadForm = this.fb.group({
      leadOwner: [{ value: 'Marvin Bacani', disabled: true }], // خليناه disabled عشان يظهر للعرض فقط
      salutation: ['Mr.'],
      firstName: ['', Validators.required],
      lastName: ['', Validators.required],
      company: ['Gulf Metal'], // قيمة افتراضية
      title: ['Sales Manager'], // قيمة افتراضية
      website: [''],
      description: [''],
      leadStatus: ['New'],
      leadStateId: [null],
      // Contact Section
      phone: ['', [Validators.pattern("^[0-9+]*$")]],
      email: ['', Validators.email],

      // Address Section
      country: ['Saudi Arabia'],
      street: [''],
      city: [''],
      zipCode: ['', [Validators.pattern("^[0-9]*$")]],
      // Segment Section
      noOfEmployees: [null],
      annualRevenue: [null],
      amount: [0, Validators.required],
      leadSource: ['Advertisement'],
      leadSourceId: [null],
      leadTypeId: [null],
      industry: ['Manufacturing'],
    });

    this.leadForm.get('leadStatus')?.valueChanges.subscribe(status => {
      const option = this.leadStatuses.find(s => s.value === status || s.label === status);
      if (option?.stateId) {
        this.leadForm.get('leadStateId')?.setValue(option.stateId, { emitEvent: false });
      }
    });

    this.leadForm.get('leadStateId')?.valueChanges.subscribe(stateId => {
      const option = this.leadStatuses.find(s => s.stateId === stateId);
      if (option?.value) {
        this.leadForm.get('leadStatus')?.setValue(option.value, { emitEvent: false });
      }
    });
  }

  private loadLead(id: string): void {
    this.leadsService.getById(id).subscribe({
      next: (lead: any) => {
        if (!lead) return;
        const stateId = lead.leadStateId || (typeof lead.leadState === 'object' ? lead.leadState?.id : null);
        const statusName = this.leadsService.leadStatusOf(lead);
        this.leadForm.patchValue({
          salutation: lead.salutation || 'Mr.',
          firstName: lead.firstName || '',
          lastName: lead.lastName || '',
          company: lead.company || '',
          title: lead.title || '',
          website: lead.website || '',
          description: lead.note || '',
          leadStatus: statusName,
          leadStateId: stateId,
          phone: lead.phone || '',
          email: lead.email || '',
          country: lead.country || 'Saudi Arabia',
          street: lead.street || '',
          city: lead.city || '',
          zipCode: lead.zipPostalCode || '',
          noOfEmployees: lead.numberOfEmployees,
          annualRevenue: lead.annualRevenue,
          amount: lead.amount ?? 0,
          leadSourceId: lead.leadSourceId,
          leadTypeId: lead.leadTypeId,
          industry: lead.industry || 'Manufacturing',
        });
      },
      error: () => {
        this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to load lead details.' });
      }
    });
  }

  nextStep() {
    if (this.currentStep < 6) {
      this.currentStep++;
    }
  }

  prevStep() {
    if (this.currentStep > 1) {
      this.currentStep--;
    }
  }

  private toDto(): LeadDto {
    const value = this.leadForm.getRawValue();
    const selectedOption = this.leadStatuses.find(s => s.value === value.leadStatus || s.label === value.leadStatus || s.stateId === value.leadStateId);
    const leadStateId = value.leadStateId || selectedOption?.stateId || (this.leadStatuses.find(s => s.stateId)?.stateId);

    return {
      id: this.editId || undefined,
      salutation: value.salutation,
      firstName: value.firstName,
      lastName: value.lastName,
      company: value.company,
      title: value.title,
      website: value.website,
      // The form's Description is the server's note. Its description is the name line: made once, then left alone.
      ...(this.editId ? {} : { description: `${value.firstName || ''} ${value.lastName || ''}`.trim() }),
      note: value.description,
      phone: value.phone,
      email: value.email,
      country: value.country,
      street: value.street,
      city: value.city,
      zipPostalCode: value.zipCode,
      numberOfEmployees: value.noOfEmployees,
      annualRevenue: value.annualRevenue,
      amount: value.amount ?? 0,
      industry: value.industry,
      leadStateId: leadStateId,
      leadSourceId: value.leadSourceId,
      leadTypeId: value.leadTypeId,
    };
  }

onSave() {
 if (this.leadForm.valid) {
    const dto = this.toDto();
    const save$ = this.editId ? this.leadsService.edit(this.editId, dto) : this.leadsService.add(dto);
    save$.subscribe({
      next: (res: any) => {
        const savedId = this.editId || res?.data?.id;
        // The lead just saved, on its own page (the table this went to was a demo with made-up leads).
        this.saveStatus(savedId, () => this.router.navigate(savedId ? ['/crm/leads/detail', savedId] : ['/crm/leads/list']));
      },
      error: (error: any) => {
        this.messageService.add({ severity: 'error', summary: 'Error', detail: extractApiErrorMessage(error, 'Failed to save lead.') });
      }
    });
  } else {
    this.leadForm.markAllAsTouched();
    this.messageService.add({ severity: 'warn', summary: 'Missing required fields', detail: 'Please check the required fields before saving.' });
  }
}
onCancel() {
  // 1. مسح كل البيانات
  this.leadForm.reset(); 
  
  // 2. إعادة القيم الافتراضية اللي أنتي عاوزاها
  this.leadForm.patchValue({
    salutation: 'Mr.',
    leadStatus: 'New',
    country: 'Saudi Arabia',
    leadOwner: 'Marvin Bacani'
  });

  // 3. نضمن إننا مش بنعرض الجدول القديم في نفس الصفحة
  this.showTable = false;
}
isTableView = true;
toggleTableView(): void {
  this.isTableView = !this.isTableView;
}
notConfigured(feature: string): void {
  this.messageService.add({ severity: 'info', summary: feature, detail: `${feature} is not configured yet.`, life: 3000 });
}

/**
 * Sends the chosen Lead Status after a save. CreateLeadRequest/UpdateLeadRequest have no status
 * field, so it goes through ChangeLeadState (LeadsService.setLeadStatus). `done` runs either way.
 */
private saveStatus(leadId: string | null | undefined, done: () => void): void {
  const status: string = this.leadForm.getRawValue().leadStatus;
  if (!status) { done(); return; }
  if (!leadId) {
    // New is where the server starts a lead, so there is nothing to report for it.
    if (status !== 'New') {
      this.messageService.add({
        severity: 'warn', summary: 'Status not saved',
        detail: `The lead was saved, but the server did not return its id, so its status could not be set to "${status}".`,
      });
    }
    done();
    return;
  }
  this.leadsService.setLeadStatus(leadId, status).subscribe({
    next: () => done(),
    error: (err: any) => {
      this.messageService.add({
        severity: 'error', summary: 'Status not changed',
        detail: err?.error?.title || err?.message || `The lead was saved, but its status could not be changed to "${status}".`,
      });
      done();
    },
  });
}

onSaveAndNew(): void {
  if (!this.leadForm.valid) {
    this.leadForm.markAllAsTouched();
    return;
  }
  this.leadsService.add(this.toDto()).subscribe({
    next: (res: any) => {
      this.saveStatus(res?.data?.id, () =>
        this.leadForm.reset({ salutation: 'Mr.', leadStatus: 'New', country: 'Saudi Arabia', leadOwner: 'Marvin Bacani' }));
    },
    error: (error: any) => {
      this.messageService.add({ severity: 'error', summary: 'Error', detail: error?.error || 'Failed to save lead.' });
    }
  });
}
}