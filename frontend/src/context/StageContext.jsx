import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import MatchStage from '../components/match/MatchStage';

const StageContext = createContext({ open: () => {}, close: () => {} });
export const useStage = () => useContext(StageContext);

/** Any card anywhere can open a film's match stage. */
export const StageProvider = ({ children }) => {
    const [pick, setPick] = useState(null);
    const open = useCallback((m) => setPick(m), []);
    const close = useCallback(() => setPick(null), []);
    const value = useMemo(() => ({ open, close }), [open, close]);
    return (
        <StageContext.Provider value={value}>
            {children}
            <AnimatePresence>{pick && <MatchStage key="stage" pick={pick} onClose={close} />}</AnimatePresence>
        </StageContext.Provider>
    );
};
