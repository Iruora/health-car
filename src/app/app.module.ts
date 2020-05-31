import { BrowserModule } from '@angular/platform-browser';
import { NgModule } from '@angular/core';

import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { AngularFireAuthModule } from '@angular/fire/auth';
import { AngularFireModule } from '@angular/fire';
import { AgGridModule } from 'ag-grid-angular';
import { AngularFirestoreModule } from '@angular/fire/firestore';
import { UserProfileComponent } from './user-profile/user-profile.component';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { HomeComponent } from './home/home.component';
import { LoginComponent } from './login/login.component';
import { FormsModule } from '@angular/forms';
import { SpinnerComponent } from './spinner/spinner.component';

const firebaseConfig = {
  apiKey: 'AIzaSyCg-asvJOJKAnIsb2h6fX-Thi_gmaLxAZA',
  authDomain: 'healthcat-cb472.firebaseapp.com',
  databaseURL: 'https://healthcat-cb472.firebaseio.com',
  projectId: 'healthcat-cb472',
  storageBucket: 'healthcat-cb472.appspot.com',
  messagingSenderId: '403911555310',
  appId: '1:403911555310:web:8a803259218d39ec6f9bff',
  measurementId: 'G-R702Y3QLQ0'
};

@NgModule({
  declarations: [
    AppComponent,
    UserProfileComponent,
    HomeComponent,
    LoginComponent,
    SpinnerComponent
  ],
  imports: [
    BrowserModule,
    AppRoutingModule,
    AngularFireModule.initializeApp(firebaseConfig),
    AngularFirestoreModule,
    AngularFireAuthModule,
    FontAwesomeModule,
    FormsModule,
    AgGridModule.withComponents([]),
  ],
  providers: [],
  bootstrap: [AppComponent]
})
export class AppModule { }
