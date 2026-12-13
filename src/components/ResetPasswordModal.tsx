import { useState } from 'react';
import { KeyRound, X, Loader2, CheckCircle2, ShieldCheck, Eye, EyeOff } from 'lucide-react';
import { resetPasswordWithCode } from '@/lib/supabase';
import { validateUsername, validatePassword, validateResetCode } from '@/lib/formValidation';

interface Props {
  open: boolean;
  onClose: () => void;
}

type Step = 'identify' | 'code' | 'newpassword' | 'done';

export default function ResetPasswordModal({ open, onClose }: Props) {
  const [step, setStep] = useState<Step>('identify');
  const [username, setUsername] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  function reset() {
    setStep('identify');
    setUsername(''); setCode(''); setNewPassword('');
    setError(''); setLoading(false);
  }

  function handleClose() {
    reset();
    onClose();
  }

  // Step 1+2 combined: the server atomically consumes the admin-issued
  // code and sets the new password in one call — a wrong or expired code
  // changes nothing.
  async function handleSetPassword() {
    setError('');
    const pwErr = validatePassword(newPassword);
    if (pwErr) { setError(pwErr); return; }

    setLoading(true);
    const { error: err } = await resetPasswordWithCode(username.trim(), code.trim().toUpperCase(), newPassword);
    setLoading(false);
    if (err) {
      setError(err);
      return;
    }
    setStep('done');
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center px-4" style={{ animation: 'fade-in 0.2s ease' }}>
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={handleClose} />

      <div
        className="relative z-10 w-full max-w-md rounded-2xl overflow-hidden bg-white shadow-2xl"
        style={{ animation: 'fade-in-up 0.35s cubic-bezier(0.175,0.885,0.32,1.275) both' }}
      >
        <div className="h-1.5 w-full" style={{ background: 'linear-gradient(90deg, #0a3161 0%, #0066ff 100%)' }} />

        <button
          onClick={handleClose}
          className="absolute top-4 right-4 z-20 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          aria-label="Close"
        >
          <X size={18} />
        </button>

        <div className="p-7">
          <div className="flex justify-center mb-4">
            <div className="w-14 h-14 rounded-2xl bg-primary-900 flex items-center justify-center shadow-lg shadow-primary-900/20">
              {step === 'done' ? <CheckCircle2 size={26} className="text-success-500" /> : <KeyRound size={26} className="text-white" />}
            </div>
          </div>
          <h2 className="font-bold text-center text-2xl text-primary-900 leading-tight">
            {step === 'done' ? 'Password Updated' : 'Reset Your Password'}
          </h2>
          <p className="text-sm text-center mb-6 mt-1.5 text-slate-500 leading-relaxed">
            {step === 'identify' && 'Enter your username and the reset code an election admin gave you.'}
            {step === 'code' && 'Enter the reset code.'}
            {step === 'newpassword' && 'Code verified. Now choose a new password.'}
            {step === 'done' && 'Your password has been changed. Sign in with your new password.'}
          </p>

          {step === 'identify' && (
            <div className="space-y-4">
              <div>
                <label htmlFor="rp-username" className="text-xs font-semibold text-slate-600 block mb-1.5">Username</label>
                <input
                  id="rp-username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  placeholder="your-username"
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 outline-none transition-all focus:border-accent-400 focus:bg-white"
                />
              </div>
              <div>
                <label htmlFor="rp-code" className="text-xs font-semibold text-slate-600 block mb-1.5">Reset code</label>
                <input
                  id="rp-code"
                  type="text"
                  value={code}
                  onChange={e => setCode(e.target.value)}
                  placeholder="ABCD-1234"
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 outline-none transition-all focus:border-accent-400 focus:bg-white tracking-widest uppercase"
                />
              </div>
              <div>
                <label htmlFor="rp-new-password" className="text-xs font-semibold text-slate-600 block mb-1.5">New password</label>
                <div className="relative">
                  <input
                    id="rp-new-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    placeholder="8+ characters, letters and numbers"
                    className="w-full pl-4 pr-12 py-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 outline-none transition-all focus:border-accent-400 focus:bg-white"
                    onKeyDown={e => e.key === 'Enter' && handleSetPassword()}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(v => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 transition-colors"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
              {error && <p className="text-xs text-error-600">{error}</p>}
              <button
                onClick={handleSetPassword}
                disabled={loading}
                className="cp-btn-primary w-full flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {loading ? <><Loader2 size={14} className="animate-spin" /> Resetting…</> : <>Reset Password</>}
              </button>
              <div className="flex items-start gap-2 rounded-xl bg-slate-50 border border-slate-200 p-3">
                <ShieldCheck size={14} className="text-accent-500 flex-shrink-0 mt-0.5" />
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Reset codes are issued by election admins, expire in 30 minutes, and work only once.
                  Ask your election admin for a code if you cannot sign in.
                </p>
              </div>
            </div>
          )}

          {step === 'done' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-500 text-center leading-relaxed">
                You can now sign in with your username and new password.
              </p>
              <button
                onClick={() => { handleClose(); }}
                className="cp-btn-primary w-full"
              >
                Back to Sign In
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
