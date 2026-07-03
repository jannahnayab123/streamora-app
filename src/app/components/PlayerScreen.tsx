import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft, Settings, Cast, Play, Pause, SkipForward, SkipBack,
  Volume2, VolumeX, Maximize2, Lock, PictureInPicture2, List,
  Subtitles, Gauge,
} from 'lucide-react';
import type { ContentItem } from './streamora-data';
import { getDownloads, type DownloadOption } from '../api';
import { recordHistory } from '../supabase';

interface PlayerScreenProps {
  item: ContentItem;
  onBack: () => void;
}

export function PlayerScreen({ item, onBack }: PlayerScreenProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [totalDuration, setTotalDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [locked, setLocked] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [options, setOptions] = useState<DownloadOption[]>([]);
  const [srcUrl, setSrcUrl] = useState('');
  const lastSaveRef = useRef(0);

  const saveProgress = (force = false) => {
    const v = videoRef.current;
    if (!v || !v.duration) return;
    const now = Date.now();
    if (!force && now - lastSaveRef.current < 15000) return;
    lastSaveRef.current = now;
    recordHistory(item, { position: v.currentTime, duration: v.duration }).catch(() => {});
  };

  // Save progress when leaving the player.
  useEffect(() => () => saveProgress(true), []);

  // Fetch the real stream URL for this title.
  useEffect(() => {
    let alive = true;
    setStatus('loading');
    if (!item.subjectId || !item.detailPath) {
      setStatus('error');
      setErrorMsg('This title has no playable source.');
      return;
    }
    getDownloads(item.subjectId, item.detailPath, 0, 0)
      .then(d => {
        if (!alive) return;
        if (d.limited || !d.downloads.length) {
          setStatus('error');
          setErrorMsg(
            d.limited
              ? 'Playback is limited on this server. Streams are only available from an allowed region.'
              : 'No playable stream found for this title.'
          );
          return;
        }
        const sorted = [...d.downloads].sort((a, b) => (b.resolution || 0) - (a.resolution || 0));
        setOptions(sorted);
        // Direct CDN URL. In the native app the WebView origin is
        // videodownloader.site, so the media Referer is accepted by the CDN and
        // playback works from the device's (residential) IP.
        setSrcUrl(sorted[0].url);
        setStatus('ready');
      })
      .catch(() => {
        if (!alive) return;
        setStatus('error');
        setErrorMsg('Could not load the stream. Please try again.');
      });
    return () => { alive = false; };
  }, [item.subjectId, item.detailPath]);

  // Auto-hide controls
  useEffect(() => {
    if (showControls && !locked && playing) {
      const t = setTimeout(() => setShowControls(false), 3500);
      return () => clearTimeout(t);
    }
  }, [showControls, locked, playing]);

  const play = () => videoRef.current?.play();
  const pause = () => videoRef.current?.pause();
  const togglePlay = () => (playing ? pause() : play());

  const seekBy = (delta: number) => {
    const v = videoRef.current;
    if (v) v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + delta));
  };

  const seekTo = (ratio: number) => {
    const v = videoRef.current;
    if (v && v.duration) v.currentTime = ratio * v.duration;
  };

  const toggleMute = () => {
    const v = videoRef.current;
    if (v) { v.muted = !v.muted; setMuted(v.muted); }
  };

  const fmt = (s: number) => {
    s = Math.floor(s || 0);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    return `${m}:${String(sec).padStart(2, '0')}`;
  };

  const pct = totalDuration ? progress / totalDuration : 0;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      style={{ position: 'absolute', inset: 0, background: '#000', zIndex: 30, display: 'flex', flexDirection: 'column' }}
      onClick={() => !locked && status === 'ready' && setShowControls(v => !v)}
    >
      {/* Real video */}
      <div style={{ position: 'absolute', inset: 0 }}>
        {srcUrl && (
          <video
            ref={videoRef}
            src={srcUrl}
            autoPlay
            playsInline
            poster={item.backdrop}
            style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#000' }}
            onLoadedMetadata={e => setTotalDuration((e.target as HTMLVideoElement).duration || 0)}
            onTimeUpdate={e => { setProgress((e.target as HTMLVideoElement).currentTime || 0); saveProgress(); }}
            onPlay={() => setPlaying(true)}
            onPause={() => { setPlaying(false); saveProgress(true); }}
            onError={() => { setStatus('error'); setErrorMsg('The stream could not be played on this device/host.'); }}
          />
        )}
        {status !== 'ready' && (
          <img src={item.backdrop} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.35 }} />
        )}
      </div>

      {/* Loading */}
      {status === 'loading' && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '16px', zIndex: 25 }}>
          <div style={{ width: '34px', height: '34px', border: '3px solid rgba(255,255,255,0.25)', borderTopColor: '#3B82F6', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
          <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: '13px' }}>Loading stream…</p>
          <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
        </div>
      )}

      {/* Error */}
      {status === 'error' && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '18px', zIndex: 25, padding: '32px', textAlign: 'center' }}>
          <p style={{ color: '#fff', fontSize: '15px', fontWeight: 600 }}>Can't play this right now</p>
          <p style={{ color: '#9CA3AF', fontSize: '13px', lineHeight: 1.6, maxWidth: '300px' }}>{errorMsg}</p>
          <button onClick={onBack} style={{ padding: '10px 24px', borderRadius: '12px', background: 'linear-gradient(135deg, #3B82F6, #1D4ED8)', border: 'none', color: '#fff', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}>Go back</button>
        </div>
      )}

      {/* Cinematic vignette */}
      <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse at center, transparent 40%, rgba(0,0,0,0.5) 100%)`, pointerEvents: 'none' }} />

      {/* Lock overlay */}
      {locked && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ position: 'absolute', inset: 0, zIndex: 40, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={e => e.stopPropagation()}>
          <motion.button whileTap={{ scale: 0.9 }} onClick={() => setLocked(false)} style={{ width: '52px', height: '52px', borderRadius: '16px', background: 'rgba(255,255,255,0.15)', backdropFilter: 'blur(12px)', border: '1px solid rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            <Lock size={22} color="#fff" />
          </motion.button>
        </motion.div>
      )}

      <AnimatePresence>
        {showControls && !locked && status === 'ready' && (
          <motion.div key="controls" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
            style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', zIndex: 20 }}
            onClick={e => e.stopPropagation()}
          >
            {/* Top bar */}
            <div style={{ background: 'linear-gradient(to bottom, rgba(0,0,0,0.7) 0%, transparent 100%)', padding: '44px 16px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <motion.button whileTap={{ scale: 0.9 }} onClick={onBack} style={iconBtnStyle}>
                <ArrowLeft size={19} color="#fff" />
              </motion.button>
              <div style={{ flex: 1, textAlign: 'center', padding: '0 12px' }}>
                <p style={{ fontSize: '14px', fontWeight: 600, color: '#fff' }} className="truncate">{item.title}</p>
              </div>
              <div style={{ display: 'flex', gap: '10px' }}>
                <motion.button whileTap={{ scale: 0.9 }} style={iconBtnStyle}><Cast size={17} color="#fff" /></motion.button>
                <motion.button whileTap={{ scale: 0.9 }} onClick={() => setShowSettings(v => !v)} style={iconBtnStyle}><Settings size={17} color="#fff" /></motion.button>
              </div>
            </div>

            {/* Center controls */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '28px' }}>
              <motion.button whileTap={{ scale: 0.9 }} onClick={() => seekBy(-10)} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                <SkipBack size={26} color="#fff" />
                <span style={{ fontSize: '9px', color: 'rgba(255,255,255,0.6)' }}>10s</span>
              </motion.button>
              <motion.button whileTap={{ scale: 0.88 }} onClick={togglePlay} style={{ width: '60px', height: '60px', borderRadius: '50%', background: 'rgba(255,255,255,0.15)', backdropFilter: 'blur(12px)', border: '2px solid rgba(255,255,255,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                {playing ? <Pause size={26} color="#fff" fill="white" /> : <Play size={26} color="#fff" fill="white" style={{ marginLeft: '3px' }} />}
              </motion.button>
              <motion.button whileTap={{ scale: 0.9 }} onClick={() => seekBy(10)} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                <SkipForward size={26} color="#fff" />
                <span style={{ fontSize: '9px', color: 'rgba(255,255,255,0.6)' }}>10s</span>
              </motion.button>
            </div>

            {/* Bottom controls */}
            <div style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.85) 0%, transparent 100%)', padding: '24px 16px 40px' }}>
              <div style={{ marginBottom: '12px' }}>
                <div style={{ position: 'relative', height: '4px', background: 'rgba(255,255,255,0.2)', borderRadius: '2px', cursor: 'pointer' }}
                  onClick={e => { const rect = e.currentTarget.getBoundingClientRect(); seekTo((e.clientX - rect.left) / rect.width); }}>
                  <div style={{ height: '100%', width: `${pct * 100}%`, background: 'linear-gradient(90deg, #3B82F6, #60A5FA)', borderRadius: '2px', position: 'relative' }}>
                    <div style={{ position: 'absolute', right: '-6px', top: '-4px', width: '12px', height: '12px', borderRadius: '50%', background: '#fff', boxShadow: '0 0 8px rgba(59,130,246,0.8)' }} />
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px' }}>
                  <span style={{ fontSize: '11px', color: 'rgba(255,255,255,0.7)' }}>{fmt(progress)}</span>
                  <span style={{ fontSize: '11px', color: 'rgba(255,255,255,0.4)' }}>{fmt(totalDuration)}</span>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', gap: '18px', alignItems: 'center' }}>
                  <motion.button whileTap={{ scale: 0.9 }} onClick={toggleMute} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
                    {muted ? <VolumeX size={20} color="rgba(255,255,255,0.7)" /> : <Volume2 size={20} color="rgba(255,255,255,0.9)" />}
                  </motion.button>
                  <motion.button whileTap={{ scale: 0.9 }} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><Subtitles size={20} color="rgba(255,255,255,0.7)" /></motion.button>
                  <motion.button whileTap={{ scale: 0.9 }} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><Gauge size={20} color="rgba(255,255,255,0.7)" /></motion.button>
                </div>
                <div style={{ display: 'flex', gap: '18px', alignItems: 'center' }}>
                  <motion.button whileTap={{ scale: 0.9 }} onClick={() => setLocked(true)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><Lock size={20} color="rgba(255,255,255,0.7)" /></motion.button>
                  <motion.button whileTap={{ scale: 0.9 }} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><PictureInPicture2 size={20} color="rgba(255,255,255,0.7)" /></motion.button>
                  {item.type === 'series' && (
                    <motion.button whileTap={{ scale: 0.9 }} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><List size={20} color="rgba(255,255,255,0.7)" /></motion.button>
                  )}
                  <motion.button whileTap={{ scale: 0.9 }} onClick={() => videoRef.current?.requestFullscreen?.()} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><Maximize2 size={20} color="rgba(255,255,255,0.7)" /></motion.button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Settings panel — quality */}
      <AnimatePresence>
        {showSettings && (
          <motion.div initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'spring', stiffness: 400, damping: 35 }}
            style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: '220px', background: 'rgba(9,11,16,0.95)', backdropFilter: 'blur(20px)', zIndex: 50, padding: '60px 0 20px', borderLeft: '1px solid rgba(255,255,255,0.08)', overflowY: 'auto' }}
            onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 16px 20px' }}>
              <span style={{ fontSize: '15px', fontWeight: 600, color: '#fff' }}>Quality</span>
              <button onClick={() => setShowSettings(false)} style={{ background: 'none', border: 'none', color: '#6B7280', cursor: 'pointer', fontSize: '13px' }}>Close</button>
            </div>
            {options.length === 0 && (
              <div style={{ padding: '0 16px', color: '#6B7280', fontSize: '13px' }}>No quality options.</div>
            )}
            {options.map(opt => {
              const active = srcUrl === opt.url;
              return (
                <div key={opt.url} onClick={() => {
                  const t = videoRef.current?.currentTime || 0;
                  setSrcUrl(opt.url);
                  setTimeout(() => { if (videoRef.current) { videoRef.current.currentTime = t; videoRef.current.play(); } }, 100);
                }} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid rgba(255,255,255,0.05)', cursor: 'pointer' }}>
                  <div>
                    <span style={{ fontSize: '13px', color: '#fff', fontWeight: active ? 600 : 400 }}>{opt.resolution ? `${opt.resolution}p` : 'Auto'}</span>
                    {opt.size && <span style={{ fontSize: '11px', color: '#6B7280', marginLeft: '6px' }}>{fmtSize(opt.size)}</span>}
                  </div>
                  {active && <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#3B82F6' }} />}
                </div>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function fmtSize(bytes?: string): string {
  const n = Number(bytes);
  if (!n) return '';
  const gb = n / 1e9;
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  return `${Math.round(n / 1e6)} MB`;
}

const iconBtnStyle: React.CSSProperties = {
  width: '36px',
  height: '36px',
  borderRadius: '10px',
  background: 'rgba(255,255,255,0.1)',
  backdropFilter: 'blur(8px)',
  border: '1px solid rgba(255,255,255,0.1)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
};
