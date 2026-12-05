import { Tab } from './../model/tab.model';
import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class TabsService {
  private _tabs: Tab[] = [];
  private tab: BehaviorSubject<Tab[]> = new BehaviorSubject(this._tabs);
  constructor() {
  }
  get tab$(): Observable<Tab[]> {
    return this.tab.asObservable();
  }
  initTabs(tabs: Tab[]){
    this._tabs = tabs;
    this.emitTab();
  }
  newTab(title: string, path: string = ''): Tab {
    const lastIndex = this._tabs.length;
    const outlet = `tab${lastIndex}`;
    return {
      active: true,
      title: title,
      outlet: outlet,
      path: path,
      index: lastIndex
    };
  }
  openTab(tab: Tab) {
    this._tabs.forEach((tab) => {
      tab.active = false;
    });
    this._tabs.push(tab);
    this.emitTab();
  }
  closeTab(tab: Tab) {
    const index = this._tabs.findIndex((t) => t.outlet === tab.outlet);
    if (index) {
      this._tabs.splice(index, 1);
      this._tabs[this._tabs.length - 1].active = true;
      this.emitTab();
    }
  }
  private emitTab(){
    this.tab.next(this._tabs);
  }
}
