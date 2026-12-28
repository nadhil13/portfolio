// src/main.jsx
import React, { useCallback, useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import Preloader from './components/Preloader.jsx';
import '@fontsource/rubik/latin-700.css';
import '@fontsource/poppins/latin-500.css';
import '@fontsource/cascadia-code/latin-400.css';
import '@fontsource/cascadia-code/latin-700.css';
import './index.css';
import './lib/scrollMotion';
import './styles/form-enhancements.css';

// Last safety net. 3D scenes have their own boundary, so this only appears if the page itself cannot render.
// It still gives visitors the essentials: the CV and the contact links.
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Error caught by boundary:', error, errorInfo);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    const link = 'px-5 py-3 rounded-lg border border-cyan-400/50 text-cyan-100 hover:bg-cyan-400/10 transition-colors font-semibold';
    return (
      <div className="min-h-screen bg-[#060010] flex items-center justify-center text-white p-4">
        <div className="text-center max-w-xl">
          <h1 className="text-2xl font-bold mb-3 text-cyan-300">Muhammad Nadhil Arsy Al-Wafi</h1>
          <p className="text-slate-300 mb-6">
            The interactive page could not load in this browser. The essentials are here:
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <a className={link} href="/certificates/cv.pdf">CV (PDF)</a>
            <a className={link} href="mailto:nadhilarsy@gmail.com">Email</a>
            <a className={link} href="https://www.linkedin.com/in/muhammadnadhilarsy/">LinkedIn</a>
            <a className={link} href="https://github.com/nadhil13">GitHub</a>
            <button type="button" className={link} onClick={() => window.location.reload()}>Reload</button>
          </div>
        </div>
      </div>
    );
  }
}

const Main = () => {
  const [isLoading, setIsLoading] = useState(() => !window.location.pathname.startsWith('/admin'));
  const finish = useCallback(() => setIsLoading(false), []);

  // Background failures (3D, network, extensions) are logged and must never replace the page.
  useEffect(() => {
    const onError = (event) => console.warn('Background error:', event.error || event.message);
    const onRejection = (event) => console.warn('Background promise rejection:', event.reason);
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  return isLoading ? <Preloader onFinished={finish} /> : <App />;
};

ReactDOM.createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <Main />
  </ErrorBoundary>
);
