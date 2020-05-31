import { Component } from '@angular/core';
import { AngularFirestore } from '@angular/fire/firestore';
import { Timestamp } from '@firebase/firestore-types';
import { Observable } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { pluck, tap, mergeMap, switchMap } from 'rxjs/operators';

export interface IFuelHistory {
  volume: number;
  date: Timestamp;
  kilometres: number;
}

@Component({
  selector: 'app-home',
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.scss']
})
export class HomeComponent {
  public data$: Observable<any>;
  public car$: Observable<any> = this.auth.user$.pipe(
    pluck('uid'),
    mergeMap(uid => {
      return this.afs.doc(`users/${uid}`).valueChanges();
    }),
    pluck('car'),
    pluck('id'),
    switchMap(carId => {
      return  this.afs.doc(`cars/${carId}`).valueChanges();
    }),
  );

  columnDefs = [
    {field: 'volume' },
    {field: 'kilometres' },
    {field: 'date'}
  ];

  rowData$: Observable<IFuelHistory[]> = this.car$.pipe(pluck('fuelHistory'));

  constructor(private afs: AngularFirestore, private auth: AuthService) { }
}
