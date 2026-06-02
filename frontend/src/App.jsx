import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import AppRoutes from './routes/AppRoutes.jsx';
import CallOverlay from './components/chat/CallOverlay.jsx';
import ToastContainer from './components/common/ToastContainer.jsx';

function App() {
  return (
    <BrowserRouter>
      <div className="w-screen h-screen overflow-hidden bg-darkBg text-slate-100 relative">
        <AppRoutes />
        <CallOverlay />
        <ToastContainer />
      </div>
    </BrowserRouter>
  );
}

export default App;
