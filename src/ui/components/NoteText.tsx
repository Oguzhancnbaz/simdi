import { splitNote } from '../noteParts';

interface NoteTextProps {
  note: string;
  className?: string;
}

/** Not metni; bağlantı, e-posta ve telefonlar dokunulabilir. */
export function NoteText({ note, className = '' }: NoteTextProps) {
  return (
    <p className={`whitespace-pre-wrap break-words ${className}`}>
      {splitNote(note).map((part, i) =>
        part.href ? (
          <a
            key={i}
            href={part.href}
            target="_blank"
            rel="noreferrer"
            className="underline decoration-stone-400 underline-offset-2 hover:text-stone-900 dark:hover:text-stone-100"
          >
            {part.text}
          </a>
        ) : (
          part.text
        )
      )}
    </p>
  );
}
