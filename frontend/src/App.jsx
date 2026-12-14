import React, { useCallback, useState } from 'react';
import { BrowserRouter as Router, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SessionProvider } from './context/SessionContext';
import { StageProvider } from './context/StageContext';
import TopBar from './components/layout/TopBar';
import Footer from './components/layout/Footer';
import CineBot from './components/chat/CineBot';
import IntroScreen from './components/intro/IntroScreen';
import Home from './pages/Home';
import Discover from './pages/Discover';
import Top50 from './pages/Top50';
import Trending from './pages/Trending';
import Series from './pages/Series';
import SeriesDetail from './pages/SeriesDetail';
import Results from './pages/Results';
import MovieDetail from './pages/MovieDetail';
import Taste from './pages/Taste';
import HowItWorks from './pages/HowItWorks';
import Streaming from './pages/Streaming';
import Party from './pages/Party';

const queryClient = new QueryClient({
    defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } },
});

function App() {
    const [intro, setIntro] = useState(true);
    const endIntro = useCallback(() => setIntro(false), []);

    return (
        <QueryClientProvider client={queryClient}>
            <SessionProvider>
                <Router>
                    <StageProvider>
                        {intro && <IntroScreen onComplete={endIntro} />}
                        {/* The ember frame; the page sits inside it on ink */}
                        <div className="min-h-screen bg-ember p-1.5 md:p-4">
                            <div className="min-h-[calc(100vh-12px)] md:min-h-[calc(100vh-32px)] rounded-[28px] bg-ink p-1.5 md:p-2.5">
                                <TopBar />
                                <main>
                                    <Routes>
                                        <Route path="/" element={<Home />} />
                                        <Route path="/discover" element={<Discover />} />
                                        <Route path="/top50" element={<Top50 />} />
                                        <Route path="/trending" element={<Trending />} />
                                        <Route path="/series" element={<Series />} />
                                        <Route path="/series/:id" element={<SeriesDetail />} />
                                        <Route path="/search" element={<Results />} />
                                        <Route path="/movie/:id" element={<MovieDetail />} />
                                        <Route path="/taste" element={<Taste />} />
                                        <Route path="/how-it-works" element={<HowItWorks />} />
                                        <Route path="/streaming" element={<Streaming />} />
                                        <Route path="/party" element={<Party />} />
                                        <Route path="/mylist" element={<Navigate to="/taste" replace />} />
                                        <Route path="/movies" element={<Navigate to="/search" replace />} />
                                        <Route path="*" element={<Navigate to="/" replace />} />
                                    </Routes>
                                </main>
                                <Footer />
                            </div>
                        </div>
                        <CineBot />
                    </StageProvider>
                </Router>
            </SessionProvider>
        </QueryClientProvider>
    );
}

export default App;
