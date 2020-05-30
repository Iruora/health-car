import { Injectable } from '@angular/core';
import { Router } from "@angular/router";

import { auth, User as FirebaseUser } from "firebase/app";
import { AngularFireAuth } from "@angular/fire/auth";

import { AngularFirestore, AngularFirestoreDocument } from "@angular/fire/firestore";
import { Observable, of } from 'rxjs';
import { User } from './user.model';

import { switchMap } from "rxjs/operators";

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  public user$: Observable<User>;

  constructor(private afAuth: AngularFireAuth, private afs: AngularFirestore, private router: Router) { 
    this.user$ = this.afAuth.authState.pipe(
      switchMap( user => {
        return user ? this.afs.doc<User>(`users/${user.uid}`).valueChanges() : of(null);
      })
    );
  }

  async googleSignin() {
    const provider = new auth.GoogleAuthProvider();
    const credential = await this.afAuth.signInWithPopup(provider);
    return this.updateUserData(credential.user);
  }
  updateUserData({uid, email, displayName, photoURL}: User) {
    const userRef: AngularFirestoreDocument<User> = this.afs.doc<User>(`users/${uid}`);
    
    const data = {
      uid,
      email,
      displayName,
      photoURL,
    };

    return userRef.set(data, {merge: true});
  }

  async signOut() {
    await this.afAuth.signOut();
    return this.router.navigateByUrl('/');
  }
}
