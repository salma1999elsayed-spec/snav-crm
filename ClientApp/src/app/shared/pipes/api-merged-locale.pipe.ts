import { Pipe, PipeTransform } from '@angular/core';
import { LOCALE_SPLIT_CHAR } from '../lookup-select/http-response.model';

@Pipe({
  name: 'apiMergedLocale',
})
export class ApiMergedLocalePipe implements PipeTransform {
  transform(value: any): any {
    return value
      ?.split(' ')
      .map((el: string) => el?.split(LOCALE_SPLIT_CHAR).shift())
      .join(' ');
  }
}
