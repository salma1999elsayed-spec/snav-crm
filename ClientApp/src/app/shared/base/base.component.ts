import { Component } from '@angular/core';
import { MessageService } from 'primeng/api';

@Component({
  selector: 'app-base',
  standalone: true,
  imports: [],
  templateUrl: './base.component.html',
  styleUrl: './base.component.scss'
})
export class BaseComponent {

  constructor(public messageService: MessageService){
    
  }

  errorMessage(response: any) {
    console.log("ressss",response);
    const error = response.error.errors;
    if (error) {
       console.log("Errors:");
      for (const key in error) {
        if (error.hasOwnProperty(key)) {
          const errorMessages: string[] = error[key];
          // console.log(`${key}: ${errorMessages.join(", ")}`);
          this.messageService.add({
            severity: 'error',
            summary: 'Error : ' + response.title + '',
            detail: `${key}: ${errorMessages}`,
          });
        }
      }
    } else {
      this.messageService.add({
        severity: 'error',
        summary: 'Error',
        detail: response.message,
      });
    }
  }
}
