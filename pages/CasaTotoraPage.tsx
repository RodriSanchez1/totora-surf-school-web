import React, { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Button } from '../components/ui/Button';
import { CASA_TOTORA_HOUSE_AIRBNB_URL, CASA_TOTORA_ROOM_AIRBNB_URLS } from '../constants';

const IMG = '/images/casa-totora';

// Photos over the bottom edge of the hero: the ones the walk-through below doesn't show.
const strip = [
  { file: 'living-room', alt: 'casaPage.photo.living' },
  { file: 'bedroom-desk-blue', alt: 'casaPage.photo.bedroomWindow' },
  { file: 'stairs-plants', alt: 'casaPage.photo.staircase' },
  { file: 'bedroom-desk', alt: 'casaPage.photo.bedroomDesk' },
];

// Room n of the walk-through books CASA_TOTORA_ROOM_AIRBNB_URLS[n - 1].
const rooms = [
  { file: 'bedroom-blue', alt: 'casaPage.photo.room1' },
  { file: 'bedroom-bright', alt: 'casaPage.photo.room2' },
  { file: 'bedroom-ensuite', alt: 'casaPage.photo.room3' },
].map((room, index) => ({ ...room, number: index + 1, url: CASA_TOTORA_ROOM_AIRBNB_URLS[index] }));

type StayMode = 'rooms' | 'house';

const TourStop: React.FC<{ title: string; text: string; id?: string; children: React.ReactNode }> = ({
  title,
  text,
  id,
  children,
}) => (
  <article id={id} className="relative scroll-mt-28">
    <span
      aria-hidden="true"
      className="absolute -left-7 md:-left-14 top-1.5 md:top-2 w-3.5 h-3.5 md:w-5 md:h-5 rounded-full bg-totora-cream border-[3px] md:border-4 border-totora-dark"
    />
    <h3 className="text-2xl md:text-[28px] font-bold text-totora-dark mb-2">
      <FormattedMessage id={title} />
    </h3>
    <p className="text-[15px] md:text-[17px] leading-relaxed text-gray-700 max-w-xl mb-4 md:mb-5">
      <FormattedMessage id={text} />
    </p>
    {children}
  </article>
);

const BookingPanel: React.FC = () => {
  const intl = useIntl();
  const [mode, setMode] = useState<StayMode>('rooms');
  const modes: StayMode[] = ['rooms', 'house'];

  return (
    <aside
      id="reserva"
      aria-labelledby="casa-booking-title"
      className="bg-white border border-[#E1E9EF] rounded-3xl p-5 md:p-7 lg:sticky lg:top-28 scroll-mt-28"
    >
      <h2 id="casa-booking-title" className="text-xl md:text-[22px] font-extrabold text-totora-dark mb-4">
        <FormattedMessage id="casaPage.booking.title" />
      </h2>

      <div
        role="group"
        aria-label={intl.formatMessage({ id: 'casaPage.booking.modeLabel' })}
        className="grid grid-cols-2 gap-1 bg-[#EEF4F9] p-1 rounded-full mb-5"
      >
        {modes.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={mode === option}
            onClick={() => setMode(option)}
            className={`rounded-full px-2 py-3 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-totora-light ${
              mode === option ? 'bg-totora-dark text-white font-bold' : 'text-totora-dark font-semibold hover:bg-white/70'
            }`}
          >
            <FormattedMessage id={`casaPage.booking.${option}`} />
          </button>
        ))}
      </div>

      {mode === 'rooms' ? (
        <>
          <p className="text-[15px] leading-relaxed text-gray-700 mb-4">
            <FormattedMessage id="casaPage.booking.roomsDesc" />
          </p>
          <div className="flex flex-col gap-2.5">
            {rooms.map((room) => (
              <a
                key={room.url}
                href={room.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3.5 p-2 border border-[#DCE5EC] rounded-2xl hover:border-totora-dark transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-totora-light"
              >
                <img src={`${IMG}/${room.file}.webp`} alt="" className="w-14 h-14 md:w-[60px] md:h-[60px] object-cover rounded-xl" />
                <span className="flex-1 flex flex-col">
                  <span className="font-bold text-totora-dark">
                    <FormattedMessage id="casaPage.room.name" values={{ number: room.number }} />
                  </span>
                  <span className="text-[13px] text-gray-600">
                    <FormattedMessage id="casaPage.room.cta" />
                  </span>
                </span>
                <ChevronRight size={20} className="text-totora-dark" aria-hidden="true" />
              </a>
            ))}
          </div>
        </>
      ) : (
        <>
          <img
            src={`${IMG}/living-room-tv.webp`}
            alt={intl.formatMessage({ id: 'casaPage.photo.livingTv' })}
            className="w-full h-40 md:h-44 object-cover rounded-2xl mb-4"
          />
          <p className="text-[15px] leading-relaxed text-gray-700 mb-4">
            <FormattedMessage id="casaPage.booking.houseDesc" />
          </p>
          <ul className="flex flex-wrap gap-2 mb-5 text-[13px] font-semibold text-totora-dark">
            {['casaPage.facts.bedrooms', 'casaPage.facts.bathrooms', 'casaPage.facts.guests'].map((id) => (
              <li key={id} className="bg-[#EEF4F9] px-3 py-1.5 rounded-full">
                <FormattedMessage id={id} />
              </li>
            ))}
          </ul>
          <Button href={CASA_TOTORA_HOUSE_AIRBNB_URL} variant="primary" fullWidth>
            <FormattedMessage id="casaPage.booking.houseCta" />
          </Button>
        </>
      )}

      <p className="mt-5 pt-4 border-t border-gray-100 text-[13px] leading-relaxed text-gray-500">
        <FormattedMessage id="casaPage.booking.note" />
      </p>
    </aside>
  );
};

export const CasaTotoraPage: React.FC = () => {
  const intl = useIntl();
  const alt = (id: string) => intl.formatMessage({ id });
  const photo = 'w-full object-cover block';

  return (
    <main className="flex-grow bg-totora-cream">
      {/* Hero: the beach, with the house's photos rising over its lower edge */}
      <section className="relative h-[520px] md:h-[640px] overflow-hidden bg-[#0F2F4A]">
        <img
          src="/images/caballito.webp"
          alt={alt('casaPage.hero.photoAlt')}
          className="absolute inset-0 w-full h-full object-cover object-[52%_center] md:object-[center_45%]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, rgba(0,40,70,0.55) 0%, rgba(0,40,70,0) 65%), linear-gradient(180deg, rgba(0,40,70,0.1) 0%, rgba(0,40,70,0.35) 45%, rgba(0,40,70,0.88) 100%)',
          }}
        />
        <div className="relative h-full max-w-7xl mx-auto px-5 sm:px-6 lg:px-8 pb-28 md:pb-36 flex flex-col justify-end">
          <h1
            className="text-5xl md:text-[88px] font-extrabold tracking-tight leading-[0.95] text-white mb-3 md:mb-4"
            style={{ textShadow: '0 2px 24px rgba(0,30,55,0.5)' }}
          >
            <FormattedMessage id="casaPage.hero.title" />
          </h1>
          <p
            className="text-[17px] md:text-[21px] leading-normal text-white max-w-xl"
            style={{ textShadow: '0 1px 12px rgba(0,30,55,0.6)' }}
          >
            <FormattedMessage id="casaPage.hero.subtitle" />
          </p>
        </div>
      </section>

      {/* Phones and tablets: a strip that keeps moving */}
      <div className="lg:hidden relative -mt-[76px] overflow-hidden" role="region" aria-label={alt('casaPage.photo.stripLabel')}>
        <div className="flex w-max animate-marquee motion-reduce:animate-none">
          {[...strip, ...strip].map((item, index) => (
            <img
              key={`${item.file}-${index}`}
              src={`${IMG}/${item.file}.webp`}
              alt={index < strip.length ? alt(item.alt) : ''}
              aria-hidden={index >= strip.length || undefined}
              className="w-[150px] h-[190px] mr-2.5 shrink-0 object-cover rounded-[20px] border-[5px] border-totora-cream"
            />
          ))}
        </div>
      </div>

      {/* Desktop: the same four photos in a row */}
      <div className="hidden lg:grid relative -mt-24 max-w-7xl mx-auto px-8 grid-cols-4 gap-3.5">
        {strip.map((item) => (
          <img
            key={item.file}
            src={`${IMG}/${item.file}.webp`}
            alt={alt(item.alt)}
            className="w-full h-[280px] object-cover rounded-3xl border-[6px] border-totora-cream"
          />
        ))}
      </div>

      <div className="max-w-7xl mx-auto px-5 sm:px-6 lg:px-8 pt-7 lg:pt-14 pb-20 lg:pb-24 grid lg:grid-cols-[minmax(0,1fr)_380px] gap-x-14 gap-y-7 items-start">
        <p className="lg:col-start-1 text-lg md:text-[22px] leading-relaxed text-gray-800 max-w-2xl">
          <FormattedMessage id="casaPage.intro" />
        </p>

        <div className="lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:self-stretch">
          <BookingPanel />
        </div>

        {/* The walk through the house */}
        <section aria-labelledby="casa-tour-title" className="lg:col-start-1 pt-5 lg:pt-6 min-w-0">
          <h2 id="casa-tour-title" className="text-[32px] md:text-[40px] leading-tight font-extrabold tracking-tight text-totora-dark">
            <FormattedMessage id="casaPage.tour.title" />
          </h2>
          <p className="mt-2 mb-8 md:mb-12 text-base md:text-lg leading-relaxed text-gray-600 max-w-xl">
            <FormattedMessage id="casaPage.tour.subtitle" />
          </p>

          <div className="relative pl-7 md:pl-14 flex flex-col gap-12 md:gap-[72px]">
            <div aria-hidden="true" className="absolute left-[5px] md:left-[9px] top-3 bottom-6 w-0.5 bg-[#B9DAF0]" />

            <TourStop title="casaPage.tour.living.title" text="casaPage.tour.living.desc">
              <div className="grid grid-cols-2 gap-2.5 md:gap-4">
                <img src={`${IMG}/stairs-lounge.webp`} alt={alt('casaPage.photo.stairs')} loading="lazy" className={`${photo} h-[260px] md:h-[480px] rounded-[18px] md:rounded-3xl`} />
                <div className="flex flex-col gap-2.5 md:gap-4">
                  <img src={`${IMG}/living-room-tv.webp`} alt={alt('casaPage.photo.livingTv')} loading="lazy" className={`${photo} h-[260px] md:h-[272px] rounded-[18px] md:rounded-3xl`} />
                  <img src={`${IMG}/living-plants.webp`} alt={alt('casaPage.photo.plants')} loading="lazy" className={`${photo} hidden md:block md:h-[192px] rounded-3xl`} />
                </div>
              </div>
            </TourStop>

            <TourStop title="casaPage.tour.kitchen.title" text="casaPage.tour.kitchen.desc">
              <div className="grid grid-cols-2 gap-2.5 md:gap-4">
                <img src={`${IMG}/kitchen-counter.webp`} alt={alt('casaPage.photo.kitchenCounter')} loading="lazy" className={`${photo} col-span-2 h-[200px] md:h-[280px] rounded-[18px] md:rounded-3xl`} />
                <img src={`${IMG}/kitchen.webp`} alt={alt('casaPage.photo.kitchen')} loading="lazy" className={`${photo} h-[200px] md:h-[340px] rounded-[18px] md:rounded-3xl`} />
                <img src={`${IMG}/dining.webp`} alt={alt('casaPage.photo.dining')} loading="lazy" className={`${photo} h-[200px] md:h-[340px] rounded-[18px] md:rounded-3xl`} />
              </div>
            </TourStop>

            <TourStop id="habitaciones" title="casaPage.tour.rooms.title" text="casaPage.tour.rooms.desc">
              <figure className="flex items-center gap-3 md:gap-4 mb-4 md:mb-5">
                <img src={`${IMG}/bathroom.webp`} alt={alt('casaPage.photo.bathroom')} loading="lazy" className="w-[88px] h-[76px] md:w-[104px] md:h-[88px] object-cover rounded-2xl" />
                <figcaption className="text-sm md:text-[15px] leading-relaxed text-gray-700">
                  <FormattedMessage id="casaPage.tour.rooms.bathroom" />
                </figcaption>
              </figure>
              <div className="flex md:grid md:grid-cols-3 gap-3 md:gap-4 overflow-x-auto md:overflow-visible snap-x snap-mandatory -mr-5 pr-5 md:mr-0 md:pr-0 pb-1">
                {rooms.map((room) => (
                  <div key={room.url} className="shrink-0 w-[250px] md:w-auto snap-start bg-white rounded-[22px] md:rounded-3xl p-2.5 flex flex-col">
                    <img src={`${IMG}/${room.file}.webp`} alt={alt(room.alt)} loading="lazy" className={`${photo} h-[280px] md:h-[300px] rounded-2xl`} />
                    <div className="px-1.5 pt-3.5 pb-1.5 flex flex-col gap-1 flex-1">
                      <h4 className="text-[19px] md:text-xl font-bold text-totora-dark">
                        <FormattedMessage id="casaPage.room.name" values={{ number: room.number }} />
                      </h4>
                      <p className="text-sm text-gray-600 mb-3">
                        <FormattedMessage id="casaPage.room.features" />
                      </p>
                      <a
                        href={room.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={intl.formatMessage({ id: 'casaPage.room.ctaLabel' }, { number: room.number })}
                        className="mt-auto text-center border-2 border-totora-dark text-totora-dark font-bold text-sm px-3 py-2.5 rounded-full hover:bg-totora-dark hover:text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-totora-light"
                      >
                        <FormattedMessage id="casaPage.room.cta" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </TourStop>
          </div>
        </section>
      </div>
    </main>
  );
};
