import React from 'react';
import { Bath, BedDouble, Waves } from 'lucide-react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Button } from '../components/ui/Button';
import { CASA_TOTORA_HOUSE_AIRBNB_URL, CASA_TOTORA_ROOM_AIRBNB_URLS } from '../constants';

const IMG = '/images/casa-totora';

const facts = [
  { icon: <BedDouble size={18} />, id: 'casaPage.facts.bedrooms' },
  { icon: <Bath size={18} />, id: 'casaPage.facts.bathrooms' },
  { icon: <Waves size={18} />, id: 'casaPage.facts.beach' },
];

const gallery = [
  { file: 'stairs-lounge', alt: 'casaPage.photo.stairs' },
  { file: 'bedroom-desk-blue', alt: 'casaPage.photo.bedroom' },
  { file: 'dining', alt: 'casaPage.photo.dining' },
  { file: 'bedroom-desk', alt: 'casaPage.photo.bedroom' },
  { file: 'kitchen', alt: 'casaPage.photo.kitchen' },
  { file: 'bathroom', alt: 'casaPage.photo.bathroom' },
  { file: 'surf-shelf', alt: 'casaPage.photo.surfShelf' },
  { file: 'bedroom-bright', alt: 'casaPage.photo.bedroom' },
];

export const CasaTotoraPage: React.FC = () => {
  const intl = useIntl();
  const alt = (id: string) => intl.formatMessage({ id });

  return (
    <main className="flex-grow">
      <section className="bg-totora-cream pt-28 pb-16 md:pt-36 md:pb-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          <div className="lg:col-span-5">
            <h1 className="text-5xl md:text-7xl font-extrabold text-totora-dark tracking-tight leading-none mb-6">
              <FormattedMessage id="casaPage.hero.title" />
            </h1>
            <p className="text-lg md:text-xl text-gray-700 leading-relaxed max-w-md">
              <FormattedMessage id="casaPage.hero.subtitle" />
            </p>

            <ul className="mt-8 space-y-3">
              {facts.map((fact) => (
                <li key={fact.id} className="flex items-center gap-3 text-gray-800 font-medium">
                  <span className="w-9 h-9 rounded-full bg-totora-yellow/40 text-totora-dark flex items-center justify-center shrink-0">
                    {fact.icon}
                  </span>
                  <FormattedMessage id={fact.id} />
                </li>
              ))}
            </ul>

            <div className="mt-10 flex flex-wrap gap-3">
              <Button href={CASA_TOTORA_HOUSE_AIRBNB_URL} variant="primary">
                <FormattedMessage id="casaPage.options.house.cta" />
              </Button>
              <Button href="#stay-options" variant="outline">
                <FormattedMessage id="casaPage.hero.rooms" />
              </Button>
            </div>
          </div>

          <div className="lg:col-span-7 grid grid-cols-5 grid-rows-2 gap-3 h-[420px] md:h-[560px]">
            <img
              src={`${IMG}/living-room.webp`}
              alt={alt('casaPage.photo.living')}
              className="col-span-3 row-span-2 w-full h-full object-cover rounded-3xl"
            />
            <img
              src={`${IMG}/bedroom-blue.webp`}
              alt={alt('casaPage.photo.bedroom')}
              className="col-span-2 w-full h-full object-cover rounded-3xl"
            />
            <img
              src={`${IMG}/kitchen-counter.webp`}
              alt={alt('casaPage.photo.kitchen')}
              className="col-span-2 w-full h-full object-cover rounded-3xl"
            />
          </div>
        </div>
      </section>

      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl md:text-5xl font-bold text-totora-dark mb-12 text-center">
            <FormattedMessage id="casaPage.gallery.title" />
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {gallery.map((photo) => (
              <img
                key={photo.file}
                src={`${IMG}/${photo.file}.webp`}
                alt={alt(photo.alt)}
                loading="lazy"
                className="w-full aspect-[3/4] object-cover rounded-2xl"
              />
            ))}
          </div>
        </div>
      </section>

      <section id="stay-options" className="py-20 bg-totora-cream scroll-mt-20">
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
            <div className="bg-white rounded-2xl shadow-lg overflow-hidden">
              <img
                src={`${IMG}/bedroom-ensuite.webp`}
                alt={alt('casaPage.photo.bedroom')}
                loading="lazy"
                className="w-full h-64 object-cover"
              />
              <div className="p-8">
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
            </div>

            <div className="bg-white rounded-2xl shadow-lg overflow-hidden">
              <img
                src={`${IMG}/living-room-tv.webp`}
                alt={alt('casaPage.photo.living')}
                loading="lazy"
                className="w-full h-64 object-cover"
              />
              <div className="p-8">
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
