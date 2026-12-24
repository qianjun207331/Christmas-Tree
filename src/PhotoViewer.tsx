import { useEffect, useRef } from 'react';

const memoryDetails = [
  {
    title: 'The Gift of Presence',
    subtitle: 'A quiet promise wrapped in gold.',
    note: 'The loveliest gifts are rarely the loudest. They are the moments we pause, look around, and realize how much light we already have.',
  },
  {
    title: 'A Circle of Warmth',
    subtitle: 'Evergreen branches, golden wishes, home.',
    note: 'A wreath has no beginning and no end. May the people and memories you love keep finding their way back to your door.',
  },
  {
    title: 'Sweet Winter Moments',
    subtitle: 'Spice, laughter, and a little kitchen magic.',
    note: 'Some memories taste like winter: warm gingerbread, borrowed recipes, and laughter lingering long after the last crumb is gone.',
  },
  {
    title: 'A Little World of Wonder',
    subtitle: 'Snow falling where time stands still.',
    note: 'Hold a small world in your hands and remember: wonder does not need to be large. It only needs a moment of quiet attention.',
  },
  {
    title: 'The Red Ornament',
    subtitle: 'A memory hanging on a branch of light.',
    note: 'Every ornament carries a year inside it. When the lights return, so do the voices, the rooms, and the people who made December feel like home.',
  },
] as const;

export default function PhotoViewer({ photos, index, onClose, onStep }: {
  photos: string[];
  index: number | null;
  onClose: () => void;
  onStep: (direction: -1 | 1) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const open = index !== null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (open) {
      if (!dialog?.open) dialog?.showModal();
    } else {
      dialog?.close();
    }
  }, [open]);

  const detail = index === null ? null : memoryDetails[index % memoryDetails.length];

  return (
    <dialog
      ref={dialogRef}
      className="photo-viewer"
      aria-label="Photo preview"
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={event => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          onStep(event.key === 'ArrowLeft' ? -1 : 1);
        }
      }}
    >
      {index !== null && detail && (
        <article className="memory-panel">
          <button className="photo-close" onClick={onClose} aria-label="Close photo">×</button>

          <div className="memory-visual">
            <div className="memory-frame">
              <img src={photos[index]} alt={`Christmas memory ${index + 1}: ${detail.title}`} />
              <span className="memory-frame-glint" aria-hidden="true" />
            </div>
          </div>

          <div className="memory-story">
            <p className="memory-kicker">
              Memory {String(index + 1).padStart(2, '0')}
              <span>/ {String(photos.length).padStart(2, '0')}</span>
            </p>
            <h2>{detail.title}</h2>
            <p className="memory-subtitle">{detail.subtitle}</p>
            <div className="memory-divider" aria-hidden="true"><span /></div>
            <p className="memory-note">{detail.note}</p>

            <div className="photo-navigation">
              <button className="memory-step" onClick={() => onStep(-1)} aria-label="Previous photo">
                <span aria-hidden="true">←</span>
                <span>Previous</span>
              </button>
              <div className="memory-dots" aria-hidden="true">
                {photos.map((photo, dotIndex) => (
                  <span key={photo} className={dotIndex === index ? 'active' : ''} />
                ))}
              </div>
              <button className="memory-step next" onClick={() => onStep(1)} aria-label="Next photo">
                <span>Next</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>

            <p className="memory-gesture-hint">Pinch to open · Swipe with your index finger · Open palm to close</p>
          </div>
        </article>
      )}
    </dialog>
  );
}
