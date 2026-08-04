'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { ZiweiChart } from '@/lib/ziwei/types';
import ShareCardCanvas, { captureShareCard, downloadDataURL } from './ShareCardCanvas';

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
  shareUrl: string;
  chart: ZiweiChart | null;
  birth: { year: string; month: string; day: string; hour: string; minute: string; unknownTime?: boolean; timeLabel?: string; gender: 'male' | 'female'; city?: string };
  highlight?: string;
}

export default function ShareModal({ open, onClose, shareUrl, chart, birth, highlight }: ShareModalProps) {
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => closeButtonRef.current?.focus());
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ) ?? []);
      if (focusable.length === 0) {
        event.preventDefault();
        dialogRef.current?.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [onClose, open]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const el = document.createElement('input');
      el.value = shareUrl;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const downloadImage = async () => {
    setDownloading(true);
    setDownloadError('');
    try {
      const dataURL = await captureShareCard();
      if (!dataURL) {
        setDownloadError('分享图暂时没有生成，请稍后重试。');
        return;
      }
      downloadDataURL(dataURL, `紫微命盘_${Date.now()}.png`);
    } catch {
      setDownloadError('分享图暂时没有生成，请稍后重试。');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(4px)' }}
          onClick={onClose}
        >
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            transition={{ duration: 0.25, ease: [0.25, 0.1, 0.25, 1] }}
            onClick={e => e.stopPropagation()}
            className="rounded-lg overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-modal-title"
            style={{
              background: '#eef5f6',
              maxWidth: '680px',
              width: '100%',
              maxHeight: '92vh',
              overflowY: 'auto',
              boxShadow: '0 24px 70px rgba(7,16,21,0.34)',
            }}
          >
            {/* 顶部标题 */}
            <div style={{
              padding: '14px 18px',
              borderBottom: '1px solid rgba(47,113,136,0.18)',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            }}>
              <div id="share-modal-title" style={{ fontSize: '14px', fontWeight: 600, color: '#102027', letterSpacing: 0 }}>
                分享命盘
              </div>
              <button ref={closeButtonRef} onClick={onClose} aria-label="关闭分享窗口" title="关闭"
                style={{
                  width: '44px', height: '44px', borderRadius: '8px', border: '1px solid rgba(47,113,136,0.16)',
                  background: 'rgba(47,113,136,0.06)', color: '#405760', fontSize: '18px',
                  cursor: 'pointer', lineHeight: 1,
                }}
              >×</button>
            </div>

            {/* 卡片图预览（实际渲染） */}
            <div style={{ padding: '20px', background: '#dfeaec', display: 'flex', justifyContent: 'center', overflowX: 'auto' }}>
              {chart && (
                <ShareCardCanvas chart={chart} birth={birth} highlight={highlight} />
              )}
            </div>

            <div style={{ padding: '0 20px 12px', textAlign: 'center', fontSize: '11px', color: '#6e8389', letterSpacing: 0 }}>
              分享链接包含生辰参数，请只发送给你信任的人。
            </div>

            {/* 操作区 */}
            <div style={{ padding: '0 20px 20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button onClick={downloadImage} disabled={downloading}
                style={{
                  minHeight: '48px', padding: '12px', borderRadius: '8px', border: 'none',
                  background: 'linear-gradient(135deg, #2f7188 0%, #174d63 100%)',
                  color: 'white', fontSize: '14px', fontWeight: 600, letterSpacing: 0,
                  cursor: downloading ? 'not-allowed' : 'pointer',
                  boxShadow: '0 12px 28px rgba(47,113,136,0.20)',
                  opacity: downloading ? 0.7 : 1,
                }}
              >
                {downloading ? '正在生成' : '下载分享图'}
              </button>

              <button onClick={copyLink}
                style={{
                  minHeight: '48px', padding: '12px', borderRadius: '8px',
                  border: '1px solid rgba(47,113,136,0.28)', background: 'rgba(247,253,254,0.78)',
                  color: '#174d63', fontSize: '14px', fontWeight: 500, letterSpacing: 0,
                  cursor: 'pointer',
                }}
              >
                {copied ? '链接已复制' : '复制命盘链接'}
              </button>

              {downloadError && <div role="alert" style={{ fontSize: '12px', color: '#8f3f50', lineHeight: 1.6 }}>{downloadError}</div>}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
