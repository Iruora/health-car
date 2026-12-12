import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import '@fontsource-variable/inter';
import '@fontsource/space-grotesk/latin-500.css';
import '@fontsource/space-grotesk/latin-600.css';
import { App } from './app';
import { requestPersistentStorage } from './lib/db';
import { applyTheme } from './lib/theme';
import './styles.css';

applyTheme();
registerSW({ immediate: true });
void requestPersistentStorage();

render(<App />, document.getElementById('app')!);
