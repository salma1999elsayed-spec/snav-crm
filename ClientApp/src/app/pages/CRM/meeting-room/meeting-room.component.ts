import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
declare var JitsiMeetExternalAPI: any;

/**
 * A video meeting room (Jitsi), opened from a meeting's link: /crm/meeting-room?room=…&jwt=… (the jwt only for the
 * meeting's manager). Opened without a room, or where the Jitsi script is not available, it says so on the page
 * instead of a browser alert.
 */
@Component({
  selector: 'app-meeting-room',
  standalone: true,
  imports: [],
  template: `
    @if (problem) {
      <div class="meeting-room__notice" role="status" data-test="meeting-room-notice">
        <i class="pi pi-video" aria-hidden="true"></i>
        <p>{{ problem }}</p>
      </div>
    }
    <div id="jitsi-container" [style.height]="problem ? '0' : '100vh'"></div>`,
  styleUrl: './meeting-room.component.scss'
})
export class MeetingRoomComponent implements OnInit {
  /** Why the room cannot open, shown on the page; empty while it opens. */
  problem = '';

  constructor(private route: ActivatedRoute) {}

  ngOnInit() {
    const roomName = this.route.snapshot.queryParamMap.get('room');
    const jwt = this.route.snapshot.queryParamMap.get('jwt'); // null for a participant

    this.initializeJitsi(roomName, jwt);
  }

  initializeJitsi(roomName: string | null, jwt: string | null) {
    if (!roomName) {
      this.problem = 'Open a meeting room from its meeting\'s link: this address names no room.';
      return;
    }
    if (typeof JitsiMeetExternalAPI === 'undefined') {
      this.problem = 'The video meeting service could not be loaded. Check the connection and try again.';
      return;
    }

    const domain = 'meet.jit.si';  // or the self-hosted domain
    const options = {
      roomName: roomName,
      parentNode: document.querySelector('#jitsi-container'),
      jwt: jwt || undefined,  // only the meeting's manager has a JWT
      interfaceConfigOverwrite: {
        SHOW_JITSI_WATERMARK: false,
        SHOW_BRAND_WATERMARK: false,
        SHOW_WATERMARK_FOR_GUESTS: false
      }
    };

    const api = new JitsiMeetExternalAPI(domain, options);

    api.executeCommand('displayName', jwt ? 'Meeting Manager' : 'Participant');
  }
}
