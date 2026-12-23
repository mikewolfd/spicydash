import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {provideRecordPages} from './utils/recordPages.ts';
import './index.css';

provideRecordPages(async () => (await import('./server/recordPages.ts')).recordPages);
createRoot(document.getElementById('root')!).render(<App />);
