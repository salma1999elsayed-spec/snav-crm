import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

import { ColumnLayout } from '../list-columns';
import { ColumnPickerComponent } from './column-picker.component';

describe('ColumnPickerComponent', () => {
  let fixture: ComponentFixture<ColumnPickerComponent>;
  let picker: ColumnPickerComponent;
  let layout: ColumnLayout;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ColumnPickerComponent],
      providers: [provideNoopAnimations()],
    }).compileComponents();
    layout = new ColumnLayout([
      { key: 'name', label: 'Name', locked: true, default: true },
      { key: 'email', label: 'Email', default: true },
      { key: 'city', label: 'City' },
    ]);
    fixture = TestBed.createComponent(ColumnPickerComponent);
    picker = fixture.componentInstance;
    picker.layout = layout;
    fixture.detectChanges();
  });

  it('starts each opening from the columns on screen', () => {
    layout.apply(['name', 'city']);
    picker.open();
    expect(picker.chosen.map(c => c.key)).toEqual(['name', 'city']);
    expect(picker.available.map(c => c.key)).toEqual(['email']);
  });

  it('changes nothing until Apply, then shows the chosen columns in order and closes', () => {
    let applied: string[] | undefined;
    let visible: boolean | undefined;
    picker.applied.subscribe(k => applied = k);
    picker.visibleChange.subscribe(v => visible = v);
    picker.open();
    picker.chosen = [picker.available[0], picker.chosen[1], picker.chosen[0]]; // City, Email, Name
    expect(layout.visible.map(c => c.key)).toEqual(['name', 'email']);
    picker.apply();
    expect(layout.visible.map(c => c.key)).toEqual(['city', 'email', 'name']);
    expect(applied).toEqual(['city', 'email', 'name']);
    expect(visible).toBeFalse();
  });

  it('keeps a locked column that was moved out, and Reset brings back the defaults', () => {
    picker.open();
    picker.chosen = [layout.all[2]];
    picker.apply();
    expect(layout.visible.map(c => c.key)).toEqual(['name', 'city']);

    picker.open();
    picker.reset();
    expect(picker.chosen.map(c => c.key)).toEqual(['name', 'email']);
    picker.apply();
    expect(layout.isDefault()).toBeTrue();
  });

  it('names the columns that always show', () => {
    expect(picker.lockedLabels).toBe('Name');
  });
});
