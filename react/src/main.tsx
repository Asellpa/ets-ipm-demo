import '@fontsource-variable/inter/wght.css';
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './appearance.css';
import './components/app-navigation.css';
import './pages/workflows.css';
import './styles.css';
import './typography.css';
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
