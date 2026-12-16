import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Grid,
  Image as ImageIcon,
  Maximize2,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { SftpEntry } from '../types';

interface ImagePreviewModalProps {
  sessionId: string;
  images: SftpEntry[];
  initialIndex: number;
  onDownload: (entry: SftpEntry) => void;
  onClose: () => void;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export const ImagePreviewModal: React.FC<ImagePreviewModalProps> = ({
  sessionId,
  images,
  initialIndex,
  onDownload,
  onClose,
}) => {
  const [index, setIndex] = useState(initialIndex);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [fileSize, setFileSize] = useState<number>(0);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);

  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [checkerBg, setCheckerBg] = useState(true);

  const current = images[index];

  const resetTransform = useCallback(() => {
    setScale(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    if (!current) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setDataUrl(null);
    setNaturalSize(null);
    resetTransform();

    window.liteterm.sftp
      .readImage(sessionId, current.path)
      .then((res) => {
        if (cancelled) return;
        setDataUrl(res.dataUrl);
        setFileSize(res.size);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [sessionId, current, resetTransform]);

  const goPrev = useCallback(() => {
    if (images.length <= 1) return;
    setIndex((i) => (i - 1 + images.length) % images.length);
  }, [images.length]);

  const goNext = useCallback(() => {
    if (images.length <= 1) return;
    setIndex((i) => (i + 1) % images.length);
  }, [images.length]);

  const zoomBy = useCallback((factor: number) => {
    setScale((s) => Math.max(0.1, Math.min(8, Math.round(s * factor * 100) / 100)));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft') {
        goPrev();
      } else if (e.key === 'ArrowRight') {
        goNext();
      } else if (e.key === '+' || e.key === '=') {
        zoomBy(1.2);
      } else if (e.key === '-') {
        zoomBy(0.83);
      } else if (e.key === '0') {
        resetTransform();
      } else if (e.key.toLowerCase() === 'r') {
        setRotation((r) => (r + 90) % 360);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, goPrev, goNext, zoomBy, resetTransform]);

  if (!current) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box image-preview-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <ImageIcon size={16} color="var(--accent)" />
            <span
              style={{
                fontWeight: 600,
                fontSize: 13,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              title={current.path}
            >
              {current.name}
            </span>
            {images.length > 1 && (
              <span className="theme-mode-pill" style={{ marginLeft: 4 }}>
                {index + 1} / {images.length}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button className="icon-btn" title="缩小 (-)" onClick={() => zoomBy(0.8)}>
              <ZoomOut size={15} />
            </button>
            <span style={{ fontSize: 11.5, minWidth: 44, textAlign: 'center', color: 'var(--text-secondary)' }}>
              {Math.round(scale * 100)}%
            </span>
            <button className="icon-btn" title="放大 (+)" onClick={() => zoomBy(1.25)}>
              <ZoomIn size={15} />
            </button>
            <button className="icon-btn" title="重置视图 (0)" onClick={resetTransform}>
              <Maximize2 size={14} />
            </button>
            <button
              className="icon-btn"
              title="顺时针旋转 90° (R)"
              onClick={() => setRotation((r) => (r + 90) % 360)}
            >
              <RotateCw size={14} />
            </button>
            <button
              className={`icon-btn ${checkerBg ? 'active' : ''}`}
              title="切换透明棋盘格背景"
              onClick={() => setCheckerBg((v) => !v)}
            >
              <Grid size={14} />
            </button>
            <button
              className="btn btn-secondary btn-sm"
              style={{ marginLeft: 4 }}
              onClick={() => onDownload(current)}
            >
              <Download size={13} /> 下载
            </button>
            <button className="icon-btn" title="关闭 (Esc)" onClick={onClose}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div
          className={`image-preview-stage ${checkerBg ? 'checker' : ''}`}
          onWheel={(e) => {
            e.preventDefault();
            zoomBy(e.deltaY < 0 ? 1.15 : 0.87);
          }}
          onMouseDown={(e) => {
            if (e.button !== 0) return;
            setDragging(true);
            setDragStart({ x: e.clientX - offset.x, y: e.clientY - offset.y });
          }}
          onMouseMove={(e) => {
            if (!dragging) return;
            setOffset({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
          }}
          onMouseUp={() => setDragging(false)}
          onMouseLeave={() => setDragging(false)}
          style={{ cursor: dragging ? 'grabbing' : 'grab' }}
        >
          {images.length > 1 && (
            <button
              className="image-nav-btn left"
              title="上一张 (←)"
              onClick={(e) => {
                e.stopPropagation();
                goPrev();
              }}
            >
              <ChevronLeft size={20} />
            </button>
          )}

          {loading ? (
            <div style={{ color: 'var(--text-secondary)', fontSize: 13 }}>正在从服务器加载图片...</div>
          ) : error ? (
            <div style={{ color: 'var(--red)', fontSize: 13, padding: 20, textAlign: 'center' }}>
              图片加载失败：{error}
            </div>
          ) : dataUrl ? (
            <img
              src={dataUrl}
              alt={current.name}
              draggable={false}
              onLoad={(e) => {
                const img = e.currentTarget;
                setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
              }}
              style={{
                maxWidth: '90%',
                maxHeight: '90%',
                objectFit: 'contain',
                transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale}) rotate(${rotation}deg)`,
                transition: dragging ? 'none' : 'transform 0.12s ease-out',
                userSelect: 'none',
                pointerEvents: 'none',
              }}
            />
          ) : null}

          {images.length > 1 && (
            <button
              className="image-nav-btn right"
              title="下一张 (→)"
              onClick={(e) => {
                e.stopPropagation();
                goNext();
              }}
            >
              <ChevronRight size={20} />
            </button>
          )}
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between', fontSize: 11.5, color: 'var(--text-muted)' }}>
          <span style={{ fontFamily: 'Consolas, monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {current.path}
          </span>
          <div style={{ display: 'flex', gap: 12, flexShrink: 0 }}>
            {naturalSize && (
              <span>
                {naturalSize.w} × {naturalSize.h} px
              </span>
            )}
            <span>{formatSize(fileSize || current.size)}</span>
            <span>滚轮缩放 · 拖拽平移 · ←/→ 切换</span>
          </div>
        </div>
      </div>
    </div>
  );
};
