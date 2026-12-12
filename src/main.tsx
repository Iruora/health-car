import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './app';
import { requestPersistentStorage } from './lib/db';
import './styles.css';

registerSW({ immediate: true });
void requestPersistentStorage();

render(<App />, document.getElementById('app')!);
