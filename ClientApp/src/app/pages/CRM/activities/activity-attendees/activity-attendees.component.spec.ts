import { of } from 'rxjs';
import { ActivityAttendeesComponent } from './activity-attendees.component';
import { AttendeeCandidate } from './activity-attendee.service';

describe('ActivityAttendeesComponent', () => {
  const ACTIVITY = '00000000-0000-4000-8000-0000000000a9';
  const sara: AttendeeCandidate = { kind: 'contact', id: '00000000-0000-4000-8000-0000000000c1', name: 'Sara Ali', detail: 'CFO' };
  const omar: AttendeeCandidate = { kind: 'lead', id: '00000000-0000-4000-8000-0000000000d1', name: 'Omar Said', detail: 'Acme' };

  function make(service: any): ActivityAttendeesComponent {
    const c = new ActivityAttendeesComponent(service);
    c.ngOnInit();
    return c;
  }

  it('picks people into its value when the meeting is not on the server', () => {
    const c = make({ candidates: () => of([sara, omar]) });
    const emitted: AttendeeCandidate[][] = [];
    c.valueChange.subscribe(v => emitted.push(v));

    c.search = 'sar';
    expect(c.matches).toEqual([sara]);
    c.invite(sara);
    c.search = 'a';
    expect(c.matches).toEqual([omar]); // Sara is invited already
    c.remove(`contact:${sara.id}`);

    expect(emitted).toEqual([[sara], []]);
  });

  it("saves to the server for a server meeting, naming a contact from the picker's list", () => {
    const service = {
      candidates: () => of([sara]),
      forActivity: jasmine.createSpy('forActivity').and.returnValue(of([
        { id: 'att-1', kind: 'contact', personId: sara.id, name: 'Contact', detail: '' },
      ])),
      add: jasmine.createSpy('add').and.callFake((_: string, cand: AttendeeCandidate) =>
        of({ id: 'att-2', kind: cand.kind, personId: cand.id, name: cand.name, detail: cand.detail })),
      remove: jasmine.createSpy('remove').and.returnValue(of(undefined)),
    };
    const c = make(service);
    c.activityId = ACTIVITY;
    c.ngOnChanges({ activityId: {} as any });

    expect(c.rows.map(r => r.name)).toEqual(['Sara Ali']);
    c.invite(omar);
    expect(service.add).toHaveBeenCalledWith(ACTIVITY, omar);
    c.remove('att-1');
    expect(service.remove).toHaveBeenCalled();
    expect(c.rows.map(r => r.name)).toEqual(['Omar Said']);
  });
});
