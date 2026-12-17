import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/auth.css';
import './styles/deals.css';
import './styles/actions.css';
import './styles/calendar.css';
import './styles/cars.css';
import './styles/dashboard.css';
import './styles/rating.css';
import './styles/redesign.css';

import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
