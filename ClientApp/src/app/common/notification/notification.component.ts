import { Component } from '@angular/core';
import { MenuItem } from 'primeng/api';

@Component({
  selector: 'app-notification',
  templateUrl: './notification.component.html',
  styleUrls: ['./notification.component.scss']
})
export class NotificationComponent {
  items!: MenuItem[];
  constructor (){}
    ngOnInit() {
        this.items = [
          {
              label: 'Profile',
              icon: 'pi pi-user-edit',
              command: () => {
                console.log('update');
              }
          },
          {
              label: 'Log Out',
              icon: 'pi pi-sign-out',
              command: () => {
                  console.log("delete");
              }
          }
        ];
    }
}
