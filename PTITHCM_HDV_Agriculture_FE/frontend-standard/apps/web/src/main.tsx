import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './app/App';
import './workspace/theme.css';
import { registerVietnameseValidation } from './shared/utils/vietnameseValidation';
registerVietnameseValidation();
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
