import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { Header } from './components/layout/Header';
import { Footer } from './components/layout/Footer';
import { ScrollToTop } from './components/ui/ScrollToTop';
import WhatsAppButton from './components/ui/WhatsAppButton';
import { LanguageProvider } from './i18n/LanguageContext';
import { Home } from './pages/Home';
import { AboutPage } from './pages/AboutPage';
import { HostelPage } from './pages/HostelPage';
import { SurfSchoolPage } from './pages/SurfSchoolPage';
import { CasaTotoraPage } from './pages/CasaTotoraPage';

function App() {
  return (
    <LanguageProvider>
      <Router>
        <ScrollToTop />
        <div className="min-h-screen bg-gray-50 flex flex-col font-sans">
          <Header />
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/hostel" element={<HostelPage />} />
            <Route path="/casa-totora" element={<CasaTotoraPage />} />
            <Route path="/surf-school" element={<SurfSchoolPage />} />
          </Routes>
          <Footer />
          <WhatsAppButton />
        </div>
      </Router>
    </LanguageProvider>
  );
}

export default App;
