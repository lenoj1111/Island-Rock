'use client';

import Image from 'next/image';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Droplets, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import styles from './login.module.css';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError) {
        setError(signInError.message);
        return;
      }

      router.replace('/');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to sign in right now.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className={styles.page}>
      <section className={styles.brandPanel} aria-label="Island Rock Water Station">
        <Image
          src="/island-rock-login.png"
          alt="Island Rock purified drinking water station by the beach"
          fill
          priority
          sizes="(max-width: 760px) 100vw, 48vw"
          className={styles.brandImage}
        />
        <div className={styles.brandShade} />
        <div className={styles.brandBadge}>
          <span className={styles.badgeMark}><Droplets size={16} strokeWidth={2.2} /></span>
          <span>ISLAND ROCK <i /> WATER STATION</span>
        </div>
        <div className={styles.brandCaption}>
          <span className={styles.captionLine} />
          <p>Fresh water. <strong>Island state of mind.</strong></p>
          <span>YOUR EVERYDAY REFILL, MADE BETTER</span>
        </div>
      </section>

      <section className={styles.formPanel}>
        <div className={styles.formWrap}>
          <div className={styles.mobileBrand}>
            <div className={styles.mobileBrandIcon}><Droplets size={19} /></div>
            <span>ISLAND ROCK <b>·</b> STAFF PORTAL</span>
          </div>

          <div className={styles.intro}>
            <div className={styles.eyebrow}><span /> TEAM ACCESS</div>
            <h1>Welcome <em>back.</em></h1>
            <p>Sign in to keep your station running smoothly.</p>
          </div>

          {error && (
            <div id="login-error" className={styles.error} role="alert">
              <span className={styles.errorDot} />
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className={styles.form}>
            <div className={styles.field}>
              <label htmlFor="email">Email address</label>
              <div className={styles.inputWrap}>
                <Mail className={styles.inputIcon} size={18} strokeWidth={1.8} aria-hidden="true" />
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@islandrock.ph"
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? 'login-error' : undefined}
                />
              </div>
            </div>

            <div className={styles.field}>
              <label htmlFor="password">Password</label>
              <div className={styles.inputWrap}>
                <LockKeyhole className={styles.inputIcon} size={18} strokeWidth={1.8} aria-hidden="true" />
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? 'login-error' : undefined}
                />
                <button
                  type="button"
                  className={styles.passwordToggle}
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <button type="submit" className={styles.submit} disabled={loading}>
              <span>{loading ? 'Signing you in…' : 'Sign in to your station'}</span>
              {!loading && <ArrowRight size={18} strokeWidth={2} />}
              {loading && <span className={styles.spinner} aria-hidden="true" />}
            </button>
          </form>

          <div className={styles.secureNote}>
            <ShieldCheck size={17} strokeWidth={1.8} />
            <span>Your station workspace is private and secure.</span>
          </div>

          <footer className={styles.footer}>
            <span>ACCOUNT ACCESS</span>
            <p>Need a hand? Ask your station owner to help you sign in.</p>
          </footer>
        </div>
      </section>
    </main>
  );
}
