import {
  Component,
  OnInit,
  Input,
  Output,
  EventEmitter,
  AfterViewChecked,
  ChangeDetectorRef,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { LookupListService } from './lookup-list.service';
import { LookupList } from './http-response.model';
// import { LookupListService } from 'src/app/core/service/lookup-list.service';

@Component({
  selector: 'app-lookup-select',
  templateUrl: './lookup-select.component.html',
  styleUrls: ['./lookup-select.component.scss'],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      multi: true,
      useExisting: LookupSelectComponent,
    },
  ],
})
export class LookupSelectComponent
  implements OnInit, ControlValueAccessor, AfterViewChecked
{
  @Input() inputId?: string;
  @Input() isInvalid = false;
  @Input() session = false;
  @Input() entity!: string;
  @Input() module: string = 'GNavSharedData';
  @Input() version: string = 'v1.2';
  @Input() placeholder = 'Select ...';
  @Input() styleClass = 'w-100';
  @Input() filterBy: string = 'text';
  @Input() optionValue: string = 'id';
  @Input() optionLabel: string = 'text';
  @Input() appendTo: string = 'body';
  @Input() query: any = {};
  _disabled = false;
  @Input() set disabled(val: boolean) {
    this._disabled = val;
  }
  get disabled() {
    return this._disabled || this.sReadOnly;
  }
  @Input() sReadOnly = false;
  @Output() loockupValue: EventEmitter<any> = new EventEmitter();
  @Output() valueDataChanged: EventEmitter<any> = new EventEmitter();
  options!: any[];
  value!: any;
  constructor(
    private lookupListService: LookupListService,
    private changeDetectorRef: ChangeDetectorRef
  ) {}
  ngOnInit(): void {
    this.getOptions();
  }
  ngAfterViewChecked(): void {
    // Empty to prevent infinite change detection loop
  }

  onChange = (_value: any) => {};

  onTouched = () => {};

  onValueChange(e: any): void {
    if (this.disabled) {
      return;
    }
    this.value = e;
    const option = this.options?.find(
      (co) => co[this.optionValue] == this.value
    );
    this.loockupValue.next(option);
    this.onChange(this.value);
  }

  registerOnChange(fn: any): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: any): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
  }

  writeValue(value: any): void {
    this.value = value;
  }

  markAsTouched(): void {
    this.onTouched();
  }
  getOptions() {
    this.lookupListService
      .getLookupLists<LookupList>(
        this.entity,
        false,
        this.module,
        this.version,
        this.query ?? {}
      )
      .subscribe((response) => {
        // console.log(response);
        this.options = response.data.items.map((item) => {
          return {
            ...item,
            ...item.kv,
          };
        });
      });
  }
  getOptionName() {
    if (this.value) {
      const option = this.options?.find(
        (co) => co[this.optionValue] == this.value
      );
      // return (option?(option[this.optionLabel]):'') ?? '';
      // option?.getText?.();
      return option?.[this.optionLabel] ?? '';
    }
    return '';
  }
}
