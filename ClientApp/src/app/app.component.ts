import { Component } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { LanguageService } from './core/service/language.service';
import { LoadingService } from './core/service/loading.service';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss'],
})
export class AppComponent {
  title = 'SNav CRM';
  constructor(
    private titleSer: Title,
    private language: LanguageService,
    public loading: LoadingService,
  ) {

    console.log('Remote App');
    this.language.initLanguage();
    this.titleSer.setTitle(this.title);
  }
}
