import './lib/polyfills.ts';
import {createRoot} from 'react-dom/client';
import {MeshProvider} from '@meshsdk/react';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <MeshProvider>
    <App />
  </MeshProvider>,
);
