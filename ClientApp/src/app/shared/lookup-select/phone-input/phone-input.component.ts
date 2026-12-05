import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { CountryLookupList, LookupList } from '../http-response.model';
import { LookupListService } from '../lookup-list.service';

@Component({
  selector: 'app-phone',
  templateUrl: './phone-input.component.html',
  styleUrls: ['./phone-input.component.scss'],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      multi: true,
      useExisting: PhoneInputComponent,
    },
  ],
})
export class PhoneInputComponent implements ControlValueAccessor {
  @Input() isPhoneInvalid: boolean = false;
  @Input() isCodeInvalid: boolean = false;
  @Output() codeChange: EventEmitter<any> = new EventEmitter();
  value!: any;
  @Input() countryCode!: any;
  disabled = false;

  countries: any[] = [];
  getSelectedCodeFlag() {
    if (this.countryCode) {
      const country = this.countries.find(
        (co) => co.CountryCode == this.countryCode
      );
      return country?.id?.toLowerCase() ?? '';
    }
    return '';
  }
  onChange = (_value: any) => {};

  onTouched = () => {};

  constructor(private lookupListService: LookupListService) {
    this.getCountries();
  }

  onCountryCodeChange(e: any): void {
    if (this.disabled) {
      return;
    }
    this.countryCode = e;
    this.onChange(this.value);
    this.codeChange.next(this.countryCode);
  }

  onPhoneNumberChange(e: any): void {
    if (this.disabled) {
      return;
    }
    this.value = e.target.value;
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

  getCountries() {
    this.lookupListService
      .getLookupLists<LookupList<CountryLookupList>>('Countries')
      .subscribe((response) => {
        this.countries = response.data.items.map((item: LookupList<CountryLookupList>) => {
          return {
            ...item,
            ...item.kv,
          };
        });
      });
  }
}
