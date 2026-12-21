import React, { useEffect, useState } from 'react';
import { Coffee, Pause, Play, RotateCcw, Timer, X } from 'lucide-react';

const MODES = {
  focus: {
    label: 'Học tập',
    minutes: 25,
    solidBg: 'bg-indigo-600 hover:bg-indigo-700',
    headerBg: 'bg-indigo-600',
    barBg: 'bg-indigo-600',
    dotRing: 'bg-indigo-200',
  },
  break: {
    label: 'Nghỉ ngắn',
    minutes: 5,
    solidBg: 'bg-emerald-500 hover:bg-emerald-600',
    headerBg: 'bg-emerald-500',
    barBg: 'bg-emerald-500',
    dotRing: 'bg-emerald-200',
  },
};

const playChime = () => {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {}
};

export default function PomodoroWidget({ showToast }) {
  const [expanded, setExpanded] = useState(false);
  const [mode, setMode] = useState('focus'); // 'focus' | 'break'
  const [secondsLeft, setSecondsLeft] = useState(MODES.focus.minutes * 60);
  const [running, setRunning] = useState(false);
  const [completedSessions, setCompletedSessions] = useState(0);

  const totalSeconds = MODES[mode].minutes * 60;
  const progressPct = Math.round(((totalSeconds - secondsLeft) / totalSeconds) * 100);

  useEffect(() => {
    if (!running) return undefined;
    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          setRunning(false);
          playChime();
          if (mode === 'focus') {
            setCompletedSessions((c) => c + 1);
            showToast?.('Hoàn thành phiên học 25 phút! Hãy nghỉ ngơi 5 phút nhé.');
            setMode('break');
            return MODES.break.minutes * 60;
          }
          showToast?.('Hết giờ nghỉ 5 phút! Sẵn sàng cho phiên học mới.');
          setMode('focus');
          return MODES.focus.minutes * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [running, mode, showToast]);

  const switchMode = (nextMode) => {
    setRunning(false);
    setMode(nextMode);
    setSecondsLeft(MODES[nextMode].minutes * 60);
  };

  const handleReset = () => {
    setRunning(false);
    setSecondsLeft(MODES[mode].minutes * 60);
  };

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  if (!expanded) {
    return (
      <button
        type="button"
        onClick={() => setExpanded(true)}
        title="Mở đồng hồ tập trung Pomodoro"
        className={`fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-3.5 py-2.5 rounded-2xl text-white text-xs font-bold shadow-lg ${MODES[mode].solidBg} hover:scale-105 active:scale-95 transition-all`}
      >
        <span className="relative flex h-2 w-2">
          {running && (
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
          )}
          <span
            className={`relative inline-flex rounded-full h-2 w-2 ${
              running ? 'bg-white' : 'bg-white/45'
            }`}
          />
        </span>
        {mode === 'focus' ? <Timer className="w-4 h-4" /> : <Coffee className="w-4 h-4" />}
        <span className="font-mono text-sm tracking-wider">
          {mins}:{secs}
        </span>
      </button>
    );
  }

  return (
    <div className="fixed bottom-5 right-5 z-40 w-72 rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
      {/* Header */}
      <div
        className={`px-4 py-3 text-white flex items-center justify-between transition-colors ${MODES[mode].headerBg}`}
      >
        <div className="flex items-center gap-2">
          <span className="relative flex h-2 w-2">
            {running && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
            )}
            <span
              className={`relative inline-flex rounded-full h-2 w-2 ${
                running ? 'bg-white' : 'bg-white/45'
              }`}
            />
          </span>
          {mode === 'focus' ? <Timer className="w-4 h-4" /> : <Coffee className="w-4 h-4" />}
          <span className="text-xs font-bold tracking-wide">Pomodoro · {MODES[mode].label}</span>
        </div>
        <button
          type="button"
          onClick={() => setExpanded(false)}
          className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/15"
          title="Thu gọn"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-4">
        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100">
          <button
            type="button"
            onClick={() => switchMode('focus')}
            className={`py-1.5 rounded-lg text-xs font-bold transition-all ${
              mode === 'focus' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            25p Học tập
          </button>
          <button
            type="button"
            onClick={() => switchMode('break')}
            className={`py-1.5 rounded-lg text-xs font-bold transition-all ${
              mode === 'break' ? 'bg-white text-emerald-600 shadow-xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            5p Nghỉ ngơi
          </button>
        </div>

        {/* Countdown Display */}
        <div className="text-center py-1">
          <div className="font-mono text-4xl font-extrabold text-slate-900 tracking-wider">
            {mins}:{secs}
          </div>
          <div className="mt-3 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${MODES[mode].barBg}`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Controls */}
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setRunning((r) => !r)}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold text-white shadow-xs transition-all active:scale-95 ${MODES[mode].solidBg}`}
          >
            {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            <span>{running ? 'Tạm dừng' : 'Bắt đầu'}</span>
          </button>
          <button
            type="button"
            onClick={handleReset}
            title="Đặt lại đồng hồ"
            className="p-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-indigo-600 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        <p className="text-center text-[11px] text-slate-500">
          Đã hoàn thành: <strong className="text-slate-800">{completedSessions}</strong> phiên tập trung
        </p>
      </div>
    </div>
  );
}
