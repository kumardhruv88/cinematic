import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { MessageCircle, Send, X } from 'lucide-react';
import { postJSON } from '../../lib/api';
import { cn } from '../../lib/format';

const SUGGESTIONS = ['Movies like Inception', 'A hidden-gem crime drama', 'Best sci-fi of all time', 'Something cosy for a rainy night'];

/* **bold** and *italic* only — rendered as elements, never as HTML. */
const Rich = ({ text }) => text.split(/\*\*(.*?)\*\*/g).map((part, i) => (i % 2
    ? <strong key={i} className="font-semibold text-cream">{part}</strong>
    : part.split(/\*(.*?)\*/g).map((p, j) => (j % 2 ? <em key={`${i}-${j}`}>{p}</em> : p))));

/** CineBot — a film-talk assistant (Qwen on Hugging Face, via /api/chat). */
const CineBot = () => {
    const [open, setOpen] = useState(false);
    const [messages, setMessages] = useState([{ role: 'bot', text: "Hi, I'm **CineBot**. Ask for picks, trivia or hidden gems." }]);
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const bottom = useRef(null);
    useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, loading]);

    const send = async (text) => {
        const t = (text ?? input).trim();
        if (!t || loading) return;
        setInput('');
        setMessages(m => [...m, { role: 'user', text: t }]);
        setLoading(true);
        try {
            const d = await postJSON('/api/chat', { message: t });
            setMessages(m => [...m, { role: 'bot', text: d.reply || 'Sorry, try that again.' }]);
        } catch {
            setMessages(m => [...m, { role: 'bot', text: "Couldn't reach the server — try again in a moment." }]);
        } finally { setLoading(false); }
    };

    return (
        <>
            <AnimatePresence>
                {open && (
                    <motion.div role="dialog" aria-label="CineBot"
                        initial={{ opacity: 0, y: 16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 16, scale: 0.97 }}
                        transition={{ duration: 0.2 }}
                        className="fixed bottom-24 right-4 md:right-8 z-[70] w-[min(360px,calc(100vw-2rem))] max-h-[min(560px,70vh)] flex flex-col rounded-[24px] bg-panel ring-1 ring-cream/10 shadow-2xl overflow-hidden">
                        <header className="flex items-center justify-between px-5 py-4 bg-ember text-white">
                            <div><p className="display text-[26px] leading-none">CineBot</p><p className="text-[11px] font-semibold mt-1 opacity-70">Ask anything about films</p></div>
                            <button type="button" onClick={() => setOpen(false)} aria-label="Close chat" className="round-btn w-9 h-9 border-white/40 text-white"><X className="w-4 h-4" /></button>
                        </header>
                        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3" aria-live="polite">
                            {messages.map((m, i) => (
                                <div key={i} className={cn('flex', m.role === 'user' && 'justify-end')}>
                                    <p className={cn('max-w-[85%] px-4 py-2.5 rounded-[18px] text-[14px] leading-relaxed whitespace-pre-line',
                                        m.role === 'user' ? 'bg-cream text-ink rounded-br-md' : 'bg-panel-hi text-cream/85 rounded-bl-md')}>
                                        <Rich text={m.text} />
                                    </p>
                                </div>
                            ))}
                            {loading && <p className="inline-flex gap-1 px-4 py-3 rounded-[18px] bg-panel-hi">{[0, 1, 2].map(i => <span key={i} className="w-1.5 h-1.5 rounded-full bg-ember animate-bounce" style={{ animationDelay: `${i * 120}ms` }} />)}</p>}
                            <div ref={bottom} />
                        </div>
                        {messages.length <= 1 && (
                            <div className="px-4 pb-3 flex flex-wrap gap-1.5">
                                {SUGGESTIONS.map(s => <button key={s} type="button" onClick={() => send(s)} className="pill-sm h-8 px-3 border border-cream/20 hover:border-ember">{s}</button>)}
                            </div>
                        )}
                        <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex gap-2 p-3 border-t border-cream/10">
                            <input value={input} onChange={e => setInput(e.target.value)} disabled={loading} placeholder="Ask about any film…" aria-label="Message"
                                className="flex-1 h-11 px-4 rounded-full bg-panel-hi outline-none text-[14px] placeholder:text-cream/40 focus:ring-2 focus:ring-ember" />
                            <button type="submit" disabled={loading || !input.trim()} aria-label="Send" className="w-11 h-11 rounded-full bg-ember text-white grid place-items-center disabled:opacity-40"><Send className="w-4 h-4" /></button>
                        </form>
                    </motion.div>
                )}
            </AnimatePresence>
            <button type="button" onClick={() => setOpen(o => !o)} aria-label={open ? 'Close chat' : 'Open CineBot chat'} aria-expanded={open}
                className="fixed bottom-5 right-4 md:bottom-8 md:right-8 z-[70] w-16 h-16 rounded-full bg-ember text-white grid place-items-center shadow-[0_10px_40px_-8px_rgba(15,138,148,.7)] ring-4 ring-ink hover:bg-ember-hi transition-colors">
                {open ? <X className="w-6 h-6" /> : <MessageCircle className="w-6 h-6" />}
            </button>
        </>
    );
};

export default CineBot;
