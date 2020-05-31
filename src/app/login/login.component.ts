import { Component, OnInit } from '@angular/core';
import { faGoogle } from '@fortawesome/free-brands-svg-icons';
import { AuthService } from '../services/auth.service';
import { Router } from '@angular/router';
import { take, tap } from 'rxjs/operators';

@Component({
  selector: 'app-login',
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.scss']
})
export class LoginComponent {

  public googleIcon = faGoogle;
  public user$ = this.auth.user$.pipe(tap(user => {
    if (user) {
      this.router.navigateByUrl('/');
    }
  }));

  constructor(public auth: AuthService, private router: Router) { }
}
