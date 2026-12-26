import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';

// No StrictMode: its double-invoked effects would double every sound effect in development.
ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
