import * as React from 'react';
import { motion } from 'motion/react';
import { cn } from '../../lib/utils';
import { LOGOS } from './logo-clouds-utils/logos';

export type LogoEntry = {
  icon: React.ReactNode;
  name?: string;
  id?: string;
};

export type LogoCloudSwapProps = {
  logos?: LogoEntry[];
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  interval?: number;
  stagger?: number;
  className?: string;
};

const WIPE_DURATION = 0.92;
const WIPE_TIMES = [0, 0.4, 1];

const DEFAULT_LOGOS: LogoEntry[] = LOGOS.map((l) => ({
  icon: <l.Icon className="h-7 w-7 sm:h-8 sm:w-8" style={{ color: l.color }} aria-hidden="true" />,
  name: l.name,
  id: l.name,
}));

function LogoItem({
  logo,
  index,
  isWaving,
  stagger,
  totalCount,
  onDone,
}: {
  logo: LogoEntry;
  index: number;
  isWaving: boolean;
  stagger: number;
  totalCount: number;
  onDone: () => void;
}) {
  return (
    <motion.div
      aria-label={logo.name ?? 'Client partenaire'}
      animate={
        isWaving
          ? {
              clipPath: [
                'inset(0 0% 0 0)',
                'inset(0 100% 0 0)',
                'inset(0 0% 0 0)',
              ],
              filter: ['blur(0px)', 'blur(8px)', 'blur(0px)'],
              opacity: [1, 0.2, 1],
            }
          : {
              clipPath: 'inset(0 0% 0 0)',
              filter: 'blur(0px)',
              opacity: 1,
            }
      }
      transition={
        isWaving
          ? {
              clipPath: {
                duration: WIPE_DURATION,
                times: WIPE_TIMES,
                ease: ['easeIn', [0.16, 1, 0.3, 1]] as unknown as 'easeInOut',
                delay: index * stagger,
              },
              filter: {
                duration: WIPE_DURATION * 0.9,
                times: WIPE_TIMES,
                ease: 'easeInOut',
                delay: index * stagger,
              },
              opacity: {
                duration: WIPE_DURATION * 0.85,
                times: WIPE_TIMES,
                ease: 'easeInOut',
                delay: index * stagger,
              },
            }
          : {
              duration: 0.3,
              ease: 'easeOut',
            }
      }
      onAnimationComplete={() => {
        if (isWaving && index === totalCount - 1) onDone();
      }}
      whileHover={{
        scale: 1.07,
        opacity: 1,
        filter: 'blur(0px)',
        transition: { type: 'spring', stiffness: 340, damping: 24 },
      }}
      className="flex min-w-[96px] sm:min-w-[116px] shrink-0 cursor-default flex-col items-center gap-2.5 px-2"
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-[#FAF7F2] shadow-xs sm:h-13 sm:w-13">
        {logo.icon}
      </span>
      {logo.name && (
        <span className="select-none whitespace-nowrap text-[11px] font-semibold tracking-wide text-slate-700 sm:text-xs">
          {logo.name}
        </span>
      )}
    </motion.div>
  );
}

export default function LogoCloudSwap({
  logos = DEFAULT_LOGOS,
  eyebrow = 'Nos clients',
  title = 'Des organisations exigeantes nous font confiance',
  subtitle = 'Banques, assurances, hôtels de prestige, entreprises et institutions publiques pilotent leurs opérations sur Teranex.',
  interval = 3400,
  stagger = 0.11,
  className,
}: LogoCloudSwapProps) {
  const [waving, setWaving] = React.useState(false);

  React.useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const id = setInterval(() => setWaving(true), interval);
    return () => clearInterval(id);
  }, [interval]);

  return (
    <section
      id="nos-clients"
      className={cn('w-full bg-white border-y border-slate-200 px-4 py-14 sm:py-20', className)}
    >
      <div className="mx-auto max-w-2xl text-center space-y-3">
        {eyebrow && (
          <div className="text-xs font-mono font-bold uppercase tracking-widest text-[#D68910]">
            {eyebrow}
          </div>
        )}
        <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#0B1F3A] text-balance">
          {title}
        </h2>
        {subtitle && (
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">{subtitle}</p>
        )}
      </div>

      <div className="mx-auto mt-10 max-w-6xl sm:mt-14">
        <div className="hidden items-center justify-center gap-4 sm:flex sm:flex-wrap sm:gap-6 md:gap-8 lg:gap-10">
          {logos.map((logo, i) => (
            <LogoItem
              key={logo.id ?? i}
              logo={logo}
              index={i}
              isWaving={waving}
              stagger={stagger}
              totalCount={logos.length}
              onDone={() => setWaving(false)}
            />
          ))}
        </div>

        <div className="grid grid-cols-2 place-items-center gap-y-6 gap-x-4 sm:hidden">
          {logos.map((logo, i) => (
            <LogoItem
              key={logo.id ?? i}
              logo={logo}
              index={i}
              isWaving={waving}
              stagger={stagger}
              totalCount={logos.length}
              onDone={() => setWaving(false)}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
