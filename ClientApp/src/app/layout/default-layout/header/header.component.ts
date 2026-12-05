import { Component } from '@angular/core';

@Component({
  selector: 'app-header',
  templateUrl: './header.component.html',
  styleUrls: ['./header.component.scss']
})
export class HeaderComponent {
  toggle(){
    document.getElementsByTagName('body')[0].classList.toggle('is-collapsed');
  }
}
