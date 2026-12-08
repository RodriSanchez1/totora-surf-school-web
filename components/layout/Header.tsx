import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X, ChevronDown } from 'lucide-react';
import { Logo } from '../ui/Logo';
import { Button } from '../ui/Button';
import { ACCOMMODATION_SUBLINKS, NAVIGATION_LINKS, WHATSAPP_URL } from '../../constants';
import { FormattedMessage } from 'react-intl';
import { LanguageSelector } from '../shared/LanguageSelector';

export const Header: React.FC = () => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isAccommodationOpen, setIsAccommodationOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <header
      className={`fixed w-full top-0 z-50 transition-all duration-300 ${
        isScrolled ? 'bg-white shadow-lg py-3 md:py-2' : 'bg-white/90 backdrop-blur-sm py-4'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center">
          {/* Logo */}
          <Link to="/" className="flex-shrink-0">
            <Logo className={`transition-all duration-300 ${isScrolled ? 'h-10 md:h-10' : 'h-12 md:h-12'}`} />
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center space-x-6">
            {NAVIGATION_LINKS.map((link) => (
              link.id === 'nav.accommodation' ? (
                <div key={link.id} className="relative group">
                  <button
                    type="button"
                    className="text-gray-700 hover:text-totora-dark font-medium transition-colors inline-flex items-center gap-1"
                  >
                    <FormattedMessage id={link.id} />
                    <ChevronDown size={16} className="transition-transform group-hover:rotate-180" />
                  </button>
                  <div className="absolute left-0 top-full pt-3 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto transition-opacity">
                    <div className="bg-white border border-gray-100 rounded-xl shadow-xl min-w-56 p-2">
                      {ACCOMMODATION_SUBLINKS.map((subLink) => (
                        <Link
                          key={subLink.id}
                          to={subLink.href}
                          className="block px-3 py-2 rounded-lg text-gray-700 hover:bg-gray-50 hover:text-totora-dark transition-colors"
                        >
                          <FormattedMessage id={subLink.id} />
                        </Link>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <Link
                  key={link.id}
                  to={link.href}
                  className="text-gray-700 hover:text-totora-dark font-medium transition-colors"
                >
                  <FormattedMessage id={link.id} />
                </Link>
              )
            ))}
            <div className="border-l border-gray-300 pl-6 flex items-center gap-4">
              <LanguageSelector />
              <Button href={WHATSAPP_URL} variant="primary" >
                <FormattedMessage id="nav.book" />
              </Button>
            </div>
          </nav>

          {/* Mobile Menu Button */}
          <div className="md:hidden flex items-center gap-4">
            <LanguageSelector />
            <button
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="text-totora-dark hover:text-totora-light p-2"
            >
              {isMobileMenuOpen ? <X size={28} /> : <Menu size={28} />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Navigation */}
      {isMobileMenuOpen && (
        <div className="md:hidden bg-white border-t border-gray-100 absolute w-full shadow-xl">
          <div className="px-4 pt-2 pb-6 space-y-4 flex flex-col items-center">
            {NAVIGATION_LINKS.map((link) => (
              link.id === 'nav.accommodation' ? (
                <div key={link.id} className="w-full">
                  <button
                    type="button"
                    className="w-full text-center py-2 text-lg text-gray-800 font-medium hover:text-totora-dark hover:bg-gray-50 rounded-lg inline-flex items-center justify-center gap-1"
                    onClick={() => setIsAccommodationOpen((prev) => !prev)}
                  >
                    <FormattedMessage id={link.id} />
                    <ChevronDown size={18} className={`transition-transform ${isAccommodationOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {isAccommodationOpen && (
                    <div className="mt-2 w-full space-y-2">
                      {ACCOMMODATION_SUBLINKS.map((subLink) => (
                        <Link
                          key={subLink.id}
                          to={subLink.href}
                          className="block w-full text-center py-2 text-base text-gray-700 font-medium hover:text-totora-dark hover:bg-gray-50 rounded-lg"
                          onClick={() => {
                            setIsAccommodationOpen(false);
                            setIsMobileMenuOpen(false);
                          }}
                        >
                          <FormattedMessage id={subLink.id} />
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <Link
                  key={link.id}
                  to={link.href}
                  className="block w-full text-center py-2 text-lg text-gray-800 font-medium hover:text-totora-dark hover:bg-gray-50 rounded-lg"
                  onClick={() => setIsMobileMenuOpen(false)}
                >
                  <FormattedMessage id={link.id} />
                </Link>
              )
            ))}
            <Button href={WHATSAPP_URL} variant="primary" fullWidth onClick={() => setIsMobileMenuOpen(false)}>
              <FormattedMessage id="nav.book" />
            </Button>
          </div>
        </div>
      )}
    </header>
  );
};
