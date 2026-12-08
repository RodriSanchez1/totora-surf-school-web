import React from 'react';
import { Bath, Building2, Home, Users } from 'lucide-react';
import { FormattedMessage } from 'react-intl';
import { Button } from '../components/ui/Button';
import { WaveDivider } from '../components/ui/WaveDivider';
import { CASA_TOTORA_HOUSE_AIRBNB_URL, CASA_TOTORA_ROOM_AIRBNB_URLS } from '../constants';

export const CasaTotoraPage: React.FC = () => {
  const highlights = [
    { icon: <Building2 size={22} />, id: 'casaPage.features.independent' },
    { icon: <Bath size={22} />, id: 'casaPage.features.bathroom' },
    { icon: <Home size={22} />, id: 'casaPage.features.fullHouse' },
    { icon: <Users size={22} />, id: 'casaPage.features.groups' },
  ];

  return (
    <main className="flex-grow">
      <section className="relative h-[460px] md:h-[560px] flex items-center justify-center overflow-hidden">
        <div className="absolute inset-0 z-0">
          <img
            src="/images/hostel/balconyroom5.jpg"
            alt="Casa Totora"
            className="w-full h-full object-cover scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-totora-dark/80 via-totora-dark/60 to-totora-dark/90"></div>
        </div>

        <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center text-white py-20">
          <h1 className="text-5xl md:text-7xl font-extrabold mb-6 leading-tight">
            <FormattedMessage id="casaPage.hero.title" />
          </h1>
          <p className="text-xl md:text-2xl text-gray-100 max-w-3xl mx-auto leading-relaxed mb-8">
            <FormattedMessage id="casaPage.hero.subtitle" />
          </p>
          <Button href={CASA_TOTORA_HOUSE_AIRBNB_URL} variant="primary">
            <FormattedMessage id="casaPage.hero.cta" />
          </Button>
        </div>

        <WaveDivider position="bottom" fillColor="white" />
      </section>

      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-14">
            <h2 className="text-3xl md:text-5xl font-bold text-totora-dark mb-4">
              <FormattedMessage id="casaPage.features.title" />
            </h2>
            <p className="text-xl text-gray-600 max-w-3xl mx-auto">
              <FormattedMessage id="casaPage.features.subtitle" />
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {highlights.map((item) => (
              <div key={item.id} className="bg-totora-cream rounded-2xl p-6 shadow-sm border border-totora-light/10">
                <div className="w-11 h-11 rounded-full bg-totora-light/10 text-totora-dark flex items-center justify-center mb-4">
                  {item.icon}
                </div>
                <p className="text-totora-dark font-semibold leading-relaxed">
                  <FormattedMessage id={item.id} />
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-20 bg-totora-cream">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-14">
            <h2 className="text-3xl md:text-5xl font-bold text-totora-dark mb-4">
              <FormattedMessage id="casaPage.options.title" />
            </h2>
            <p className="text-xl text-gray-600 max-w-3xl mx-auto">
              <FormattedMessage id="casaPage.options.subtitle" />
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-8">
            <div className="bg-white rounded-2xl p-8 shadow-lg">
              <h3 className="text-2xl font-bold text-totora-dark mb-3">
                <FormattedMessage id="casaPage.options.room.title" />
              </h3>
              <p className="text-gray-600 leading-relaxed">
                <FormattedMessage id="casaPage.options.room.desc" />
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                {CASA_TOTORA_ROOM_AIRBNB_URLS.map((url, index) => (
                  <Button key={url} href={url} variant="outline">
                    <FormattedMessage id="casaPage.options.room.cta" values={{ number: index + 1 }} />
                  </Button>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl p-8 shadow-lg">
              <h3 className="text-2xl font-bold text-totora-dark mb-3">
                <FormattedMessage id="casaPage.options.house.title" />
              </h3>
              <p className="text-gray-600 leading-relaxed">
                <FormattedMessage id="casaPage.options.house.desc" />
              </p>
              <div className="mt-6">
                <Button href={CASA_TOTORA_HOUSE_AIRBNB_URL} variant="outline">
                  <FormattedMessage id="casaPage.options.house.cta" />
                </Button>
              </div>
            </div>
          </div>

          <div className="mt-12 bg-white rounded-2xl p-8 border border-totora-light/20">
            <p className="text-base md:text-lg text-gray-700 mb-6">
              <FormattedMessage id="casaPage.booking.note" />
            </p>
            <Button href={CASA_TOTORA_HOUSE_AIRBNB_URL} variant="primary">
              <FormattedMessage id="casaPage.booking.cta" />
            </Button>
          </div>
        </div>
      </section>
    </main>
  );
};
