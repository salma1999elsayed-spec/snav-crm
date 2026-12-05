import { TranslateService } from '@ngx-translate/core';
import { Injectable } from '@angular/core';

@Injectable({
  providedIn: 'root',
})
export class LanguageService {
  private rtlLangs = ['en'];
  private html = document.getElementsByTagName('html')[0];
  private body = document.getElementsByTagName('body')[0];
  public lang: string = 'en';
  public dir = 'ltr';
  constructor(private translate: TranslateService) {}

  initLanguage() {
    let lang = localStorage.getItem('language');
    if (!lang) {
      lang = 'en';
      this.translate.setDefaultLang(lang);
    }
    localStorage.setItem('language', lang);
    this.translate.use(lang);
    this.setLanguage(lang);
  }

  setLanguage(value: string) {
    this.lang = value;
    if (typeof value === 'string') {
      this.dir = this.rtlLangs.indexOf(value) !== -1 ? 'ltr' : 'rtl';
    }
    this.html.setAttribute('dir', this.dir);
    if (this.lang != null) {
      this.html.setAttribute('lang', this.lang);
      this.body.classList.remove('rtl','ltr');
      this.body.classList.add(this.dir);
    }
    localStorage.setItem('language', this.lang);
    this.translate.use(this.lang);
  }
}
