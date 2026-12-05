import { describeGridPageEdits } from '../../../shared/custom-grid/grid-page.testing';
import { MeetingsComponent } from './meetings.component';
import { MeetingsModule } from './meetings.modules';
import { MeetingsService } from './meetings.service';

describeGridPageEdits({ name: 'MeetingsComponent', module: MeetingsModule, page: MeetingsComponent, service: MeetingsService });
