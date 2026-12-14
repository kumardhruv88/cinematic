import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { Logo } from '../layout/TopBar';

/** A short title card, shown once per browser session. */
const IntroScreen = ({ onComplete }) => {
    useEffect(() => {
        const t = setTimeout(onComplete, 1300);
        return () => clearTimeout(t);
    }, [onComplete]);
    return (
        <motion.div key="intro" className="fixed inset-0 z-[100] bg-ember grid place-items-center cursor-pointer" onClick={onComplete}
            initial={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.45 } }}>
            <motion.div initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                className="text-white text-center">
                <div className="scale-[2.2] origin-center"><Logo /></div>
                <p className="mt-10 text-[14px] font-semibold tracking-[0.2em] uppercase opacity-70">32M ratings · one taste</p>
            </motion.div>
        </motion.div>
    );
};

export default IntroScreen;
