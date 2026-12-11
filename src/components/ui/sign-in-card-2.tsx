import React, { useState } from 'react';
import { motion, useMotionValue, useTransform } from 'motion/react';
import { cn } from '../../lib/utils';

export function SignInGlassInput({
  className,
  type,
  ...props
}: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'flex h-10 w-full min-w-0 rounded-lg border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-white placeholder:text-white/40 shadow-xs transition-[color,background-color,border-color,box-shadow] outline-none disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50',
        'focus-visible:border-[#ec7d43]/60 focus-visible:bg-white/[0.09] focus-visible:ring-2 focus-visible:ring-[#ec7d43]/25',
        className,
      )}
      {...props}
    />
  );
}

interface SignInBackdropProps {
  children: React.ReactNode;
  className?: string;
}

export const SignInBackdrop: React.FC<SignInBackdropProps> = ({ children, className }) => {
  return (
    <div
      className={cn(
        'min-h-screen w-full bg-[#060d18] text-white relative overflow-x-clip flex flex-col justify-center antialiased selection:bg-[#ec7d43]/30 selection:text-white',
        className,
      )}
    >
      {/* Teranex Midnight Navy + Warm Amber Ambient Canvas */}
      <div className="pointer-events-none fixed inset-0 bg-gradient-to-b from-[#0f294d]/65 via-[#071426]/95 to-[#040911]" />

      {/* Subtle noise texture overlay */}
      <div
        className="pointer-events-none fixed inset-0 opacity-[0.03] mix-blend-soft-light"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`,
          backgroundSize: '200px 200px',
        }}
      />

      {/* Top radial glow */}
      <div className="pointer-events-none fixed top-0 left-1/2 -translate-x-1/2 w-[115vh] h-[55vh] rounded-b-[50%] bg-[#1d4ed8]/15 blur-[90px]" />
      <motion.div
        className="pointer-events-none fixed top-0 left-1/2 -translate-x-1/2 w-[90vh] h-[48vh] rounded-b-full bg-[#ec7d43]/15 blur-[75px]"
        animate={{
          opacity: [0.2, 0.36, 0.2],
          scale: [0.98, 1.02, 0.98],
        }}
        transition={{
          duration: 8,
          repeat: Infinity,
          repeatType: 'mirror',
        }}
      />
      <motion.div
        className="pointer-events-none fixed bottom-0 left-1/2 -translate-x-1/2 w-[85vh] h-[75vh] rounded-t-full bg-[#0F9D73]/12 blur-[85px]"
        animate={{
          opacity: [0.22, 0.4, 0.22],
          scale: [1, 1.08, 1],
        }}
        transition={{
          duration: 7,
          repeat: Infinity,
          repeatType: 'mirror',
          delay: 1,
        }}
      />

      {/* Ambient corner highlights */}
      <div className="pointer-events-none fixed left-1/5 top-1/4 w-96 h-96 bg-[#D9A441]/[0.06] rounded-full blur-[110px]" />
      <div className="pointer-events-none fixed right-1/5 bottom-1/4 w-96 h-96 bg-white/[0.04] rounded-full blur-[110px]" />

      <div className="relative z-10 w-full">{children}</div>
    </div>
  );
};

interface SignInCardShellProps {
  children: React.ReactNode;
  className?: string;
}

export const SignInCardShell: React.FC<SignInCardShellProps> = ({ children, className }) => {
  const [, setMousePosition] = useState({ x: 0, y: 0 });

  // Subtle 3D tilt effect tuned for comfortable desktop form interaction
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const rotateX = useTransform(mouseY, [-320, 320], [5, -5]);
  const rotateY = useTransform(mouseX, [-320, 320], [-5, 5]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    mouseX.set(e.clientX - rect.left - rect.width / 2);
    mouseY.set(e.clientY - rect.top - rect.height / 2);
    setMousePosition({ x: e.clientX, y: e.clientY });
  };

  const handleMouseLeave = () => {
    mouseX.set(0);
    mouseY.set(0);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
      className={cn('w-full relative z-10', className)}
      style={{ perspective: 1500 }}
    >
      <motion.div
        className="relative"
        style={{ rotateX, rotateY }}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
      >
        <div className="relative group">
          {/* Card outer ambient halo */}
          <motion.div
            className="absolute -inset-[1px] rounded-2xl opacity-0 group-hover:opacity-70 transition-opacity duration-700 pointer-events-none"
            animate={{
              boxShadow: [
                '0 0 12px 2px rgba(236,125,67,0.06)',
                '0 0 22px 6px rgba(236,125,67,0.12)',
                '0 0 12px 2px rgba(236,125,67,0.06)',
              ],
              opacity: [0.25, 0.45, 0.25],
            }}
            transition={{
              duration: 4,
              repeat: Infinity,
              ease: 'easeInOut',
              repeatType: 'mirror',
            }}
          />

          {/* Traveling perimeter light beams */}
          <div className="absolute -inset-[1px] rounded-2xl overflow-hidden pointer-events-none">
            <motion.div
              className="absolute top-0 left-0 h-[2.5px] w-[48%] bg-gradient-to-r from-transparent via-[#f6ad82] to-transparent opacity-75"
              initial={{ filter: 'blur(1.5px)' }}
              animate={{
                left: ['-50%', '100%'],
                opacity: [0.3, 0.75, 0.3],
              }}
              transition={{
                left: { duration: 2.8, ease: 'easeInOut', repeat: Infinity, repeatDelay: 1 },
                opacity: { duration: 1.4, repeat: Infinity, repeatType: 'mirror' },
              }}
            />

            <motion.div
              className="absolute top-0 right-0 h-[48%] w-[2.5px] bg-gradient-to-b from-transparent via-white/90 to-transparent opacity-65"
              initial={{ filter: 'blur(1.5px)' }}
              animate={{
                top: ['-50%', '100%'],
                opacity: [0.25, 0.65, 0.25],
              }}
              transition={{
                top: { duration: 2.8, ease: 'easeInOut', repeat: Infinity, repeatDelay: 1, delay: 0.7 },
                opacity: { duration: 1.4, repeat: Infinity, repeatType: 'mirror', delay: 0.7 },
              }}
            />

            <motion.div
              className="absolute bottom-0 right-0 h-[2.5px] w-[48%] bg-gradient-to-r from-transparent via-[#f6ad82] to-transparent opacity-75"
              initial={{ filter: 'blur(1.5px)' }}
              animate={{
                right: ['-50%', '100%'],
                opacity: [0.3, 0.75, 0.3],
              }}
              transition={{
                right: { duration: 2.8, ease: 'easeInOut', repeat: Infinity, repeatDelay: 1, delay: 1.4 },
                opacity: { duration: 1.4, repeat: Infinity, repeatType: 'mirror', delay: 1.4 },
              }}
            />

            <motion.div
              className="absolute bottom-0 left-0 h-[48%] w-[2.5px] bg-gradient-to-b from-transparent via-white/90 to-transparent opacity-65"
              initial={{ filter: 'blur(1.5px)' }}
              animate={{
                bottom: ['-50%', '100%'],
                opacity: [0.25, 0.65, 0.25],
              }}
              transition={{
                bottom: { duration: 2.8, ease: 'easeInOut', repeat: Infinity, repeatDelay: 1, delay: 2.1 },
                opacity: { duration: 1.4, repeat: Infinity, repeatType: 'mirror', delay: 2.1 },
              }}
            />

            {/* Corner glow points */}
            <motion.div
              className="absolute top-0 left-0 h-[6px] w-[6px] rounded-full bg-[#f6ad82]/50 blur-[1.5px]"
              animate={{ opacity: [0.2, 0.5, 0.2] }}
              transition={{ duration: 2.1, repeat: Infinity, repeatType: 'mirror' }}
            />
            <motion.div
              className="absolute top-0 right-0 h-[7px] w-[7px] rounded-full bg-white/55 blur-[2px]"
              animate={{ opacity: [0.2, 0.45, 0.2] }}
              transition={{ duration: 2.4, repeat: Infinity, repeatType: 'mirror', delay: 0.5 }}
            />
            <motion.div
              className="absolute bottom-0 right-0 h-[7px] w-[7px] rounded-full bg-[#f6ad82]/55 blur-[2px]"
              animate={{ opacity: [0.2, 0.5, 0.2] }}
              transition={{ duration: 2.2, repeat: Infinity, repeatType: 'mirror', delay: 1 }}
            />
            <motion.div
              className="absolute bottom-0 left-0 h-[6px] w-[6px] rounded-full bg-white/45 blur-[1.5px]"
              animate={{ opacity: [0.2, 0.45, 0.2] }}
              transition={{ duration: 2.3, repeat: Infinity, repeatType: 'mirror', delay: 1.5 }}
            />
          </div>

          {/* Card hairline sheen */}
          <div className="pointer-events-none absolute -inset-[0.5px] rounded-2xl bg-gradient-to-r from-white/[0.04] via-[#ec7d43]/20 to-white/[0.04] opacity-40 group-hover:opacity-80 transition-opacity duration-500" />

          {/* Frosted Glass Surface */}
          <div className="relative bg-[#081322]/80 backdrop-blur-xl rounded-2xl p-6 sm:p-7 border border-white/[0.09] shadow-2xl overflow-hidden">
            {/* Subtle diagonal grid */}
            <div
              className="pointer-events-none absolute inset-0 opacity-[0.03]"
              style={{
                backgroundImage:
                  'linear-gradient(135deg, white 0.5px, transparent 0.5px), linear-gradient(45deg, white 0.5px, transparent 0.5px)',
                backgroundSize: '28px 28px',
              }}
            />

            <div className="relative z-10">{children}</div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
