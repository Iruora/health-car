import { enableProdMode } from '@angular/core';
import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';

import { AppModule } from './app/app.module';
import { environment } from './environments/environment';

import * as firebase from "firebase/app";
import "firebase/auth";

if (environment.production) {
  enableProdMode();
}

const firebaseConfig = {
  apiKey: "AIzaSyCg-asvJOJKAnIsb2h6fX-Thi_gmaLxAZA",
  authDomain: "healthcat-cb472.firebaseapp.com",
  databaseURL: "https://healthcat-cb472.firebaseio.com",
  projectId: "healthcat-cb472",
  storageBucket: "healthcat-cb472.appspot.com",
  messagingSenderId: "403911555310",
  appId: "1:403911555310:web:8a803259218d39ec6f9bff",
  measurementId: "G-R702Y3QLQ0"
};

firebase.initializeApp(firebaseConfig);

platformBrowserDynamic().bootstrapModule(AppModule)
  .catch(err => console.error(err));
