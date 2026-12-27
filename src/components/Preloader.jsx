import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import DotGrid from './DotGrid';

const FULL_TEXT = 'Software · Data & AI · QA · Product';

// Short intro. It never waits for the 3D scene, so a slow or blocked network cannot hold the page back.
const Preloader = ({ onFinished }) => {
  const [typedText, setTypedText] = useState('');
  const [fadeOut, setFadeOut] = useState(false);
  const doneRef = useRef(false);

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    onFinished();
  }, [onFinished]);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setTypedText(FULL_TEXT);
      const quick = setTimeout(finish, 300);
      return () => clearTimeout(quick);
    }
    let count = 0;
    const typing = setInterval(() => {
      count += 1;
      setTypedText(FULL_TEXT.slice(0, count));
      if (count >= FULL_TEXT.length) clearInterval(typing);
    }, 36);
    const leave = setTimeout(() => setFadeOut(true), 1750);
    const end = setTimeout(finish, 2300);
    return () => {
      clearInterval(typing);
      clearTimeout(leave);
      clearTimeout(end);
    };
  }, [finish]);

  return (
    <AnimatePresence>
      {!fadeOut && (
        <motion.div
          exit={{ opacity: 0, transition: { duration: 0.5, ease: 'easeInOut' } }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center text-white bg-[#060010]"
        >
          <DotGrid />
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.5, ease: 'easeOut' } }}
            className="text-center relative z-10 p-4"
          >
            <motion.img
              src="/assets/robot-active-transparent.webp"
              alt=""
              animate={{ y: [0, -10, 0] }}
              transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
              className="mx-auto mb-4 h-[170px] md:h-[240px] w-auto object-contain select-none"
            />
            <h1 className="text-2xl sm:text-4xl md:text-6xl font-moderniz font-bold mb-4">
              Muhammad Nadhil Arsy Al-Wafi
            </h1>
            <p className="font-cascadia text-sm sm:text-lg md:text-xl text-slate-200" aria-label={FULL_TEXT}>
              <span aria-hidden="true">{typedText}</span>
              <span aria-hidden="true" className="animate-blink">|</span>
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default Preloader;
