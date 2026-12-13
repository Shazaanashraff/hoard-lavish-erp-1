import React, { useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { connectDevice } from '../services/deviceAuth';

/**
 * One-time "Connect this device" screen (docs/security/device-login.md).
 * Shown when the till has no shop device login yet. After it succeeds the
 * session is kept on the device, so staff only ever see the PIN screen.
 */
const DeviceSetup: React.FC<{ onConnected: () => void }> = ({ onConnected }) => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (busy || !email || !password) return;
        setBusy(true);
        setError(null);
        const message = await connectDevice(email, password);
        setBusy(false);
        if (message) {
            setError(message);
            return;
        }
        setPassword('');
        onConnected();
    };

    const inputClass =
        'w-full h-11 px-3.5 rounded-lg bg-white border border-[#E5DCC8] text-[#1B1F27] text-sm placeholder:text-[#B3AA97] focus:outline-none focus:border-[#A9781F] transition-colors';

    return (
        <div className="min-h-screen bg-[radial-gradient(ellipse_at_50%_-10%,#FFFDF8_0%,#F7F3EA_60%)] flex items-center justify-center p-4">
            <form onSubmit={submit} className="w-full max-w-[320px] flex flex-col items-center">
                <h1 className="font-['Fraunces'] font-semibold text-[26px] tracking-tight text-[#1B1F27] mb-0.5">
                    HOARD <span className="italic font-normal text-[#A9781F]">Lavish</span>
                </h1>
                <p className="text-[11px] tracking-[0.28em] uppercase text-[#8B8371] mb-3">Connect this device</p>
                <p className="text-xs text-center text-[#8B8371] mb-8">
                    Sign in once with this till&apos;s shop login. Staff keep using their PINs after that.
                </p>

                <label className="w-full mb-3">
                    <span className="sr-only">Device email</span>
                    <input
                        type="email"
                        autoComplete="username"
                        placeholder="Device email"
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                        className={inputClass}
                        disabled={busy}
                        autoFocus
                    />
                </label>
                <label className="w-full mb-4">
                    <span className="sr-only">Device password</span>
                    <input
                        type="password"
                        autoComplete="current-password"
                        placeholder="Password"
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        className={inputClass}
                        disabled={busy}
                    />
                </label>

                <div className={`min-h-4 mb-4 flex items-center gap-1.5 text-[11px] text-[#C25A4E] ${error ? 'opacity-100' : 'opacity-0'}`}>
                    <AlertCircle size={12} />
                    <span>{error ?? ' '}</span>
                </div>

                <button
                    type="submit"
                    disabled={busy || !email || !password}
                    className="w-full h-11 rounded-lg bg-[#1B1F27] text-white text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-50 hover:bg-[#2A2F3A] transition-colors"
                >
                    {busy && <Loader2 size={16} className="animate-spin" />}
                    {busy ? 'Connecting…' : 'Connect device'}
                </button>
            </form>
        </div>
    );
};

export default DeviceSetup;
