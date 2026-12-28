import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {provideSearchEngine} from './utils/multiCatalogClient.ts';
import {provideRecordPages} from './utils/recordPages.ts';
import './index.css';

provideSearchEngine(async () => (await import('./utils/ddkSearchEngine.ts')).ddkSearchEngine);
provideRecordPages(async () => (await import('./server/recordPages.ts')).recordPages);
createRoot(document.getElementById('root')!).render(<App />);
